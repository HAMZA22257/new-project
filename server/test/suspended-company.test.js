// فحص الأمان (2026-11-16): الشركة الموقوفة ما تقدر ترسل رسائل ولا تأكد الوصول ولا ترفع صور عمل على طلب مفتوح، والعميل يكمل عادي.
import { test, before, after } from 'node:test';
import { setup, assert, createAdmin, verifiedCompany, registerVerified, makeImage } from './helpers.js';

let ctx;
before(async () => {
  ctx = await setup();
});
after(() => ctx.close());

test('a suspended company cannot chat, confirm arrival or upload work photos on an open request', async () => {
  const admin = await createAdmin(ctx);
  const co = await verifiedCompany(ctx, admin, { name: 'تكييف الإيقاف' });
  const customer = await registerVerified(ctx, { name: 'عميل الاختبار' });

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
  };
  for (const [k, v] of Object.entries(fields)) form.append(k, String(v));
  const img = await makeImage();
  form.append('photos', new Blob([img.buffer], { type: img.type }), 'ac.png');
  const created = await customer.request('POST', '/api/requests', { form });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const ref = created.body.ref;
  assert.equal((await co.owner.post(`/api/requests/${ref}/status`, { status: 'accepted' })).status, 200);
  // رمز الوصول ينولد لما العميل يفتح الطلب بعد القبول
  const code = (await customer.get(`/api/requests/${ref}`)).body.request.arrivalCode;
  assert.match(code, /^\d{4}$/);

  // قبل الإيقاف: الشركة ترسل رسائلها
  assert.equal((await co.owner.post(`/api/requests/${ref}/messages`, { body: 'السلام عليكم، جاهزين للموعد' })).status, 201);

  assert.equal((await admin.post(`/api/admin/companies/${co.companyId}/status`, { action: 'suspend', reason: 'بلاغات متكررة' })).status, 200);

  const chat = await co.owner.post(`/api/requests/${ref}/messages`, { body: 'رسالة بعد الإيقاف' });
  assert.equal(chat.status, 403);
  assert.equal(chat.body.error.code, 'company_suspended');
  const arrive = await co.owner.post(`/api/requests/${ref}/arrive`, { code });
  assert.equal(arrive.status, 403);
  assert.equal(arrive.body.error.code, 'company_suspended');
  const photo = await co.owner.upload(`/api/requests/${ref}/work-photos`, 'photos', await makeImage(), { kind: 'before' });
  assert.equal(photo.status, 403);
  assert.equal((await ctx.sql`SELECT status FROM service_requests WHERE ref = ${ref}`)[0].status, 'accepted', 'the visit was not started');
  // فحص 2026-11-23: كل تعديل من جهة الشركة الموقوفة ممنوع من مكان واحد (كان الموعد والتعيين والتحويل والضمان ماشين)
  const day = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
  const appt = await co.owner.post(`/api/requests/${ref}/appointment`, { date: day, time: 'morning' });
  assert.equal(appt.status, 403);
  assert.equal(appt.body.error.code, 'company_suspended');
  assert.equal((await co.owner.get(`/api/requests/${ref}`)).status, 200, 'the suspended company can still read the request');

  // العميل يكمل كلامه والطلب ما يتأثر
  assert.equal((await customer.post(`/api/requests/${ref}/messages`, { body: 'هل ما زال الموعد قائمًا؟' })).status, 201);
});
