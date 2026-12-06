// الجولة 21: أكواد خصم العملاء، تغطية الخدمات، صفحات الحملات، ومساعدين الإدارة بصلاحيات محدودة — ميسّر وهمي (للاختبار فقط).
import http from 'node:http';
import crypto from 'node:crypto';
import { once } from 'node:events';
import { test, before, after } from 'node:test';
import { setup, assert, createAdmin, verifiedCompany, registerVerified } from './helpers.js';

const invoices = new Map();
let gateway;
function startGateway() {
  gateway = http.createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    res.setHeader('content-type', 'application/json');
    if (req.method === 'POST' && req.url === '/v1/invoices') {
      const data = JSON.parse(body);
      const id = crypto.randomUUID();
      const inv = { id, status: 'initiated', amount: data.amount, currency: data.currency, metadata: data.metadata, url: `https://checkout.moyasar.com/invoices/${id}`, payments: [] };
      invoices.set(id, inv);
      res.writeHead(201);
      return res.end(JSON.stringify(inv));
    }
    const m = req.url.match(/^\/v1\/invoices\/([0-9a-f-]{36})$/);
    if (req.method === 'GET' && m && invoices.has(m[1])) return res.end(JSON.stringify(invoices.get(m[1])));
    res.writeHead(404);
    res.end('{}');
  });
  gateway.listen(0, '127.0.0.1');
  return once(gateway, 'listening');
}

let ctx;
let admin;
let ac;
let catalog;
before(async () => {
  await startGateway();
  ctx = await setup({
    MOYASAR_SECRET_KEY: 'sk_test_' + 's'.repeat(24),
    MOYASAR_WEBHOOK_SECRET: 'whsec_test_' + 'w'.repeat(20),
    MOYASAR_API_BASE: `http://127.0.0.1:${gateway.address().port}/v1`,
  });
  admin = await createAdmin(ctx);
  ac = await verifiedCompany(ctx, admin, { name: 'مؤسسة الجولة 21 للتكييف' });
  catalog = (await ctx.client().get('/api/catalog')).body;
});
after(async () => {
  await ctx.close();
  gateway.close();
});

const riyadh = () => catalog.cities.find((c) => c.slug === 'riyadh');
const form = (fields) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.append(k, typeof v === 'string' ? v : JSON.stringify(v));
  return f;
};
async function quotedRequest(customer, amount) {
  const res = await customer.request('POST', '/api/requests', { form: form({ companyId: ac.companyId, serviceId: ac.service.id, details: 'المكيف ما يبرد ويطلع صوت غريب من الوحدة الخارجية', cityId: riyadh().id, contactPhone: '0559876543' }) });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  await ac.owner.post(`/api/requests/${res.body.ref}/status`, { status: 'accepted' });
  await ac.owner.post(`/api/requests/${res.body.ref}/quote`, { amount });
  return res.body.ref;
}

test('customer discount codes: preview, pay with it once, and it comes back if the payment never completes', async () => {
  const created = await admin.post('/api/admin/customer-coupons', { code: 'welcome20', percentOff: 20, maxDiscount: 50, firstOrderOnly: true, minAmount: 100 });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.equal((await admin.post('/api/admin/customer-coupons', { code: 'WELCOME20', amountOff: 10 })).status, 422, 'duplicate code');
  const customer = await registerVerified(ctx);
  const small = await quotedRequest(customer, 80);
  assert.equal((await customer.post(`/api/requests/${small}/coupon`, { code: 'WELCOME20' })).body.error.code, 'coupon_min_amount');
  const ref = await quotedRequest(customer, 400);
  assert.equal((await customer.post(`/api/requests/${ref}/coupon`, { code: 'NOPE99' })).body.error.code, 'coupon_invalid');
  const preview = await customer.post(`/api/requests/${ref}/coupon`, { code: 'welcome20' });
  assert.equal(preview.body.discount, 50, 'capped at 50');
  const pay = await customer.post(`/api/requests/${ref}/pay`, { couponCode: 'WELCOME20' });
  assert.equal(pay.status, 200, JSON.stringify(pay.body));
  assert.equal(invoices.get(pay.body.url.split('/').pop()).amount, 35000);
  assert.equal((await customer.post(`/api/requests/${small}/coupon`, { code: 'WELCOME20' })).body.error.code, 'coupon_min_amount');
  const other = await quotedRequest(customer, 300);
  assert.equal((await customer.post(`/api/requests/${other}/coupon`, { code: 'WELCOME20' })).body.error.code, 'coupon_already_used');
  // الفاتورة ما اندفعت وانتهت ← الكود يرجع
  await ctx.sql`UPDATE request_payments SET created_at = now() - interval '5 days' WHERE request_id = (SELECT id FROM service_requests WHERE ref = ${ref})`;
  const { runRequestPaymentJobs } = await import('../src/services/requestPayments.js');
  await runRequestPaymentJobs();
  assert.equal((await ctx.sql`SELECT used_count FROM customer_coupons WHERE code = 'WELCOME20'`)[0].used_count, 0);
  assert.equal((await customer.post(`/api/requests/${other}/coupon`, { code: 'WELCOME20' })).status, 200);
});

test('service coverage: demand without companies shows up for the admin', async () => {
  const pools = catalog.categories.flatMap((c) => c.services).find((s) => s.slug === 'pools');
  for (let i = 0; i < 2; i++) {
    const c = await registerVerified(ctx);
    await c.post('/api/jobs', { serviceId: pools.id, details: 'أبي تنظيف مسبح البيت وتغيير الفلتر', cityId: riyadh().id, contactPhone: '0559876543' });
  }
  const items = (await admin.get('/api/admin/coverage')).body.items;
  const row = items.find((x) => x.serviceId === pools.id && x.cityId === riyadh().id);
  assert.ok(row, JSON.stringify(items));
  assert.equal(row.companies, 0);
  assert.ok(row.demand >= 2);
});

