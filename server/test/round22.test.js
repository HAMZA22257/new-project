// الجولة 22: اللي طلع من محاولة كسر الموقع كعميل وشركة وفني (تواريخ مستحيلة، روابط غلط، تغيير السعر بعد الدفع،
// عرض منتهي، سعر "من"، الفواتير المعلقة، كشف الفني بعد ما يطلع، جواب ينحذف ويرجع، حد الطلبات بالتوازي).
import http from 'node:http';
import crypto from 'node:crypto';
import { once } from 'node:events';
import { test, before, after } from 'node:test';
import { setup, assert, createAdmin, verifiedCompany, registerVerified, uniqueEmail } from './helpers.js';

const SECRET = 'sk_test_' + 'z'.repeat(24);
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
    res.end(JSON.stringify({ type: 'not_found' }));
  });
  gateway.listen(0, '127.0.0.1');
  return once(gateway, 'listening');
}

let ctx;
let admin;
let co;
let catalog;
before(async () => {
  await startGateway();
  ctx = await setup({ MOYASAR_SECRET_KEY: SECRET, MOYASAR_WEBHOOK_SECRET: 'whsec_test_' + 'p'.repeat(20), MOYASAR_API_BASE: `http://127.0.0.1:${gateway.address().port}/v1` });
  admin = await createAdmin(ctx);
  co = await verifiedCompany(ctx, admin, { name: 'مؤسسة الجولة 22 للتكييف' });
  catalog = (await ctx.client().get('/api/catalog')).body;
});
after(async () => {
  await ctx.close();
  gateway.close();
});

const riyadh = () => catalog.cities.find((c) => c.slug === 'riyadh');
const form = (fields) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.append(k, String(v));
  return f;
};
const fields = (extra = {}) => ({ companyId: co.companyId, serviceId: co.service.id, details: `المكيف ما يبرد ويطلع صوت غريب ${crypto.randomUUID().replace(/[^a-f]/g, '')}`, cityId: riyadh().id, contactPhone: '0559876543', ...extra });
async function newRequest(customer, extra) {
  const res = await customer.request('POST', '/api/requests', { form: form(fields(extra)) });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.ref;
}
const accept = async (ref) => assert.equal((await co.owner.post(`/api/requests/${ref}/status`, { status: 'accepted' })).status, 200);
const quote = async (ref, body) => assert.equal((await co.owner.post(`/api/requests/${ref}/quote`, body)).status, 200);
async function markPaid(ref) {
  const { verifyRequestPayment } = await import('../src/services/requestPayments.js');
  const [p] = await ctx.sql`SELECT p.* FROM request_payments p JOIN service_requests sr ON sr.id = p.request_id WHERE sr.ref = ${ref} AND p.kind = 'charge' ORDER BY p.id DESC LIMIT 1`;
  const inv = invoices.get(p.provider_id);
  Object.assign(inv, { status: 'paid', payments: [{ id: crypto.randomUUID(), status: 'paid', amount: inv.amount, fee: 100 }] });
  return verifyRequestPayment(p);
}

test('an impossible date or a null byte is the visitor\'s mistake, not a server error', async () => {
  const customer = await registerVerified(ctx);
  const res = await customer.request('POST', '/api/requests', { form: form(fields({ preferredDate: '2026-13-45' })) });
  assert.equal(res.status, 422, JSON.stringify(res.body));
  assert.notEqual((await ctx.client().get('/api/companies/%00')).status, 500);
  const [{ n }] = await ctx.sql`SELECT COUNT(*)::int AS n FROM error_log WHERE status = 500`.catch(() => [{ n: 0 }]);
  assert.equal(n, 0);
});

test('a broken link is "not found", not "you filled the form wrong"', async () => {
  const customer = await registerVerified(ctx);
  for (const url of ['/api/requests/requests', '/api/market/listings/abc', '/api/deals/abc', '/api/track/x']) {
    assert.equal((await customer.get(url)).status, 404, url);
  }
});

