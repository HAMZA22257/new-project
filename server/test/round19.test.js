// الجولة 19: ضمان الموعد، بطاقات الهدايا والرصيد، رابط التقويم، ملخص التقييمات، الإكرامية، مركز الدعم،
// التقرير الشهري، "جيب عملاءك"، و"شاف عرضك" + تذكير انتهاء العرض — ميسّر و Claude وهميين (للاختبار فقط).
import http from 'node:http';
import crypto from 'node:crypto';
import { once } from 'node:events';
import { test, before, after } from 'node:test';
import { setup, assert, createAdmin, verifiedCompany, registerVerified, outbox } from './helpers.js';

const SECRET = 'sk_test_' + 's'.repeat(24);
const invoices = new Map();
let gateway;
let claude;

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
function startClaude() {
  claude = http.createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const body = JSON.parse(raw || '{}');
    const props = body.output_config?.format?.schema?.properties || {};
    const out = props.summaryAr
      ? { summaryAr: 'العملاء مبسوطين من سرعة الوصول والنظافة.', summaryEn: 'Customers like the quick arrival and tidiness.', prosAr: ['سريعين', 'نظيفين'], prosEn: ['Fast', 'Tidy'], consAr: ['السعر شوي مرتفع'], consEn: ['A bit pricey'] }
      : { reply: 'تمام', serviceSlug: '', citySlug: '' };
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ id: 'msg_1', type: 'message', role: 'assistant', model: body.model, content: [{ type: 'text', text: JSON.stringify(out) }], stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 5, output_tokens: 5 } }));
  });
  claude.listen(0, '127.0.0.1');
  return once(claude, 'listening');
}
const payInvoice = (id) => Object.assign(invoices.get(id), { status: 'paid', payments: [{ id: crypto.randomUUID(), status: 'paid', amount: invoices.get(id).amount, fee: 200, refunded: 0 }] });
const invoiceOf = (url) => invoices.get(url.split('/').pop());

let ctx;
let admin;
let ac;
let catalog;
before(async () => {
  await Promise.all([startGateway(), startClaude()]);
  ctx = await setup({
    MOYASAR_SECRET_KEY: SECRET,
    MOYASAR_WEBHOOK_SECRET: 'whsec_test_' + 'w'.repeat(20),
    MOYASAR_API_BASE: `http://127.0.0.1:${gateway.address().port}/v1`,
    AI_TEST_KEY: 'test-key',
    AI_TEST_BASE_URL: `http://127.0.0.1:${claude.address().port}`,
  });
  admin = await createAdmin(ctx);
  ac = await verifiedCompany(ctx, admin, { name: 'مؤسسة الجولة 19 للتكييف' });
  catalog = (await ctx.client().get('/api/catalog')).body;
});
after(async () => {
  await ctx.close();
  gateway.close();
  claude.close();
});

const riyadh = () => catalog.cities.find((c) => c.slug === 'riyadh');
const day = (offset = 0) => new Date(Date.now() + 3 * 3600_000 + offset * 86_400_000).toISOString().slice(0, 10);
const form = (fields) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.append(k, typeof v === 'string' ? v : JSON.stringify(v));
  return f;
};
async function newRequest(customer, co = ac) {
  const res = await customer.request('POST', '/api/requests', { form: form({ companyId: co.companyId, serviceId: co.service.id, details: 'المكيف ما يبرد ويطلع صوت غريب من الوحدة الخارجية', cityId: riyadh().id, contactPhone: '0559876543' }) });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.ref;
}
const notes = (userId, type) => ctx.sql`SELECT * FROM notifications WHERE user_id = ${userId} AND type = ${type} ORDER BY id`;
const userId = async (client) => (await client.get('/api/auth/me')).body.user.id;

