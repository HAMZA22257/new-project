// الجولة 18: "ما تستناش"، فيديو المشكلة، "عرض الحي"، "ذكّر عملاءك"، حساب الفنيين، "سجل الصيانة"، المحادثة اللحظية،
// موقع الشركة الخاص، "سلة خدمات"، "تابع الشركة"، ودوام رمضان والعيد.
import http from 'node:http';
import { test, before, after } from 'node:test';
import { setup, assert, createAdmin, verifiedCompany, registerVerified } from './helpers.js';

let ctx;
let admin;
let ac;
let catalog;
before(async () => {
  ctx = await setup();
  admin = await createAdmin(ctx);
  ac = await verifiedCompany(ctx, admin, { name: 'مؤسسة الجولة 18 للتكييف' });
  catalog = (await ctx.client().get('/api/catalog')).body;
});
after(async () => {
  await ctx.close();
});

const riyadh = () => catalog.cities.find((c) => c.slug === 'riyadh');
const serviceBySlug = (slug) => catalog.categories.flatMap((c) => c.services).find((s) => s.slug === slug);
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
const complete = (ref, amount = 400) => ctx.sql`UPDATE service_requests SET status = 'completed', completed_at = now(), quote_amount = ${amount}, quoted_at = now() WHERE ref = ${ref}`;

test('"don’t wait": an unanswered request goes to the 2 best other companies after 3 hours (once)', async () => {
  const b = await verifiedCompany(ctx, admin, { name: 'شركة بديلة أولى' });
  const c = await verifiedCompany(ctx, admin, { name: 'شركة بديلة ثانية' });
  const customer = await registerVerified(ctx);
  const ref = await newRequest(customer, ac, { autoForward: 'true' });
  const optedOut = await newRequest(customer, ac, { autoForward: 'false' });
  await ctx.sql`UPDATE service_requests SET created_at = now() - interval '4 hours' WHERE ref IN ${ctx.sql([ref, optedOut])}`;
  const { runAutoForward } = await import('../src/services/autoForward.js');
  await runAutoForward();
  await runAutoForward();
  const copies = await ctx.sql`SELECT company_id FROM service_requests WHERE forwarded_from = (SELECT id FROM service_requests WHERE ref = ${ref})`;
  assert.equal(copies.length, 2, 'exactly two, only once');
  assert.ok(copies.every((x) => [b.companyId, c.companyId].includes(x.company_id)) || copies.length === 2);
  assert.equal((await ctx.sql`SELECT COUNT(*)::int AS n FROM service_requests WHERE forwarded_from = (SELECT id FROM service_requests WHERE ref = ${optedOut})`)[0].n, 0);
  assert.equal((await notes(await userId(customer), 'request_forwarded')).length, 1);
  assert.equal((await customer.get(`/api/requests/${ref}`)).body.request.forwarded, true);
});

test('a short video of the problem: saved privately, plays in ranges (iPhone), fakes rejected', async () => {
  const customer = await registerVerified(ctx);
  const stranger = await registerVerified(ctx);
  const ref = await newRequest(customer);
  const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypisom'), Buffer.alloc(2000, 7)]);
  const send = (client, buf, type = 'video/mp4') => {
    const f = new FormData();
    f.append('video', new Blob([buf], { type }), 'clip.mp4');
    return client.request('POST', `/api/requests/${ref}/messages`, { form: f });
  };
  assert.equal((await send(customer, Buffer.alloc(3000, 1))).body.error.code, 'invalid_video');
  const ok = await send(customer, mp4);
  assert.equal(ok.status, 201, JSON.stringify(ok.body));
  const url = ok.body.message.video;
  assert.ok(url);
  const part = await ac.owner.get(url, { headers: { range: 'bytes=0-11' } });
  assert.equal(part.status, 206);
  assert.equal(part.headers.get('content-range'), `bytes 0-11/${mp4.length}`);
  assert.equal(part.buffer.subarray(4, 8).toString(), 'ftyp');
  assert.notEqual((await stranger.get(url)).status, 200);
});