test('a "from" price is a minimum, not what the customer pays: the company names the final price first', async () => {
  const pub = (await ctx.client().get(`/api/companies/${co.slug}`)).body;
  const price = pub.offerings[0].prices[0];
  assert.equal(price.priceType ?? 'from', 'from');
  const customer = await registerVerified(ctx);
  const ref = await newRequest(customer, { priceId: price.id });
  await accept(ref);
  const view = (await customer.get(`/api/requests/${ref}`)).body.request;
  assert.equal(view.package.amount, null);
  assert.match(view.package.label, /من 150 ريال/);
  assert.equal(view.payment, null, 'nothing to pay before a quote');
  await quote(ref, { amount: 400 });
  assert.equal((await customer.get(`/api/requests/${ref}`)).body.request.payment.amount, 400);
});

test('paying while a counter-offer waits: the company cannot lower the paid price afterwards', async () => {
  const customer = await registerVerified(ctx);
  const ref = await newRequest(customer);
  await accept(ref);
  await quote(ref, { amount: 300 });
  assert.equal((await customer.post(`/api/requests/${ref}/counter`, { amount: 200 })).status, 200);
  assert.equal((await customer.post(`/api/requests/${ref}/pay`, {})).status, 200);
  // وصل الدفع قبل رد الشركة: الاقتراح يسقط
  await markPaid(ref);
  const view = (await co.owner.get(`/api/requests/${ref}`)).body.request;
  assert.equal(view.canAnswerCounter, false);
  assert.equal(Number(view.quote.amount), 300);
  assert.equal((await co.owner.post(`/api/requests/${ref}/counter/accept`)).status, 409);
});

test('a counter-offer accepted on a request that got paid is refused', async () => {
  const customer = await registerVerified(ctx);
  const ref = await newRequest(customer);
  await accept(ref);
  await quote(ref, { amount: 300 });
  await customer.post(`/api/requests/${ref}/counter`, { amount: 200 });
  await ctx.sql`UPDATE service_requests SET pay_status = 'held' WHERE ref = ${ref}`;
  const res = await co.owner.post(`/api/requests/${ref}/counter/accept`);
  assert.equal(res.status, 409);
  assert.equal(res.body.error.code, 'quote_locked_paid');
});

test('coming back to pay with points or wallet makes a new invoice instead of reusing the full-price one', async () => {
  const customer = await registerVerified(ctx);
  const ref = await newRequest(customer);
  await accept(ref);
  await quote(ref, { amount: 500 });
  const [{ id: userId }] = await ctx.sql`SELECT id FROM users WHERE email = ${customer.email}`;
  await ctx.sql`INSERT INTO loyalty_ledger (user_id, points, reason) VALUES (${userId}, 200, 'manual')`.catch(async () => {
    await ctx.sql`INSERT INTO loyalty_ledger (user_id, points, reason) VALUES (${userId}, 200, 'review')`;
  });
  const first = await customer.post(`/api/requests/${ref}/pay`, {});
  assert.equal(first.status, 200, JSON.stringify(first.body));
  assert.equal((await customer.post(`/api/requests/${ref}/pay`, {})).body.reused, true, 'same choices reuse the invoice');
  const withPoints = await customer.post(`/api/requests/${ref}/pay`, { usePoints: true });
  assert.equal(withPoints.status, 200);
  assert.notEqual(withPoints.body.ref, first.body.ref);
  const [p] = await ctx.sql`SELECT amount_halalas, points_used FROM request_payments WHERE ref = ${withPoints.body.ref}`;
  assert.equal(p.points_used, 200);
  assert.equal(Number(p.amount_halalas), 49000);
});

test('going back from the payment page and retrying the same coupon works', async () => {
  const customer = await registerVerified(ctx);
  const ref = await newRequest(customer);
  await accept(ref);
  await quote(ref, { amount: 500 });
  const code = `BACK${Date.now().toString(36).toUpperCase()}`.slice(0, 12);
  await ctx.sql`INSERT INTO customer_coupons (code, percent_off) VALUES (${code}, 10)`;
  const first = await customer.post(`/api/requests/${ref}/pay`, { couponCode: code });
  assert.equal(first.status, 200, JSON.stringify(first.body));
  const again = await customer.post(`/api/requests/${ref}/pay`, { couponCode: code });
  assert.equal(again.status, 200, JSON.stringify(again.body));
  assert.equal(again.body.ref, first.body.ref);
});

