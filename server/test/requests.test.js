// الطلبات والتقييمات والبلاغات + حدود الصلاحيات (IDOR)
import { test, before, after } from 'node:test';
import { setup, assert, createAdmin, verifiedCompany, registerVerified, makeImage } from './helpers.js';

let ctx;
let admin;
let co;
let customer;
before(async () => {
  ctx = await setup();
  admin = await createAdmin(ctx);
  co = await verifiedCompany(ctx, admin, { name: 'تكييف الأمانة' });
  customer = await registerVerified(ctx, { name: 'محمد العتيبي' });
});
after(() => ctx.close());

async function newRequest(client = customer, extra = {}) {
  const form = new FormData();
  const fields = {
    companyId: co.companyId,
    serviceId: co.service.id,
    details: 'المكيف لا يبرد ويحتاج تنظيف وتعبئة فريون',
    cityId: co.city.id,
    areaId: co.city.areas[0].id,
    address: 'حي العليا، شارع التحلية',
    contactPhone: '0559876543',
    budget: 200,
    ...extra,
  };
  for (const [k, v] of Object.entries(fields)) form.append(k, String(v));
  const img = await makeImage();
  form.append('photos', new Blob([img.buffer], { type: img.type }), 'ac.png');
  return client.request('POST', '/api/requests', { form });
}

test('guests must log in to request; companies cannot create customer requests', async () => {
  const guest = await ctx.client().post('/api/requests', {});
  assert.equal(guest.status, 401);
  const asCompany = await newRequest(co.owner);
  assert.equal(asCompany.status, 403);
});

test('full lifecycle: new → accepted → in_progress → completed → review; contact hidden until accepted', async () => {
  const created = await newRequest();
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const ref = created.body.ref;

  const asCompany = await co.owner.get(`/api/requests/${ref}`);
  assert.equal(asCompany.body.request.contactHidden, true);
  assert.equal(asCompany.body.request.contactPhone, null);
  assert.equal(asCompany.body.request.address, null);
  assert.equal(asCompany.body.request.attachments.length, 1);
  const att = await co.owner.get(asCompany.body.request.attachments[0]);
  assert.equal(att.status, 200);
  assert.equal(att.headers.get('content-type'), 'image/webp');

  // لا يمكن للعميل قبول طلبه بنفسه، ولا تخطي الحالات
  assert.equal((await customer.post(`/api/requests/${ref}/status`, { status: 'accepted' })).status, 409);
  assert.equal((await co.owner.post(`/api/requests/${ref}/status`, { status: 'completed' })).status, 409);
  assert.equal((await customer.post(`/api/requests/${ref}/review`, { quality: 5, punctuality: 5, conduct: 5, value: 5 })).status, 409, 'no review before completion');

  assert.equal((await co.owner.post(`/api/requests/${ref}/status`, { status: 'accepted' })).status, 200);
  const revealed = await co.owner.get(`/api/requests/${ref}`);
  assert.equal(revealed.body.request.contactPhone, null, 'phone stays hidden until the customer pays inside Fazaa');
  assert.equal((await co.owner.post(`/api/requests/${ref}/status`, { status: 'in_progress' })).status, 200);
  assert.equal((await co.owner.post(`/api/requests/${ref}/status`, { status: 'completed', note: 'تم التنظيف' })).status, 200);

  const view = (await customer.get(`/api/requests/${ref}`)).body.request;
  assert.deepEqual(view.events.map((e) => e.status), ['new', 'accepted', 'in_progress', 'completed']);
  assert.equal(view.canReview, true);

  const review = await customer.post(`/api/requests/${ref}/review`, { quality: 5, punctuality: 4, conduct: 5, value: 4, comment: 'شغل ممتاز' });
  assert.equal(review.status, 201);
  const dup = await customer.post(`/api/requests/${ref}/review`, { quality: 1, punctuality: 1, conduct: 1, value: 1 });
  assert.equal(dup.status, 409, 'one review per completed request');

  const pub = await ctx.client().get(`/api/companies/${co.slug}`);
  assert.equal(pub.body.company.rating, 4.5);
  assert.equal(pub.body.company.ratingCount, 1);
  assert.equal(pub.body.company.verifiedReviews, true);
  assert.equal(pub.body.company.completedCount, 1);
  const reviews = await ctx.client().get(`/api/companies/${co.slug}/reviews`);
  assert.equal(reviews.body.reviews[0].customerName, 'محمد ع.', 'customer name is masked');
  assert.equal(reviews.body.reviews[0].verified, true);
});

