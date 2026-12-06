// الفحص الشامل، الجزء ٥: طلبات الخدمة (الإنشاء، الحجز الفوري، عروض الأسعار، الحالة)
import { test, before, after } from 'node:test';
import { setup, assert, createAdmin, verifiedCompany, registerVerified } from './helpers.js';

let ctx;
let admin;
let a;
let b;
let catalog;
let instantPriceId;

before(async () => {
  ctx = await setup();
  admin = await createAdmin(ctx);
  a = await verifiedCompany(ctx, admin, { name: 'مؤسسة الفحص الخامس' });
  b = await verifiedCompany(ctx, admin, { name: 'مؤسسة المقارنة الخامسة' });
  catalog = (await ctx.client().get('/api/catalog')).body;
  await ctx.sql`UPDATE companies SET whatsapp = '+966551112233', instant_capacity = 20 WHERE id IN (${a.companyId}, ${b.companyId})`;
  await a.owner.put('/api/company/hours', { hours: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, isClosed: false, opens: '00:00', closes: '23:59' })) });
  const o = (await a.owner.get('/api/company/offerings')).body.offerings[0];
  const res = await a.owner.patch(`/api/company/offerings/${o.id}`, { serviceId: o.serviceId, title: o.title, prices: [{ label: 'سبليت', priceType: 'fixed', min: 150, instant: true }] });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  instantPriceId = (await a.owner.get('/api/company/offerings')).body.offerings[0].prices[0].id;
});
after(() => ctx.close());

const form = (fields) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) for (const x of [v].flat()) f.append(k, String(x));
  return f;
};
const city = () => catalog.cities.find((c) => c.slug === 'riyadh') || catalog.cities[0];