test('a quote past its validity cannot be approved or paid, and a fresh quote works again', async () => {
  const customer = await registerVerified(ctx);
  const ref = await newRequest(customer);
  await accept(ref);
  await quote(ref, { amount: 300, validDays: 1 });
  await ctx.sql`UPDATE service_requests SET quoted_at = now() - interval '2 days' WHERE ref = ${ref}`;
  const view = (await customer.get(`/api/requests/${ref}`)).body.request;
  assert.equal(view.quoteExpired, true);
  assert.equal(view.canApproveQuote, false);
  assert.equal(view.payment, null);
  assert.equal((await customer.post(`/api/requests/${ref}/quote/approve`)).body.error.code, 'quote_expired');
  assert.equal((await customer.post(`/api/requests/${ref}/pay`, {})).body.error.code, 'quote_expired');
  await quote(ref, { amount: 320, validDays: 3 });
  assert.equal((await customer.post(`/api/requests/${ref}/quote/approve`)).status, 200);
  // وافق قبل ما تنتهي: ما يسقط بمرور الوقت
  await ctx.sql`UPDATE service_requests SET quoted_at = now() - interval '9 days' WHERE ref = ${ref}`;
  assert.equal((await customer.get(`/api/requests/${ref}`)).body.request.quoteExpired, false);
});

test('a gift card whose invoice expired unpaid cannot be redeemed', async () => {
  const customer = await registerVerified(ctx);
  const [{ id }] = await ctx.sql`SELECT id FROM users WHERE email = ${customer.email}`;
  const { randomRef } = await import('../src/lib/crypto.js');
  const code = `FZ${randomRef(12)}`;
  await ctx.sql`INSERT INTO gift_cards (ref, code, buyer_id, amount_halalas, recipient_name, status) VALUES (${`GF-${randomRef(10)}`}, ${code}, ${id}, 50000, 'هدية', 'expired')`;
  assert.equal((await customer.post('/api/me/wallet/redeem', { code })).status, 404);
  assert.equal((await customer.get('/api/me/wallet')).body.balance, 0);
});

test('a long chat shows the newest messages, in order', async () => {
  const customer = await registerVerified(ctx);
  const ref = await newRequest(customer);
  const [{ id, customer_id: uid }] = await ctx.sql`SELECT id, customer_id FROM service_requests WHERE ref = ${ref}`;
  await ctx.sql`
    INSERT INTO request_messages (request_id, sender_id, sender_side, body, created_at)
    SELECT ${id}, ${uid}, 'customer', 'رسالة ' || g, now() - (400 - g) * interval '1 minute' FROM generate_series(1, 310) g`;
  const list = (await customer.get(`/api/requests/${ref}/messages`)).body.messages;
  assert.equal(list.length, 300);
  assert.equal(list.at(-1).body, 'رسالة 310');
  assert.equal(list[0].body, 'رسالة 11');
});

test('a technician who leaves keeps the month\'s earnings on the statement; only open jobs go back to the owner', async () => {
  const email = uniqueEmail('tech');
  const added = await co.owner.post('/api/company/team', { name: 'فني يطلع', email, title: 'فني' });
  assert.equal(added.status, 201, JSON.stringify(added.body));
  const { userId } = added.body.team.find((m) => m.email === email);
  await co.owner.patch(`/api/company/team/${userId}/pay`, { payPercent: 10, payFixed: 20 });
  const customer = await registerVerified(ctx);
  const done = await newRequest(customer);
  const open = await newRequest(customer);
  await accept(done);
  await accept(open);
  await quote(done, { amount: 100 });
  await quote(open, { amount: 100 });
  await co.owner.post(`/api/requests/${done}/assign`, { userId });
  await co.owner.post(`/api/requests/${open}/assign`, { userId });
  await co.owner.post(`/api/requests/${done}/status`, { status: 'completed' });
  assert.equal((await co.owner.del(`/api/company/team/${userId}`)).status, 200);
  const row = (await co.owner.get('/api/company/team/statement')).body.rows.find((x) => x.userId === userId);
  assert.ok(row, 'still on the statement');
  assert.equal(row.removed, true);
  assert.equal(row.earning, 30);
  assert.equal((await co.owner.get(`/api/requests/${done}`)).body.request.assignee?.name, 'فني يطلع');
  assert.equal((await co.owner.get(`/api/requests/${open}`)).body.request.assignee, null);
});

