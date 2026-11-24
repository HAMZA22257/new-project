// الجولة 15: رابط متابعة للأهل، تقييم الفني، البصمات، موقع الفني المباشر، الإيميلات بالإنجليزي، أسعار الأحياء،
// الطلبات المتكررة وباقات الصيانة، الفاتورة الضريبية (QR)، الدفع عن طريق فزعة + النقاط والدعوات،
// "مطلوب" في الماركت، حسابات المنشآت، والأردو. بوابة ميسّر تُحاكى بخادم محلي (للاختبار فقط).
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { once } from 'node:events';
import { test, before, after } from 'node:test';
import { setup, assert, createAdmin, verifiedCompany, registerVerified } from './helpers.js';

const SECRET = 'sk_test_' + 'r'.repeat(24);
const invoices = new Map();
const payments = new Map();
const refundCalls = [];
let gateway;

function startGateway() {
  gateway = http.createServer(async (req, res) => {
    if (req.headers.authorization !== `Basic ${Buffer.from(`${SECRET}:`).toString('base64')}`) {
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
      invoices.set(id, inv);
      res.writeHead(201);
      return res.end(JSON.stringify(inv));
    }
    let m = req.url.match(/^\/v1\/invoices\/([0-9a-f-]{36})$/);
    if (req.method === 'GET' && m && invoices.has(m[1])) return res.end(JSON.stringify(invoices.get(m[1])));
    m = req.url.match(/^\/v1\/payments\/([0-9a-f-]{36})\/refund$/);
    if (req.method === 'POST' && m && payments.has(m[1])) {
      const p = payments.get(m[1]);
      const { amount } = JSON.parse(body || '{}');
      p.refunded += amount;
      refundCalls.push({ id: p.id, amount });
      return res.end(JSON.stringify(p));
    }
    res.writeHead(404);
    res.end(JSON.stringify({ type: 'not_found' }));
  });
  gateway.listen(0, '127.0.0.1');
  return once(gateway, 'listening');
}
function payInvoice(id) {
  const inv = invoices.get(id);
  const pay = { id: crypto.randomUUID(), status: 'paid', amount: inv.amount, fee: 300, refunded: 0 };
  payments.set(pay.id, pay);
  Object.assign(inv, { status: 'paid', payments: [pay] });
  return pay;
}

let ctx;
let admin;
let ac;
let catalog;

