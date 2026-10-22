// الطلبات (الجولة 6): طلب عاجل لأقرب الشركات الفاتحة، رسايل الطلب + الرد التلقائي، موعد الزيارة، تنبيهات الخدمات، وصفحة الأداء
import { test, before, after } from 'node:test';
import { setup, assert, createAdmin, verifiedCompany, registerVerified } from './helpers.js';

let ctx;
let admin;
let a;
let b;
let catalog;

before(async () => {
  ctx = await setup();
  admin = await createAdmin(ctx);
  a = await verifiedCompany(ctx, admin, { name: 'مؤسسة الأولى للتكييف', lat: 24.7, lng: 46.7 });
  b = await verifiedCompany(ctx, admin, { name: 'مؤسسة الثانية للتكييف', lat: 24.9, lng: 46.9 });
  catalog = (await ctx.client().get('/api/catalog')).body;
});
after(async () => {
  await ctx.close();
});

const riyadh = () => catalog.cities.find((c) => c.slug === 'riyadh');
const form = (fields) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.append(k, String(v));
  return f;
};
async function openAllDay(owner) {
  await owner.put('/api/company/hours', { hours: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, isClosed: false, opens: '00:00', closes: '23:59' })) });
}

test('urgent request goes to the open companies nearby, closest first, as one comparable group', async () => {
  await openAllDay(a.owner);
  await openAllDay(b.owner);
  const customer = await registerVerified(ctx, { name: 'عميل مستعجل' });
  const res = await customer.request('POST', '/api/requests/urgent', {
    form: form({ serviceId: a.service.id, cityId: riyadh().id, details: 'المكيف وقف فجأة والجو حار جدًا، أحتاج فني الحين', contactPhone: '0551112223', lat: 24.71, lng: 46.71 }),
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.equal(res.body.companies, 2);
  const group = (await customer.get(`/api/requests/quotes/${res.body.group}`)).body;
  assert.equal(group.quotes.length, 2);

  // الشركة يوصلها إشعار "طلب عاجل" والطلب معلّم عاجل
  const notes = (await a.owner.get('/api/me/notifications')).body.notifications;
  assert.ok(notes.some((n) => n.type === 'urgent_request_new'));
  const inbox = (await a.owner.get('/api/company/requests?status=new')).body.requests;
  assert.ok(inbox.some((r) => r.urgent));

  // شركة مقفلة الحين ما يوصلها
  await b.owner.put('/api/company/hours', { hours: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, isClosed: true, opens: null, closes: null })) });
  const again = await customer.request('POST', '/api/requests/urgent', {
    form: form({ serviceId: a.service.id, cityId: riyadh().id, details: 'طلب عاجل ثاني للتأكد من الشركات الفاتحة بس', contactPhone: '0551112223' }),
  });
  assert.equal(again.body.companies, 1);
});

