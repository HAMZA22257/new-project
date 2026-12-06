// الفحص الشامل، الجزء ٨: الاشتراكات، بلس، الولاء، الكوبونات، الهدايا، العروض، الصفقات، الحملات
import { test, before, after } from 'node:test';
import { setup, assert, createAdmin, verifiedCompany, registerVerified } from './helpers.js';

let ctx;
let admin;
let a;
let catalog;

before(async () => {
  ctx = await setup();
  admin = await createAdmin(ctx);
  a = await verifiedCompany(ctx, admin, { name: 'مؤسسة الفحص الثامن' });
  await ctx.sql`UPDATE companies SET plan = 'pro', plan_expires_at = now() + interval '30 days' WHERE id = ${a.companyId}`;
  catalog = (await ctx.client().get('/api/catalog')).body;
});
after(() => ctx.close());

// أكثر من عدد اتصالات القاعدة (١٠): كل طلب يفتح معاملة وينتظر قفل الشركة
const BURST = 14;
const noServerErrors = (sent, started) => {
  const bad = sent.filter((r) => r.status >= 500);
  assert.equal(bad.length, 0, `${bad.length} of ${sent.length} requests failed: ${JSON.stringify(bad[0]?.body)}`);
  assert.ok(Date.now() - started < 10_000, `the burst held the database for ${Date.now() - started} ms`);
};

test('a burst of coupon creations does not use up every database connection', async () => {
  const started = Date.now();
  const sent = await Promise.all(Array.from({ length: BURST }, (_, i) => a.owner.post('/api/company/coupons', { code: `BURST${i + 10}`, percentOff: 10 })));
  noServerErrors(sent, started);
  assert.equal(sent.filter((r) => r.status === 201).length, BURST);
});

test('a burst of campaigns stays within the monthly limit and does not freeze the database', async () => {
  const customer = await registerVerified(ctx, { name: 'عميل سابق للحملة' });
  const f = new FormData();
  const fields = { companyId: a.companyId, serviceId: a.service.id, details: 'تنظيف مكيفات البيت قبل الصيف', cityId: catalog.cities.find((c) => c.slug === 'riyadh').id, contactPhone: '0559876543' };
  for (const [k, v] of Object.entries(fields)) f.append(k, String(v));
  const made = await customer.request('POST', '/api/requests', { form: f });
  assert.equal(made.status, 201, JSON.stringify(made.body));
  await ctx.sql`UPDATE service_requests SET status = 'completed', completed_at = now() WHERE ref = ${made.body.ref}`;

  const started = Date.now();
  const sent = await Promise.all(
    Array.from({ length: BURST }, () => a.owner.post('/api/company/campaigns', { title: 'عرض صيانة الصيف', body: 'خصم على تنظيف المكيفات لعملائنا السابقين هذا الشهر' }))
  );
  noServerErrors(sent, started);
  const [{ n }] = await ctx.sql`SELECT COUNT(*)::int AS n FROM company_campaigns WHERE company_id = ${a.companyId}`;
  assert.equal(n, 4, 'a Pro company sends four campaigns a month');
  assert.equal(sent.filter((r) => r.status === 201).length, 4);
  for (const r of sent.filter((x) => x.status !== 201)) assert.equal(r.body.error.code, 'campaign_limit');
});

test('bursts of offers and neighbourhood deals stay within their limits', async () => {
  const b = await verifiedCompany(ctx, admin, { name: 'مؤسسة العروض المتزامنة' });
  const endsOn = new Date(Date.now() + 3 * 3600_000 + 7 * 86_400_000).toISOString().slice(0, 10);
  let started = Date.now();
  const offers = await Promise.all(
    Array.from({ length: BURST }, (_, i) => b.owner.post('/api/company/offers', { serviceId: b.service.id, title: `خصم الصيف ${i + 1}`, discountPercent: 10, endsOn }))
  );
  noServerErrors(offers, started);
  const [{ n: live }] = await ctx.sql`SELECT COUNT(*)::int AS n FROM company_offers WHERE company_id = ${b.companyId} AND is_active`;
  assert.equal(live, 1, 'a free company has one live offer');
  for (const r of offers.filter((x) => x.status !== 201)) assert.equal(r.body.error.code, 'too_many_offers_live');

  // عرضان موقوفان يتفعّلان بنفس اللحظة: واحد فقط يشتغل
  const first = offers.find((x) => x.status === 201).body.offer.id;
  await b.owner.request('PATCH', `/api/company/offers/${first}`, { body: { active: false } });
  const second = (await b.owner.post('/api/company/offers', { serviceId: b.service.id, title: 'خصم الخريف', discountPercent: 15, endsOn })).body.offer.id;
  await b.owner.request('PATCH', `/api/company/offers/${second}`, { body: { active: false } });
  const flips = await Promise.all(Array.from({ length: BURST }, (_, i) => b.owner.request('PATCH', `/api/company/offers/${i % 2 ? first : second}`, { body: { active: true } })));
  noServerErrors(flips, Date.now());
  const [{ n: liveAgain }] = await ctx.sql`SELECT COUNT(*)::int AS n FROM company_offers WHERE company_id = ${b.companyId} AND is_active`;
  assert.equal(liveAgain, 1, 'only one paused offer comes back to life');

  const cityId = catalog.cities.find((c) => c.slug === 'riyadh').id;
  started = Date.now();
  const deals = await Promise.all(
    Array.from({ length: BURST }, (_, i) =>
      b.owner.post('/api/deals', { serviceId: b.service.id, cityId, title: `عرض الحي ${i + 1}`, basePrice: 300, discountPercent: 20, minPeople: 3, maxPeople: 10, days: 7 })
    )
  );
  noServerErrors(deals, started);
  const [{ n: open }] = await ctx.sql`SELECT COUNT(*)::int AS n FROM group_deals WHERE company_id = ${b.companyId} AND status = 'open'`;
  assert.equal(open, 2, 'a company has two open deals');
  for (const r of deals.filter((x) => x.status !== 201)) assert.equal(r.body.error.code, 'too_many_deals');
});