test('appointment guarantee: a missed slot gives the customer 100 points once; "on the way" protects the company', async () => {
  const customer = await registerVerified(ctx);
  const missed = await newRequest(customer);
  const onWay = await newRequest(customer);
  await ctx.sql`UPDATE service_requests SET status = 'accepted', appointment_date = ${day(-1)}::date, appointment_time = 'morning' WHERE ref IN ${ctx.sql([missed, onWay])}`;
  await ctx.sql`UPDATE service_requests SET on_the_way_at = now() - interval '1 day' WHERE ref = ${onWay}`;
  const { runMissedAppointments } = await import('../src/services/guarantee.js');
  await runMissedAppointments();
  await runMissedAppointments();
  const pts = await ctx.sql`SELECT points FROM loyalty_ledger WHERE reason = 'missed_appointment' AND user_id = ${await userId(customer)}`;
  assert.equal(pts.length, 1);
  assert.equal(pts[0].points, 100);
  assert.equal((await customer.get(`/api/requests/${missed}`)).body.request.missed, true);
  assert.equal((await customer.get(`/api/requests/${onWay}`)).body.request.missed, false);
  assert.equal((await notes(await userId(ac.owner), 'appointment_missed_company')).length, 1);
});

test('gift cards: buy, the code reaches the recipient, redeem once, and spend the balance on a payment', async () => {
  const buyer = await registerVerified(ctx);
  const checkout = await buyer.post('/api/me/gifts/checkout', { amount: 100, recipientName: 'أمي', recipientEmail: 'mom.gift@example.com', message: 'عشان مكيفات البيت' });
  assert.equal(checkout.status, 200, JSON.stringify(checkout.body));
  assert.equal(invoiceOf(checkout.body.url).amount, 10000);
  payInvoice(checkout.body.url.split('/').pop());
  await buyer.post('/api/me/gifts/sync');
  const gift = (await buyer.get('/api/me/wallet')).body.gifts[0];
  assert.equal(gift.status, 'paid');
  assert.match(gift.code, /^FZ/);
  assert.ok((await outbox()).some((m) => m.to === 'mom.gift@example.com' && m.text.includes(gift.code)));
  const mom = await registerVerified(ctx);
  assert.equal((await mom.post('/api/me/wallet/redeem', { code: 'FZ000000000000' })).body.error.code, 'gift_not_found');
  const redeemed = await mom.post('/api/me/wallet/redeem', { code: gift.code.toLowerCase() });
  assert.equal(redeemed.body.balance, 100);
  assert.equal((await buyer.post('/api/me/wallet/redeem', { code: gift.code })).body.error.code, 'gift_used');
  // تدفع طلب 80 ريال: الرصيد يغطي 79 والباقي ريال بالبطاقة
  const ref = await newRequest(mom);
  await ac.owner.post(`/api/requests/${ref}/status`, { status: 'accepted' });
  await ac.owner.post(`/api/requests/${ref}/quote`, { amount: 80 });
  const pay = await mom.post(`/api/requests/${ref}/pay`, { useWallet: true });
  assert.equal(pay.status, 200, JSON.stringify(pay.body));
  assert.equal(invoiceOf(pay.body.url).amount, 100);
  assert.equal((await mom.get('/api/me/wallet')).body.balance, 21);
  // الفاتورة ما اندفعت وانتهت ← الرصيد يرجع
  await ctx.sql`UPDATE request_payments SET created_at = now() - interval '5 days' WHERE request_id = (SELECT id FROM service_requests WHERE ref = ${ref})`;
  const { runRequestPaymentJobs } = await import('../src/services/requestPayments.js');
  await runRequestPaymentJobs();
  assert.equal((await mom.get('/api/me/wallet')).body.balance, 100);
});

test('calendar link: the owner and the technician get a private feed; customers do not', async () => {
  const customer = await registerVerified(ctx);
  const ref = await newRequest(customer);
  await ctx.sql`UPDATE service_requests SET status = 'accepted', appointment_date = ${day(2)}::date, appointment_time = 'evening' WHERE ref = ${ref}`;
  const { url } = (await ac.owner.get('/api/me/calendar-feed')).body;
  const ics = await ctx.client().get(new URL(url).pathname);
  assert.equal(ics.status, 200);
  const text = ics.buffer.toString();
  assert.ok(text.includes('BEGIN:VCALENDAR') && text.includes(`UID:${ref}@fazaa`), text.slice(0, 300));
  assert.ok(!text.includes('0559876543'), 'no phone in the calendar');
  assert.equal((await customer.get('/api/me/calendar-feed')).status, 403);
  assert.equal((await ctx.client().get(`/api/calendar/${'a'.repeat(40)}.ics`)).status, 404);
  const reset = (await ac.owner.post('/api/me/calendar-feed/reset')).body.url;
  assert.notEqual(reset, url);
  assert.equal((await ctx.client().get(new URL(url).pathname)).status, 404, 'the old link stops working');
});