test('messages inside a request: both sides chat, unread counts, auto-reply from saved replies, closed when cancelled', async () => {
  // الرد التلقائي من مزايا Pro: الباقة المجانية ترفضه
  const tmp = (await a.owner.post('/api/company/replies', { title: 'تجربة', body: 'رد تجريبي للباقة المجانية' })).body.reply;
  assert.equal((await a.owner.put('/api/company/auto-reply', { replyId: tmp.id })).body.error.code, 'pro_required');
  assert.equal((await admin.post(`/api/admin/companies/${a.companyId}/plan`, { action: 'grant', planCode: 'pro_monthly', amount: 150, note: 'اختبار' })).status, 200);
  const reply = (await a.owner.post('/api/company/replies', { title: 'استلام', body: 'وصلنا طلبك وبنرد عليك خلال ساعة إن شاء الله.' })).body.reply;
  assert.equal((await a.owner.put('/api/company/auto-reply', { replyId: reply.id })).status, 200);

  const customer = await registerVerified(ctx, { name: 'عميل يراسل' });
  const created = await customer.request('POST', '/api/requests', {
    form: form({ companyId: a.companyId, serviceId: a.service.id, cityId: riyadh().id, details: 'أبي تنظيف مكيفين سبليت في البيت', contactPhone: '0553334445' }),
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const ref = created.body.ref;

  // الرد التلقائي وصل العميل
  let msgs = (await customer.get(`/api/requests/${ref}/messages`)).body.messages;
  assert.equal(msgs.length, 1);
  assert.equal(msgs[0].auto, true);
  assert.equal(msgs[0].mine, false);

  assert.equal((await customer.post(`/api/requests/${ref}/messages`, { body: 'تقدرون تجون العصر؟' })).status, 201);
  const view = (await a.owner.get(`/api/requests/${ref}`)).body.request;
  assert.equal(view.unreadMessages, 1);
  msgs = (await a.owner.get(`/api/requests/${ref}/messages`)).body.messages;
  assert.equal(msgs.at(-1).body, 'تقدرون تجون العصر؟');
  assert.equal((await a.owner.get(`/api/requests/${ref}`)).body.request.unreadMessages, 0, 'opening the chat marks it read');
  assert.equal((await a.owner.post(`/api/requests/${ref}/messages`, { body: 'أكيد، الساعة 5 مناسبة؟' })).status, 201);

  // طرف ثالث ما يشوف ولا يرسل
  const stranger = await registerVerified(ctx, { name: 'غريب' });
  assert.equal((await stranger.get(`/api/requests/${ref}/messages`)).status, 404);
  assert.equal((await stranger.post(`/api/requests/${ref}/messages`, { body: 'هلا' })).status, 404);

  await customer.post(`/api/requests/${ref}/status`, { status: 'cancelled' });
  assert.equal((await customer.post(`/api/requests/${ref}/messages`, { body: 'رسالة بعد الإلغاء' })).status, 409);
  await a.owner.put('/api/company/auto-reply', { replyId: null });
});

test('appointment: set while accepting, changed later, shown to the customer and in the calendar list', async () => {
  const customer = await registerVerified(ctx, { name: 'عميل موعد' });
  const created = await customer.request('POST', '/api/requests', {
    form: form({ companyId: a.companyId, serviceId: a.service.id, cityId: riyadh().id, details: 'صيانة مكيف شباك في غرفة النوم', contactPhone: '0553334445' }),
  });
  const ref = created.body.ref;
  const day = (n) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
  const bad = await a.owner.post(`/api/requests/${ref}/status`, { status: 'accepted', appointmentDate: day(-3) });
  assert.equal(bad.status, 422, 'no appointments in the past');
  const ok = await a.owner.post(`/api/requests/${ref}/status`, { status: 'accepted', appointmentDate: day(2), appointmentTime: 'evening' });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.deepEqual(ok.body.request.appointment, { date: day(2), time: 'evening' });

  const changed = await a.owner.post(`/api/requests/${ref}/appointment`, { date: day(3), time: 'morning' });
  assert.equal(changed.status, 200);
  const seen = (await customer.get(`/api/requests/${ref}`)).body.request;
  assert.deepEqual(seen.appointment, { date: day(3), time: 'morning' });
  assert.equal((await customer.post(`/api/requests/${ref}/appointment`, { date: day(4) })).status, 403, 'only the company sets it');
  const notes = (await customer.get('/api/me/notifications')).body.notifications;
  assert.ok(notes.some((n) => n.type === 'request_appointment'));
  const upcoming = (await a.owner.get('/api/company/requests?status=upcoming&size=100')).body.requests;
  assert.equal(upcoming.find((r) => r.ref === ref).appointmentDate.slice(0, 10), day(3));
});

test('service alerts: a customer is told when a new company joins a service in their city', async () => {
  const { runServiceAlerts } = await import('../src/services/engagement.js');
  const customer = await registerVerified(ctx, { name: 'عميل ينتظر' });
  const plumbing = catalog.categories.flatMap((c) => c.services).find((s) => s.slug === 'plumbing');
  const made = await customer.post('/api/me/service-alerts', { serviceId: plumbing.id, cityId: riyadh().id });
  assert.equal(made.status, 201, JSON.stringify(made.body));
  assert.equal(made.body.alerts.length, 1);
  assert.equal((await a.owner.post('/api/me/service-alerts', { serviceId: plumbing.id })).status, 403, 'customers only');

  assert.equal((await runServiceAlerts()).serviceAlerts, 0, 'nothing new yet');
  await verifiedCompany(ctx, admin, { name: 'سباكة الحي', serviceSlug: 'plumbing' });
  assert.equal((await runServiceAlerts()).serviceAlerts, 1);
  const note = (await customer.get('/api/me/notifications')).body.notifications.find((n) => n.type === 'service_alert');
  assert.equal(note.data.count, 1);
  assert.equal(note.link, `/services/plumbing/riyadh`);
  assert.equal((await runServiceAlerts()).serviceAlerts, 0, 'no repeats');

  const del = await customer.del(`/api/me/service-alerts/${made.body.alerts[0].id}`);
  assert.equal(del.body.alerts.length, 0);
});

test('performance: response time, acceptance and completion compared with similar companies', async () => {
  const perf = (await a.owner.get('/api/company/performance')).body;
  assert.equal(perf.periodDays, 90);
  assert.ok(perf.mine.total >= 3);
  assert.ok(perf.mine.acceptanceRate > 0 && perf.mine.acceptanceRate <= 1);
  assert.ok(perf.mine.medianResponseMinutes != null);
  assert.ok(perf.peersCount >= 1);
  assert.ok(perf.peers && typeof perf.peers.total === 'number');
});
