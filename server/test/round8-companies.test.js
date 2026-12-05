// الجولة 8 — الشركات: الباقات، "يرد خلال ساعة"، الإجازة، حسابات الفنيين، عرض السعر بالبنود، سجل العملاء، قبل وبعد، QR
import { test, before, after } from 'node:test';
import { setup, assert, createAdmin, verifiedCompany, registerVerified, makeImage, uniqueEmail } from './helpers.js';

let ctx;
let admin;
let company;
let catalog;

before(async () => {
  ctx = await setup();
  admin = await createAdmin(ctx);
  company = await verifiedCompany(ctx, admin, { name: 'مؤسسة الفريق للتكييف' });
  catalog = (await ctx.client().get('/api/catalog')).body;
});
after(async () => {
  await ctx.close();
});

const riyadh = () => catalog.cities.find((c) => c.slug === 'riyadh');
const form = (fields) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.append(k, String(v));
  return f;
};
const fields = (extra = {}) => ({ companyId: company.companyId, serviceId: company.service.id, details: 'أبي تنظيف مكيف سبليت في غرفة النوم', cityId: riyadh().id, contactPhone: '0559876543', ...extra });
async function newRequest(customer, extra) {
  const res = await customer.request('POST', '/api/requests', { form: form(fields(extra)) });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.ref;
}

test('packages: a fixed price with "what’s included" can be ordered directly and is saved with the request', async () => {
  const offerings = (await company.owner.get('/api/company/offerings')).body.offerings;
  const o = offerings[0];
  const res = await company.owner.patch(`/api/company/offerings/${o.id}`, {
    serviceId: o.serviceId,
    title: 'تنظيف مكيف',
    prices: [
      { label: 'سبليت', priceType: 'fixed', min: 150, includes: 'تنظيف الفلاتر والوحدة الخارجية وفحص الفريون' },
      { priceType: 'quote' },
    ],
  });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const pub = (await ctx.client().get(`/api/companies/${company.slug}`)).body;
  const price = pub.offerings[0].prices[0];
  assert.equal(price.includes, 'تنظيف الفلاتر والوحدة الخارجية وفحص الفريون');

  const customer = await registerVerified(ctx, { name: 'عميل الباقة' });
  const ref = await newRequest(customer, { priceId: price.id });
  const view = (await company.owner.get(`/api/requests/${ref}`)).body.request;
  assert.equal(view.package.label, 'تنظيف مكيف — سبليت');
  assert.equal(Number(view.package.amount), 150);
  // سعر "حسب المعاينة" ما ينطلب كباقة
  const bad = await customer.request('POST', '/api/requests', { form: form(fields({ priceId: pub.offerings[0].prices[1].id })) });
  assert.equal(bad.status, 422);
});

test('vacation mode pauses requests until the return date and shows on the card', async () => {
  const until = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
  assert.equal((await company.owner.patch('/api/company', { vacationUntil: '2020-01-01' })).status, 422);
  assert.equal((await company.owner.patch('/api/company', { vacationUntil: until, vacationNote: 'إجازة العيد' })).status, 200);
  const pub = (await ctx.client().get(`/api/companies/${company.slug}`)).body.company;
  assert.equal(pub.vacationUntil, until);
  assert.equal(pub.vacationNote, 'إجازة العيد');
  const card = (await ctx.client().get('/api/search?service=ac&city=riyadh')).body.results.find((c) => c.slug === company.slug);
  assert.equal(card.vacationUntil, until);
  assert.equal((await ctx.client().get('/api/search?service=ac&city=riyadh&accepting=1')).body.results.some((c) => c.slug === company.slug), false);

  const customer = await registerVerified(ctx, { name: 'عميل الإجازة' });
  const res = await customer.request('POST', '/api/requests', { form: form(fields()) });
  assert.equal(res.status, 409);
  assert.equal(res.body.error.code, 'company_on_vacation');
  assert.equal(res.body.error.until, until);
  assert.equal((await company.owner.patch('/api/company', { vacationUntil: null })).status, 200);
  await newRequest(customer);
});

test('"replies within an hour" badge comes from the real response times', async () => {
  const { refreshResponseTimes } = await import('../src/services/companyStats.js');
  const customer = await registerVerified(ctx, { name: 'عميل السرعة' });
  for (let i = 0; i < 3; i++) {
    const ref = await newRequest(customer);
    await company.owner.post(`/api/requests/${ref}/status`, { status: 'accepted' });
  }
  await refreshResponseTimes();
  const card = (await ctx.client().get('/api/search?service=ac&city=riyadh')).body.results.find((c) => c.slug === company.slug);
  assert.equal(card.fastReply, true);
  // بطء: كل الطلبات انقبلت بعد 5 ساعات
  await ctx.sql`UPDATE service_requests SET created_at = created_at - interval '5 hours' WHERE company_id = ${company.companyId}`;
  await refreshResponseTimes();
  const slow = (await ctx.client().get(`/api/companies/${company.slug}`)).body.company;
  assert.equal(slow.fastReply, false);
  assert.ok(slow.responseMinutes >= 290);
});