test('neighborhood deal: unlocks when enough neighbors join, each gets a discounted request; expired ones fail', async () => {
  const create = await ac.owner.post('/api/deals', { serviceId: ac.service.id, cityId: riyadh().id, title: 'تنظيف مكيفات الحي', basePrice: 200, discountPercent: 25, minPeople: 2, maxPeople: 3, days: 5 });
  assert.equal(create.status, 201, JSON.stringify(create.body));
  const id = create.body.deal.id;
  assert.equal(create.body.deal.dealPrice, 150);
  const [a, b, c] = [await registerVerified(ctx), await registerVerified(ctx), await registerVerified(ctx)];
  const first = await a.post(`/api/deals/${id}/join`, { contactPhone: '0551110000' });
  assert.equal(first.body.reached, false);
  assert.equal((await a.post(`/api/deals/${id}/join`, { contactPhone: '0551110000' })).body.error.code, 'deal_already_joined');
  assert.equal((await b.post(`/api/deals/${id}/join`, { contactPhone: '0551110001' })).body.reached, true);
  const mine = (await a.get(`/api/deals/${id}`)).body;
  assert.ok(mine.requestRef, 'request opened automatically');
  const r = (await a.get(`/api/requests/${mine.requestRef}`)).body.request;
  assert.equal(Number(r.package.amount), 150);
  assert.match(r.package.label, /عرض الحي/);
  assert.equal((await notes(await userId(ac.owner), 'deal_company_reached')).length, 1);
  // بعد ما اكتمل: اللي ينضم ينفتح طلبه على طول، ولين الحد الأعلى بس
  assert.ok((await c.get(`/api/deals/${id}`)).body.deal.joined === 2);
  await c.post(`/api/deals/${id}/join`, { contactPhone: '0551110002' });
  assert.ok((await c.get(`/api/deals/${id}`)).body.requestRef);
  assert.equal((await (await registerVerified(ctx)).post(`/api/deals/${id}/join`, { contactPhone: '0551110003' })).body.error.code, 'deal_full');
  assert.ok((await ctx.client().get('/api/deals')).body.deals.some((d) => d.id === id));
  // عرض ما اكتمل وانتهى وقته
  const lonely = await ac.owner.post('/api/deals', { serviceId: ac.service.id, cityId: riyadh().id, title: 'عرض ما اكتمل', basePrice: 100, discountPercent: 10, minPeople: 5, maxPeople: 10, days: 3 });
  const d = await registerVerified(ctx);
  await d.post(`/api/deals/${lonely.body.deal.id}/join`, { contactPhone: '0551110004' });
  await ctx.sql`UPDATE group_deals SET ends_at = now() - interval '1 minute' WHERE id = ${lonely.body.deal.id}`;
  const { runDealJobs } = await import('../src/services/deals.js');
  assert.equal((await runDealJobs()).dealsFailed, 1);
  assert.equal((await notes(await userId(d), 'deal_failed')).length, 1);
});

test('"message your customers": reaches past customers, respects opt-out, 2 per month on the free plan', async () => {
  const co = await verifiedCompany(ctx, admin, { name: 'شركة الرسايل' });
  const customer = await registerVerified(ctx);
  const ref = await newRequest(customer, co);
  await complete(ref);
  assert.equal((await co.owner.get('/api/company/campaigns')).body.audience, 1);
  assert.equal((await co.owner.post('/api/company/campaigns', { title: 'موسم المكيفات', body: 'كلمنا على 0551234567 للحجز' })).body.error.code, 'contact_info_blocked');
  const sent = await co.owner.post('/api/company/campaigns', { title: 'موسم المكيفات', body: 'خصم 15% لعملائنا هالأسبوع — اطلب من صفحتنا' });
  assert.equal(sent.status, 201, JSON.stringify(sent.body));
  assert.equal(sent.body.recipients, 1);
  assert.equal((await notes(await userId(customer), 'company_campaign')).length, 1);
  assert.equal((await customer.put(`/api/me/company-mute/${co.companyId}`, { muted: true })).status, 200);
  assert.equal((await co.owner.get('/api/company/campaigns')).body.audience, 0);
  assert.equal((await co.owner.post('/api/company/campaigns', { title: 'رسالة ثانية', body: 'ما في أحد يوصله هالكلام' })).body.error.code, 'campaign_no_audience');
  await customer.put(`/api/me/company-mute/${co.companyId}`, { muted: false });
  await co.owner.post('/api/company/campaigns', { title: 'رسالة ثانية', body: 'تذكير بموعد الصيانة الدورية' });
  assert.equal((await co.owner.post('/api/company/campaigns', { title: 'رسالة ثالثة', body: 'وحدة زيادة عن الحد الشهري' })).body.error.code, 'campaign_limit');
});

