// الجولة 16: "عندي مشكلة" قبل تحويل الفلوس، الشركة تقيّم العميل، التفاوض على السعر، عمولة الخدمات،
// مسودة الطلب والتذكير، "فين الناس بتقف"، التقرير الأسبوعي، توثيق الهوية، عربون الحجز الفوري،
// والذكاء الاصطناعي (ترجمة الأوصاف، المساعد يفهم الصور، فحص الهوية) — بوابة ميسّر و Claude وهميين (للاختبار فقط).
import http from 'node:http';
import crypto from 'node:crypto';
import { once } from 'node:events';
import { test, before, after } from 'node:test';
import { setup, assert, createAdmin, verifiedCompany, registerVerified, makeImage, outbox } from './helpers.js';

const SECRET = 'sk_test_' + 's'.repeat(24);
const invoices = new Map();
const payments = new Map();
const refundCalls = [];
let gateway;
let claude;
let lastClaude = '';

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
    let m = req.url.match(/^\/v1\/invoices\/([0-9a-f-]{36})$/);
    if (req.method === 'GET' && m && invoices.has(m[1])) return res.end(JSON.stringify(invoices.get(m[1])));
    m = req.url.match(/^\/v1\/payments\/([0-9a-f-]{36})\/refund$/);
    if (req.method === 'POST' && m && payments.has(m[1])) {
      refundCalls.push({ id: m[1], amount: JSON.parse(body).amount });
      return res.end(JSON.stringify(payments.get(m[1])));
    }
    res.writeHead(404);
    res.end('{}');
  });
  gateway.listen(0, '127.0.0.1');
  return once(gateway, 'listening');
}
/** Claude وهمي: يرد حسب شكل JSON المطلوب (ترجمة، صورة عطل، فحص هوية) */
function startClaude() {
  claude = http.createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    // خدمة التفريغ الوهمية (البصمات) على نفس الخادم
    if (req.url === '/v1/audio/transcriptions') {
      res.setHeader('content-type', 'application/json');
      const ok = req.headers.authorization === 'Bearer stt-key' && raw.includes('whisper-large-v3-turbo');
      return res.end(JSON.stringify({ text: ok ? 'أبي فني مكيف في الرياض' : '' }));
    }
    const body = JSON.parse(raw || '{}');
    const props = body.output_config?.format?.schema?.properties || {};
    const text = JSON.stringify(body.messages);
    lastClaude = text;
    let out;
    if (props.isIdDocument) out = { isIdDocument: true, documentType: 'iqama', nameOnDocument: 'Test', nameMatches: !text.includes('Reject Me'), expired: false, expiryDate: '2030-01-01', idLast4: '4321', clearAndUnedited: true };
    else if (props.titleEn) out = { titleEn: 'EN title', titleUr: 'UR title', descriptionEn: 'EN desc', descriptionUr: 'UR desc' };
    else if (props.en) out = { en: 'We clean and repair all AC types.', ur: 'ہم ہر قسم کے اے سی صاف اور ٹھیک کرتے ہیں۔' };
    else if (props.danger) out = { reply: 'يبان إن المكيف يحتاج تنظيف فلاتر وتعبئة فريون', replyEn: 'Looks like the AC needs filter cleaning and a gas refill', serviceSlug: 'ac', danger: false };
    else out = { reply: 'تمام', serviceSlug: '', citySlug: '' };
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ id: 'msg_1', type: 'message', role: 'assistant', model: body.model, content: [{ type: 'text', text: JSON.stringify(out) }], stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 5, output_tokens: 5 } }));
  });
  claude.listen(0, '127.0.0.1');
  return once(claude, 'listening');
}
function payInvoice(id) {
  const inv = invoices.get(id);
  const pay = { id: crypto.randomUUID(), status: 'paid', amount: inv.amount, fee: 200, refunded: 0 };
  payments.set(pay.id, pay);
  Object.assign(inv, { status: 'paid', payments: [pay] });
}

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
    STT_TEST_KEY: 'stt-key',
    STT_BASE_URL: `http://127.0.0.1:${claude.address().port}/v1`,
  });
  admin = await createAdmin(ctx);
  ac = await verifiedCompany(ctx, admin, { name: 'مؤسسة الجولة 16 للتكييف' });
  catalog = (await ctx.client().get('/api/catalog')).body;
});
after(async () => {
  await ctx.close();
  gateway.close();
  claude.close();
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
async function paidRequest(customer, amount = 400) {
  const ref = await newRequest(customer);
  assert.equal((await ac.owner.post(`/api/requests/${ref}/status`, { status: 'accepted' })).status, 200);
  assert.equal((await ac.owner.post(`/api/requests/${ref}/quote`, { amount })).status, 200);
  const pay = await customer.post(`/api/requests/${ref}/pay`, {});
  assert.equal(pay.status, 200, JSON.stringify(pay.body));
  payInvoice(pay.body.url.split('/').pop());
  await customer.post(`/api/requests/${ref}/pay/sync`);
  return ref;
}
const complete = (ref) => ctx.sql`UPDATE service_requests SET status = 'completed', completed_at = now() WHERE ref = ${ref}`;
const jobs = () => import('../src/services/requestPayments.js').then((m) => m.runRequestPaymentJobs());

test('"I have a problem": the payout stops; the company fixes it, the customer disagrees, the admin refunds', async () => {
  const customer = await registerVerified(ctx);
  const ref = await paidRequest(customer);
  assert.equal((await customer.get(`/api/requests/${ref}`)).body.request.payment.canIssue, true);
  assert.equal((await ac.owner.post(`/api/requests/${ref}/pay-issue`, { reason: 'other' })).status, 403);
  assert.equal((await customer.post(`/api/requests/${ref}/pay-issue`, { reason: 'poor_quality', details: 'المكيف لسه يسرّب' })).status, 201);
  assert.equal((await customer.post(`/api/requests/${ref}/pay-issue`, { reason: 'other' })).body.error.code, 'pay_issue_exists');
  await complete(ref);
  await ctx.sql`UPDATE service_requests SET completed_at = now() - interval '5 days' WHERE ref = ${ref}`;
  await jobs();
  assert.equal((await customer.get(`/api/requests/${ref}`)).body.request.payment.status, 'held', 'no payout while a problem is open');
  assert.equal((await customer.post(`/api/requests/${ref}/pay-issue/escalate`)).status, 403, 'only after the company says fixed');
  assert.equal((await ac.owner.post(`/api/requests/${ref}/pay-issue/fixed`)).status, 200);
  assert.equal((await customer.post(`/api/requests/${ref}/pay-issue/escalate`)).status, 200);
  const issues = (await admin.get('/api/admin/market/pay-issues')).body.issues;
  const mine = issues.find((x) => x.ref === ref);
  assert.ok(mine);
  assert.equal((await admin.post(`/api/admin/market/pay-issues/${mine.id}`, { decision: 'refund' })).status, 200);
  assert.equal((await customer.get(`/api/requests/${ref}`)).body.request.payment.status, 'refunded');
  assert.equal(refundCalls.at(-1).amount, 40000);
});

test('a problem the company ignores for 7 days is refunded automatically; Pro companies pay the same 7% commission', async () => {
  const customer = await registerVerified(ctx);
  const ignored = await paidRequest(customer, 200);
  await customer.post(`/api/requests/${ignored}/pay-issue`, { reason: 'no_show' });
  await ctx.sql`UPDATE payment_issues SET created_at = now() - interval '8 days' WHERE request_id = (SELECT id FROM service_requests WHERE ref = ${ignored})`;
  await jobs();
  assert.equal((await customer.get(`/api/requests/${ignored}`)).body.request.payment.status, 'refunded');
  // نفس النسبة للكل
  await ctx.sql`UPDATE companies SET plan = 'pro', plan_expires_at = now() + interval '30 days' WHERE id = ${ac.companyId}`;
  const ok = await paidRequest(customer, 1000);
  await complete(ok);
  assert.equal((await customer.post(`/api/requests/${ok}/release`)).status, 200);
  const [p] = await ctx.sql`SELECT * FROM request_payouts WHERE request_id = (SELECT id FROM service_requests WHERE ref = ${ok})`;
  assert.equal(Number(p.commission_percent), 7);
  assert.equal(p.commission_halalas, 7000);
  assert.equal(p.amount_halalas, 100000 - 7000 - 200);
  await ctx.sql`UPDATE companies SET plan = 'free', plan_expires_at = NULL WHERE id = ${ac.companyId}`;
  // الإدارة تعدّل النسب
  const set = await admin.put('/api/admin/billing/service-commission', { regularPercent: 4.5, proPercent: 2 });
  assert.equal(set.status, 200, JSON.stringify(set.body));
  assert.equal((await ctx.client().get('/api/plans')).body.serviceCommission.regularPercent, 4.5);
});

test('the company rates the customer; other companies see only the summary', async () => {
  const customer = await registerVerified(ctx, { name: 'عميل للتقييم' });
  const ref = await newRequest(customer);
  assert.equal((await ac.owner.post(`/api/requests/${ref}/rate-customer`, { stars: 5 })).status, 409, 'only after completion');
  await complete(ref);
  assert.equal((await ac.owner.post(`/api/requests/${ref}/rate-customer`, { stars: 4, tags: ['respectful', 'on_time'] })).status, 200);
  assert.equal((await customer.post(`/api/requests/${ref}/rate-customer`, { stars: 1 })).status, 403);
  const other = await verifiedCompany(ctx, admin, { name: 'شركة ثانية تشوف الملخص' });
  const ref2 = await newRequest(customer, other);
  const profile = (await other.owner.get(`/api/requests/${ref2}`)).body.request.customerProfile;
  assert.equal(profile.rating, 4);
  assert.equal(profile.ratings, 1);
  assert.ok(profile.completed >= 1);
  assert.equal((await customer.get(`/api/requests/${ref2}`)).body.request.customerProfile, null, 'customers never see it');
});

test('price negotiation: the customer suggests a lower price, the company accepts or declines (3 times max)', async () => {
  const customer = await registerVerified(ctx);
  const ref = await newRequest(customer);
  await ac.owner.post(`/api/requests/${ref}/quote`, { items: [{ label: 'تنظيف', qty: 2, price: 150 }], vat: 'added' });
  assert.equal((await customer.post(`/api/requests/${ref}/counter`, { amount: 900 })).status, 422, 'must be lower than the quote');
  assert.equal((await customer.post(`/api/requests/${ref}/counter`, { amount: 300, note: 'ميزانيتي 300' })).status, 200);
  assert.equal((await customer.post(`/api/requests/${ref}/counter`, { amount: 280 })).status, 409, 'one pending suggestion at a time');
  assert.equal((await ac.owner.get(`/api/requests/${ref}`)).body.request.canAnswerCounter, true);
  assert.equal((await ac.owner.post(`/api/requests/${ref}/counter/decline`)).status, 200);
  assert.equal((await customer.post(`/api/requests/${ref}/counter`, { amount: 320 })).status, 200);
  assert.equal((await ac.owner.post(`/api/requests/${ref}/counter/accept`)).status, 200);
  const r = (await customer.get(`/api/requests/${ref}`)).body.request;
  assert.equal(Number(r.quote.amount), 320);
  assert.equal(r.quote.vat, 'added', 'VAT mode kept for the tax invoice');
  assert.equal(r.quote.items, undefined, 'old items dropped');
  assert.equal((await customer.post(`/api/requests/${ref}/counter`, { amount: 300 })).status, 200);
  assert.equal((await ac.owner.post(`/api/requests/${ref}/counter/decline`)).status, 200);
  assert.equal((await customer.post(`/api/requests/${ref}/counter`, { amount: 250 })).body.error.code, 'too_many_counters');
});

test('request drafts: saved while typing (no phone/address), restored, removed on send, one reminder', async () => {
  const customer = await registerVerified(ctx);
  const put = await customer.put(`/api/requests/drafts/${ac.companyId}`, { serviceId: String(ac.service.id), details: 'أبي تنظيف 3 مكيفات سبليت', preferredTime: 'evening' });
  assert.equal(put.status, 200, JSON.stringify(put.body));
  const d = (await customer.get(`/api/requests/drafts/${ac.companyId}`)).body.draft;
  assert.equal(d.details, 'أبي تنظيف 3 مكيفات سبليت');
  assert.equal(d.contactPhone, undefined);
  await ctx.sql`UPDATE request_drafts SET updated_at = now() - interval '4 hours' WHERE company_id = ${ac.companyId}`;
  const { runDraftReminders } = await import('../src/services/engagement.js');
  assert.equal((await runDraftReminders()).draftReminders >= 1, true);
  assert.equal((await runDraftReminders()).draftReminders, 0, 'only once');
  const [n] = await ctx.sql`SELECT link FROM notifications WHERE type = 'request_draft' ORDER BY id DESC LIMIT 1`;
  assert.match(n.link, /\?resume=1$/);
  await newRequest(customer);
  assert.equal((await customer.get(`/api/requests/drafts/${ac.companyId}`)).body.draft, null, 'sending the request removes the draft');
});

test('"where do people drop off": anonymous step counts, and request_sent counted by the server', async () => {
  const c = ctx.client();
  for (const step of ['visit', 'search', 'company_view', 'request_form']) assert.equal((await c.post('/api/funnel', { step })).status, 204);
  assert.equal((await c.post('/api/funnel', { step: 'request_sent' })).status, 422, 'only the server counts sent requests');
  const steps = (await admin.get('/api/admin/funnel')).body.steps;
  assert.deepEqual(steps.map((s) => s.step), ['visit', 'search', 'company_view', 'request_form', 'request_sent']);
  assert.ok(steps.find((s) => s.step === 'request_sent').count >= 1);
  assert.ok(steps.find((s) => s.step === 'visit').count >= 1);
});

test('weekly report by email to the owner, once a week', async () => {
  const { runAdminWeeklyReport } = await import('../src/services/adminReport.js');
  assert.ok((await runAdminWeeklyReport()).adminReport >= 1);
  const box = await outbox();
  assert.ok(box.some((m) => m.to === admin.email && /تقرير أسبوعك/.test(m.subject)));
  assert.equal((await runAdminWeeklyReport()).adminReport, 0);
});

test('identity check: a clear ID is marked ai_pass and verified with one admin click; otherwise the admin decides; the photo is deleted after', async () => {
  const tech = await registerVerified(ctx, { accountType: 'company', name: 'Test Tech' });
  const up = await tech.upload('/api/me/identity', 'photo', await makeImage(400, 260, 'jpeg'));
  assert.equal(up.status, 201, JSON.stringify(up.body));
  // الفحص التلقائي يقترح بس (ai_pass) — التوثيق بضغطة من الإدارة
  let passed;
  for (let i = 0; i < 30 && !passed; i++) {
    await new Promise((r) => setTimeout(r, 100));
    passed = (await admin.get('/api/admin/identity')).body.pending.find((x) => x.email === tech.email && x.reason === 'ai_pass');
  }
  assert.ok(passed, 'a clear ID waits for the admin marked ai_pass');
  assert.equal((await tech.get('/api/me/identity')).body.identity.status, 'pending');
  assert.equal((await admin.post(`/api/admin/identity/${passed.userId}`, { action: 'verify' })).status, 200);
  assert.equal((await tech.get('/api/me/identity')).body.identity.status, 'verified');
  const [row] = await ctx.sql`SELECT storage_key, id_last4 FROM identity_checks WHERE user_id = (SELECT id FROM users WHERE email = ${tech.email})`;
  assert.equal(row.storage_key, null, 'photo deleted after the decision');
  assert.equal(row.id_last4, '4321');
  // الاسم ما يطابق ← الإدارة تقرر
  const other = await registerVerified(ctx, { accountType: 'company', name: 'Reject Me' });
  await other.upload('/api/me/identity', 'photo', await makeImage(400, 260, 'jpeg'));
  let pending;
  for (let i = 0; i < 30 && !pending; i++) {
    await new Promise((r) => setTimeout(r, 100));
    pending = (await admin.get('/api/admin/identity')).body.pending.find((x) => x.email === other.email && x.reason);
  }
  assert.equal(pending.reason, 'name_mismatch');
  assert.equal((await admin.get(`/api/admin/identity/${pending.userId}/photo`)).status, 200);
  assert.equal((await admin.post(`/api/admin/identity/${pending.userId}`, { action: 'verify' })).status, 200);
  assert.equal((await other.get('/api/me/identity')).body.identity.status, 'verified');
  const customer = await registerVerified(ctx);
  assert.equal((await customer.upload('/api/me/identity', 'photo', await makeImage())).status, 403, 'customers do not need it');
});

test('AI: company descriptions translated automatically; the assistant reads a photo of the problem', async () => {
  await ac.owner.patch('/api/company', { description: 'ننظف ونصلح جميع أنواع المكيفات بخبرة طويلة وضمان على العمل وأسعار واضحة.' });
  const { runTranslationJobs } = await import('../src/services/translate.js');
  assert.ok((await runTranslationJobs()).translated >= 1);
  const pub = (await ctx.client().get(`/api/companies/${ac.slug}`)).body.company;
  assert.equal(pub.descriptionEn, 'We clean and repair all AC types.');
  assert.match(pub.descriptionUr, /اے سی/);
  assert.equal((await runTranslationJobs()).translated, 0, 'unchanged text is not translated again');
  const c = ctx.client();
  const f = new FormData();
  const img = await makeImage(300, 300, 'jpeg');
  f.append('photo', new Blob([img.buffer], { type: img.type }), img.name);
  f.append('lang', 'ar');
  f.append('city', 'riyadh');
  f.append('history', JSON.stringify([{ role: 'user', text: 'المكيف حقي يقطر موية' }]));
  const res = await c.request('POST', '/api/assistant/photo', { form: f });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.match(res.body.reply.text, /فريون/);
  assert.equal(res.body.reply.context.service, 'ac');
  assert.ok(res.body.reply.companies.some((x) => x.id === ac.companyId));
  assert.match(lastClaude, /Conversation so far:.*يقطر/, 'the photo is read with the conversation before it');
});

test('assistant hears voice notes: transcribed, answered like a typed message; non-audio is refused', async () => {
  const c = ctx.client();
  assert.deepEqual((await c.get('/api/assistant/abilities')).body, { photo: true, voice: true });
  const voice = (bytes) => {
    const f = new FormData();
    f.append('voice', new Blob([bytes], { type: 'audio/webm' }), 'voice.webm');
    f.append('lang', 'ar');
    f.append('history', JSON.stringify([{ role: 'user', text: 'هلا' }]));
    return c.request('POST', '/api/assistant/voice', { form: f });
  };
  const res = await voice(Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(2000, 1)]));
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.said, 'أبي فني مكيف في الرياض');
  assert.equal(res.body.reply.context.service, 'ac');
  assert.equal((await voice(Buffer.from('this is plain text pretending to be audio'))).status, 400);
});