test('team: the owner adds a technician, assigns a job, and the technician only sees their own jobs', async () => {
  const email = uniqueEmail('tech');
  const added = await company.owner.post('/api/company/team', { name: 'أحمد الفني', email, title: 'فني تكييف' });
  assert.equal(added.status, 201, JSON.stringify(added.body));
  assert.match(added.body.inviteLink, /reset-password\?token=/);
  assert.equal(added.body.team[0].joined, false);
  assert.equal((await company.owner.post('/api/company/team', { name: 'تكرار', email })).status, 422, 'email taken');

  // الفني يفعّل حسابه من رابط الدعوة ويدخل
  const token = decodeURIComponent(new URL(added.body.inviteLink).searchParams.get('token'));
  const tech = ctx.client();
  assert.equal((await tech.post('/api/auth/reset-password', { token, password: 'Tech-Strong-Pass-91' })).status, 200);
  const login = await tech.post('/api/auth/login', { email, password: 'Tech-Strong-Pass-91' });
  assert.equal(login.status, 200, JSON.stringify(login.body));
  assert.equal(login.body.user.role, 'staff');
  assert.equal(login.body.user.team.slug, company.slug);
  assert.equal((await tech.get('/api/company')).status, 403, 'no access to the company dashboard');

  const customer = await registerVerified(ctx, { name: 'عميل الفني' });
  const ref = await newRequest(customer);
  const other = await newRequest(customer);
  assert.equal((await tech.get(`/api/requests/${ref}`)).status, 404, 'not assigned yet');
  await company.owner.post(`/api/requests/${ref}/status`, { status: 'accepted' });
  const techId = added.body.team[0].userId;
  const assigned = await company.owner.post(`/api/requests/${ref}/assign`, { userId: techId });
  assert.equal(assigned.status, 200, JSON.stringify(assigned.body));
  assert.equal(assigned.body.request.assignee.name, 'أحمد الفني');
  const note = (await tech.get('/api/me/notifications')).body.notifications.find((n) => n.type === 'request_assigned');
  assert.equal(note.link, `/team/jobs/${ref}`);

  const jobs = (await tech.get('/api/staff/jobs')).body.jobs;
  assert.deepEqual(jobs.map((j) => j.ref), [ref]);
  const view = (await tech.get(`/api/requests/${ref}`)).body.request;
  assert.equal(view.staff, true);
  assert.deepEqual(view.allowedActions, ['in_progress']);
  assert.equal(view.canQuote, false);
  assert.equal(view.canAssign, false);
  assert.equal(view.contactPhone, null, 'no phone before an in-app payment');
  assert.equal((await tech.get(`/api/requests/${other}`)).status, 404);
  assert.equal((await tech.post(`/api/requests/${ref}/quote`, { amount: 100 })).status, 403);
  assert.equal((await tech.post(`/api/requests/${ref}/assign`, { userId: null })).status, 403);
  assert.equal((await tech.post(`/api/requests/${ref}/on-the-way`, { eta: 20 })).status, 200);
  assert.equal((await tech.post(`/api/requests/${ref}/status`, { status: 'in_progress' })).status, 200);
  assert.equal((await tech.post(`/api/requests/${ref}/status`, { status: 'completed' })).status, 200);
  const ownerNotes = (await company.owner.get('/api/me/notifications')).body.notifications;
  assert.ok(ownerNotes.some((n) => n.type === 'staff_update' && n.data.ref === ref));
  // العميل يشوف اسم الفني
  assert.equal((await customer.get(`/api/requests/${ref}`)).body.request.technician.name, 'أحمد الفني');

  // صاحب الشركة يشيله: حسابه يتوقف
  const removed = await company.owner.del(`/api/company/team/${techId}`);
  assert.equal(removed.status, 200);
  assert.equal(removed.body.team.length, 0);
  assert.equal((await tech.get('/api/staff/jobs')).status, 401);
  assert.equal((await ctx.client().post('/api/auth/login', { email, password: 'Tech-Strong-Pass-91' })).status >= 400, true);
});

