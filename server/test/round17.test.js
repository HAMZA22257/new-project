// الجولة 17: "انشر شغلك" وعروض الشركات، "بيتي" وتذكير الصيانة، "فزعة بلس"، "اسأل فني"، صور قبل/بعد و"نفس الفني"،
// مسار يوم الفني، أقرب موعد فاضي، ومساعد الكتابة للشركات — بوابة ميسّر و Claude وهميين (للاختبار فقط).
import http from 'node:http';
import crypto from 'node:crypto';
import { once } from 'node:events';
import { test, before, after } from 'node:test';
import { setup, assert, createAdmin, verifiedCompany, registerVerified, makeImage } from './helpers.js';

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
/** Claude وهمي: نص، أو بنود سعر — و"CONTACT" في الطلب يرجع رقم جوال (لازم ينرفض) */
function startClaude() {
  claude = http.createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const body = JSON.parse(raw || '{}');
    const props = body.output_config?.format?.schema?.properties || {};
    const asked = JSON.stringify(body.messages);
    let out;
    if (props.items) out = { items: [{ label: 'تنظيف مكيف سبليت', qty: 2, price: 150 }, { label: '', qty: 1, price: 10 }], note: 'يشمل التنظيف الكامل وفحص الفريون' };
    else if (props.text) out = { text: asked.includes('CONTACT') ? 'كلمنا على 0551234567' : 'هلا والله، نقدر نجيك بكرة العصر ونشوف المكيف.' };
    else out = { reply: 'تمام', serviceSlug: '', citySlug: '' };
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ id: 'msg_1', type: 'message', role: 'assistant', model: body.model, content: [{ type: 'text', text: JSON.stringify(out) }], stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 5, output_tokens: 5 } }));
  });
  claude.listen(0, '127.0.0.1');
  return once(claude, 'listening');
}
function payInvoice(id) {
  const inv = invoices.get(id);
  Object.assign(inv, { status: 'paid', payments: [{ id: crypto.randomUUID(), status: 'paid', amount: inv.amount, fee: 200, refunded: 0 }] });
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
  });
  admin = await createAdmin(ctx);
  ac = await verifiedCompany(ctx, admin, { name: 'مؤسسة الجولة 17 للتكييف' });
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
async function newRequest(customer, co = ac, extra = {}) {
  const res = await customer.request('POST', '/api/requests', { form: form({ companyId: co.companyId, serviceId: co.service.id, details: 'المكيف ما يبرد ويطلع صوت غريب من الوحدة الخارجية', cityId: riyadh().id, contactPhone: '0559876543', address: 'شارع التخصصي، بيت 12', ...extra }) });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.ref;
}
const notes = (userId, type) => ctx.sql`SELECT * FROM notifications WHERE user_id = ${userId} AND type = ${type} ORDER BY id`;
const userId = async (client) => (await client.get('/api/auth/me')).body.user.id;

test('post a job: companies bid, the customer chooses one and it becomes an accepted request', async () => {
  const customer = await registerVerified(ctx);
  const other = await verifiedCompany(ctx, admin, { name: 'شركة ثانية تقدّم سعر' });
  const posted = await customer.post('/api/jobs', { serviceId: ac.service.id, details: 'أبي تنظيف 3 مكيفات سبليت في الشقة', cityId: riyadh().id, contactPhone: '0559876543' });
  assert.equal(posted.status, 201, JSON.stringify(posted.body));
  const id = posted.body.job.id;
  const board = (await ac.owner.get('/api/jobs/board')).body;
  assert.ok(JSON.stringify(board).includes('أبي تنظيف 3 مكيفات'), 'the job shows on the board');
  assert.ok(!JSON.stringify(board).includes('0559876543'), 'no phone on the board');
  assert.equal((await ac.owner.post(`/api/jobs/${id}/bids`, { amount: 300, note: 'كلمني 0551112222' })).body.error.code, 'contact_info_blocked');
  const bid = await ac.owner.post(`/api/jobs/${id}/bids`, { amount: 300, note: 'نجيك بكرة' });
  assert.equal(bid.status, 201, JSON.stringify(bid.body));
  assert.equal((await other.owner.post(`/api/jobs/${id}/bids`, { amount: 280 })).status, 201);
  const mine = (await customer.get(`/api/jobs/${id}`)).body;
  assert.equal(mine.bids.length, 2);
  const chosen = await customer.post(`/api/jobs/${id}/choose`, { bidId: bid.body.bid.id });
  assert.equal(chosen.status, 201, JSON.stringify(chosen.body));
  const r = (await customer.get(`/api/requests/${chosen.body.ref}`)).body.request;
  assert.equal(r.status, 'accepted');
  assert.equal(Number(r.quote.amount), 300);
  assert.equal((await notes(await userId(other.owner), 'open_job_lost')).length, 1);
});