test('campaign pages: a public link with the campaign services, top companies and a code', async () => {
  const res = await admin.post('/api/admin/campaign-pages', { slug: 'summer-ac', title: 'جهّز مكيفاتك قبل الصيف', subtitle: 'خصومات على تنظيف المكيفات', emoji: '☀️', serviceIds: [ac.service.id], couponCode: 'summer20' });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const pub = (await ctx.client().get('/api/campaigns/summer-ac')).body;
  assert.equal(pub.page.title, 'جهّز مكيفاتك قبل الصيف');
  assert.equal(pub.page.couponCode, 'SUMMER20');
  assert.ok(pub.companies.some((c) => c.id === ac.companyId));
  const { pageMeta } = await import('../src/services/seo.js');
  assert.match((await pageMeta('/c/summer-ac')).title, /جهّز مكيفاتك/);
  await admin.patch(`/api/admin/campaign-pages/${res.body.pages[0].id}`, { isActive: false });
  assert.equal((await ctx.client().get('/api/campaigns/summer-ac')).status, 404);
});

test('admin assistants: only their sections; the owner manages them', async () => {
  const added = await admin.post('/api/admin/assistants', { name: 'مساعد الدعم', email: 'helper.support@example.com', scopes: ['support'] });
  assert.equal(added.status, 201, JSON.stringify(added.body));
  assert.match(added.body.inviteLink, /reset-password/);
  const list = (await admin.get('/api/admin/assistants')).body.assistants;
  assert.equal(list[0].scopes[0], 'support');
  // نجرّب الصلاحيات بحساب مدير ثاني نحوّله لمساعد
  const helper = await createAdmin(ctx);
  await ctx.sql`UPDATE users SET admin_scopes = '{support}' WHERE email = ${helper.email}`;
  assert.equal((await helper.get('/api/admin/messages')).status, 200);
  assert.equal((await helper.get('/api/admin/stats')).status, 200, 'dashboards are open');
  for (const path of ['/api/admin/users', '/api/admin/billing/plus', '/api/admin/customer-coupons', '/api/admin/assistants', '/api/admin/backups', '/api/admin/market/pay-issues']) {
    const res = await helper.get(path);
    assert.equal(res.status, 403, path);
  }
  assert.equal((await helper.get('/api/auth/me')).body.user.adminScopes[0], 'support');
  const id = list[0].id;
  assert.equal((await admin.patch(`/api/admin/assistants/${id}`, { active: false })).status, 200);
  assert.equal((await ctx.sql`SELECT status FROM users WHERE id = ${id}`)[0].status, 'suspended');
});

test('granting or revoking a plan by hand needs the finance scope, not just companies', async () => {
  const comp = await createAdmin(ctx);
  await ctx.sql`UPDATE users SET admin_scopes = '{companies}' WHERE email = ${comp.email}`;
  const url = `/api/admin/companies/${ac.companyId}/plan`;
  const grant = { action: 'grant', planCode: 'pro_monthly', amount: 120, note: 'اختبار' };
  assert.equal((await comp.post(url, grant)).status, 403, 'companies-only assistant cannot grant');
  assert.equal((await comp.post(url, { action: 'revoke' })).status, 403, 'nor revoke');
  assert.equal((await ctx.sql`SELECT count(*)::int AS n FROM payments WHERE company_id = ${ac.companyId} AND provider = 'manual'`)[0].n, 0, 'no payment row was written');
  const fin = await createAdmin(ctx);
  await ctx.sql`UPDATE users SET admin_scopes = '{companies,finance}' WHERE email = ${fin.email}`;
  assert.equal((await fin.post(url, grant)).status, 200, 'finance can');
});

test('market scope guard ignores path case, and /stats hides integrations from assistants', async () => {
  const fin = await createAdmin(ctx);
  await ctx.sql`UPDATE users SET admin_scopes = '{finance}' WHERE email = ${fin.email}`;
  // إعلانات السوق = صلاحية المراجعة، فمساعد المالية وحده يُرفض حتى لو غيّر حالة الحروف
  assert.equal((await fin.get('/api/admin/market/listings')).status, 403, 'control');
  assert.equal((await fin.get('/api/admin/market/Listings')).status, 403, 'case variant');
  assert.equal((await fin.get('/api/admin/market/LISTINGS')).status, 403, 'upper case variant');
  assert.equal((await fin.get('/api/admin/market/pay-issues')).status, 200, 'finance still works');
  const s = await fin.get('/api/admin/stats');
  assert.equal(s.status, 200);
  assert.equal(s.body.integrations, undefined, 'assistants do not get integrations (WhatsApp QR)');
  assert.ok(s.body.totals, 'dashboard numbers stay');
  assert.ok((await admin.get('/api/admin/stats')).body.integrations, 'owner keeps integrations');
  // «يحتاج تدخلك» وأرقام اليوم: أعداد للكل، والمبلغ لصاحب المالية، وحالة النسخ الاحتياطي للمالك
  assert.equal(typeof s.body.queue.chatFlags, 'number');
  assert.equal(typeof s.body.today.revenue, 'number', 'finance sees today income');
  assert.equal(s.body.backup, undefined, 'backup status is owner-only');
  const sup = await createAdmin(ctx);
  await ctx.sql`UPDATE users SET admin_scopes = '{support}' WHERE email = ${sup.email}`;
  const ss = (await sup.get('/api/admin/stats')).body;
  assert.equal(typeof ss.today.requests, 'number');
  assert.equal(ss.today.revenue, undefined, 'support does not see money');
});