before(async () => {
  await startGateway();
  ctx = await setup({ MOYASAR_SECRET_KEY: SECRET, MOYASAR_WEBHOOK_SECRET: 'whsec_test_' + 'q'.repeat(20), MOYASAR_API_BASE: `http://127.0.0.1:${gateway.address().port}/v1` });
  admin = await createAdmin(ctx);
  ac = await verifiedCompany(ctx, admin, { name: 'مؤسسة الجولة 15 للتكييف' });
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
const base = (co = ac, extra = {}) => ({ companyId: co.companyId, serviceId: co.service.id, details: 'المكيف ما يبرد ويطلع صوت غريب من الوحدة الخارجية', cityId: riyadh().id, contactPhone: '0559876543', address: 'حي النرجس، شارع 12', ...extra });
async function newRequest(customer, co = ac, extra = {}) {
  const res = await customer.request('POST', '/api/requests', { form: form(base(co, extra)) });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.ref;
}
const accept = async (co, ref) => assert.equal((await co.owner.post(`/api/requests/${ref}/status`, { status: 'accepted' })).status, 200);
const complete = (ref) => ctx.sql`UPDATE service_requests SET status = 'completed', completed_at = now() WHERE ref = ${ref}`;

test('tracking link: the customer shares a no-login status page — no address, phone or name', async () => {
  const customer = await registerVerified(ctx, { name: 'عميل رابط المتابعة' });
  const ref = await newRequest(customer);
  assert.equal((await ac.owner.post(`/api/requests/${ref}/share`)).status, 403, 'only the customer shares');
  const shared = await customer.post(`/api/requests/${ref}/share`);
  assert.equal(shared.status, 200);
  assert.equal((await customer.post(`/api/requests/${ref}/share`)).body.shareUrl, shared.body.shareUrl, 'same link when shared again');
  const token = shared.body.shareUrl.split('/track/')[1];
  const pub = await ctx.client().get(`/api/track/${token}`);
  assert.equal(pub.status, 200);
  assert.equal(pub.body.track.status, 'new');
  assert.equal(pub.headers.get('x-robots-tag'), 'noindex');
  const raw = JSON.stringify(pub.body);
  for (const secret of ['0559876543', 'عميل رابط المتابعة', 'النرجس']) assert.ok(!raw.includes(secret), `leaks ${secret}`);
  assert.equal((await customer.get(`/api/requests/${ref}`)).body.request.shareUrl, shared.body.shareUrl);
  assert.equal((await customer.del(`/api/requests/${ref}/share`)).status, 200);
  assert.equal((await ctx.client().get(`/api/track/${token}`)).status, 404, 'stopped link no longer opens');
});

test('technician rating: the customer sees the assigned technician with their own stats', async () => {
  const customer = await registerVerified(ctx);
  const ref = await newRequest(customer);
  const [{ owner_id: tech }] = await ctx.sql`SELECT owner_id FROM companies WHERE id = ${ac.companyId}`;
  await ctx.sql`UPDATE service_requests SET assigned_to = ${tech}, status = 'completed', completed_at = now() WHERE ref = ${ref}`;
  const t = (await customer.get(`/api/requests/${ref}`)).body.request.technician;
  assert.ok(t.completedJobs >= 1);
  assert.equal(t.ratingCount, 0);
  assert.equal(t.rating, null);
});

test('voice notes: a real recording is saved privately; fake audio is rejected', async () => {
  const customer = await registerVerified(ctx);
  const ref = await newRequest(customer);
  const webm = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), crypto.randomBytes(2000)]);
  const sent = await customer.upload(`/api/requests/${ref}/messages`, 'voice', { buffer: webm, type: 'audio/webm', name: 'voice.webm' }, { voiceSeconds: 7 });
  assert.equal(sent.status, 201, JSON.stringify(sent.body));
  assert.equal(sent.body.message.voice.seconds, 7);
  const file = await ac.owner.get(sent.body.message.voice.url);
  assert.equal(file.status, 200);
  assert.equal(file.headers.get('content-type'), 'audio/webm');
  assert.match(file.headers.get('content-security-policy'), /sandbox/);
  const stranger = await registerVerified(ctx);
  assert.equal((await stranger.get(sent.body.message.voice.url)).status, 404, 'private to the two sides');
  const fake = await customer.upload(`/api/requests/${ref}/messages`, 'voice', { buffer: Buffer.from('<script>alert(1)</script>'.repeat(10)), type: 'audio/webm', name: 'x.webm' });
  assert.equal(fake.status, 400);
  assert.equal(fake.body.error.code, 'invalid_audio');
});

test('live location: only while "on the way", only the company sends it, only the customer sees it', async () => {
  const customer = await registerVerified(ctx);
  const ref = await newRequest(customer);
  await accept(ac, ref);
  const point = { lat: 24.77, lng: 46.68 };
  assert.equal((await ac.owner.post(`/api/requests/${ref}/live-location`, point)).status, 409, 'not on the way yet');
  assert.equal((await ac.owner.post(`/api/requests/${ref}/on-the-way`, { eta: 30 })).status, 200);
  assert.equal((await customer.post(`/api/requests/${ref}/live-location`, point)).status, 403);
  assert.equal((await ac.owner.post(`/api/requests/${ref}/live-location`, point)).status, 200);
  const r = (await customer.get(`/api/requests/${ref}`)).body.request;
  assert.equal(r.liveLocation.lat, 24.77);
  assert.equal((await ac.owner.get(`/api/requests/${ref}`)).body.request.sharingLocation, true);
  assert.equal((await ac.owner.del(`/api/requests/${ref}/live-location`)).status, 200);
  assert.equal((await customer.get(`/api/requests/${ref}`)).body.request.liveLocation, null);
});

