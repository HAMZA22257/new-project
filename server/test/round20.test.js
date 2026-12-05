// الجولة 20: رمز الوصول، فريق نسائي، الطلب لشخص ثاني، فرص لشركتك، حوّل لشركة شريكة، تصدير للمحاسب، وتوقيع العميل على العرض.
import { test, before, after } from 'node:test';
import { setup, assert, createAdmin, verifiedCompany, registerVerified, makeImage } from './helpers.js';

let ctx;
let admin;
let ac;
let catalog;
before(async () => {
  ctx = await setup();
  admin = await createAdmin(ctx);
  ac = await verifiedCompany(ctx, admin, { name: 'مؤسسة الجولة 20 للتكييف' });
  catalog = (await ctx.client().get('/api/catalog')).body;
});
after(async () => {
  await ctx.close();
});

const riyadh = () => catalog.cities.find((c) => c.slug === 'riyadh');
const form = (fields) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.append(k, typeof v === 'string' ? v : JSON.stringify(v));
  return f;
};
async function newRequest(customer, co = ac, extra = {}) {
  const res = await customer.request('POST', '/api/requests', { form: form({ companyId: co.companyId, serviceId: co.service.id, details: 'المكيف ما يبرد ويطلع صوت غريب من الوحدة الخارجية', cityId: riyadh().id, contactPhone: '0559876543', ...extra }) });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.ref;
}
const notes = (userId, type) => ctx.sql`SELECT * FROM notifications WHERE user_id = ${userId} AND type = ${type} ORDER BY id`;
const userId = async (client) => (await client.get('/api/auth/me')).body.user.id;

test('arrival code: the customer has it, the technician enters it on arrival and the job starts', async () => {
  const customer = await registerVerified(ctx);
  const ref = await newRequest(customer);
  await ac.owner.post(`/api/requests/${ref}/status`, { status: 'accepted' });
  const code = (await customer.get(`/api/requests/${ref}`)).body.request.arrivalCode;
  assert.match(code, /^\d{4}$/);
  const company = (await ac.owner.get(`/api/requests/${ref}`)).body.request;
  assert.equal(company.canEnterArrival, true);
  assert.equal(company.arrivalCode, undefined, 'the company never sees the code');
  const wrong = String((Number(code) + 1) % 10000).padStart(4, '0');
  assert.equal((await ac.owner.post(`/api/requests/${ref}/arrive`, { code: wrong })).body.error.code, 'arrival_code_wrong');
  assert.equal((await customer.post(`/api/requests/${ref}/arrive`, { code })).status, 403);
  const ok = await ac.owner.post(`/api/requests/${ref}/arrive`, { code });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal(ok.body.request.status, 'in_progress');
  assert.ok(ok.body.request.arrivedAt);
  assert.equal((await notes(await userId(customer), 'request_arrived')).length, 1);
});

test('female team: a badge on the card and a search filter', async () => {
  const co = await verifiedCompany(ctx, admin, { name: 'مؤسسة الفريق النسائي' });
  assert.equal((await co.owner.patch('/api/company', { femaleTeam: true })).status, 200);
  const results = (await ctx.client().get('/api/search?service=ac&femaleTeam=1')).body.results;
  assert.ok(results.some((x) => x.id === co.companyId && x.femaleTeam));
  assert.ok(!results.some((x) => x.id === ac.companyId));
});

test('a request for someone else: the person on site appears to the company, the phone only after an in-app payment', async () => {
  const customer = await registerVerified(ctx);
  const ref = await newRequest(customer, ac, { onSiteName: 'أبوي محمد', onSitePhone: '0551112233' });
  const before = (await ac.owner.get(`/api/requests/${ref}`)).body.request.onSite;
  assert.equal(before.name, 'أبوي محمد');
  assert.equal(before.phone, null);
  await ac.owner.post(`/api/requests/${ref}/status`, { status: 'accepted' });
  assert.equal((await ac.owner.get(`/api/requests/${ref}`)).body.request.onSite.phone, null, 'accepting alone does not reveal it');
  await ctx.sql`UPDATE service_requests SET pay_status = 'held' WHERE ref = ${ref}`;
  assert.ok((await ac.owner.get(`/api/requests/${ref}`)).body.request.onSite.phone);
});