test('company offers: one live offer on the free plan, a badge in search, and the price lands on the request', async () => {
  const create = await ac.owner.post('/api/company/offers', { serviceId: ac.service.id, title: 'خصم الشتاء', discountPercent: 20, endsOn: day(7) });
  assert.equal(create.status, 201, JSON.stringify(create.body));
  assert.equal((await ac.owner.post('/api/company/offers', { serviceId: ac.service.id, title: 'عرض ثاني', discountPercent: 10, endsOn: day(5) })).body.error.code, 'too_many_offers_live');
  assert.equal((await ac.owner.post('/api/company/offers', { serviceId: ac.service.id, title: 'بعيد', discountPercent: 10, endsOn: day(60) })).status, 409);
  const results = (await ctx.client().get('/api/search?service=ac')).body.results;
  assert.equal(results.find((x) => x.id === ac.companyId).offer.percent, 20);
  const customer = await registerVerified(ctx);
  const ref = await newRequest(customer, ac, { offerId: String(create.body.offer.id) });
  assert.match((await customer.get(`/api/requests/${ref}`)).body.request.package.label, /خصم 20%/);
  const [o] = await ctx.sql`SELECT used_count FROM company_offers WHERE id = ${create.body.offer.id}`;
  assert.equal(o.used_count, 1);
  await ctx.sql`UPDATE company_offers SET is_active = false WHERE id = ${create.body.offer.id}`;
});

test('"My home": a device reminds its owner once before its service is due', async () => {
  const customer = await registerVerified(ctx);
  const last = new Date(Date.now() - 200 * 86_400_000).toISOString().slice(0, 10);
  const add = await customer.post('/api/me/assets', { kind: 'ac', label: 'مكيف الصالة', everyMonths: 6, lastServiceOn: last });
  assert.equal(add.status, 201, JSON.stringify(add.body));
  assert.equal((await customer.post('/api/me/assets', { kind: 'ac', label: 'مستقبل', everyMonths: 6, lastServiceOn: day(3) })).status, 422);
  const list = (await customer.get('/api/me/assets')).body.assets;
  assert.ok(list[0].dueInDays <= 0);
  const { runAssetJobs } = await import('../src/services/homeAssets.js');
  await runAssetJobs();
  await runAssetJobs();
  assert.equal((await notes(await userId(customer), 'asset_due')).length, 1, 'only once per due date');
  const serviced = await customer.post(`/api/me/assets/${add.body.asset.id}/serviced`);
  assert.ok(serviced.body.asset.dueInDays > 150);
});

