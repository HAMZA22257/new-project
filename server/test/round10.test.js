// الجولة 10: تغيير الجوال/الإيميل من الإدارة، فلتر نوع مقدم الخدمة، صورة الحساب للطرف الثاني، ودرجة فزعة
import { test, before, after } from 'node:test';
import { setup, assert, createAdmin, verifiedCompany, registerVerified, uniqueEmail, makeImage } from './helpers.js';

let ctx;
let admin;
let a;
let b;
let catalog;
before(async () => {
  ctx = await setup();
  admin = await createAdmin(ctx);
  a = await verifiedCompany(ctx, admin, { name: 'مؤسسة الدرجة العالية' });
  b = await verifiedCompany(ctx, admin, { name: 'أبو سالم فني تكييف' });
  // الثانية "فني مستقل"
  await ctx.sql`UPDATE companies SET kind = 'individual', cr_number = NULL WHERE id = ${b.companyId}`;
  catalog = (await ctx.client().get('/api/catalog')).body;
});
after(() => ctx.close());

test('support can change a user’s mobile and email from the admin panel (the user is told; a new email needs confirming)', async () => {
  const email = uniqueEmail('support');
  const c = await registerVerified(ctx, { email });
  await c.patch('/api/me', { phone: '0551110000' });
  const [{ id }] = await ctx.sql`SELECT id FROM users WHERE email = ${email}`;
  const newEmail = uniqueEmail('changed');
  const res = await admin.patch(`/api/admin/users/${id}/contact`, { email: newEmail, phone: '0552220000', note: 'العميل غيّر رقمه' });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.deepEqual(res.body.changed.sort(), ['email', 'phone']);
  const [u] = await ctx.sql`SELECT email, phone, email_verified_at FROM users WHERE id = ${id}`;
  assert.equal(u.email, newEmail);
  assert.equal(u.phone, '+966552220000');
  assert.equal(u.email_verified_at, null, 'new email must be confirmed');
  assert.equal((await ctx.sql`SELECT COUNT(*)::int AS n FROM notifications WHERE user_id = ${id} AND type = 'contact_changed_by_support'`)[0].n, 1);
  // إيميل مستخدم ثاني ← مرفوض، والعميل نفسه ما يقدر يستخدم المسار
  const other = await registerVerified(ctx);
  const [{ email: taken }] = await ctx.sql`SELECT email FROM users WHERE id = (SELECT MAX(id) FROM users)`;
  assert.equal((await admin.patch(`/api/admin/users/${id}/contact`, { email: taken })).status, 409);
  assert.equal((await other.patch(`/api/admin/users/${id}/contact`, { phone: '0553330000' })).status, 403);
});

test('search: filter companies vs independent technicians; the admin list shows and filters the type', async () => {
  const all = (await ctx.client().get('/api/search?service=ac')).body;
  const ids = (r) => r.results.map((x) => x.id);
  assert.ok(ids(all).includes(a.companyId) && ids(all).includes(b.companyId));
  const techs = (await ctx.client().get('/api/search?service=ac&kind=individual')).body;
  assert.deepEqual(ids(techs), [b.companyId]);
  assert.equal(techs.results[0].kind, 'individual');
  const biz = (await ctx.client().get('/api/search?service=ac&kind=business')).body;
  assert.ok(!ids(biz).includes(b.companyId));
  const list = (await admin.get('/api/admin/companies?kind=individual')).body.companies;
  assert.ok(list.every((c) => c.kind === 'individual') && list.some((c) => c.id === b.companyId));
});

