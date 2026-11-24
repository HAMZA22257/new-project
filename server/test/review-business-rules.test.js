// مراجعة قواعد المال والسمعة (2026-11-24): كل اختبار هنا يقفل قاعدة، والفاشل يثبت ثغرة حقيقية.
import { test, before, after } from 'node:test';
import { setup, assert, createAdmin, verifiedCompany, registerVerified, makeImage, makePdf } from './helpers.js';

let ctx;
let admin;
let catalog;
before(async () => {
  ctx = await setup();
  admin = await createAdmin(ctx);
  catalog = (await ctx.client().get('/api/catalog')).body;
});
after(() => ctx.close());

async function newRequest(customer, co) {
  const f = new FormData();
  const fields = { companyId: co.companyId, serviceId: co.service.id, details: 'المكيف ما يبرد ويطلع صوت غريب من الوحدة الخارجية', cityId: catalog.cities.find((c) => c.slug === 'riyadh').id, contactPhone: '0559876543' };
  for (const [k, v] of Object.entries(fields)) f.append(k, String(v));
  const res = await customer.request('POST', '/api/requests', { form: f });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.ref;
}

// نفس التحديث اللي يسويه مسار الإدارة POST /api/admin/cr-disputes/:id {action:'transfer'} على الشركة اللي سجّلت سجل غيرها
const crTransferredAway = (companyId) =>
  ctx.sql`UPDATE companies SET cr_number = NULL, cr_legal_name = NULL, cr_verified_at = NULL, status = 'rejected', status_reason = 'cr_disputed' WHERE id = ${companyId}`;

test('a company whose CR was transferred to its real owner (status rejected) can no longer quote or move open requests', async () => {
  const co = await verifiedCompany(ctx, admin, { name: 'مؤسسة السجل المنسحب' });
  const customer = await registerVerified(ctx);
  const ref = await newRequest(customer, co);
  assert.equal((await co.owner.post(`/api/requests/${ref}/status`, { status: 'accepted' })).status, 200);
  await crTransferredAway(co.companyId);
  const quote = await co.owner.post(`/api/requests/${ref}/quote`, { amount: 900 });
  assert.notEqual(quote.status, 200, 'rejected company raised the price on an open request');
  const done = await co.owner.post(`/api/requests/${ref}/status`, { status: 'completed' });
  assert.notEqual(done.status, 200, 'rejected company marked the job completed');
});

test('held money for a company that lost its CR is not queued for automatic payout', async () => {
  const co = await verifiedCompany(ctx, admin, { name: 'مؤسسة المستحقات المحجوزة' });
  const customer = await registerVerified(ctx);
  const ref = await newRequest(customer, co);
  assert.equal((await co.owner.post(`/api/requests/${ref}/status`, { status: 'accepted' })).status, 200);
  assert.equal((await co.owner.post(`/api/requests/${ref}/quote`, { amount: 400 })).status, 200);
  assert.equal((await co.owner.post(`/api/requests/${ref}/status`, { status: 'completed' })).status, 200);
  const [r] = await ctx.sql`UPDATE service_requests SET pay_status = 'held', paid_halalas = 40000 WHERE ref = ${ref} RETURNING id, customer_id`;
  await ctx.sql`
    INSERT INTO request_payments (ref, request_id, user_id, kind, amount_halalas, gross_halalas, status, applied, paid_at)
    VALUES ('RP-REVEW2345A', ${r.id}, ${r.customer_id}, 'charge', 40000, 40000, 'paid', true, now())`;
  await ctx.sql`
    INSERT INTO market_payout_accounts (company_id, beneficiary_name, iban_enc, iban_last4, status)
    VALUES (${co.companyId}, 'مؤسسة المستحقات', 'x', '1234', 'verified')`;
  await crTransferredAway(co.companyId);
  const { releaseRequestPayment } = await import('../src/services/requestPayments.js');
  await releaseRequestPayment(r.id);
  const [p] = await ctx.sql`SELECT status, hold_reason FROM request_payouts WHERE request_id = ${r.id}`;
  assert.ok(p, 'payout row created');
  assert.equal(p.status, 'on_hold', `payout went out as ${p.status} to a company whose CR was taken away`);
});

test('a deleted company re-registered with the same CR does not get a second free Pro trial', async () => {
  const growth = await admin.put('/api/admin/billing/growth', { trialDays: 14, referralDays: 0, referralMaxPerYear: 0 });
  assert.equal(growth.status, 200, JSON.stringify(growth.body));
  const first = await verifiedCompany(ctx, admin, { name: 'مؤسسة التجربة الأولى' });
  const [{ cr_number: cr, trial_used_at: used }] = await ctx.sql`SELECT cr_number, trial_used_at FROM companies WHERE id = ${first.companyId}`;
  assert.ok(used, 'first registration got the trial');
  const del = await first.owner.del('/api/me', { password: 'Strong#Pass2026' });
  assert.equal(del.status, 204, JSON.stringify(del.body));

  // نفس الشخص يسجّل من جديد بنفس السجل التجاري
  const owner = await registerVerified(ctx, { accountType: 'company', name: 'مالك شركة' });
  const city = catalog.cities.find((c) => c.slug === 'riyadh');
  const created = await owner.post('/api/company', { crNumber: cr, name: 'مؤسسة التجربة الثانية', cityId: city.id, phone: '0551234567' });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const companyId = created.body.company.id;
  await owner.patch('/api/company', { description: 'نقدم خدمات صيانة وتركيب وتنظيف المكيفات بجميع أنواعها بخبرة طويلة وضمان على العمل.', foundedYear: 2012 });
  assert.equal((await owner.upload('/api/company/logo', 'logo', await makeImage())).status, 200);
  assert.equal((await owner.upload('/api/company/documents', 'file', makePdf())).status, 201);
  const service = catalog.categories.flatMap((c) => c.services).find((s) => s.slug === 'ac');
  assert.equal((await owner.post('/api/company/offerings', { serviceId: service.id, title: 'تنظيف مكيف سبليت', prices: [{ priceType: 'from', min: 150 }] })).status, 201);
  assert.equal((await owner.post('/api/company/submit')).status, 200);
  const docs = (await admin.get(`/api/admin/companies/${companyId}`)).body.documents;
  await admin.post(`/api/admin/companies/${companyId}/documents/${docs[0].id}`, { action: 'accept' });
  assert.equal((await admin.post(`/api/admin/companies/${companyId}/status`, { action: 'approve' })).status, 200);

  const [{ n }] = await ctx.sql`SELECT COUNT(*)::int AS n FROM subscriptions WHERE company_id = ${companyId}`;
  assert.equal(n, 0, 'same CR got a second free trial after delete + re-register');
});