test('instant booking deposit: pay within an hour or the booking is cancelled; a late cancel gives it to the company', async () => {
  const dep = await verifiedCompany(ctx, admin, { name: 'مؤسسة العربون' });
  const o = (await dep.owner.get('/api/company/offerings')).body.offerings[0];
  await dep.owner.patch(`/api/company/offerings/${o.id}`, { serviceId: o.serviceId, title: o.title, prices: [{ label: 'سبليت', priceType: 'fixed', min: 150, instant: true }] });
  const priceId = (await dep.owner.get('/api/company/offerings')).body.offerings[0].prices[0].id;
  assert.equal((await dep.owner.patch('/api/company', { instantDepositPercent: 20 })).status, 200);
  assert.equal((await ctx.client().get(`/api/companies/${dep.slug}`)).body.company.instantDepositPercent, 20);
  const days = (await ctx.client().get(`/api/companies/${dep.slug}/instant-slots`)).body.days;
  const slot = (i) => ({ date: days[i].date, time: days[i].slots.find((s) => s.available).time });
  const book = (customer, s) => customer.post('/api/requests/instant', { companyId: dep.companyId, serviceId: dep.service.id, priceId, ...s, cityId: riyadh().id, contactPhone: '0551112233' });
  const customer = await registerVerified(ctx);
  const first = await book(customer, slot(2));
  assert.equal(first.status, 201, JSON.stringify(first.body));
  const p = (await customer.get(`/api/requests/${first.body.ref}`)).body.request.payment;
  assert.equal(p.deposit, true);
  assert.equal(p.amount, 30, '20% of 150');
  // ما انْدفع خلال ساعة ← ينلغي
  await ctx.sql`UPDATE service_requests SET deposit_due_at = now() - interval '1 minute' WHERE ref = ${first.body.ref}`;
  assert.equal((await jobs()).depositsExpired, 1);
  assert.equal((await customer.get(`/api/requests/${first.body.ref}`)).body.request.status, 'cancelled');
  // انْدفع والعميل ألغى متأخر ← العربون للشركة
  const second = await book(customer, slot(3));
  const pay = await customer.post(`/api/requests/${second.body.ref}/pay`, {});
  assert.equal(invoices.get(pay.body.url.split('/').pop()).amount, 3000);
  payInvoice(pay.body.url.split('/').pop());
  await customer.post(`/api/requests/${second.body.ref}/pay/sync`);
  await ctx.sql`UPDATE service_requests SET appointment_date = (now() AT TIME ZONE 'Asia/Riyadh')::date + 1, appointment_time = 'morning' WHERE ref = ${second.body.ref}`;
  await ctx.sql`UPDATE service_requests SET appointment_date = (now() AT TIME ZONE 'Asia/Riyadh')::date WHERE ref = ${second.body.ref}`;
  assert.equal((await customer.post(`/api/requests/${second.body.ref}/status`, { status: 'cancelled', reason: 'time' })).status, 200);
  const refundsBefore = refundCalls.length;
  await jobs();
  assert.equal(refundCalls.length, refundsBefore, 'no refund on a late cancel');
  const [payout] = await ctx.sql`SELECT * FROM request_payouts WHERE request_id = (SELECT id FROM service_requests WHERE ref = ${second.body.ref})`;
  assert.ok(payout, 'the deposit goes to the company');
});