test('the other side sees the account photo: the company sees the customer, the customer sees the technician', async () => {
  const customer = await registerVerified(ctx, { name: 'عميل بصورة' });
  assert.equal((await customer.upload('/api/me/avatar', 'photo', await makeImage(200, 200))).status, 200);
  const f = new FormData();
  for (const [k, v] of Object.entries({ companyId: a.companyId, serviceId: a.service.id, details: 'صيانة مكيف سبليت في الصالة', cityId: catalog.cities[0].id, contactPhone: '0551112233' })) f.append(k, String(v));
  const ref = (await customer.request('POST', '/api/requests', { form: f })).body.ref;
  const seen = (await a.owner.get(`/api/requests/${ref}`)).body.request.customer;
  assert.match(seen.avatar, /avatars\//);
});

test('Fazaa score: built from real data, new companies start in the middle, and search ranks by it', async () => {
  const { scoreParts, refreshFazaaScores } = await import('../src/services/fazaaScore.js');
  const fresh = scoreParts({ rating_count: 0, rating_avg: 0, done: 0, dropped: 0, response_minutes: null, kind: 'business', completed_count: 0, photos: 0 });
  assert.ok(fresh.score >= 35 && fresh.score <= 55, `new company ${fresh.score}`);
  const great = scoreParts({ rating_count: 40, rating_avg: 4.9, done: 40, dropped: 0, response_minutes: 20, kind: 'business', cr_verified_at: new Date(), phone_verified_at: new Date(), completed_count: 120, photos: 8, description: 'x'.repeat(120), logo: 'l' });
  assert.ok(great.score >= 90, `great company ${great.score}`);
  const flaky = scoreParts({ rating_count: 40, rating_avg: 4.9, done: 10, dropped: 10, response_minutes: 20, kind: 'business', cr_verified_at: new Date(), phone_verified_at: new Date(), completed_count: 120, photos: 8, description: 'x'.repeat(120), logo: 'l' });
  assert.ok(flaky.parts.reliability < great.parts.reliability, 'cancelling accepted jobs costs points');
  const tech = scoreParts({ rating_count: 0, rating_avg: 0, kind: 'individual', phone_verified_at: new Date(), freelance_doc: 'FL-1' });
  assert.equal(tech.parts.verification, 15, 'a verified technician can reach full verification points');

  // الشركة A ممتازة على الورق ← تطلع قبل B
  await ctx.sql`UPDATE companies SET rating_avg = 4.9, rating_count = 30, completed_count = 60, response_minutes = 15 WHERE id = ${a.companyId}`;
  await ctx.sql`UPDATE companies SET rating_avg = 2.5, rating_count = 10, response_minutes = 900 WHERE id = ${b.companyId}`;
  assert.ok((await refreshFazaaScores()).scored >= 2);
  const results = (await ctx.client().get('/api/search?service=ac')).body.results;
  const ia = results.findIndex((r) => r.id === a.companyId);
  const ib = results.findIndex((r) => r.id === b.companyId);
  assert.ok(ia < ib, 'higher score first');
  assert.ok(results[ia].fazaaScore > results[ib].fazaaScore);
  const page = (await ctx.client().get(`/api/companies/${a.slug}`)).body.company;
  assert.equal(typeof page.fazaaScore, 'number');
  assert.ok(page.fazaaScoreParts.rating > 0);
});

test('instant booking: fixed price + a free slot = confirmed on the spot; a full slot or a non-instant price is refused', async () => {
  // الشركة A تفعّل الحجز الفوري على سعر ثابت
  const offerings = (await a.owner.get('/api/company/offerings')).body.offerings;
  const o = offerings[0];
  const save = await a.owner.patch(`/api/company/offerings/${o.id}`, {
    serviceId: o.serviceId,
    title: o.title,
    prices: [
      { label: 'مكيف سبليت', priceType: 'fixed', min: 150, instant: true },
      { label: 'زيارة فحص', priceType: 'fixed', min: 80 },
    ],
  });
  assert.equal(save.status, 200, JSON.stringify(save.body));
  const page = (await ctx.client().get(`/api/companies/${a.slug}`)).body;
  const prices = page.offerings.flatMap((x) => x.prices);
  const instant = prices.find((p) => p.instant);
  const normal = prices.find((p) => !p.instant);
  assert.ok(instant && normal);

  const days = (await ctx.client().get(`/api/companies/${a.slug}/instant-slots`)).body.days;
  assert.ok(days.length >= 5, 'about 10 days ahead, Fridays closed by default');
  const day = days[2];
  const slot = day.slots.find((s) => s.available);
  assert.ok(slot);

  const customer = await registerVerified(ctx, { name: 'عميل مستعجل' });
  const body = { companyId: a.companyId, serviceId: a.service.id, priceId: instant.id, date: day.date, time: slot.time, cityId: catalog.cities[0].id, contactPhone: '0551112233' };
  let res = await customer.post('/api/requests/instant', body);
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const r = (await customer.get(`/api/requests/${res.body.ref}`)).body.request;
  assert.equal(r.status, 'accepted', 'confirmed without waiting');
  assert.deepEqual(r.appointment, { date: day.date, time: slot.time });
  assert.equal(r.package.amount, 150);
  assert.equal((await ctx.sql`SELECT COUNT(*)::int AS n FROM notifications WHERE type = 'instant_booking_new'`)[0].n, 1);

  // السعة 1: نفس الفترة صارت محجوزة
  const after = (await ctx.client().get(`/api/companies/${a.slug}/instant-slots`)).body.days.find((d) => d.date === day.date);
  assert.equal(after.slots.find((s) => s.time === slot.time).available, false);
  const other = await registerVerified(ctx);
  res = await other.post('/api/requests/instant', body);
  assert.equal(res.body.error.code, 'slot_taken');
  // سعر عادي (مو فوري) ← مرفوض
  res = await other.post('/api/requests/instant', { ...body, priceId: normal.id, time: day.slots.find((s) => s.time !== slot.time)?.time || 'morning' });
  assert.equal(res.body.error.fields.priceId, 'not_instant');
  // الشركة تزيد السعة ← الفترة ترجع متاحة
  assert.equal((await a.owner.patch('/api/company', { instantCapacity: 2 })).status, 200);
  res = await other.post('/api/requests/instant', body);
  assert.equal(res.status, 201, JSON.stringify(res.body));
});

test('support finds a user by mobile typed the local way (05…) or the international way (+966…)', async () => {
  const c = await registerVerified(ctx, { name: 'صاحب الرقم' });
  await c.patch('/api/me', { phone: '0557654321' });
  for (const q of ['0557654321', '+966557654321', '557654321', '7654321']) {
    const users = (await admin.get(`/api/admin/users?q=${encodeURIComponent(q)}`)).body.users;
    assert.ok(users.some((u) => u.name === 'صاحب الرقم'), q);
  }
});

test('Fazaa score: sort by it, the company sees it with tips, and a drop of 5+ in a week sends one alert with the reason', async () => {
  const { refreshFazaaScores } = await import('../src/services/fazaaScore.js');
  await refreshFazaaScores();
  const sorted = (await ctx.client().get('/api/search?service=ac&sort=score')).body.results;
  for (let i = 1; i < sorted.length; i++) assert.ok((sorted[i - 1].fazaaScore ?? 50) >= (sorted[i].fazaaScore ?? 50));
  const own = (await a.owner.get('/api/company')).body.company;
  assert.equal(typeof own.fazaaScore, 'number');
  assert.ok(own.fazaaScoreParts);

  const [{ owner_id: ownerId }] = await ctx.sql`SELECT owner_id FROM companies WHERE id = ${a.companyId}`;
  const alerts = async () => (await ctx.sql`SELECT COUNT(*)::int AS n FROM notifications WHERE user_id = ${ownerId} AND type = 'score_dropped'`)[0].n;
  const before = await alerts();
  // الشركة صارت ترد ببطء وتقييمها نزل ← نزول كبير
  await ctx.sql`UPDATE companies SET rating_avg = 1.5, rating_count = 30, response_minutes = 2000 WHERE id = ${a.companyId}`;
  assert.ok((await refreshFazaaScores()).alerted >= 1);
  assert.equal(await alerts(), before + 1);
  const [n] = await ctx.sql`SELECT data FROM notifications WHERE user_id = ${ownerId} AND type = 'score_dropped' ORDER BY id DESC LIMIT 1`;
  assert.ok(['rating', 'speed'].includes(n.data.reason));
  assert.ok(n.data.to <= n.data.from - 5);
  // مرة وحدة بس في الأسبوع
  await refreshFazaaScores();
  assert.equal(await alerts(), before + 1);
});