test('Fazaa Plus: pay through Moyasar, then double points, an extra payment discount; late cancels still count', async () => {
  const customer = await registerVerified(ctx);
  const status = (await customer.get('/api/me/plus')).body;
  assert.equal(status.active, false);
  assert.equal(status.available, true);
  assert.equal((await ac.owner.post('/api/me/plus/checkout', { period: 'monthly' })).status, 403, 'customers only');
  const checkout = await customer.post('/api/me/plus/checkout', { period: 'monthly' });
  assert.equal(checkout.status, 200, JSON.stringify(checkout.body));
  assert.equal(invoices.get(checkout.body.url.split('/').pop()).amount, 1900);
  payInvoice(checkout.body.url.split('/').pop());
  await customer.post('/api/me/plus/sync');
  const active = (await customer.get('/api/me/plus')).body;
  assert.equal(active.active, true);
  assert.ok(new Date(active.until) > new Date(Date.now() + 29 * 86_400_000));
  assert.ok((await customer.get('/api/auth/me')).body.user.plusUntil);
  assert.equal((await notes(await userId(customer), 'plus_active')).length, 1);
  // خصم 5% على الدفع عن طريق فزعة
  const ref = await newRequest(customer);
  await ac.owner.post(`/api/requests/${ref}/status`, { status: 'accepted' });
  await ac.owner.post(`/api/requests/${ref}/quote`, { amount: 400 });
  const pay = await customer.post(`/api/requests/${ref}/pay`, {});
  assert.equal(pay.status, 200, JSON.stringify(pay.body));
  assert.equal(invoices.get(pay.body.url.split('/').pop()).amount, 38000);
  // نقاط مضاعفة
  await ctx.sql`UPDATE service_requests SET status = 'completed', completed_at = now(), pay_status = 'released' WHERE ref = ${ref}`;
  const { runLoyaltyJobs } = await import('../src/services/loyalty.js');
  await runLoyaltyJobs();
  const [pts] = await ctx.sql`SELECT points FROM loyalty_ledger WHERE reason = 'request_completed' AND request_id = (SELECT id FROM service_requests WHERE ref = ${ref})`;
  assert.equal(pts.points, 40);
  // الخصم له سقف: 5% من 2000 = 100 ريال، بس أعلى خصم 50
  const big = await newRequest(customer);
  await ac.owner.post(`/api/requests/${big}/status`, { status: 'accepted' });
  await ac.owner.post(`/api/requests/${big}/quote`, { amount: 2000 });
  const bigPay = await customer.post(`/api/requests/${big}/pay`, {});
  assert.equal(invoices.get(bigPay.body.url.split('/').pop()).amount, 195000);
  // بلس ما يعفي من الإلغاء المتأخر
  const late = await newRequest(customer);
  await ctx.sql`UPDATE service_requests SET status = 'accepted', instant = true, appointment_date = ${day(0)}::date, appointment_time = 'evening' WHERE ref = ${late}`;
  assert.equal((await customer.post(`/api/requests/${late}/status`, { status: 'cancelled', reason: 'time' })).status, 200);
  const [row] = await ctx.sql`SELECT late_cancelled FROM service_requests WHERE ref = ${late}`;
  assert.equal(row.late_cancelled, true);
  // الإدارة تعدّل السعر
  assert.equal((await admin.put('/api/admin/billing/plus', { enabled: true, monthly: 25, yearly: 250, pointsMultiplier: 3, payDiscountPercent: 4 })).status, 200);
  assert.equal((await customer.get('/api/me/plus')).body.prices.monthly, 25);
});