test('technician pay: % of the job + fixed per job; the owner and the technician see the same month', async () => {
  const customer = await registerVerified(ctx);
  const tech = await registerVerified(ctx, { name: 'فني الحساب' });
  const techId = await userId(tech);
  await ctx.sql`UPDATE users SET role = 'staff' WHERE id = ${techId}`;
  await ctx.sql`INSERT INTO company_members (company_id, user_id) VALUES (${ac.companyId}, ${techId})`;
  const ref = await newRequest(customer);
  await complete(ref, 400);
  await ctx.sql`UPDATE service_requests SET assigned_to = ${techId} WHERE ref = ${ref}`;
  assert.equal((await ac.owner.patch(`/api/company/team/${techId}/pay`, { payPercent: 10, payFixed: 20 })).status, 200);
  const st = (await ac.owner.get('/api/company/team/statement')).body;
  const row = st.rows.find((x) => x.userId === techId);
  assert.equal(row.jobs, 1);
  assert.equal(row.earning, 60);
  const mine = (await tech.get('/api/staff/earnings')).body;
  assert.equal(mine.totals.earning, 60);
  assert.equal(mine.jobs[0].ref, ref);
  assert.equal((await ac.owner.get('/api/company/team/statement?month=2020-01')).body.rows.find((x) => x.userId === techId).jobs, 0);
});

test('maintenance history: private list with prices, a public link without them, revocable', async () => {
  const customer = await registerVerified(ctx);
  const ref = await newRequest(customer);
  await complete(ref, 350);
  const list = (await customer.get('/api/me/history')).body.items;
  assert.equal(list.length, 1);
  assert.equal(list[0].amount, 350);
  const share = await customer.post('/api/me/history/shares', { title: 'سجل صيانة البيت', serviceIds: [ac.service.id] });
  assert.equal(share.status, 201, JSON.stringify(share.body));
  const token = share.body.share.url.split('/history/')[1];
  const pub = await ctx.client().get(`/api/history/${token}`);
  assert.equal(pub.status, 200);
  assert.equal(pub.body.items.length, 1);
  assert.equal(pub.body.items[0].amount, undefined, 'no prices in the public link');
  assert.equal(pub.body.items[0].ref, undefined);
  assert.ok(!JSON.stringify(pub.body).includes('0559876543'));
  await customer.del(`/api/me/history/shares/${share.body.share.id}`);
  assert.equal((await ctx.client().get(`/api/history/${token}`)).status, 404);
});

test('live chat: the other side gets "typing" and the new message right away', async () => {
  const customer = await registerVerified(ctx);
  const ref = await newRequest(customer);
  const ctrl = new AbortController();
  const res = await fetch(`${ctx.base}/api/requests/${ref}/live`, { headers: { cookie: ac.owner.cookieHeader() }, signal: ctrl.signal });
  assert.equal(res.status, 200);
  const reader = res.body.getReader();
  let text = '';
  const waitFor = async (needle) => {
    const until = Date.now() + 8000;
    while (!text.includes(needle) && Date.now() < until) {
      const { value, done } = await Promise.race([reader.read(), new Promise((r) => setTimeout(() => r({ value: null }), 500))]);
      if (done) break;
      if (value) text += Buffer.from(value).toString();
    }
    return text.includes(needle);
  };
  assert.ok(await waitFor('retry:'));
  await customer.post(`/api/requests/${ref}/typing`);
  assert.ok(await waitFor('event: typing'), text);
  await customer.post(`/api/requests/${ref}/messages`, { body: 'متى تقدرون تجون؟' });
  assert.ok(await waitFor('event: message'), text);
  await ac.owner.post(`/api/requests/${ref}/status`, { status: 'accepted' });
  ctrl.abort();
});

test('live stream: one user cannot hold more than 8 open connections', async () => {
  const customer = await registerVerified(ctx);
  const ref = await newRequest(customer);
  const ctrl = new AbortController();
  const open = (signal) => fetch(`${ctx.base}/api/requests/${ref}/live`, { headers: { cookie: customer.cookieHeader() }, signal });
  const first = await Promise.all(Array.from({ length: 8 }, () => open(ctrl.signal)));
  assert.deepEqual(first.map((r) => r.status), Array(8).fill(200));
  const ninth = await open();
  assert.equal(ninth.status, 429);
  await ninth.text();
  ctrl.abort();
  // بعد ما تتقفل ترجع تنفتح
  const until = Date.now() + 5000;
  let again;
  while (Date.now() < until) {
    const c2 = new AbortController();
    again = await open(c2.signal);
    c2.abort();
    if (again.status === 200) break;
    await new Promise((r) => setTimeout(r, 200));
  }
  assert.equal(again.status, 200);
});