test('AI review summary shows on the company page once there are enough written reviews', async () => {
  const co = await verifiedCompany(ctx, admin, { name: 'شركة التقييمات الكثيرة' });
  for (let i = 0; i < 5; i++) {
    const customer = await registerVerified(ctx);
    const ref = await newRequest(customer, co);
    await ctx.sql`UPDATE service_requests SET status = 'completed', completed_at = now() WHERE ref = ${ref}`;
    const r = await customer.post(`/api/requests/${ref}/review`, { quality: 5, punctuality: 5, conduct: 5, value: 4, comment: `خدمة ممتازة ووصلوا بسرعة والشغل نظيف رقم ${i + 1}` });
    assert.equal(r.status, 201, JSON.stringify(r.body));
  }
  const { runReviewSummaries } = await import('../src/services/reviewSummary.js');
  assert.equal((await runReviewSummaries()).reviewSummaries >= 1, true);
  const page = (await ctx.client().get(`/api/companies/${co.slug}`)).body;
  assert.match(page.reviewsSummary.ar.text, /مبسوطين/);
  assert.deepEqual(page.reviewsSummary.ar.pros, ['سريعين', 'نظيفين']);
});

test('tip for the technician: added at payment, no commission, shows in the technician’s earnings', async () => {
  const customer = await registerVerified(ctx);
  const tech = await registerVerified(ctx, { name: 'فني الإكرامية' });
  const techId = await userId(tech);
  await ctx.sql`UPDATE users SET role = 'staff' WHERE id = ${techId}`;
  await ctx.sql`INSERT INTO company_members (company_id, user_id) VALUES (${ac.companyId}, ${techId})`;
  const ref = await newRequest(customer);
  await ac.owner.post(`/api/requests/${ref}/status`, { status: 'accepted' });
  await ac.owner.post(`/api/requests/${ref}/quote`, { amount: 300 });
  await ctx.sql`UPDATE service_requests SET assigned_to = ${techId} WHERE ref = ${ref}`;
  const pay = await customer.post(`/api/requests/${ref}/pay`, { tip: 20 });
  assert.equal(pay.status, 200, JSON.stringify(pay.body));
  assert.equal(invoiceOf(pay.body.url).amount, 32000);
  payInvoice(pay.body.url.split('/').pop());
  await customer.post(`/api/requests/${ref}/pay/sync`);
  assert.equal((await notes(techId, 'request_tip')).length, 1);
  assert.equal((await ac.owner.get(`/api/requests/${ref}`)).body.request.payment.tip, 20);
  await ctx.sql`UPDATE service_requests SET status = 'completed', completed_at = now() WHERE ref = ${ref}`;
  assert.equal((await customer.post(`/api/requests/${ref}/release`)).status, 200);
  const [p] = await ctx.sql`SELECT * FROM request_payouts WHERE request_id = (SELECT id FROM service_requests WHERE ref = ${ref})`;
  assert.equal(p.tip_halalas, 2000);
  assert.equal(p.amount_halalas, 30000 - 200 - p.commission_halalas + 2000);
  assert.equal((await tech.get('/api/staff/earnings')).body.jobs[0].tip, 20);
});

