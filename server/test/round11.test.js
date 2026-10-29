// الجولة 11: فلتر الحجز الفوري، أيام الإجازة، سياسة الإلغاء المتأخر، تذكير التفعيل، صفحة الدرجة، متابعة الدرجات في الإدارة،
// و"شركات تعاملت معها قبل"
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
  a = await verifiedCompany(ctx, admin, { name: 'مؤسسة الحجز الفوري' });
  b = await verifiedCompany(ctx, admin, { name: 'مؤسسة الطلب العادي' });
  catalog = (await ctx.client().get('/api/catalog')).body;
  const o = (await a.owner.get('/api/company/offerings')).body.offerings[0];
  const res = await a.owner.patch(`/api/company/offerings/${o.id}`, {
    serviceId: o.serviceId,
    title: o.title,
    prices: [{ label: 'سبليت', priceType: 'fixed', min: 150, instant: true }],
  });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  instantPriceId = (await a.owner.get('/api/company/offerings')).body.offerings[0].prices[0].id;
});
after(() => ctx.close());

const riyadhDate = (days = 0) => new Date(Date.now() + 3 * 3600_000 + days * 86_400_000).toISOString().slice(0, 10);
async function book(customer, date, time) {
  return customer.post('/api/requests/instant', { companyId: a.companyId, serviceId: a.service.id, priceId: instantPriceId, date, time, cityId: catalog.cities[0].id, contactPhone: '0551112233' });
}
async function freeSlot(skip = 2) {
  const days = (await ctx.client().get(`/api/companies/${a.slug}/instant-slots`)).body.days;
  // بالليل يكون اليوم خلص والجمعة إجازة ← القائمة أقصر؛ ناخذ آخر يوم فيه موعد فاضي
  const open = days.filter((d) => d.slots.some((s) => s.available));
  const d = open[Math.min(skip, open.length - 1)];
  return { date: d.date, time: d.slots.find((s) => s.available).time, days };
}

test('search: "⚡ instant booking" filter and the badge on the card', async () => {
  const all = (await ctx.client().get('/api/search?service=ac')).body.results;
  assert.equal(all.find((r) => r.id === a.companyId).instant, true);
  assert.equal(all.find((r) => r.id === b.companyId).instant, false);
  const only = (await ctx.client().get('/api/search?service=ac&instant=1')).body.results.map((r) => r.id);
  assert.ok(only.includes(a.companyId) && !only.includes(b.companyId));
});

test('blocked days: the company closes specific days for instant booking only', async () => {
  const { date, days } = await freeSlot(3);
  assert.ok(days.some((d) => d.date === date));
  const res = await a.owner.patch('/api/company', { instantBlockedDates: [date, '2020-01-01'] });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.deepEqual((await a.owner.get('/api/company')).body.company.instantBlockedDates, [date], 'past days dropped');
  const after = (await ctx.client().get(`/api/companies/${a.slug}/instant-slots`)).body.days;
  assert.ok(!after.some((d) => d.date === date));
  await a.owner.patch('/api/company', { instantBlockedDates: [] });
});

test('late cancellation: free until 24h before; later it is marked late, and 3 late ones pause instant booking', async () => {
  const customer = await registerVerified(ctx, { name: 'عميل يلغي متأخر' });
  const { date, time } = await freeSlot(4);
  const ref = (await book(customer, date, time)).body.ref;
  assert.ok(ref);
  assert.equal((await customer.get(`/api/requests/${ref}`)).body.request.lateCancel, false, 'days ahead = free');
  // الموعد صار الليلة ← أقل من 24 ساعة
  await ctx.sql`UPDATE service_requests SET appointment_date = ${riyadhDate(0)}::date, appointment_time = 'evening' WHERE ref = ${ref}`;
  assert.equal((await customer.get(`/api/requests/${ref}`)).body.request.lateCancel, true);
  assert.equal((await customer.post(`/api/requests/${ref}/status`, { status: 'cancelled', reason: 'time' })).status, 200);
  const [row] = await ctx.sql`SELECT late_cancelled FROM service_requests WHERE ref = ${ref}`;
  assert.equal(row.late_cancelled, true);
  const [n] = await ctx.sql`SELECT data FROM notifications WHERE type = 'request_cancelled' AND data->>'ref' = ${ref}`;
  assert.equal(n.data.late, true, 'the company sees it was late');
  // إلغاءين متأخرين ثانيين ← الثالث يوقف الحجز الفوري
  const [{ id }] = await ctx.sql`SELECT customer_id AS id FROM service_requests WHERE ref = ${ref}`;
  for (let i = 0; i < 2; i++) {
    const s = await freeSlot(5 + i);
    const r2 = (await book(customer, s.date, s.time)).body.ref;
    await ctx.sql`UPDATE service_requests SET status = 'cancelled', late_cancelled = true, updated_at = now() WHERE ref = ${r2}`;
  }
  assert.equal((await ctx.sql`SELECT COUNT(*)::int AS n FROM service_requests WHERE customer_id = ${id} AND late_cancelled`)[0].n, 3);
  const s = await freeSlot(7);
  const blocked = await book(customer, s.date, s.time);
  assert.equal(blocked.body.error.code, 'instant_blocked_late_cancels');
});