test('company discount codes (Pro): only on that company’s work, the discount comes off the company’s payout, commission on the discounted price', async () => {
  const customer = await registerVerified(ctx);
  assert.equal((await ac.owner.get('/api/company/coupons')).body.error.code, 'pro_required');
  const other = await verifiedCompany(ctx, admin, { name: 'شركة ثانية للأكواد' });
  await ctx.sql`UPDATE companies SET plan = 'pro', plan_expires_at = now() + interval '30 days' WHERE id IN (${ac.companyId}, ${other.companyId})`;
  const made = await ac.owner.post('/api/company/coupons', { code: 'BARD10', percentOff: 10 });
  assert.equal(made.status, 201, JSON.stringify(made.body));
  assert.equal(made.body.coupons[0].companyId, ac.companyId);
  assert.equal((await other.owner.post('/api/company/coupons', { code: 'OTHER10', percentOff: 10 })).status, 201);
  assert.equal((await other.owner.post('/api/company/coupons', { code: 'BARD10', amountOff: 20 })).status, 422, 'codes are unique site-wide');
  // الإدارة تشوف أكواد الشركات في قائمة لحالها
  assert.ok((await admin.get('/api/admin/company-coupons')).body.coupons.some((c) => c.code === 'BARD10' && c.companyName));
  assert.ok(!(await admin.get('/api/admin/customer-coupons')).body.coupons.some((c) => c.code === 'BARD10'));

  const ref = await newRequest(customer);
  assert.equal((await ac.owner.post(`/api/requests/${ref}/status`, { status: 'accepted' })).status, 200);
  assert.equal((await ac.owner.post(`/api/requests/${ref}/quote`, { amount: 1000 })).status, 200);
  assert.equal((await customer.post(`/api/requests/${ref}/coupon`, { code: 'OTHER10' })).body.error.code, 'coupon_not_here');
  assert.equal((await customer.post(`/api/requests/${ref}/coupon`, { code: 'BARD10' })).body.discount, 100);
  const pay = await customer.post(`/api/requests/${ref}/pay`, { couponCode: 'BARD10' });
  assert.equal(pay.status, 200, JSON.stringify(pay.body));
  const invoiceId = pay.body.url.split('/').pop();
  assert.equal(invoices.get(invoiceId).amount, 90000);
  payInvoice(invoiceId);
  await customer.post(`/api/requests/${ref}/pay/sync`);
  const seen = (await ac.owner.get(`/api/requests/${ref}`)).body.request.payment;
  assert.equal(seen.ownDiscount, 100);
  assert.equal(seen.gross, 900, 'the company sees what it actually charged');

  await complete(ref);
  assert.equal((await customer.post(`/api/requests/${ref}/release`)).status, 200);
  const [p] = await ctx.sql`SELECT * FROM request_payouts WHERE request_id = (SELECT id FROM service_requests WHERE ref = ${ref})`;
  const commission = Math.round((90000 * Number(p.commission_percent)) / 100);
  assert.equal(p.commission_halalas, commission, 'commission on the price after the company’s own discount');
  assert.equal(p.amount_halalas, 90000 - p.fee_halalas - commission);

  // Pro انتهى: الكود يوقف
  await ctx.sql`UPDATE companies SET plan = 'free', plan_expires_at = NULL WHERE id IN (${ac.companyId}, ${other.companyId})`;
  const later = await newRequest(customer);
  await ac.owner.post(`/api/requests/${later}/status`, { status: 'accepted' });
  await ac.owner.post(`/api/requests/${later}/quote`, { amount: 500 });
  assert.equal((await customer.post(`/api/requests/${later}/coupon`, { code: 'BARD10' })).body.error.code, 'coupon_invalid');
});

