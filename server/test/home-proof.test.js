// أرقام وآراء الرئيسية: حقيقية، وما تظهر قبل ما تكون كافية، والاسم الأول بس
import { test, before, after } from 'node:test';
import { setup, assert, createAdmin, verifiedCompany, registerVerified } from './helpers.js';

let ctx;
let admin;
let company;
let catalog;

before(async () => {
  ctx = await setup();
  admin = await createAdmin(ctx);
  company = await verifiedCompany(ctx, admin, { name: 'مؤسسة الأدلة للتكييف' });
  catalog = (await ctx.client().get('/api/catalog')).body;
});
after(async () => {
  await ctx.close();
});

async function completedRequest(customer) {
  const city = catalog.cities.find((c) => c.slug === 'riyadh');
  const form = new FormData();
  const fields = { companyId: company.companyId, serviceId: company.service.id, details: 'أحتاج صيانة مكيف سبليت في الصالة', cityId: city.id, contactPhone: '0559876543', address: 'حي النرجس، شارع 12' };
  for (const [k, v] of Object.entries(fields)) form.append(k, String(v));
  const created = await customer.request('POST', '/api/requests', { form });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const ref = created.body.request?.ref || created.body.ref;
  for (const status of ['accepted', 'in_progress', 'completed']) {
    assert.equal((await company.owner.post(`/api/requests/${ref}/status`, { status })).status, 200);
  }
  return ref;
}

test('nothing shows until there is enough real data', async () => {
  const res = await ctx.client().get('/api/home-proof');
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { stats: null, reviews: [] });
});

test('real numbers and reviews: first name only, low ratings and short comments are left out', async () => {
  const { homeProof } = await import('../src/services/homeProof.js');
  const happy = await registerVerified(ctx, { name: 'سارة عبدالله القحطاني' });
  const ref = await completedRequest(happy);
  const review = await happy.post(`/api/requests/${ref}/review`, { quality: 5, punctuality: 5, conduct: 5, value: 5, comment: 'شغل نظيف ومرتب وخلّصوا قبل الموعد، أنصح فيهم.' });
  assert.equal(review.status, 201, JSON.stringify(review.body));

  const unhappy = await registerVerified(ctx, { name: 'خالد الدوسري' });
  const low = await completedRequest(unhappy);
  assert.equal((await unhappy.post(`/api/requests/${low}/review`, { quality: 1, punctuality: 2, conduct: 1, value: 1, comment: 'تأخروا كثير وما ردوا على الاتصال أبدًا.' })).status, 201);

  const below = await homeProof({ fresh: true });
  assert.deepEqual(below, { stats: null, reviews: [] }, 'the real limits are not met yet');

  const open = await homeProof({ fresh: true, min: { companies: 1, completed: 1, ratings: 1, reviews: 1 } });
  assert.equal(open.stats.companies, 1);
  assert.equal(open.stats.completed, 2);
  assert.equal(open.stats.ratings, 2);
  assert.equal(open.reviews.length, 1);
  assert.equal(open.reviews[0].customer, 'سارة');
  assert.ok(!JSON.stringify(open).includes('القحطاني'), 'no family name');
  assert.ok(!JSON.stringify(open).includes('559876543'), 'no phone');
  assert.equal(open.reviews[0].companySlug, company.slug ?? open.reviews[0].companySlug);
});
