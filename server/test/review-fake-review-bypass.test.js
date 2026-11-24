// مراجعة السمعة (2026-11-24): فحص التقييم الوهمي (config.fakeReviewChecks) لازم ينطبق حتى لو بدأ التقييم بكلام مسيء ثم انعدّل.
import { test, before, after } from 'node:test';
import { setup, assert, createAdmin, verifiedCompany, registerVerified } from './helpers.js';

let ctx;
let co;
let catalog;
before(async () => {
  ctx = await setup({ FAKE_REVIEW_CHECKS: 'true' });
  const admin = await createAdmin(ctx);
  co = await verifiedCompany(ctx, admin, { name: 'مؤسسة التقييمات' });
  catalog = (await ctx.client().get('/api/catalog')).body;
});
after(() => ctx.close());

// حساب جديد + طلب "خلص" بعد دقايق = إشارة instantJobNewAccount
async function instantCompletedJob() {
  const customer = await registerVerified(ctx);
  const f = new FormData();
  const fields = { companyId: co.companyId, serviceId: co.service.id, details: 'المكيف ما يبرد ويطلع صوت غريب من الوحدة الخارجية', cityId: catalog.cities.find((c) => c.slug === 'riyadh').id, contactPhone: '0559876543' };
  for (const [k, v] of Object.entries(fields)) f.append(k, String(v));
  const created = await customer.request('POST', '/api/requests', { form: f });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const ref = created.body.ref;
  assert.equal((await co.owner.post(`/api/requests/${ref}/status`, { status: 'accepted' })).status, 200);
  assert.equal((await co.owner.post(`/api/requests/${ref}/status`, { status: 'completed' })).status, 200);
  return { customer, ref };
}
const stars = { quality: 5, punctuality: 5, conduct: 5, value: 5 };
function postReview(customer, ref, comment) {
  const f = new FormData();
  for (const [k, v] of Object.entries({ ...stars, comment })) f.append(k, String(v));
  return customer.request('POST', `/api/requests/${ref}/review`, { form: f });
}

test('a 5-star review from a brand-new account on an instant job is held as suspected fake', async () => {
  const { customer, ref } = await instantCompletedJob();
  const res = await postReview(customer, ref, 'شغل ممتاز وسريع والفني محترم جدا');
  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.equal(res.body.held, 'suspected_fake');
});

test('posting with a swear word first, then editing it clean, publishes the review without the fake-review check', async () => {
  const { customer, ref } = await instantCompletedJob();
  const first = await postReview(customer, ref, 'fuck شغل ممتاز وسريع');
  assert.equal(first.status, 201, JSON.stringify(first.body));
  assert.equal(first.body.held, 'abuse');
  const edit = await customer.put(`/api/requests/${ref}/review`, { ...stars, comment: 'شغل ممتاز وسريع والفني محترم جدا' });
  assert.equal(edit.status, 200, JSON.stringify(edit.body));
  const [rv] = await ctx.sql`SELECT rv.status FROM reviews rv JOIN service_requests sr ON sr.id = rv.request_id WHERE sr.ref = ${ref}`;
  assert.equal(rv.status, 'hidden', 'fake-signal review went public by laundering it through the abuse filter');
});
