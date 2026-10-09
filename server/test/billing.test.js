// الاشتراكات والمدفوعات وحدود الباقات.
// بوابة ميسّر تُحاكى هنا بخادم HTTP محلي (للاختبار فقط) يطبق نفس شكل واجهة ميسّر الحقيقية:
// POST /v1/invoices و GET /v1/invoices/:id مع مصادقة Basic بالمفتاح السري.
import http from 'node:http';
import crypto from 'node:crypto';
import { once } from 'node:events';
import { test, before, after } from 'node:test';
import { setup, assert, createAdmin, verifiedCompany, registerVerified, makeImage, uniqueCr } from './helpers.js';

const SECRET = 'sk_test_' + 'a'.repeat(24);
const WEBHOOK_SECRET = 'whsec_test_' + 'b'.repeat(20);
const invoices = new Map();
let gateway;

function startGateway() {
  gateway = http.createServer(async (req, res) => {
    const auth = req.headers.authorization || '';
    if (auth !== `Basic ${Buffer.from(`${SECRET}:`).toString('base64')}`) {
      res.writeHead(401, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ type: 'authentication_error' }));
    }
    let body = '';
    for await (const chunk of req) body += chunk;
    res.setHeader('content-type', 'application/json');
    if (req.method === 'POST' && req.url === '/v1/invoices') {
      const data = JSON.parse(body);
      const id = crypto.randomUUID();
      const inv = { id, status: 'initiated', amount: data.amount, currency: data.currency, metadata: data.metadata, url: `https://checkout.moyasar.com/invoices/${id}`, payments: [] };
      invoices.set(id, { ...inv, request: data });
      res.writeHead(201);
      return res.end(JSON.stringify(inv));
    }
    const m = req.url.match(/^\/v1\/invoices\/([0-9a-f-]{36})$/);
    if (req.method === 'GET' && m && invoices.has(m[1])) {
      return res.end(JSON.stringify(invoices.get(m[1])));
    }
    if (req.method === 'GET' && req.url.startsWith('/v1/invoices?')) return res.end(JSON.stringify({ invoices: [] }));
    res.writeHead(404);
    res.end(JSON.stringify({ type: 'not_found' }));
  });
  gateway.listen(0, '127.0.0.1');
  return once(gateway, 'listening');
}

function payInvoice(id, overrides = {}) {
  const inv = invoices.get(id);
  Object.assign(inv, { status: 'paid', payments: [{ id: crypto.randomUUID(), status: 'paid', amount: inv.amount }] }, overrides);
}

let ctx;
let admin;
let co;
before(async () => {
  await startGateway();
  ctx = await setup({
    MOYASAR_SECRET_KEY: SECRET,
    MOYASAR_WEBHOOK_SECRET: WEBHOOK_SECRET,
    MOYASAR_API_BASE: `http://127.0.0.1:${gateway.address().port}/v1`,
  });
  admin = await createAdmin(ctx);
  co = await verifiedCompany(ctx, admin, { name: 'شركة الاشتراكات' });
});
after(async () => {
  gateway.close();
  await ctx.close();
});

async function checkout(planCode = 'pro_monthly', extra = {}) {
  const res = await co.owner.post('/api/company/billing/checkout', { planCode, ...extra });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const [p] = await ctx.sql`SELECT * FROM payments WHERE ref = ${res.body.ref}`;
  return { ...res.body, payment: p };
}

test('free plan: portfolio limit (3) is enforced by the backend, including concurrent uploads', async () => {
  const img = await makeImage();
  assert.equal((await co.owner.upload('/api/company/gallery', 'photos', [img, img])).status, 201);
  // طلبان متزامنان كل واحد بصورة — يجب ألا يتجاوز المجموع الحد
  const results = await Promise.all([co.owner.upload('/api/company/gallery', 'photos', img), co.owner.upload('/api/company/gallery', 'photos', img)]);
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
  const fourth = await co.owner.upload('/api/company/gallery', 'photos', img);
  assert.equal(fourth.status, 409);
  assert.equal(fourth.body.error.code, 'plan_limit_photos');
  assert.equal(fourth.body.error.max, 3);
  const [{ n }] = await ctx.sql`SELECT COUNT(*)::int AS n FROM portfolio_images WHERE company_id = ${co.companyId}`;
  assert.equal(n, 3);
  // روابط الموقع لا تظهر في الباقة المجانية
  await co.owner.patch('/api/company', { website: 'https://example-company.sa' });
  assert.equal((await ctx.client().get(`/api/companies/${co.slug}`)).body.company.website, null);
});