test('"Ask a pro": public questions, verified companies answer, helpful votes, and Google gets a QAPage', async () => {
  const customer = await registerVerified(ctx);
  assert.equal((await customer.post('/api/questions', { serviceId: ac.service.id, title: 'كلموني على 0551234567 ضروري' })).body.error.code, 'contact_info_blocked');
  const asked = await customer.post('/api/questions', { serviceId: ac.service.id, title: 'ليش المكيف يقطّر ماي من الداخل؟', body: 'مكيف سبليت عمره سنتين' });
  assert.equal(asked.status, 201, JSON.stringify(asked.body));
  const id = asked.body.question.id;
  assert.equal((await notes(await userId(ac.owner), 'question_new')).length, 1);
  const view = (await ac.owner.get(`/api/questions/${id}`)).body;
  assert.equal(view.canAnswer, true);
  assert.equal((await customer.post(`/api/questions/${id}/answers`, { body: 'جواب من عميل ما يصير أبدًا هنا' })).status, 403);
  const answer = await ac.owner.post(`/api/questions/${id}/answers`, { body: 'غالبًا مجرى التصريف مسدود أو الفلتر وسخ — نظّف الفلتر وتأكد من ميلان الوحدة.' });
  assert.equal(answer.status, 201, JSON.stringify(answer.body));
  assert.equal((await ac.owner.post(`/api/questions/${id}/answers`, { body: 'تعديل: غالبًا مجرى التصريف مسدود، نظّف الفلتر والمجرى.' })).status, 200, 'editing keeps one answer');
  assert.equal((await notes(await userId(customer), 'question_answered')).length, 1);
  const pub = (await ctx.client().get(`/api/questions/${id}`)).body;
  assert.equal(pub.answers.length, 1);
  assert.equal(pub.answers[0].company.slug, ac.slug);
  assert.equal((await ac.owner.post(`/api/questions/answers/${answer.body.id}/helpful`)).status, 403, 'no voting on your own answer');
  assert.equal((await customer.post(`/api/questions/answers/${answer.body.id}/helpful`)).body.voted, true);
  assert.equal((await customer.post(`/api/questions/answers/${answer.body.id}/helpful`)).body.voted, false);
  const list = (await ctx.client().get(`/api/questions?service=${ac.service.id}`)).body;
  assert.ok(list.results.some((q) => q.id === id && q.answers === 1));
  const { pageMeta, sitemapXml } = await import('../src/services/seo.js');
  const meta = await pageMeta(`/ask/${id}`);
  assert.ok(meta.jsonLd, JSON.stringify(meta));
  assert.equal(meta.jsonLd['@type'], 'QAPage');
  assert.ok(!meta.noindex);
  assert.ok((await sitemapXml()).includes(`/ask/${id}`));
});

test('before/after photos: the customer sees them, agrees, and the owner shows the pair in the gallery', async () => {
  const customer = await registerVerified(ctx);
  const stranger = await registerVerified(ctx);
  const ref = await newRequest(customer);
  assert.equal((await ac.owner.upload(`/api/requests/${ref}/work-photos`, 'photos', await makeImage(), { kind: 'before' })).status, 409, 'not before accepting');
  await ac.owner.post(`/api/requests/${ref}/status`, { status: 'accepted' });
  assert.equal((await ac.owner.upload(`/api/requests/${ref}/work-photos`, 'photos', await makeImage(), { kind: 'before' })).status, 201);
  assert.equal((await customer.upload(`/api/requests/${ref}/work-photos`, 'photos', await makeImage(), { kind: 'after' })).status, 403);
  assert.equal((await ac.owner.upload(`/api/requests/${ref}/work-photos`, 'photos', await makeImage(), { kind: 'after' })).status, 201);
  assert.equal((await notes(await userId(customer), 'request_work_photos')).length, 1);
  const r = (await customer.get(`/api/requests/${ref}`)).body.request;
  assert.equal(r.workPhotos.length, 2);
  assert.equal((await customer.get(r.workPhotos[0].src.replace(/^/, ''))).status, 200);
  assert.notEqual((await stranger.get(r.workPhotos[0].src)).status, 200, 'private to the request');
  assert.equal((await ac.owner.post(`/api/requests/${ref}/work-photos/publish`)).status, 409, 'only after completion');
  await ac.owner.post(`/api/requests/${ref}/status`, { status: 'completed' });
  assert.equal((await ac.owner.post(`/api/requests/${ref}/work-photos/publish`)).body.error.code, 'work_photos_no_consent');
  const consent = await customer.post(`/api/requests/${ref}/work-photos/consent`, { allow: true });
  assert.equal(consent.status, 200, JSON.stringify(consent.body));
  const before = (await ac.owner.get('/api/company/gallery')).body.gallery.length;
  assert.equal((await ac.owner.post(`/api/requests/${ref}/work-photos/publish`)).status, 200);
  const gallery = (await ac.owner.get('/api/company/gallery')).body.gallery;
  assert.equal(gallery.length, before + 2);
  assert.equal((await ac.owner.post(`/api/requests/${ref}/work-photos/publish`)).body.error.code, 'work_photos_published');
});

