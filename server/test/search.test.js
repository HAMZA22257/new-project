// البحث من قاعدة البيانات: الفلاتر، الترتيب، المسافة، الأحياء، الترقيم، والحماية من الحقن
import { test, before, after } from 'node:test';
import { setup, assert, createAdmin, verifiedCompany, registerVerified } from './helpers.js';

let ctx;
let admin;
let catalog;
const companies = {};
before(async () => {
  ctx = await setup();
  admin = await createAdmin(ctx);
  catalog = (await ctx.client().get('/api/catalog')).body;
  const jeddah = catalog.cities.find((c) => c.slug === 'jeddah');
  companies.cheap = await verifiedCompany(ctx, admin, { name: 'تكييف الوفاء', price: 90, lat: 24.70, lng: 46.68 });
  companies.pricey = await verifiedCompany(ctx, admin, { name: 'تكييف النخبة', price: 400, lat: 24.95, lng: 46.70 });
  companies.plumber = await verifiedCompany(ctx, admin, { name: 'سباكة الريان', serviceSlug: 'plumbing', price: 150 });
  companies.jeddah = await verifiedCompany(ctx, admin, { name: 'تكييف جدة', cityId: jeddah.id, price: 120 });
});
after(() => ctx.close());

const ids = (res) => res.body.results.map((r) => r.id);

test('search works without login and only returns verified companies', async () => {
  const res = await ctx.client().get('/api/search');
  assert.equal(res.status, 200);
  assert.equal(res.body.total, 4);
  assert.ok(res.body.results.every((r) => r.crVerified));
});

test('a verified company that offers no services is hidden from the public until it adds one', async () => {
  const c = ctx.client();
  const extra = await verifiedCompany(ctx, admin, { name: 'شركة بلا خدمات', price: 200 });
  const findIt = async () => ids(await c.get(`/api/search?q=${encodeURIComponent('شركة بلا خدمات')}`)).includes(extra.companyId);
  assert.ok(await findIt());
  // حذف آخر خدمة ← تختفي من البحث وصفحتها العامة، ويراها المالك كمعاينة
  const offerings = (await extra.owner.get('/api/company/offerings')).body.offerings;
  for (const o of offerings) assert.equal((await extra.owner.del(`/api/company/offerings/${o.id}`)).status, 204);
  assert.equal(await findIt(), false);
  assert.equal((await c.get(`/api/companies/${extra.slug}`)).status, 404);
  const ownerView = await extra.owner.get(`/api/companies/${extra.slug}`);
  assert.equal(ownerView.status, 200);
  assert.equal(ownerView.body.preview, true);
  assert.equal(ownerView.body.hiddenNoServices, true);
  // إضافة خدمة ← تعود للظهور
  const added = await extra.owner.post('/api/company/offerings', { serviceId: extra.service.id, title: 'تنظيف مكيف', prices: [{ priceType: 'from', min: 120 }] });
  assert.equal(added.status, 201, JSON.stringify(added.body));
  assert.ok(await findIt());
  assert.equal((await c.get(`/api/companies/${extra.slug}`)).status, 200);
  // تبقى الشركات الأربع الأساسية + هذه
  assert.equal((await c.get('/api/search')).body.total, 5);
  // نعيدها لحالة لا تؤثر على باقي الاختبارات (تعليق من الإدارة)
  assert.equal((await admin.post(`/api/admin/companies/${extra.companyId}/status`, { action: 'suspend', reason: 'test cleanup' })).status, 200);
  assert.equal((await c.get('/api/search')).body.total, 4);
});

test('filter by service, city, and Arabic free text (with normalization)', async () => {
  const c = ctx.client();
  const ac = await c.get('/api/search?service=ac&city=riyadh');
  assert.deepEqual(ids(ac).sort(), [companies.cheap.companyId, companies.pricey.companyId].sort());
  const plumbing = await c.get('/api/search?service=plumbing');
  assert.deepEqual(ids(plumbing), [companies.plumber.companyId]);
  const text = await c.get(`/api/search?q=${encodeURIComponent('مكيفات')}`);
  assert.ok(ids(text).includes(companies.cheap.companyId));
  const jeddah = await c.get('/api/search?city=jeddah');
  assert.deepEqual(ids(jeddah), [companies.jeddah.companyId]);
});

test('price filter (budget) and lowest-price sorting use real price data', async () => {
  const c = ctx.client();
  const budget = await c.get('/api/search?service=ac&priceMax=150');
  assert.ok(ids(budget).includes(companies.cheap.companyId));
  assert.ok(!ids(budget).includes(companies.pricey.companyId));
  const sorted = await c.get('/api/search?service=ac&city=riyadh&sort=price');
  assert.deepEqual(ids(sorted), [companies.cheap.companyId, companies.pricey.companyId]);
  assert.equal(sorted.body.results[0].priceFrom, 90);
});