test('English emails and push: same notifications in the user’s language; the server copy matches the site', async () => {
  const { notificationMessage } = await import('../src/services/notifications.js');
  const { emailsFor } = await import('../src/integrations/email.js');
  assert.equal(notificationMessage('request_new', { ref: 'SL-1' }, 'en'), 'New service request SL-1');
  assert.equal(notificationMessage('request_new', { ref: 'SL-1' }, 'ur'), 'New service request SL-1', 'Urdu users get English');
  assert.match(notificationMessage('request_new', { ref: 'SL-1' }, 'ar'), /طلب خدمة جديد/);
  const mail = emailsFor('en').verifyCode('Sara', '123456', 'https://x.test/v');
  assert.match(mail.subject, /confirmation code/);
  assert.match(mail.html, /dir="ltr"/);
  // نصوص الإشعارات في السيرفر نسخة من الواجهة: نفس الأنواع بالضبط
  const keys = (file) => [...fs.readFileSync(new URL(file, import.meta.url), 'utf8').matchAll(/^ {4}([a-z_]+): \[/gm)].map((m) => m[1]).sort();
  const site = keys('../../client/src/components/Dashboard.jsx').filter((k) => !['new', 'accepted', 'in_progress', 'completed', 'rejected', 'cancelled'].includes(k));
  const server = keys('../src/services/notificationTexts.js');
  assert.deepEqual(server.filter((k) => !site.includes(k)), []);
  assert.deepEqual(site.filter((k) => !server.includes(k) && /_/.test(k) && !['on_the_way', 'time_changed', 'reschedule_requested', 'reschedule_approved', 'reschedule_declined', 'quoted', 'assigned', 'paid'].includes(k)), []);
});

test('district price pages: own data when a district has 3+ real quotes, otherwise the city average', async () => {
  const city = riyadh();
  const area = city.areas[0];
  const customer = await registerVerified(ctx);
  for (const amount of [200, 240, 260]) {
    const ref = await newRequest(customer, ac, { areaId: area.id });
    await ctx.sql`UPDATE service_requests SET quote_amount = ${amount}, quoted_at = now() WHERE ref = ${ref}`;
  }
  const c = ctx.client();
  const g = await c.get(`/api/price-guide?service=${ac.service.slug}&city=${city.slug}&area=${area.slug}`);
  assert.equal(g.body.guide.scope, 'area');
  assert.equal(g.body.guide.count, 3);
  const other = city.areas.find((a) => a.id !== area.id);
  assert.notEqual((await c.get(`/api/price-guide?service=${ac.service.slug}&city=${city.slug}&area=${other.slug}`)).body.guide.scope, 'area', 'falls back for districts without data');
  const areas = await c.get(`/api/price-guide/areas?service=${ac.service.slug}&city=${city.slug}`);
  assert.deepEqual(areas.body.areas.map((a) => a.slug), [area.slug]);
  const page = await c.get(`/prices/${ac.service.slug}/${city.slug}/${area.slug}`);
  if (page.status === 200 && page.buffer) assert.ok(!page.buffer.toString().includes('noindex'), 'districts with data are indexable');
});

test('maintenance plans: subscribing books the first visit, the next ones are requested automatically', async () => {
  const plan = await ac.owner.post('/api/company/plans', { serviceId: ac.service.id, title: 'صيانة مكيفات سنوية', visits: 4, price: 800 });
  assert.equal(plan.status, 201, JSON.stringify(plan.body));
  const pub = await ctx.client().get(`/api/companies/${ac.slug}`);
  assert.equal(pub.body.plans[0].visits, 4);
  const customer = await registerVerified(ctx);
  const ref = await newRequest(customer, ac, { planId: plan.body.plan.id });
  const r1 = (await customer.get(`/api/requests/${ref}`)).body.request;
  assert.match(r1.package.label, /زيارة 1 من 4/);
  assert.equal(r1.schedule.visitsTotal, 4);
  assert.equal(r1.schedule.visitsMade, 1);
  await accept(ac, ref);
  await complete(ref);
  await ctx.sql`UPDATE request_schedules SET next_date = (now() AT TIME ZONE 'Asia/Riyadh')::date + 1 WHERE source_request_id = (SELECT id FROM service_requests WHERE ref = ${ref})`;
  const { runScheduleJobs } = await import('../src/services/schedules.js');
  assert.equal((await runScheduleJobs()).scheduleVisits, 1);
  assert.equal((await runScheduleJobs()).scheduleVisits, 0, 'waits for the company to answer the open visit');
  const [visit] = await ctx.sql`SELECT * FROM service_requests WHERE schedule_id IS NOT NULL AND customer_id = (SELECT customer_id FROM service_requests WHERE ref = ${ref})`;
  assert.match(visit.package_label, /زيارة 2 من 4/);
  assert.equal(visit.address, 'حي النرجس، شارع 12');
});

test('recurring requests: repeat a finished request, pause and resume; the schedule ends if the company stops the service', async () => {
  const customer = await registerVerified(ctx);
  const ref = await newRequest(customer);
  assert.equal((await customer.post(`/api/requests/${ref}/schedule`, { everyDays: 30 })).status, 409, 'only finished requests');
  await complete(ref);
  const s = await customer.post(`/api/requests/${ref}/schedule`, { everyDays: 30, preferredTime: 'morning' });
  assert.equal(s.status, 201);
  assert.equal((await customer.post(`/api/requests/${ref}/schedule`, { everyDays: 90 })).body.error.code, 'schedule_exists');
  assert.equal((await customer.patch(`/api/requests/schedules/${s.body.schedule.id}`, { status: 'paused' })).body.schedule.status, 'paused');
  const stranger = await registerVerified(ctx);
  assert.equal((await stranger.patch(`/api/requests/schedules/${s.body.schedule.id}`, { status: 'ended' })).status, 404);
  assert.equal((await customer.patch(`/api/requests/schedules/${s.body.schedule.id}`, { status: 'active' })).body.schedule.status, 'active');
});

test('tax invoice: VAT-registered company + VAT quote → sequential number and a ZATCA QR that decodes correctly', async () => {
  await ctx.sql`UPDATE companies SET vat_number = '310122393500003' WHERE id = ${ac.companyId}`;
  const customer = await registerVerified(ctx);
  const ref = await newRequest(customer);
  await accept(ac, ref);
  assert.equal((await ac.owner.post(`/api/requests/${ref}/quote`, { items: [{ label: 'تنظيف مكيف', qty: 2, price: 100 }], vat: 'added' })).status, 200);
  assert.equal((await customer.get(`/api/requests/${ref}/invoice`)).status, 404, 'not before completion');
  await complete(ref);
  assert.equal((await customer.get(`/api/requests/${ref}`)).body.request.invoiceAvailable, true);
  const inv = (await customer.get(`/api/requests/${ref}/invoice`)).body.invoice;
  assert.equal(inv.total, 230);
  assert.equal(inv.vatAmount, 30);
  assert.match(inv.qr, /^data:image\/png;base64,/);
  assert.equal((await ac.owner.get(`/api/requests/${ref}/invoice`)).body.invoice.number, inv.number, 'same invoice every time');
  const { zatcaTlv } = await import('../src/services/invoices.js');
  const tlv = Buffer.from(zatcaTlv({ seller: 'X', vatNumber: '310122393500003', issuedAt: inv.issuedAt, total: 230, vat: 30 }), 'base64');
  const fields = [];
  for (let i = 0; i < tlv.length; ) {
    fields.push(tlv.subarray(i + 2, i + 2 + tlv[i + 1]).toString('utf8'));
    i += 2 + tlv[i + 1];
  }
  assert.deepEqual([fields[1], fields[3], fields[4]], ['310122393500003', '230.00', '30.00']);
});

test('pay via Fazaa: held until the job is done, quote locked, released to the company; cancelled → refunded automatically', async () => {
  await ctx.sql`UPDATE companies SET vat_number = NULL WHERE id = ${ac.companyId}`;
  const customer = await registerVerified(ctx);
  const ref = await newRequest(customer);
  await accept(ac, ref);
  assert.equal((await ac.owner.post(`/api/requests/${ref}/quote`, { amount: 300 })).status, 200);
  const before = (await customer.get(`/api/requests/${ref}`)).body.request.payment;
  assert.equal(before.canPay, true);
  assert.equal(before.amount, 300);
  const pay = await customer.post(`/api/requests/${ref}/pay`, { usePoints: false });
  assert.equal(pay.status, 200, JSON.stringify(pay.body));
  const invoiceId = pay.body.url.split('/').pop();
  assert.equal(invoices.get(invoiceId).amount, 30000);
  payInvoice(invoiceId);
  await customer.post(`/api/requests/${ref}/pay/sync`);
  const held = (await customer.get(`/api/requests/${ref}`)).body.request;
  assert.equal(held.payment.status, 'held');
  assert.equal((await ac.owner.get(`/api/requests/${ref}`)).body.request.payment.status, 'held');
  assert.equal((await ac.owner.post(`/api/requests/${ref}/quote`, { amount: 900 })).body.error.code, 'quote_locked_paid');
  assert.equal((await customer.post(`/api/requests/${ref}/release`)).status, 409, 'not before the job is done');
  await complete(ref);
  assert.equal((await customer.post(`/api/requests/${ref}/release`)).status, 200);
  const [payout] = await ctx.sql`SELECT * FROM request_payouts WHERE request_id = (SELECT id FROM service_requests WHERE ref = ${ref})`;
  assert.equal(payout.commission_halalas, 2100, '7% Fazaa commission');
  assert.equal(payout.amount_halalas, 30000 - 2100 - 300, 'company gets the price minus the commission and the gateway fee');
  assert.equal(payout.status, 'on_hold', 'waits for a verified IBAN');
  // طلب ثاني مدفوع وانلغى: يرجع المبلغ تلقائيًا
  const ref2 = await newRequest(customer);
  await accept(ac, ref2);
  await ac.owner.post(`/api/requests/${ref2}/quote`, { amount: 150 });
  const pay2 = await customer.post(`/api/requests/${ref2}/pay`, {});
  payInvoice(pay2.body.url.split('/').pop());
  await customer.post(`/api/requests/${ref2}/pay/sync`);
  assert.equal((await customer.post(`/api/requests/${ref2}/status`, { status: 'cancelled', reason: 'not_needed' })).status, 200);
  const { runRequestPaymentJobs } = await import('../src/services/requestPayments.js');
  assert.equal((await runRequestPaymentJobs()).requestRefunds, 1);
  assert.equal(refundCalls.at(-1).amount, 15000);
  assert.equal((await customer.get(`/api/requests/${ref2}`)).body.request.payment.status, 'refunded');
  assert.equal((await runRequestPaymentJobs()).requestRefunds, 0, 'refunded once only');
});

test('loyalty points and customer referrals: earned automatically, once each', async () => {
  const inviter = await registerVerified(ctx, { name: 'الداعي' });
  const code = (await inviter.get('/api/me/loyalty')).body.referral.code;
  assert.match(code, /^U[23456789A-HJKMNP-Z]{7}$/);
  const friend = await registerVerified(ctx, { name: 'الصديق' });
  assert.equal((await friend.post('/api/me/referral', { code: 'NOTVALID' })).body.attached, false);
  assert.equal((await friend.post('/api/me/referral', { code })).body.attached, true);
  assert.equal((await friend.post('/api/me/referral', { code })).body.attached, false, 'only once');
  const ref = await newRequest(friend);
  await complete(ref);
  const { runLoyaltyJobs } = await import('../src/services/loyalty.js');
  // شغل مدفوع كاش برّه فزعة: لا نقاط ولا مكافأة دعوة
  await runLoyaltyJobs();
  assert.equal((await friend.get('/api/me/loyalty')).body.balance, 0, 'cash jobs earn nothing');
  await ctx.sql`UPDATE service_requests SET pay_status = 'released' WHERE ref = ${ref}`;
  const first = await runLoyaltyJobs();
  assert.ok(first.loyaltyCompleted >= 1);
  assert.equal(first.loyaltyReferrals, 1);
  await runLoyaltyJobs();
  assert.equal((await friend.get('/api/me/loyalty')).body.balance, 20 + 100);
  assert.equal((await inviter.get('/api/me/loyalty')).body.balance, 100);
  assert.equal((await inviter.get('/api/me/loyalty')).body.referral.rewarded, 1);
  // النقاط تنصرف على الدفع: 100 نقطة = 5 ريال (لين 20%)
  const { redeemable } = await import('../src/services/loyalty.js');
  assert.deepEqual(redeemable(120, 30000), { points: 100, discountHalalas: 500 });
  assert.deepEqual(redeemable(5000, 10000), { points: 400, discountHalalas: 2000 });
});

test('market "wanted": post what you need, list it publicly without personal details, close it', async () => {
  const buyer = await registerVerified(ctx, { name: 'مشتري المطلوب' });
  const meta = (await buyer.get('/api/market/meta')).body;
  const cat = meta.categories[0];
  const w = await buyer.post('/api/market/wanted', { title: 'حديد تسليح 12 ملم', categoryId: cat.id, cityId: riyadh().id, quantity: '3 طن', budget: 9000 });
  assert.equal(w.status, 201, JSON.stringify(w.body));
  const list = await ctx.client().get(`/api/market/wanted?category=${cat.id}`);
  assert.ok(list.body.items.some((x) => x.id === w.body.wanted.id && x.budget === 9000));
  assert.ok(!JSON.stringify(list.body).includes('مشتري المطلوب'), 'names are masked');
  assert.equal((await ac.owner.post(`/api/market/wanted/${w.body.wanted.id}/offers`, { listingId: 999999 })).status, 422);
  assert.equal((await buyer.post(`/api/market/wanted/${w.body.wanted.id}/close`)).status, 200);
  assert.equal((await ctx.client().get(`/api/market/wanted/${w.body.wanted.id}`)).body.wanted.status, 'closed');
});

test('organization accounts: invite colleagues by link; their requests count under the organization automatically', async () => {
  const boss = await registerVerified(ctx, { name: 'مدير المنشأة' });
  assert.equal((await boss.post('/api/orgs', { name: 'مطاعم الجولة', vatNumber: '300000000000003' })).status, 201);
  assert.equal((await boss.post('/api/orgs', { name: 'ثانية' })).body.error.code, 'already_in_org');
  const link = (await boss.post('/api/orgs/invite')).body.link;
  const token = link.split('/join/')[1];
  const staff = await registerVerified(ctx, { name: 'موظف المنشأة' });
  assert.equal((await staff.post('/api/orgs/join', { token: 'x'.repeat(30) })).body.error.code, 'invite_invalid');
  assert.equal((await staff.post('/api/orgs/join', { token })).status, 200);
  const ref = await newRequest(staff);
  const reqs = await boss.get('/api/orgs/requests');
  assert.ok(reqs.body.requests.some((x) => x.ref === ref && x.member === 'موظف المنشأة'));
  assert.equal((await staff.get('/api/orgs/requests')).status, 403, 'members do not see everyone');
  const csv = await boss.get('/api/orgs/requests.csv');
  assert.ok(csv.buffer.toString('utf8').includes(ref));
  assert.equal((await boss.get('/api/orgs/mine')).body.org.members.length, 2);
  assert.equal((await boss.post('/api/orgs/leave')).body.error.code, 'owner_cannot_leave');
  assert.equal((await staff.post('/api/orgs/leave')).status, 200);
  const later = await newRequest(staff);
  const [row] = await ctx.sql`SELECT org_id FROM service_requests WHERE ref = ${later}`;
  assert.equal(row.org_id, null, 'after leaving, new requests are personal');
});

test('Urdu: a third site language is saved on the account', async () => {
  const user = await registerVerified(ctx);
  const res = await user.patch('/api/me', { locale: 'ur' });
  assert.equal(res.status, 200);
  assert.equal(res.body.user.locale, 'ur');
  assert.equal((await user.patch('/api/me', { locale: 'fr' })).status, 422);
});
