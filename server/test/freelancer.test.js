// "فني مستقل": يشتغل لحاله بدون شركة ولا سجل تجاري — يتسجل، يكمّل ملفه، يتوثق برقم جواله، ويظهر للعملاء
import { test, before, after } from 'node:test';
import { setup, assert, createAdmin, registerVerified, uniqueEmail, makeImage } from './helpers.js';

let ctx;
let admin;
before(async () => {
  ctx = await setup();
  admin = await createAdmin(ctx);
});
after(() => ctx.close());

test('independent technician: sign up, profile without a CR, verified by mobile, goes live with its own badge', async () => {
  const tech = await registerVerified(ctx, { accountType: 'technician', email: uniqueEmail('tech'), name: 'محمد الفني' });
  const me = (await tech.get('/api/auth/me')).body.user;
  assert.equal(me.role, 'company', 'same powers as a business account');
  assert.equal(me.businessKind, 'individual');

  const catalog = (await tech.get('/api/catalog')).body;
  const riyadh = catalog.cities.find((c) => c.slug === 'riyadh');
  // بدون سجل تجاري
  const created = await tech.post('/api/company', { kind: 'individual', name: 'أبو فهد للتكييف', cityId: riyadh.id, phone: '0551112299', freelanceDoc: 'FL-123456' });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.equal(created.body.company.kind, 'individual');
  assert.equal(created.body.company.crNumber, null);
  assert.equal(created.body.company.freelanceDoc, 'FL-123456');
  const companyId = created.body.company.id;

  await tech.patch('/api/company', { description: 'فني تكييف بخبرة 10 سنوات في تركيب وصيانة وتنظيف المكيفات الاسبلت والشباك.' });
  assert.equal((await tech.upload('/api/company/logo', 'logo', await makeImage())).status, 200);
  const service = catalog.categories.flatMap((c) => c.services).find((s) => s.slug === 'ac');
  assert.equal((await tech.post('/api/company/offerings', { serviceId: service.id, title: 'تنظيف مكيف', prices: [{ priceType: 'from', min: 100 }] })).status, 201);

  // الشيء الوحيد الناقص: توثيق الجوال (بدل السجل التجاري)
  const completeness = (await tech.get('/api/company')).body.completeness;
  assert.deepEqual(completeness.missing, ['phoneVerified']);
  assert.equal('crDocument' in completeness.checks, false);
  assert.equal((await tech.post('/api/company/submit')).body.error.code, 'profile_incomplete', 'verify the mobile first');

  // توثيق الجوال ← الإرسال ينشره للعملاء تلقائيًا بدون أي مراجعة
  assert.equal((await admin.post(`/api/admin/companies/${companyId}/verification`, { field: 'contact', verified: true })).status, 200);
  const submitted = await tech.post('/api/company/submit');
  assert.equal(submitted.body.published, true, JSON.stringify(submitted.body));
  const [row] = await ctx.sql`SELECT status, slug FROM companies WHERE id = ${companyId}`;
  assert.equal(row.status, 'verified');
  const page = (await ctx.client().get(`/api/companies/${row.slug}`)).body.company;
  assert.equal(page.kind, 'individual');
  assert.equal(page.contactVerified, true);
  assert.equal(page.crVerified, false);

  // الماركت: يشتري بس، ما يبيع
  const { sellerEligibility } = await import('../src/services/market.js');
  const [full] = await ctx.sql`SELECT * FROM companies WHERE id = ${companyId}`;
  assert.equal(sellerEligibility(full).reason, 'market_business_only');
});

test('a business still needs a valid CR', async () => {
  const owner = await registerVerified(ctx, { accountType: 'company', email: uniqueEmail('biz') });
  const riyadh = (await owner.get('/api/catalog')).body.cities.find((c) => c.slug === 'riyadh');
  const res = await owner.post('/api/company', { kind: 'business', name: 'مؤسسة بدون سجل', cityId: riyadh.id, phone: '0551112233' });
  assert.equal(res.status, 422);
  assert.ok(res.body.error.fields.crNumber);
});