test('"request the same technician" assigns the new request to them; their day route has the address', async () => {
  const customer = await registerVerified(ctx);
  const tech = await registerVerified(ctx, { name: 'فني الجولة 17' });
  const techId = await userId(tech);
  await ctx.sql`UPDATE users SET role = 'staff' WHERE id = ${techId}`;
  await ctx.sql`INSERT INTO company_members (company_id, user_id) VALUES (${ac.companyId}, ${techId})`;
  const old = await newRequest(customer);
  await ctx.sql`UPDATE service_requests SET status = 'completed', completed_at = now(), assigned_to = ${techId} WHERE ref = ${old}`;
  const ref = await newRequest(customer, ac, { sameTechFrom: old });
  const [row] = await ctx.sql`SELECT assigned_to FROM service_requests WHERE ref = ${ref}`;
  assert.equal(row.assigned_to, techId);
  const [n] = await notes(techId, 'request_assigned');
  assert.equal(n.data.sameTech, true);
  // طلب سابق لعميل ثاني ما ينفع
  const other = await registerVerified(ctx);
  const foreign = await newRequest(other, ac, { sameTechFrom: old });
  assert.equal((await ctx.sql`SELECT assigned_to FROM service_requests WHERE ref = ${foreign}`)[0].assigned_to, null);
  // مسار اليوم
  await ctx.sql`UPDATE service_requests SET status = 'accepted', appointment_date = ${day(0)}::date, appointment_time = 'evening' WHERE ref = ${ref}`;
  const jobs = (await tech.get('/api/staff/jobs')).body.jobs;
  const job = jobs.find((j) => j.ref === ref);
  assert.equal(job.address, 'شارع التخصصي، بيت 12');
});

test('search cards show the earliest free instant slot', async () => {
  for (let d = 0; d < 7; d++) await ctx.sql`INSERT INTO company_hours (company_id, day, opens, closes) VALUES (${ac.companyId}, ${d}, '00:00', '24:00') ON CONFLICT (company_id, day) DO UPDATE SET opens = '00:00', closes = '24:00', is_closed = false`;
  await ctx.sql`UPDATE prices SET instant = true WHERE company_service_id IN (SELECT id FROM company_services WHERE company_id = ${ac.companyId})`;
  const card = (await ctx.client().get('/api/search?service=ac&instant=1')).body.results.find((x) => x.id === ac.companyId);
  assert.ok(card?.earliest, JSON.stringify(card));
  assert.match(card.earliest.date, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(['morning', 'afternoon', 'evening'].includes(card.earliest.time));
});

test('AI writing for companies: description, chat reply and quote items — never with contact details', async () => {
  const customer = await registerVerified(ctx);
  const ref = await newRequest(customer);
  const desc = await ac.owner.post('/api/company/ai/write', { kind: 'description' });
  assert.equal(desc.status, 200, JSON.stringify(desc.body));
  assert.ok(desc.body.text.length > 10);
  assert.ok((await ac.owner.post('/api/company/ai/write', { kind: 'reply', ref })).body.text);
  const quote = (await ac.owner.post('/api/company/ai/write', { kind: 'quote', ref })).body;
  assert.equal(quote.items.length, 1, 'empty labels dropped');
  assert.deepEqual(quote.items[0], { label: 'تنظيف مكيف سبليت', qty: 2, price: 150 });
  assert.equal((await ac.owner.post('/api/company/ai/write', { kind: 'reply', ref, hint: 'CONTACT' })).body.error.code, 'ai_failed');
  assert.equal((await customer.post('/api/company/ai/write', { kind: 'description' })).status, 403);
  const other = await verifiedCompany(ctx, admin, { name: 'شركة ما لها الطلب' });
  assert.equal((await other.owner.post('/api/company/ai/write', { kind: 'reply', ref })).status, 404);
});

test('AI writing counts against the site-wide daily limit', async () => {
  await ctx.sql`INSERT INTO ai_usage (day, count) VALUES (CURRENT_DATE, 100000) ON CONFLICT (day) DO UPDATE SET count = 100000`;
  const res = await ac.owner.post('/api/company/ai/write', { kind: 'description' });
  await ctx.sql`DELETE FROM ai_usage`;
  assert.equal(res.status, 429);
  assert.equal(res.body.error.code, 'ai_daily_limit');
});

test('the Android app link file is served (empty until the app is set up)', async () => {
  const res = await ctx.client().get('/.well-known/assetlinks.json');
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, []);
});