test('IDOR: other users cannot see or act on a request (404, not 403)', async () => {
  const ref = (await newRequest()).body.ref;
  const stranger = await registerVerified(ctx);
  assert.equal((await stranger.get(`/api/requests/${ref}`)).status, 404);
  assert.equal((await stranger.post(`/api/requests/${ref}/status`, { status: 'cancelled' })).status, 404);
  const otherCo = await verifiedCompany(ctx, admin, { name: 'شركة أخرى' });
  assert.equal((await otherCo.owner.get(`/api/requests/${ref}`)).status, 404);
  assert.equal((await otherCo.owner.post(`/api/requests/${ref}/status`, { status: 'accepted' })).status, 404);
  const attPath = (await customer.get(`/api/requests/${ref}`)).body.request.attachments[0];
  assert.equal((await stranger.get(attPath)).status, 404);
  // الإدارة تستطيع العرض لكن لا تستطيع تغيير الحالة
  assert.equal((await admin.get(`/api/requests/${ref}`)).status, 200);
  assert.equal((await admin.post(`/api/requests/${ref}/status`, { status: 'accepted' })).status, 403);
  // العميل يستطيع إلغاء طلبه
  assert.equal((await customer.post(`/api/requests/${ref}/status`, { status: 'cancelled' })).status, 200);
});

test('server ignores client-supplied ids that do not belong together', async () => {
  const otherService = (await ctx.client().get('/api/catalog')).body.categories.flatMap((c) => c.services).find((s) => s.slug === 'plumbing');
  const res = await newRequest(customer, { serviceId: otherService.id });
  assert.equal(res.status, 422);
  assert.equal(res.body.error.fields.serviceId, 'service_not_offered');
  const jeddah = (await ctx.client().get('/api/catalog')).body.cities.find((c) => c.slug === 'jeddah');
  const wrongArea = await newRequest(customer, { cityId: jeddah.id });
  assert.equal(wrongArea.status, 422, 'Riyadh district with Jeddah city');
});

test('admin review moderation hides a review and recalculates the rating', async () => {
  const list = await admin.get('/api/admin/reviews');
  const id = list.body.reviews[0].id;
  assert.equal((await admin.post(`/api/admin/reviews/${id}/status`, { status: 'hidden', note: 'محتوى مخالف' })).status, 200);
  const pub = await ctx.client().get(`/api/companies/${co.slug}`);
  assert.equal(pub.body.company.ratingCount, 0);
  assert.equal((await ctx.client().get(`/api/companies/${co.slug}/reviews`)).body.total, 0);
  assert.equal((await admin.post(`/api/admin/reviews/${id}/status`, { status: 'published' })).status, 200);
});

test('reports: one open report per target, cannot report own company, admin handles it', async () => {
  const r1 = await customer.post('/api/reports', { companyId: co.companyId, reason: 'misleading_price', details: 'السعر الفعلي ضعف المعروض' });
  assert.equal(r1.status, 201);
  assert.equal((await customer.post('/api/reports', { companyId: co.companyId, reason: 'fake' })).status, 409);
  assert.equal((await co.owner.post('/api/reports', { companyId: co.companyId, reason: 'fake' })).status, 409, 'cannot report own company');
  const reviewId = (await admin.get('/api/admin/reviews')).body.reviews[0].id;
  assert.equal((await customer.post('/api/reports', { companyId: co.companyId, targetType: 'review', reviewId, reason: 'abuse' })).status, 201);
  assert.equal((await customer.post('/api/reports', { companyId: co.companyId, targetType: 'review', reviewId: 999999, reason: 'abuse' })).status, 404);
  const open = await admin.get('/api/admin/reports?status=open');
  assert.equal(open.body.total, 2);
  assert.equal((await admin.post(`/api/admin/reports/${open.body.reports[0].id}`, { status: 'resolved', note: 'تم التواصل مع الشركة' })).status, 200);
  const types = (await admin.get('/api/me/notifications')).body.notifications.map((n) => n.type);
  assert.ok(types.includes('report_new'));
});

test('feature flags are enforced by the backend (disabling requests blocks the endpoint)', async () => {
  const site = (await admin.get('/api/admin/site')).body;
  assert.equal((await admin.put('/api/admin/site/features', { ...site.features, serviceRequests: false })).status, 200);
  const blocked = await newRequest();
  assert.equal(blocked.status, 403);
  assert.equal(blocked.body.error.code, 'feature_disabled');
  assert.equal((await admin.put('/api/admin/site/features', { ...site.features, serviceRequests: true })).status, 200);
});