test('itemized quote with 15% VAT added: totals are computed on the server', async () => {
  const customer = await registerVerified(ctx, { name: 'عميل العرض' });
  const ref = await newRequest(customer);
  const res = await company.owner.post(`/api/requests/${ref}/quote`, {
    items: [
      { label: 'تنظيف مكيف سبليت', qty: 2, price: 100 },
      { label: 'تعبئة فريون', qty: 1, price: 150 },
    ],
    vat: 'added',
    validDays: 7,
    note: 'يشمل ضمان شهر',
  });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const q = res.body.request.quote;
  assert.equal(q.subtotal, 350);
  assert.equal(q.vatAmount, 52.5);
  assert.equal(q.total, 402.5);
  assert.equal(Number(q.amount), 402.5);
  assert.equal(q.validDays, 7);
  assert.equal(q.items[0].total, 200);
  const mine = (await customer.get(`/api/requests/${ref}`)).body.request;
  assert.equal(mine.quote.items.length, 2);
  assert.equal(mine.company.crNumber.length, 10);
  // شامل الضريبة: الإجمالي نفس المجموع
  const inc = await company.owner.post(`/api/requests/${ref}/quote`, { items: [{ label: 'تنظيف', qty: 1, price: 115 }], vat: 'included' });
  assert.equal(inc.body.request.quote.total, 115);
  assert.equal(inc.body.request.quote.vatAmount, 15);
  assert.equal((await company.owner.post(`/api/requests/${ref}/quote`, { vat: 'none' })).status, 422, 'amount or items required');
});

test('customers list: repeat customers, private notes, and the phone only after an accepted request', async () => {
  // سجل العملاء من مزايا Pro
  assert.equal((await company.owner.get('/api/company/customers')).body.error.code, 'pro_required');
  assert.equal((await admin.post(`/api/admin/companies/${company.companyId}/plan`, { action: 'grant', planCode: 'pro_monthly', amount: 150, note: 'اختبار' })).status, 200);
  const customer = await registerVerified(ctx, { name: 'سعد العميل المتكرر' });
  await newRequest(customer);
  const ref2 = await newRequest(customer);
  let list = (await company.owner.get('/api/company/customers?q=سعد')).body.customers;
  assert.equal(list.length, 1);
  assert.equal(list[0].requests, 2);
  assert.equal(list[0].repeat, true);
  const id = list[0].id;
  let detail = (await company.owner.get(`/api/company/customers/${id}`)).body;
  assert.equal(detail.customer.phone, null, 'not accepted yet → no phone');
  await company.owner.post(`/api/requests/${ref2}/status`, { status: 'accepted' });
  detail = (await company.owner.get(`/api/company/customers/${id}`)).body;
  assert.equal(detail.customer.phone, null, 'accepted but not paid inside Fazaa → still no phone');
  await ctx.sql`UPDATE service_requests SET pay_status = 'held' WHERE ref = ${ref2}`;
  detail = (await company.owner.get(`/api/company/customers/${id}`)).body;
  assert.ok(detail.customer.phone, 'paid inside Fazaa → phone shows');
  assert.equal((await company.owner.put(`/api/company/customers/${id}/note`, { note: 'يفضّل الزيارة بعد العصر' })).status, 200);
  list = (await company.owner.get('/api/company/customers')).body.customers;
  assert.equal(list.find((c) => c.id === id).note, 'يفضّل الزيارة بعد العصر');
  const other = await verifiedCompany(ctx, admin, { name: 'شركة غريبة للسباكة', serviceSlug: 'plumbing' });
  assert.ok([403, 404].includes((await other.owner.get(`/api/company/customers/${id}`)).status), 'another company cannot see this customer');
  assert.ok([403, 404].includes((await other.owner.put(`/api/company/customers/${id}/note`, { note: 'x' })).status));
});

test('before & after: two photos saved as a pair, shown together on the public page; QR visits are counted', async () => {
  const f = new FormData();
  for (const color of [1, 2]) {
    const img = await makeImage(320 + color, 240, 'jpeg');
    f.append('photos', new Blob([img.buffer], { type: img.type }), img.name);
  }
  f.append('caption', 'تنظيف مكيف قبل وبعد');
  const res = await company.owner.request('POST', '/api/company/gallery/pair', { form: f });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const pub = (await ctx.client().get(`/api/companies/${company.slug}`)).body.gallery;
  const beforeImg = pub.find((g) => g.kind === 'before');
  const afterImg = pub.find((g) => g.kind === 'after');
  assert.equal(afterImg.pairOf, beforeImg.id);
  const one = new FormData();
  const img = await makeImage();
  one.append('photos', new Blob([img.buffer], { type: img.type }), img.name);
  assert.equal((await company.owner.request('POST', '/api/company/gallery/pair', { form: one })).status, 400, 'needs two photos');

  assert.equal((await ctx.client().post(`/api/companies/${company.slug}/events`, { type: 'qr' })).status, 204);
  const stats = (await company.owner.get('/api/company/stats')).body;
  assert.equal(stats.totals.qr, 1);
});