test('a big company code with Fazaa Plus: Fazaa never sends the company more than the customer paid', async () => {
  const customer = await registerVerified(ctx);
  await ctx.sql`UPDATE users SET plus_until = now() + interval '30 days' WHERE email = ${customer.email}`;
  await ctx.sql`UPDATE companies SET plan = 'pro', plan_expires_at = now() + interval '30 days' WHERE id = ${ac.companyId}`;
  // اختبار قبله نزّل العمولة لـ 2%: نرجعها للأصل (7%) — الضمان هذا قائم طول ما العمولة مو أقل من خصم بلس
  assert.equal((await admin.put('/api/admin/billing/service-commission', { regularPercent: 7, proPercent: 7 })).status, 200);
  assert.equal((await ac.owner.post('/api/company/coupons', { code: 'BIG90', percentOff: 90 })).status, 201);
  const ref = await newRequest(customer);
  assert.equal((await ac.owner.post(`/api/requests/${ref}/status`, { status: 'accepted' })).status, 200);
  assert.equal((await ac.owner.post(`/api/requests/${ref}/quote`, { amount: 1000 })).status, 200);
  const pay = await customer.post(`/api/requests/${ref}/pay`, { couponCode: 'BIG90' });
  assert.equal(pay.status, 200, JSON.stringify(pay.body));
  const invoiceId = pay.body.url.split('/').pop();
  // 1000 − 900 (كود الشركة) = 100، وخصم بلس 5% على الـ 100 مو على الـ 1000
  assert.equal(invoices.get(invoiceId).amount, 9500);
  payInvoice(invoiceId);
  await customer.post(`/api/requests/${ref}/pay/sync`);
  await complete(ref);
  assert.equal((await customer.post(`/api/requests/${ref}/release`)).status, 200);
  const [p] = await ctx.sql`SELECT * FROM request_payouts WHERE request_id = (SELECT id FROM service_requests WHERE ref = ${ref})`;
  assert.ok(p.amount_halalas + p.fee_halalas <= 9500, `payout ${p.amount_halalas} + fee ${p.fee_halalas} is more than the 9500 the customer paid`);
  await ctx.sql`UPDATE companies SET plan = 'free', plan_expires_at = NULL WHERE id = ${ac.companyId}`;
});