test('a company that deletes its own answer can answer again; an answer hidden by the admin stays hidden', async () => {
  const customer = await registerVerified(ctx);
  const qid = (await customer.post('/api/questions', { title: 'كم سعر تنظيف المكيف السبليت في الرياض؟', serviceId: co.service.id })).body.question.id;
  const first = await co.owner.post(`/api/questions/${qid}/answers`, { body: 'السعر يعتمد على النوع والعدد والمكان' });
  assert.equal(first.status, 201);
  assert.equal((await co.owner.del(`/api/questions/answers/${first.body.id}`)).status, 200);
  const again = await co.owner.post(`/api/questions/${qid}/answers`, { body: 'جواب جديد أوضح: السعر يبدأ من مئة ريال' });
  assert.equal(again.status, 201);
  assert.equal((await ctx.client().get(`/api/questions/${qid}`)).body.answers.length, 1);
  assert.equal((await admin.del(`/api/questions/answers/${again.body.id}`)).status, 200);
  await co.owner.post(`/api/questions/${qid}/answers`, { body: 'أحاول أرجّع الجواب المخفي من الإدارة' });
  assert.equal((await ctx.client().get(`/api/questions/${qid}`)).body.answers.length, 0);
});

test('open jobs and bids refuse dates in the past', async () => {
  const customer = await registerVerified(ctx);
  const body = { serviceId: co.service.id, details: 'أبغى اسعار لتركيب مكيف جديد في البيت', cityId: riyadh().id, contactPhone: '0551112233' };
  assert.equal((await customer.post('/api/jobs', { ...body, preferredDate: '2020-01-01' })).status, 422);
  const job = await customer.post('/api/jobs', body);
  assert.equal(job.status, 201, JSON.stringify(job.body));
  assert.equal((await co.owner.post(`/api/jobs/${job.body.job.id}/bids`, { amount: 100, earliestDate: '2020-01-01' })).status, 422);
});

test('sending many different requests at once cannot pass the limit of 3 open with one company', async () => {
  const customer = await registerVerified(ctx);
  const res = await Promise.all(Array.from({ length: 6 }, () => customer.request('POST', '/api/requests', { form: form(fields()) })));
  assert.equal(res.filter((x) => x.status === 201).length, 3, res.map((x) => x.status).join(','));
});

test('a deposit never exceeds the price of the service', async () => {
  const dep = await verifiedCompany(ctx, admin, { name: 'مؤسسة العربون الصغير' });
  const o = (await dep.owner.get('/api/company/offerings')).body.offerings[0];
  await dep.owner.patch(`/api/company/offerings/${o.id}`, { serviceId: o.serviceId, title: o.title, prices: [{ label: 'فحص', priceType: 'fixed', min: 5, instant: true }] });
  const priceId = (await dep.owner.get('/api/company/offerings')).body.offerings[0].prices[0].id;
  await dep.owner.patch('/api/company', { instantDepositPercent: 20 });
  const days = (await ctx.client().get(`/api/companies/${dep.slug}/instant-slots`)).body.days;
  const slot = { date: days[1].date, time: days[1].slots.find((s) => s.available).time };
  const customer = await registerVerified(ctx);
  const res = await customer.post('/api/requests/instant', { companyId: dep.companyId, serviceId: dep.service.id, priceId, ...slot, cityId: riyadh().id, contactPhone: '0551112233' });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.equal((await customer.get(`/api/requests/${res.body.ref}`)).body.request.payment.amount, 5);
});

test('a market listing with zero quantity cannot go live', async () => {
  const meta = (await ctx.client().get('/api/market/meta')).body;
  const body = { categoryId: meta.categories[0].children[0].id, title: 'مواسير نحاس فائضة من مشروع', material: 'نحاس', description: 'مواسير نحاس جديدة فائضة عن مشروع تكييف ومخزنة بطريقة ممتازة', condition: 'new', unit: 'piece', quantity: 0, minOrderQty: 1, unitPrice: 50, cityId: riyadh().id, pickupAvailable: true, deliveryAvailable: false };
  const made = await co.owner.post('/api/market/seller/listings', body);
  assert.equal(made.status, 201, JSON.stringify(made.body));
  await ctx.sql`INSERT INTO market_listing_images (listing_id, storage_key, width, height) VALUES (${made.body.listing.id}, 'x.webp', 10, 10)`;
  const res = await co.owner.post(`/api/market/seller/listings/${made.body.listing.id}/submit`, {});
  assert.equal(res.status, 422, JSON.stringify(res.body));
  assert.equal(res.body.error.fields.quantity, 'required');
});