test('the company phone and WhatsApp reach the customer only after an in-app payment, like the public page', async () => {
  const customer = await registerVerified(ctx, { name: 'عميل يبحث عن الرقم' });
  const created = await customer.request('POST', '/api/requests', {
    form: form({ companyId: a.companyId, serviceId: a.service.id, cityId: city().id, details: 'أبي تنظيف مكيفين سبليت في البيت', contactPhone: '0553334445' }),
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const view = async (who) => (await who.get(`/api/requests/${created.body.ref}`)).body.request.company;
  assert.equal((await view(customer)).phone ?? null, null, 'no company phone before payment');
  assert.equal((await view(customer)).whatsapp ?? null, null, 'no company WhatsApp before payment');
  assert.ok((await view(a.owner)).phone, 'the company still sees its own number');

  const quotes = await customer.request('POST', '/api/requests/quotes', {
    form: form({ companyIds: [a.companyId, b.companyId], serviceId: a.service.id, cityId: city().id, details: 'أبي عروض أسعار لصيانة ثلاثة مكيفات', contactPhone: '0553334445' }),
  });
  assert.equal(quotes.status, 201, JSON.stringify(quotes.body));
  const group = (await customer.get(`/api/requests/quotes/${quotes.body.group}`)).body;
  assert.equal(group.quotes.length, 2);
  for (const q of group.quotes) {
    assert.equal(q.company.phone ?? null, null, 'the comparison page hides the phone');
    assert.equal(q.company.whatsapp ?? null, null, 'the comparison page hides WhatsApp');
  }

  await ctx.sql`UPDATE service_requests SET status = 'accepted', accepted_at = now(), pay_status = 'held' WHERE ref = ${created.body.ref}`;
  assert.ok((await view(customer)).phone, 'after the payment is held the customer gets the number');
  assert.ok((await view(customer)).whatsapp);
  await ctx.sql`UPDATE service_requests SET pay_status = 'none' WHERE ref = ${created.body.ref}`;

  const { setSetting, siteSetting } = await import('../src/services/settings.js');
  await setSetting('site.features', { ...(await siteSetting('features')), publicContacts: true });
  try {
    assert.ok((await view(customer)).phone, 'the owner switch for public contacts still shows it');
    assert.ok((await customer.get(`/api/requests/quotes/${quotes.body.group}`)).body.quotes[0].company.phone);
  } finally {
    await setSetting('site.features', { ...(await siteSetting('features')), publicContacts: false });
  }
});

test('a limited offer is not used up by a request that fails, and cannot be combined with a maintenance plan', async () => {
  const day = (n) => new Date(Date.now() + 3 * 3600_000 + n * 86_400_000).toISOString().slice(0, 10);
  const offer = await b.owner.post('/api/company/offers', { serviceId: b.service.id, title: 'عرض الافتتاح', offerPrice: 50, endsOn: day(7), maxUses: 2 });
  assert.equal(offer.status, 201, JSON.stringify(offer.body));
  const plan = await b.owner.post('/api/company/plans', { serviceId: b.service.id, title: 'صيانة سنوية', visits: 4, price: 800 });
  assert.equal(plan.status, 201, JSON.stringify(plan.body));
  const used = async () => (await ctx.sql`SELECT used_count FROM company_offers WHERE id = ${offer.body.offer.id}`)[0].used_count;
  const customer = await registerVerified(ctx, { name: 'عميل العرض المحدود' });
  const fields = { companyId: b.companyId, serviceId: b.service.id, cityId: city().id, details: 'أبي العرض على تنظيف المكيفات', contactPhone: '0553334445', offerId: offer.body.offer.id };

  // صورة تالفة: الطلب ينرفض، والعرض ما ينقص
  const broken = form(fields);
  broken.append('photos', new Blob([Buffer.from('not an image at all')], { type: 'image/png' }), 'x.png');
  const failed = await customer.request('POST', '/api/requests', { form: broken });
  assert.equal(failed.body.error.code, 'invalid_image', JSON.stringify(failed.body));
  assert.equal(await used(), 0, 'a failed request must not consume an offer use');

  // سعر العرض (50) ما يشتري باقة الأربع زيارات (800)
  const both = await customer.request('POST', '/api/requests', { form: form({ ...fields, planId: plan.body.plan.id }) });
  assert.equal(both.status, 422, JSON.stringify(both.body));
  assert.equal(await used(), 0);
  assert.equal((await ctx.sql`SELECT COUNT(*)::int AS n FROM request_schedules WHERE company_id = ${b.companyId}`)[0].n, 0);

  const ok = await customer.request('POST', '/api/requests', { form: form(fields) });
  assert.equal(ok.status, 201, JSON.stringify(ok.body));
  assert.equal(await used(), 1);
  assert.equal(Number((await customer.get(`/api/requests/${ok.body.ref}`)).body.request.package.amount), 50);
});

test('the quote of a suspended company cannot be chosen, and the other quotes stay open', async () => {
  const c = await verifiedCompany(ctx, admin, { name: 'مؤسسة توقفت بعد العرض' });
  const customer = await registerVerified(ctx, { name: 'عميل يقارن العروض' });
  const made = await customer.request('POST', '/api/requests/quotes', {
    form: form({ companyIds: [a.companyId, c.companyId], serviceId: a.service.id, cityId: city().id, details: 'أبي عروض أسعار لتركيب مكيفين', contactPhone: '0553334447' }),
  });
  assert.equal(made.status, 201, JSON.stringify(made.body));
  const [refA, refC] = made.body.refs;
  assert.equal((await a.owner.post(`/api/requests/${refA}/quote`, { amount: 300 })).status, 200);
  assert.equal((await c.owner.post(`/api/requests/${refC}/quote`, { amount: 100 })).status, 200);
  await ctx.sql`UPDATE companies SET status = 'suspended' WHERE id = ${c.companyId}`;
  const pick = await customer.post(`/api/requests/quotes/${made.body.group}/choose`, { ref: refC });
  assert.equal(pick.status, 409, JSON.stringify(pick.body));
  assert.equal(pick.body.error.code, 'company_suspended');
  assert.equal((await customer.get(`/api/requests/${refA}`)).body.request.status, 'new', 'the other quote is still open');
  assert.equal((await customer.post(`/api/requests/quotes/${made.body.group}/choose`, { ref: refA })).status, 200);
});

test('reports filed by the other side do not count toward the chat mute of the reported company', async () => {
  const rival = await registerVerified(ctx, { name: 'عميل كيدي' });
  const send = () => rival.request('POST', '/api/requests', { form: form({ companyId: b.companyId, serviceId: b.service.id, cityId: city().id, details: 'طلب وهمي لتسجيل بلاغ على الشركة', contactPhone: '0553334446' }) });
  let ref;
  for (let i = 0; i < 5; i++) {
    const made = await send();
    assert.equal(made.status, 201, JSON.stringify(made.body));
    ref = made.body.ref;
    if (i < 4) assert.equal((await rival.post(`/api/requests/${ref}/status`, { status: 'cancelled', reason: 'deal_outside' })).status, 200);
  }
  await ctx.sql`INSERT INTO chat_flags (user_id, request_id, kind, severity, source, reason)
    SELECT c.owner_id, sr.id, 'off_platform', 'high', 'report', 'اختبار' FROM service_requests sr JOIN companies c ON c.id = sr.company_id WHERE sr.ref = ${ref}`;
  // رسالة وحدة من الشركة تنرفض (كلمة قناة)، وبعدها رسالة عادية لازم توصل
  assert.equal((await b.owner.post(`/api/requests/${ref}/messages`, { body: 'كلمني واتساب' })).status, 422);
  const next = await b.owner.post(`/api/requests/${ref}/messages`, { body: 'نقدر نجيك بكرة العصر إن شاء الله' });
  assert.equal(next.status, 201, JSON.stringify(next.body));
});

test('parallel instant bookings cannot pass the limit of three open requests with one company', async () => {
  const customer = await registerVerified(ctx, { name: 'عميل يحجز كل المواعيد' });
  const days = (await ctx.client().get(`/api/companies/${a.slug}/instant-slots`)).body.days;
  const slots = days.flatMap((d) => d.slots.filter((s) => s.available).map((s) => ({ date: d.date, time: s.time }))).slice(0, 8);
  assert.ok(slots.length >= 5, `need free slots, got ${slots.length}`);
  const results = await Promise.all(
    slots.map((s) => customer.post('/api/requests/instant', { companyId: a.companyId, serviceId: a.service.id, priceId: instantPriceId, ...s, cityId: city().id, contactPhone: '0551112233' }))
  );
  const booked = results.filter((r) => r.status === 201).length;
  assert.ok(booked >= 1, JSON.stringify(results.map((r) => r.body)));
  assert.ok(booked <= 3, `${booked} bookings passed the limit of 3`);
  for (const r of results.filter((x) => x.status !== 201)) assert.equal(r.body.error.code, 'too_many_open_requests');
});