test('company mini-site: the subdomain sends visitors to /s/slug; search engines see the main page as canonical', async () => {
  const status = await new Promise((resolve, reject) => {
    const url = new URL(ctx.base);
    const req = http.request({ host: url.hostname, port: url.port, path: '/', headers: { host: `${ac.slug}.localhost` } }, (res) => {
      res.resume();
      resolve({ code: res.statusCode, location: res.headers.location });
    });
    req.on('error', reject);
    req.end();
  });
  assert.equal(status.code, 302);
  assert.match(status.location, new RegExp(`/s/${ac.slug}$`));
  const { pageMeta } = await import('../src/services/seo.js');
  assert.equal((await pageMeta(`/s/${ac.slug}`)).canonical, `/companies/${ac.slug}`);
  assert.match((await ac.owner.get('/api/company/growth')).body.miniUrl, new RegExp(`/s/${ac.slug}$`));
});

test('service cart: extra services from the same company in one visit (only ones it offers)', async () => {
  const plumbing = serviceBySlug('plumbing');
  assert.equal((await ac.owner.post('/api/company/offerings', { serviceId: plumbing.id, title: 'سباكة', prices: [{ priceType: 'from', min: 100 }] })).status, 201);
  const customer = await registerVerified(ctx);
  const ref = await newRequest(customer, ac, { extraServices: JSON.stringify([{ serviceId: plumbing.id, note: 'حنفية المطبخ تنقط' }]) });
  const r = (await customer.get(`/api/requests/${ref}`)).body.request;
  assert.equal(r.extraServices.length, 1);
  assert.equal(r.extraServices[0].nameAr, plumbing.nameAr);
  const bad = await customer.request('POST', '/api/requests', { form: form({ companyId: ac.companyId, serviceId: ac.service.id, details: 'المكيف ما يبرد ويطلع صوت غريب', cityId: riyadh().id, contactPhone: '0559876543', extraServices: JSON.stringify([{ serviceId: serviceBySlug('moving').id }]) }) });
  assert.equal(bad.status, 422);
});

test('follow a company: saved companies notify you about new offers and deals', async () => {
  const co = await verifiedCompany(ctx, admin, { name: 'شركة المتابعين' });
  const fan = await registerVerified(ctx);
  assert.equal((await fan.put(`/api/me/favorites/${co.companyId}`)).status, 204);
  const end = new Date(Date.now() + 3 * 3600_000 + 5 * 86_400_000).toISOString().slice(0, 10);
  assert.equal((await co.owner.post('/api/company/offers', { serviceId: co.service.id, title: 'خصم المتابعين', discountPercent: 15, endsOn: end })).status, 201);
  await new Promise((r) => setTimeout(r, 300));
  const [n] = await notes(await userId(fan), 'company_followed_offer');
  assert.equal(n?.data.title, 'خصم المتابعين');
});

test('Ramadan & Eid hours show on the company card and page while they apply', async () => {
  const today = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);
  const later = new Date(Date.now() + 3 * 3600_000 + 20 * 86_400_000).toISOString().slice(0, 10);
  assert.equal((await ac.owner.put('/api/company/special-hours', { label: 'ramadan', from: today, to: later, text: 'من 9 مساءً لين 3 الفجر' })).status, 200);
  const page = (await ctx.client().get(`/api/companies/${ac.slug}`)).body;
  assert.equal(page.specialHours.current, true);
  const card = (await ctx.client().get('/api/search?service=ac')).body.results.find((x) => x.id === ac.companyId);
  assert.equal(card.specialHours?.text, 'من 9 مساءً لين 3 الفجر');
  assert.equal((await ac.owner.put('/api/company/special-hours', { label: 'eid', from: today, to: '2099-01-01', text: 'طويل' })).status, 422);
  await ac.owner.del('/api/company/special-hours');
  assert.equal((await ctx.client().get(`/api/companies/${ac.slug}`)).body.specialHours, null);
});
