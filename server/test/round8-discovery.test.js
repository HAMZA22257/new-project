// الجولة 8 — البحث وجوجل: بدائل "ما فيه نتايج"، دليل الأسعار، صفحة المدينة، "أفضل شركات" الشهرية، خريطة الموقع،
// وقالب Excel لرفع إعلانات الماركت بهوية فزعة
import { test, before, after } from 'node:test';
import zlib from 'node:zlib';
import { setup, assert, createAdmin, verifiedCompany, registerVerified } from './helpers.js';

let ctx;
let admin;
let companies = [];
let catalog;

before(async () => {
  ctx = await setup();
  admin = await createAdmin(ctx);
  catalog = (await ctx.client().get('/api/catalog')).body;
  const riyadh = catalog.cities.find((c) => c.slug === 'riyadh');
  for (const [i, name] of ['مؤسسة البرد للتكييف', 'مؤسسة النسيم للتكييف', 'مؤسسة الثلج للتكييف'].entries()) {
    companies.push(await verifiedCompany(ctx, admin, { name, cityId: riyadh.id, price: 100 + i * 50 }));
  }
});
after(async () => {
  await ctx.close();
});

const city = (slug) => catalog.cities.find((c) => c.slug === slug);

test('no results: suggests the nearest city that has the service, and related services in the same city', async () => {
  const res = await ctx.client().get('/api/search?service=ac&city=jeddah');
  assert.equal(res.body.total, 0);
  assert.ok(res.body.alternatives);
  const near = res.body.alternatives.cities;
  assert.equal(near[0].slug, 'riyadh');
  assert.equal(near[0].count, 3);
  assert.ok(near[0].distanceKm > 500);
  // في نتايج: ما فيه بدائل
  assert.equal((await ctx.client().get('/api/search?service=ac&city=riyadh')).body.alternatives, null);
});

test('price guide: from real quotes when there are enough, otherwise from listed prices', async () => {
  let g = (await ctx.client().get('/api/price-guide?service=ac&city=riyadh')).body.guide;
  assert.equal(g.source, 'listed');
  assert.equal(g.scope, 'city');
  assert.ok(g.low >= 100 && g.high <= 200 && g.low <= g.high);

  // عروض أسعار حقيقية: 4 طلبات
  const customer = await registerVerified(ctx, { name: 'عميل الأسعار' });
  for (const [i, amount] of [140, 160, 180, 220].entries()) {
    const c = companies[i % 3];
    const f = new FormData();
    for (const [k, v] of Object.entries({ companyId: c.companyId, serviceId: c.service.id, details: 'تنظيف مكيف سبليت في الصالة والغرف', cityId: city('riyadh').id, contactPhone: '0551112233' })) f.append(k, String(v));
    const ref = (await customer.request('POST', '/api/requests', { form: f })).body.ref;
    assert.equal((await c.owner.post(`/api/requests/${ref}/quote`, { amount })).status, 200);
  }
  g = (await ctx.client().get('/api/price-guide?service=ac&city=riyadh')).body.guide;
  assert.equal(g.source, 'quotes');
  assert.equal(g.count, 4);
  assert.ok(g.low >= 140 && g.high <= 220 && g.median > g.low);
  // مدينة بدون بيانات: متوسط السعودية
  g = (await ctx.client().get('/api/price-guide?service=ac&city=jeddah')).body.guide;
  assert.equal(g.scope, 'national');
  assert.equal((await ctx.client().get('/api/price-guide?service=nope')).status, 404);
});

test('city page lists the services that have companies, and the top-rated companies', async () => {
  const res = await ctx.client().get('/api/cities/riyadh');
  assert.equal(res.status, 200);
  assert.equal(res.body.total, 3);
  const ac = res.body.categories.flatMap((c) => c.services).find((s) => s.slug === 'ac');
  assert.equal(ac.count, 3);
  assert.equal(res.body.top.length, 3);
  assert.equal((await ctx.client().get('/api/cities/nowhere')).status, 404);
});

test('"best companies" list: needs 3 companies, and stays fixed for the month', async () => {
  const res = await ctx.client().get('/api/best/ac/riyadh');
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.companies.length, 3);
  assert.deepEqual(res.body.companies.map((c) => c.rank), [1, 2, 3]);
  assert.match(res.body.month, /^\d{4}-\d{2}-01$/);
  // شركة رابعة تنضم خلال الشهر: الترتيب ما يتغير لين الشهر الجاي
  await verifiedCompany(ctx, admin, { name: 'مؤسسة الرابعة للتكييف', cityId: city('riyadh').id });
  assert.equal((await ctx.client().get('/api/best/ac/riyadh')).body.companies.length, 3);
  await ctx.sql`DELETE FROM best_lists`;
  assert.equal((await ctx.client().get('/api/best/ac/riyadh')).body.companies.length, 4);
  assert.equal((await ctx.client().get('/api/best/ac/jeddah')).status, 404);

  const { pageMeta, sitemapXml } = await import('../src/services/seo.js');
  const meta = await pageMeta('/best/ac/riyadh');
  assert.match(meta.title, /أفضل شركات/);
  assert.equal(meta.jsonLd[0]['@type'], 'ItemList');
  const cityMeta = await pageMeta('/cities/riyadh');
  assert.match(cityMeta.title, /خدمات الرياض/);
  assert.equal(cityMeta.noindex, false);
  const xml = await sitemapXml();
  assert.match(xml, /\/cities\/riyadh</);
  assert.match(xml, /\/best\/ac\/riyadh</);
});

test('the market Excel template is a real branded workbook with dropdown lists', async () => {
  const seller = companies[0].owner;
  const res = await seller.request('GET', '/api/market/seller/template.xlsx');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /spreadsheetml/);
  assert.match(res.headers.get('content-disposition'), /filename\*=UTF-8''/);
  const buf = res.buffer;
  assert.equal(buf.readUInt32LE(0), 0x04034b50, 'zip file');
  // نقرأ ملفات الـ ZIP من الفهرس المركزي
  const files = {};
  const end = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  let p = buf.readUInt32LE(end + 16);
  const count = buf.readUInt16LE(end + 10);
  for (let i = 0; i < count; i++) {
    const nameLen = buf.readUInt16LE(p + 28);
    const offset = buf.readUInt32LE(p + 42);
    const size = buf.readUInt32LE(p + 20);
    const name = buf.subarray(p + 46, p + 46 + nameLen).toString('utf8');
    const localName = buf.readUInt16LE(offset + 26);
    const data = buf.subarray(offset + 30 + localName, offset + 30 + localName + size);
    files[name] = zlib.inflateRawSync(data);
    p += 46 + nameLen;
  }
  assert.ok(Object.keys(files).includes('xl/styles.xml'));
  const sheet = files['xl/worksheets/sheet1.xml'].toString('utf8');
  assert.match(sheet, /rightToLeft="1"/);
  assert.match(sheet, /state="frozen"/);
  assert.match(sheet, /<dataValidation type="list"/);
  assert.match(sheet, /العنوان \*/);
  assert.match(files['xl/workbook.xml'].toString('utf8'), /state="hidden"/);
  assert.match(files['xl/worksheets/sheet2.xml'].toString('utf8'), /كيف تعبّي القالب/);
  // العميل ما يقدر ينزّله (لوحة البائع للشركات)
  const customer = await registerVerified(ctx, { name: 'عميل' });
  assert.equal((await customer.request('GET', '/api/market/seller/template.xlsx')).status, 403);
});