test('nearest sorting and distance filter use the visitor location', async () => {
  const c = ctx.client();
  const near = await c.get('/api/search?service=ac&city=riyadh&sort=nearest&lat=24.96&lng=46.70');
  assert.equal(ids(near)[0], companies.pricey.companyId);
  assert.ok(near.body.results[0].distanceKm < 2);
  const within = await c.get('/api/search?service=ac&lat=24.70&lng=46.68&distance=5');
  assert.deepEqual(ids(within), [companies.cheap.companyId]);
});

test('area filter: company serving the whole city matches any district; district-only companies match only theirs', async () => {
  const riyadh = catalog.cities.find((c) => c.slug === 'riyadh');
  const [olaya, malqa] = riyadh.areas;
  await companies.pricey.owner.put('/api/company/areas', { areas: [{ cityId: riyadh.id, areaIds: [malqa.id] }] });
  const c = ctx.client();
  const inOlaya = await c.get(`/api/search?service=ac&city=riyadh&area=${olaya.slug}`);
  assert.ok(ids(inOlaya).includes(companies.cheap.companyId));
  assert.ok(!ids(inOlaya).includes(companies.pricey.companyId));
  const inMalqa = await c.get(`/api/search?service=ac&city=riyadh&area=${malqa.slug}`);
  assert.ok(ids(inMalqa).includes(companies.pricey.companyId));
});

test('open-now, accepting-requests, verified and rating filters', async () => {
  const closedAllWeek = Array.from({ length: 7 }, (_, day) => ({ day, isClosed: true }));
  assert.equal((await companies.plumber.owner.put('/api/company/hours', { hours: closedAllWeek })).status, 200);
  const open247 = Array.from({ length: 7 }, (_, day) => ({ day, isClosed: false, opens: '00:00', closes: '24:00' }));
  assert.equal((await companies.cheap.owner.put('/api/company/hours', { hours: open247 })).status, 200);
  const c = ctx.client();
  const openNow = await c.get('/api/search?openNow=1');
  assert.ok(ids(openNow).includes(companies.cheap.companyId));
  assert.ok(!ids(openNow).includes(companies.plumber.companyId));

  await companies.pricey.owner.patch('/api/company', { acceptsRequests: false });
  const accepting = await c.get('/api/search?accepting=1&service=ac&city=riyadh');
  assert.ok(!ids(accepting).includes(companies.pricey.companyId));

  assert.equal((await c.get('/api/search?verified=1')).body.total, 4);
  assert.equal((await c.get('/api/search?rating=4')).body.total, 0, 'no fake ratings: nobody has reviews yet');
});

test('malicious input is treated as data (no SQL injection, LIKE wildcards escaped)', async () => {
  const c = ctx.client();
  const all = (await c.get('/api/search')).body.total;
  const [{ n: rowsBefore }] = await ctx.sql`SELECT COUNT(*)::int AS n FROM companies`;
  // رموز SQL تُزال عند التطبيع ولا يبقى إلا الكلمات العادية (تُبحث كنص حرفي)
  for (const q of ["' OR 1=1 --", '%', '_', "'); DROP TABLE companies; --"]) {
    const res = await c.get(`/api/search?q=${encodeURIComponent(q)}`);
    assert.equal(res.status, 200, q);
    assert.ok(res.body.total <= all, q);
  }
  assert.equal((await c.get(`/api/search?q=${encodeURIComponent("'); DROP TABLE companies; --")}`)).body.total, 0, 'searched literally');
  const plain = (await c.get(`/api/search?q=${encodeURIComponent('تكييف')}`)).body.total;
  const injected = await c.get(`/api/search?q=${encodeURIComponent("تكييف' OR '1'='1")}`);
  assert.equal(injected.body.total, plain);
  assert.ok(plain < all);
  const [{ n }] = await ctx.sql`SELECT COUNT(*)::int AS n FROM companies`;
  assert.equal(n, rowsBefore, 'no rows were dropped or changed by the injection attempts');
  assert.equal((await c.get('/api/search?sort=id;DROP')).status, 422, 'sort is allow-listed');
  assert.equal((await c.get('/api/search?page=0')).status, 422);
});

test('pagination metadata', async () => {
  const res = await ctx.client().get('/api/search?page=2');
  assert.equal(res.status, 200);
  assert.equal(res.body.page, 2);
  assert.equal(res.body.pageSize, 12);
  assert.equal(res.body.results.length, 0);
});

test('favorites appear in search for the logged-in customer', async () => {
  const customer = await registerVerified(ctx);
  assert.equal((await customer.put(`/api/me/favorites/${companies.cheap.companyId}`)).status, 204);
  const res = await customer.get('/api/search?service=ac&city=riyadh');
  assert.equal(res.body.results.find((r) => r.id === companies.cheap.companyId).isFavorite, true);
  const favs = await customer.get('/api/me/favorites');
  assert.deepEqual(favs.body.results.map((r) => r.id), [companies.cheap.companyId]);
});