test('opportunities: demand in the city against the number of companies', async () => {
  const plumbing = catalog.categories.flatMap((c) => c.services).find((s) => s.slug === 'plumbing');
  for (let i = 0; i < 3; i++) {
    const c = await registerVerified(ctx);
    await c.post('/api/jobs', { serviceId: plumbing.id, details: 'تسريب ماي تحت المغسلة يحتاج سباك', cityId: riyadh().id, contactPhone: '0559876543' });
  }
  const items = (await ac.owner.get('/api/company/opportunities')).body.items;
  const p = items.find((x) => x.serviceId === plumbing.id);
  assert.ok(p, JSON.stringify(items));
  assert.ok(p.requests >= 3);
  assert.equal(p.mine, false);
});

test('pass a request to a partner company instead of rejecting it', async () => {
  const partner = await verifiedCompany(ctx, admin, { name: 'شركة شريكة موثّقة' });
  const customer = await registerVerified(ctx);
  const ref = await newRequest(customer);
  const partners = (await ac.owner.get(`/api/requests/${ref}/partners`)).body.partners;
  assert.ok(partners.some((c) => c.id === partner.companyId));
  assert.equal((await customer.get(`/api/requests/${ref}/partners`)).status, 403);
  const out = await ac.owner.post(`/api/requests/${ref}/refer`, { companyId: partner.companyId, note: 'عندهم فني متخصص بهالنوع' });
  assert.equal(out.status, 201, JSON.stringify(out.body));
  assert.equal((await customer.get(`/api/requests/${ref}`)).body.request.status, 'rejected');
  const copy = (await customer.get(`/api/requests/${out.body.ref}`)).body.request;
  assert.equal(copy.company.name, 'شركة شريكة موثّقة');
  assert.equal((await notes(await userId(customer), 'request_referred')).length, 1);
  assert.equal((await ac.owner.post(`/api/requests/${ref}/refer`, { companyId: partner.companyId })).status, 409);
});

test('accountant export: an Excel file of the month’s completed requests', async () => {
  const customer = await registerVerified(ctx);
  const ref = await newRequest(customer);
  await ctx.sql`UPDATE service_requests SET status = 'completed', completed_at = now(), quote_amount = 345, quoted_at = now() WHERE ref = ${ref}`;
  const month = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 7);
  assert.equal((await ac.owner.get(`/api/company/export/month?month=${month}`)).body.error.code, 'pro_required', 'the accountant file is a Pro feature');
  await ctx.sql`UPDATE companies SET plan = 'pro', plan_expires_at = now() + interval '1 day' WHERE id = ${ac.companyId}`;
  const res = await ac.owner.get(`/api/company/export/month?month=${month}`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /spreadsheetml/);
  assert.equal(res.buffer.subarray(0, 2).toString(), 'PK');
  assert.equal((await ac.owner.get('/api/company/export/month?month=2026-13')).status, 422);
  await ctx.sql`UPDATE companies SET plan = 'free', plan_expires_at = NULL WHERE id = ${ac.companyId}`;
});

test('customer signature on a big quote; void when the price changes', async () => {
  const customer = await registerVerified(ctx);
  const ref = await newRequest(customer);
  await ac.owner.post(`/api/requests/${ref}/quote`, { amount: 500 });
  assert.equal((await customer.get(`/api/requests/${ref}`)).body.request.canSignQuote, false);
  await ac.owner.post(`/api/requests/${ref}/quote`, { amount: 1500 });
  assert.equal((await customer.get(`/api/requests/${ref}`)).body.request.canSignQuote, true);
  const signed = await customer.upload(`/api/requests/${ref}/quote/sign`, 'signature', await makeImage(300, 120));
  assert.equal(signed.status, 200, JSON.stringify(signed.body));
  assert.ok(signed.body.request.quoteSigned);
  assert.equal((await ac.owner.get(`/api/requests/${ref}/quote/signature`)).status, 200);
  assert.ok((await ac.owner.get(`/api/requests/${ref}`)).body.request.quoteSigned);
  assert.equal((await notes(await userId(ac.owner), 'quote_signed')).length, 1);
  const events = (await ac.owner.get(`/api/requests/${ref}`)).body.request.events || [];
  assert.ok(events.some((e) => e.status === 'quote_signed'), 'the signature shows in the request timeline');
  await ac.owner.post(`/api/requests/${ref}/quote`, { amount: 1600 });
  assert.equal((await customer.get(`/api/requests/${ref}`)).body.request.quoteSigned, null, 'a new price voids the signature');
});