test('support center: the admin replies in the site and by email; the customer replies back', async () => {
  const customer = await registerVerified(ctx);
  const t = await customer.post('/api/me/support', { category: 'payment', subject: 'ما وصلني الاسترداد', message: 'انلغى طلبي من يومين وما رجع المبلغ للحين' });
  assert.equal(t.status, 201, JSON.stringify(t.body));
  const list = (await admin.get('/api/admin/messages?status=new')).body.messages;
  assert.ok(list.some((m) => m.id === t.body.id && m.category === 'payment' && m.hasAccount));
  assert.equal((await admin.post(`/api/admin/messages/${t.body.id}/reply`, { body: 'راجعناها — المبلغ بيوصلك خلال 3 أيام عمل.' })).status, 201);
  assert.equal((await notes(await userId(customer), 'support_reply')).length, 1);
  const me = await customer.get('/api/auth/me');
  assert.ok((await outbox()).some((m) => m.to === me.body.user.email && m.text.includes('3 أيام')));
  const thread = (await customer.get(`/api/me/support/${t.body.id}`)).body;
  assert.equal(thread.ticket.status, 'answered');
  assert.equal(thread.replies.length, 1);
  assert.equal((await customer.post(`/api/me/support/${t.body.id}/reply`, { body: 'شكرًا' })).status, 201);
  assert.equal((await ctx.sql`SELECT status FROM contact_messages WHERE id = ${t.body.id}`)[0].status, 'new');
  assert.equal((await (await registerVerified(ctx)).get(`/api/me/support/${t.body.id}`)).status, 404);
});

test('monthly report: one email a month with last month’s numbers; can be turned off', async () => {
  const customer = await registerVerified(ctx);
  const ref = await newRequest(customer);
  await ctx.sql`UPDATE service_requests SET status = 'completed', quote_amount = 250, quoted_at = now(), completed_at = date_trunc('month', now() AT TIME ZONE 'Asia/Riyadh') - interval '3 days' WHERE ref = ${ref}`;
  const email = (await customer.get('/api/auth/me')).body.user.email;
  const { runCustomerMonthlyReports } = await import('../src/services/customerReport.js');
  await runCustomerMonthlyReports();
  await runCustomerMonthlyReports();
  const mails = (await outbox()).filter((m) => m.to === email && m.subject.includes('شهرك في فزعة'));
  assert.equal(mails.length, 1);
  assert.ok(mails[0].text.includes('1 خدمة'));
  assert.equal((await customer.put('/api/me/monthly-report', { enabled: false })).body.enabled, false);
});

test('"bring your customers": a new customer from the company link follows it and gets 50 points (once)', async () => {
  const fresh = await registerVerified(ctx);
  const res = await fresh.post('/api/me/company-invite', { slug: ac.slug });
  assert.equal(res.body.joined, true);
  assert.equal((await fresh.post('/api/me/company-invite', { slug: ac.slug })).body.joined, false);
  const id = await userId(fresh);
  assert.equal((await ctx.sql`SELECT COUNT(*)::int AS n FROM favorites WHERE user_id = ${id} AND company_id = ${ac.companyId}`)[0].n, 1);
  assert.equal((await ctx.sql`SELECT points FROM loyalty_ledger WHERE user_id = ${id} AND reason = 'company_invite'`)[0].points, 50);
  assert.equal((await ac.owner.get('/api/company/growth')).body.invitedCustomers, 1);
  const old = await registerVerified(ctx);
  await ctx.sql`UPDATE users SET created_at = now() - interval '10 days' WHERE id = ${await userId(old)}`;
  assert.equal((await old.post('/api/me/company-invite', { slug: ac.slug })).body.joined, false, 'only new accounts');
});

test('quote seen receipts and a reminder the day before a quote expires', async () => {
  const customer = await registerVerified(ctx);
  const ref = await newRequest(customer);
  await ac.owner.post(`/api/requests/${ref}/quote`, { items: [{ label: 'تنظيف', qty: 1, price: 200 }], vat: 'none', validDays: 2 });
  assert.equal((await ac.owner.get(`/api/requests/${ref}`)).body.request.quoteSeenAt, null);
  await customer.get(`/api/requests/${ref}`);
  assert.ok((await ac.owner.get(`/api/requests/${ref}`)).body.request.quoteSeenAt);
  await ctx.sql`UPDATE service_requests SET quoted_at = now() - interval '36 hours' WHERE ref = ${ref}`;
  const { runQuoteExpiryReminders } = await import('../src/services/reminders.js');
  await runQuoteExpiryReminders();
  await runQuoteExpiryReminders();
  assert.equal((await notes(await userId(customer), 'quote_expiring')).length, 1);
});