test('companies with fixed prices but no instant booking get one tip', async () => {
  const { runInstantTips } = await import('../src/services/instant.js');
  // الشركة B: سعر ثابت بدون حجز فوري
  const o = (await b.owner.get('/api/company/offerings')).body.offerings[0];
  await b.owner.patch(`/api/company/offerings/${o.id}`, { serviceId: o.serviceId, title: o.title, prices: [{ label: 'سبليت', priceType: 'fixed', min: 140 }] });
  const r1 = await runInstantTips();
  assert.ok(r1.tips >= 1);
  const [{ owner_id: ownerId }] = await ctx.sql`SELECT owner_id FROM companies WHERE id = ${b.companyId}`;
  const count = async () => (await ctx.sql`SELECT COUNT(*)::int AS n FROM notifications WHERE user_id = ${ownerId} AND type = 'instant_tip'`)[0].n;
  assert.equal(await count(), 1);
  await runInstantTips();
  assert.equal(await count(), 1, 'only once');
  const [{ owner_id: aOwner }] = await ctx.sql`SELECT owner_id FROM companies WHERE id = ${a.companyId}`;
  assert.equal((await ctx.sql`SELECT COUNT(*)::int AS n FROM notifications WHERE user_id = ${aOwner} AND type = 'instant_tip'`)[0].n, 0, 'already on');
});

test('public "how the score works" page has its own title for Google', async () => {
  const { pageMeta } = await import('../src/services/seo.js');
  const m = await pageMeta('/fazaa-score');
  assert.match(m.title, /درجة فزعة/);
});

test('admin: lowest scores and companies whose score is dropping', async () => {
  const { refreshFazaaScores } = await import('../src/services/fazaaScore.js');
  await refreshFazaaScores();
  await ctx.sql`UPDATE companies SET fazaa_score_baseline = jsonb_build_object('score', fazaa_score + 9, 'parts', '{}'::jsonb, 'at', now(), 'alerted', true) WHERE id = ${b.companyId}`;
  const low = (await admin.get('/api/admin/companies?view=low_score')).body.companies;
  for (let i = 1; i < low.length; i++) assert.ok(low[i - 1].fazaaScore <= low[i].fazaaScore);
  const dropping = (await admin.get('/api/admin/companies?view=dropping')).body.companies;
  assert.deepEqual(dropping.map((c) => c.id), [b.companyId]);
  assert.equal(dropping[0].scoreDrop, 9);
});

test('customers see the companies they used before, newest first, with how many times', async () => {
  const customer = await registerVerified(ctx, { name: 'عميل دائم' });
  for (const [i, co] of [b, b].entries()) {
    const f = new FormData();
    for (const [k, v] of Object.entries({ companyId: co.companyId, serviceId: co.service.id, details: `صيانة مكيف سبليت في الصالة رقم ${i + 1}`, cityId: catalog.cities[0].id, contactPhone: '0551112233' })) f.append(k, String(v));
    const ref = (await customer.request('POST', '/api/requests', { form: f })).body.ref;
    for (const status of ['accepted', 'in_progress', 'completed']) await co.owner.post(`/api/requests/${ref}/status`, { status });
  }
  const list = (await customer.get('/api/me/past-companies')).body.companies;
  assert.equal(list.length, 1);
  assert.equal(list[0].id, b.companyId);
  assert.equal(list[0].times, 2);
  assert.ok(list[0].lastRef);
});