test('customer approves a small quote with one tap; the company is told', async () => {
  const customer = await registerVerified(ctx);
  const ref = await newRequest(customer);
  assert.equal((await customer.post(`/api/requests/${ref}/quote/approve`)).status, 409, 'no quote yet');
  await ac.owner.post(`/api/requests/${ref}/quote`, { amount: 400 });
  const before = (await customer.get(`/api/requests/${ref}`)).body.request;
  assert.equal(before.canApproveQuote, true);
  assert.equal(before.canSignQuote, false);
  assert.equal((await ac.owner.post(`/api/requests/${ref}/quote/approve`)).status, 403, 'only the customer approves');
  const ok = await customer.post(`/api/requests/${ref}/quote/approve`);
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal(ok.body.request.quoteSigned.url, null, 'no signature image for a one-tap approval');
  assert.equal(ok.body.request.canCounter, false, 'no counter-offer after approving');
  await customer.post(`/api/requests/${ref}/quote/approve`);
  assert.equal((await notes(await userId(ac.owner), 'quote_approved')).length, 1, 'approving twice notifies once');
  assert.ok((await ac.owner.get(`/api/requests/${ref}`)).body.request.quoteSigned);
  await ac.owner.post(`/api/requests/${ref}/quote`, { amount: 1200 });
  const big = (await customer.get(`/api/requests/${ref}`)).body.request;
  assert.equal(big.quoteSigned, null, 'a new price voids the approval');
  assert.equal(big.canApproveQuote, false, 'big quotes need a signature');
  assert.equal((await customer.post(`/api/requests/${ref}/quote/approve`)).status, 409);
});

test('a quote waiting two days reminds the customer once; an approved quote does not', async () => {
  const { runQuoteWaitingReminders } = await import('../src/services/reminders.js');
  const customer = await registerVerified(ctx);
  const waiting = await newRequest(customer);
  const approved = await newRequest(customer);
  for (const ref of [waiting, approved]) await ac.owner.post(`/api/requests/${ref}/quote`, { amount: 300 });
  await customer.post(`/api/requests/${approved}/quote/approve`);
  await ctx.sql`UPDATE service_requests SET quoted_at = now() - interval '3 days' WHERE ref IN (${waiting}, ${approved})`;
  assert.equal(await runQuoteWaitingReminders(), 1);
  assert.equal(await runQuoteWaitingReminders(), 0, 'only once');
  const sent = await notes(await userId(customer), 'quote_waiting');
  assert.equal(sent.length, 1);
  assert.equal(sent[0].data.ref, waiting);
});

test('company list: «awaiting the customer» shows quotes not yet approved; an accepted job with no visit time reminds the company once', async () => {
  const { runScheduleReminders } = await import('../src/services/reminders.js');
  const customer = await registerVerified(ctx);
  const ref = await newRequest(customer);
  await ac.owner.post(`/api/requests/${ref}/quote`, { amount: 200 });
  const waiting = (await ac.owner.get('/api/company/requests?status=awaiting')).body;
  assert.ok(waiting.requests.some((r) => r.ref === ref));
  assert.ok(waiting.counts.awaiting >= 1);
  await customer.post(`/api/requests/${ref}/quote/approve`);
  assert.ok(!(await ac.owner.get('/api/company/requests?status=awaiting')).body.requests.some((r) => r.ref === ref), 'approved quotes leave the list');

  assert.equal((await ac.owner.post(`/api/requests/${ref}/status`, { status: 'accepted' })).status, 200);
  await ctx.sql`UPDATE service_requests SET accepted_at = now() - interval '2 days', appointment_date = NULL WHERE ref = ${ref}`;
  assert.ok((await runScheduleReminders()) >= 1);
  assert.equal(await runScheduleReminders(), 0, 'only once');
  assert.ok((await notes(await userId(ac.owner), 'schedule_reminder')).some((n) => n.data.ref === ref));
});