test('checkout: unverified companies cannot pay; price comes from the database, never the client', async () => {
  const draft = await registerVerified(ctx, { accountType: 'company' });
  const riyadh = (await ctx.client().get('/api/catalog')).body.cities[0];
  await draft.post('/api/company', { crNumber: uniqueCr(), name: 'مسودة', cityId: riyadh.id, phone: '0551231231' });
  const denied = await draft.post('/api/company/billing/checkout', { planCode: 'pro_monthly' });
  assert.equal(denied.status, 403);
  assert.equal(denied.body.error.code, 'company_not_verified');

  const { url, payment } = await checkout('pro_monthly', { amount: 1, price: 1 });
  assert.match(url, /^https:\/\/checkout\.moyasar\.com\//);
  assert.equal(payment.amount_halalas, 10000, '100 SAR');
  assert.equal(payment.status, 'pending');
  const sent = invoices.get(payment.provider_id).request;
  assert.equal(sent.amount, 10000);
  assert.equal(sent.currency, 'SAR');
  // إشعار الخادم يُرسل فقط لعنوان عام https (هنا localhost: التأكيد يتم بالتحقق من ميسّر عند العودة)
  assert.equal(sent.callback_url, undefined);
  assert.match(sent.success_url, /\/company\/billing\?payment=PAY-/);
  assert.equal(sent.metadata.payment_ref, payment.ref);
  assert.equal((await co.owner.post('/api/company/billing/checkout', { planCode: 'free' })).status, 422);
});

test('payment is verified server-side with the gateway; tampered amounts never activate', async () => {
  const { ref, payment } = await checkout('pro_monthly');
  const pending = await co.owner.post(`/api/company/billing/payments/${ref}/verify`);
  assert.equal(pending.body.payment.status, 'pending');
  assert.equal(pending.body.billing.plan, 'free');

  // فاتورة مدفوعة لكن بمبلغ مختلف (تلاعب) → لا تفعيل
  payInvoice(payment.provider_id, { amount: 100 });
  const tampered = await co.owner.post(`/api/company/billing/payments/${ref}/verify`);
  assert.equal(tampered.body.error, 'payment_mismatch');
  assert.equal(tampered.body.billing.plan, 'free');

  // الدفع الصحيح
  invoices.get(payment.provider_id).amount = 10000;
  const paid = await co.owner.post(`/api/company/billing/payments/${ref}/verify`);
  assert.equal(paid.body.payment.status, 'paid');
  assert.equal(paid.body.billing.plan, 'pro');
  const days = Math.round((new Date(paid.body.billing.expiresAt) - Date.now()) / 86400000);
  assert.ok(days >= 29 && days <= 30, `period ≈ 30 days (got ${days})`);

  // الحد ارتفع: يمكن رفع صورة رابعة، ورابط الموقع يظهر
  assert.equal((await co.owner.upload('/api/company/gallery', 'photos', await makeImage())).status, 201);
  assert.equal((await ctx.client().get(`/api/companies/${co.slug}`)).body.company.website, 'https://example-company.sa');
  const notes = (await co.owner.get('/api/me/notifications')).body.notifications.map((n) => n.type);
  assert.ok(notes.includes('plan_activated'));
});

test('webhook: rejects bad secret; activates once; duplicate events are ignored; renewal extends the period', async () => {
  const before = (await co.owner.get('/api/company/billing')).body.billing.expiresAt;
  const { payment } = await checkout('pro_yearly');
  assert.equal(payment.amount_halalas, 50000, '500 SAR/year');
  payInvoice(payment.provider_id);
  const event = {
    id: crypto.randomUUID(),
    type: 'payment_paid',
    secret_token: WEBHOOK_SECRET,
    live: false,
    data: { id: crypto.randomUUID(), status: 'paid', amount: 50000, invoice_id: payment.provider_id },
  };
  const anon = ctx.client();
  const bad = await anon.request('POST', '/api/payments/moyasar/webhook', { body: { ...event, secret_token: 'wrong' }, csrf: false, origin: null });
  assert.equal(bad.status, 401);
  const ok = await anon.request('POST', '/api/payments/moyasar/webhook', { body: event, csrf: false, origin: null });
  assert.equal(ok.status, 200);
  const dup = await anon.request('POST', '/api/payments/moyasar/webhook', { body: event, csrf: false, origin: null });
  assert.equal(dup.body.duplicate, true);

  const [p] = await ctx.sql`SELECT status FROM payments WHERE id = ${payment.id}`;
  assert.equal(p.status, 'paid');
  const after = (await co.owner.get('/api/company/billing')).body.billing.expiresAt;
  const extendedDays = Math.round((new Date(after) - new Date(before)) / 86400000);
  assert.equal(extendedDays, 365, 'renewal extends from the current end date');
  const [{ n }] = await ctx.sql`SELECT COUNT(*)::int AS n FROM subscriptions WHERE company_id = ${co.companyId} AND status = 'active'`;
  assert.equal(n, 1, 'still exactly one active subscription');
  const [stored] = await ctx.sql`SELECT payload FROM webhook_events WHERE event_id = ${event.id}`;
  assert.equal(stored.payload.secret_token, undefined, 'secret is never stored');
});

test('cancel at period end, then expiry job returns the company to the free plan', async () => {
  assert.equal((await co.owner.post('/api/company/billing/cancel')).status, 200);
  assert.equal((await co.owner.get('/api/company/billing')).body.billing.cancelAtPeriodEnd, true);
  await ctx.sql`UPDATE subscriptions SET current_period_end = now() - interval '1 minute', current_period_start = now() - interval '400 days' WHERE company_id = ${co.companyId} AND status = 'active'`;
  const { runBillingJobs } = await import('../src/services/billing.js');
  const result = await runBillingJobs();
  assert.equal(result.expired, 1);
  const billing = (await co.owner.get('/api/company/billing')).body.billing;
  assert.equal(billing.plan, 'free');
  // الصور الزائدة تبقى محفوظة لكن لا يُعرض للعامة إلا حد الباقة المجانية
  assert.equal(billing.usage.photos, 4);
  assert.equal((await ctx.client().get(`/api/companies/${co.slug}`)).body.gallery.length, 3);
  const [s] = await ctx.sql`SELECT status FROM subscriptions WHERE company_id = ${co.companyId} ORDER BY id DESC LIMIT 1`;
  assert.equal(s.status, 'cancelled');
});

test('when the gateway is not configured, checkout is honestly unavailable (503)', async () => {
  const { config } = await import('../src/config.js');
  const saved = config.moyasar.secretKey;
  config.moyasar.secretKey = '';
  try {
    const res = await co.owner.post('/api/company/billing/checkout', { planCode: 'pro_monthly' });
    assert.equal(res.status, 503);
    assert.equal(res.body.error.code, 'payments_not_configured');
    const billing = (await co.owner.get('/api/company/billing')).body;
    assert.equal(billing.gateway.enabled, false);
    assert.equal(billing.canPay, false);
  } finally {
    config.moyasar.secretKey = saved;
  }
});

test('admin: edit plan price (used by the next checkout), manual grant and revoke, payments list', async () => {
  const plans = (await admin.get('/api/admin/plans')).body.plans;
  const monthly = plans.find((p) => p.code === 'pro_monthly');
  const body = {
    nameAr: monthly.nameAr, nameEn: monthly.nameEn, descriptionAr: monthly.descriptionAr, descriptionEn: monthly.descriptionEn,
    price: 120, durationDays: 30, maxPhotos: null, maxServices: null, features: monthly.features, isActive: true, sortOrder: 1,
  };
  assert.equal((await admin.patch(`/api/admin/plans/${monthly.id}`, body)).status, 200);
  const { payment } = await checkout('pro_monthly');
  assert.equal(payment.amount_halalas, 12000);
  const free = plans.find((p) => p.code === 'free');
  const badFree = await admin.patch(`/api/admin/plans/${free.id}`, { ...body, price: 10, durationDays: null });
  assert.equal(badFree.status, 422);

  assert.equal((await admin.post(`/api/admin/companies/${co.companyId}/plan`, { action: 'grant', planCode: 'pro_monthly', amount: 120, note: 'تحويل بنكي' })).status, 200);
  assert.equal((await co.owner.get('/api/company/billing')).body.billing.plan, 'pro');
  assert.equal((await admin.post(`/api/admin/companies/${co.companyId}/plan`, { action: 'revoke' })).status, 200);
  assert.equal((await co.owner.get('/api/company/billing')).body.billing.plan, 'free');

  const list = await admin.get('/api/admin/payments?status=paid');
  assert.ok(list.body.payments.length >= 3);
  assert.ok(list.body.payments.every((p) => p.status === 'paid'));
  assert.equal(list.body.revenue.total, 120, 'only the manual bank transfer counts; test-mode gateway payments are excluded');
  const audit = await admin.get('/api/admin/audit?action=admin.plan');
  assert.ok(audit.body.logs.some((l) => l.action === 'admin.plan_grant'));
  assert.ok(audit.body.logs.some((l) => l.action === 'admin.plan_updated'));
});

test('company/customer cannot reach billing admin endpoints or other companies payments', async () => {
  assert.equal((await co.owner.get('/api/admin/payments')).status, 403);
  const other = await verifiedCompany(ctx, admin, { name: 'شركة ثانية' });
  const { ref } = await checkout('pro_monthly');
  assert.equal((await other.owner.post(`/api/company/billing/payments/${ref}/verify`)).status, 404);
});