test('Pro on the job board: Pro sees new jobs first, free companies after 30 minutes (or at once when no Pro serves it), 10 free offers a month', async () => {
  const { runJobFreeAlerts } = await import('../src/services/jobAlerts.js');
  const free = await verifiedCompany(ctx, admin, { name: 'سباكة مجانية للوحة', serviceSlug: 'plumbing' });
  const post = async () => {
    const customer = await registerVerified(ctx);
    const res = await customer.post('/api/jobs', { serviceId: free.service.id, details: 'تسريب ماء تحت مغسلة المطبخ', cityId: free.city.id, contactPhone: '0559876543' });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    return res.body.job.id;
  };
  const seen = async (co, id) => (await co.owner.get('/api/jobs/board')).body.jobs.some((j) => j.id === id);

  // ما فيه ولا شركة Pro تخدم الشغل: يوصل للكل الحين، والعميل ما ينتظر
  const open = await post();
  assert.ok(await seen(free, open));

  // فيه شركة Pro: تشوفه أول، والمجانية بعد نص ساعة
  const pro = await verifiedCompany(ctx, admin, { name: 'سباكة Pro للوحة', serviceSlug: 'plumbing', cityId: free.city.id });
  await ctx.sql`UPDATE companies SET plan = 'pro', plan_expires_at = now() + interval '30 days' WHERE id = ${pro.companyId}`;
  const early = await post();
  assert.ok(await seen(pro, early));
  assert.ok(!(await seen(free, early)));
  assert.ok((await free.owner.get('/api/jobs/board')).body.proOnly >= 1);
  assert.equal((await free.owner.get(`/api/jobs/${early}`)).status, 404);
  assert.equal((await free.owner.post(`/api/jobs/${early}/bids`, { amount: 200 })).status, 404);
  await ctx.sql`UPDATE open_jobs SET created_at = now() - interval '31 minutes' WHERE id = ${early}`;
  assert.ok((await runJobFreeAlerts()).jobFreeAlerts >= 1);
  assert.ok(await seen(free, early));

  // الباقة المجانية: 10 عروض جديدة بالشهر، و Pro بلا حد
  const cols = (await ctx.sql`SELECT column_name FROM information_schema.columns WHERE table_name = 'open_jobs' AND column_name <> 'id'`).map((c) => c.column_name);
  for (let i = 0; i < 10; i++) {
    const [copy] = await ctx.sql`INSERT INTO open_jobs (${ctx.sql(cols)}) SELECT ${ctx.sql(cols)} FROM open_jobs WHERE id = ${open} RETURNING id`;
    await ctx.sql`INSERT INTO job_bids (job_id, company_id, amount) VALUES (${copy.id}, ${free.companyId}, 100)`;
  }
  assert.equal((await free.owner.get('/api/jobs/board')).body.bidsLeft, 0);
  const blocked = await free.owner.post(`/api/jobs/${early}/bids`, { amount: 200 });
  assert.equal(blocked.status, 403);
  assert.equal(blocked.body.error.code, 'job_bids_limit');
  assert.equal((await pro.owner.post(`/api/jobs/${early}/bids`, { amount: 190 })).status, 201);
  assert.equal((await pro.owner.get('/api/jobs/board')).body.bidsLeft, undefined, 'no counter for Pro');
});
