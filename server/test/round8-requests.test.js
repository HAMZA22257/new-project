// الجولة 8 — الطلبات: إشعارات الجوال، أسئلة الخدمة، تغيير الموعد، "في الطريق"، صور المحادثة، أسباب الإلغاء،
// تذكير المواعيد والصيانة الدورية، العناوين المحفوظة، والطلب العاجل لما الشركات مسكّرة
import { test, before, after } from 'node:test';
import http from 'node:http';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { once } from 'node:events';
import { setup, assert, createAdmin, verifiedCompany, registerVerified, makeImage } from './helpers.js';

const require = createRequire(import.meta.url);
const ece = require('http_ece');

let ctx;
let admin;
let company;
let catalog;

before(async () => {
  ctx = await setup();
  admin = await createAdmin(ctx);
  company = await verifiedCompany(ctx, admin, { name: 'مؤسسة التذكير للتكييف' });
  catalog = (await ctx.client().get('/api/catalog')).body;
});
after(async () => {
  await ctx.close();
});

const riyadh = () => catalog.cities.find((c) => c.slug === 'riyadh');
const form = (fields) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.append(k, typeof v === 'string' ? v : JSON.stringify(v));
  return f;
};
const base = () => ({ companyId: company.companyId, serviceId: company.service.id, details: 'المكيف ما يبرد ويطلع صوت غريب من الوحدة الخارجية', cityId: riyadh().id, contactPhone: '0559876543' });

async function newRequest(customer, extra = {}) {
  const res = await customer.request('POST', '/api/requests', { form: form({ ...base(), ...extra }) });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.ref;
}

test('the AC service ships with ready-made questions; answers are validated and saved with the request', async () => {
  const ac = catalog.categories.flatMap((c) => c.services).find((s) => s.slug === 'ac');
  assert.ok(ac.questions.length >= 2);
  assert.equal(ac.reminderMonths, 6);
  const customer = await registerVerified(ctx, { name: 'عميل الأسئلة' });
  // سؤال إلزامي ناقص
  const missing = await customer.request('POST', '/api/requests', { form: form({ ...base(), answers: { units: 2 } }) });
  assert.equal(missing.status, 422);
  assert.equal(missing.body.error.fields['answers.ac_type'], 'required');
  // خيار غير موجود
  const bad = await customer.request('POST', '/api/requests', { form: form({ ...base(), answers: { ac_type: 9 } }) });
  assert.equal(bad.status, 422);

  const ref = await newRequest(customer, { answers: { ac_type: 0, units: 3, issue: 1 } });
  const view = (await company.owner.get(`/api/requests/${ref}`)).body.request;
  assert.deepEqual(
    view.answers.map((a) => [a.q, a.a]),
    [['نوع المكيف', 'سبليت'], ['كم وحدة؟', '3'], ['وش تحتاج؟', 'صوته عالي']]
  );
  // بدون إرسال الإجابات أصلًا (تطبيق قديم): الطلب يمشي
  await newRequest(customer);
});

test('customer changes the time: direct before acceptance, and the company approves a new visit time with one tap after', async () => {
  const customer = await registerVerified(ctx, { name: 'عميل يغير الموعد' });
  const ref = await newRequest(customer);
  const day = (n) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

  let res = await customer.post(`/api/requests/${ref}/reschedule`, { date: day(3), time: 'evening' });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.request.preferredDate.slice(0, 10), day(3));
  assert.equal((await company.owner.post(`/api/requests/${ref}/reschedule`, { date: day(3) })).status, 403, 'only the customer asks');

  assert.equal((await company.owner.post(`/api/requests/${ref}/status`, { status: 'accepted', appointmentDate: day(2), appointmentTime: 'morning' })).status, 200);
  res = await customer.post(`/api/requests/${ref}/reschedule`, { date: day(5), time: 'afternoon', note: 'عندي ظرف يوم الخميس' });
  assert.equal(res.body.request.reschedule.time, 'afternoon');
  assert.equal(res.body.request.appointment.date.slice(0, 10), day(2), 'the visit stays until the company answers');

  const notes = (await company.owner.get('/api/me/notifications')).body.notifications;
  assert.ok(notes.some((n) => n.type === 'request_reschedule' && n.data.ref === ref));
  assert.equal((await customer.post(`/api/requests/${ref}/reschedule/answer`, { approve: true })).status, 403);

  res = await company.owner.post(`/api/requests/${ref}/reschedule/answer`, { approve: true });
  assert.equal(res.status, 200);
  assert.equal(res.body.request.appointment.date.slice(0, 10), day(5));
  assert.equal(res.body.request.appointment.time, 'afternoon');
  assert.equal(res.body.request.reschedule, null);
  const cn = (await customer.get('/api/me/notifications')).body.notifications;
  assert.ok(cn.some((n) => n.type === 'reschedule_approved'));
  assert.equal((await company.owner.post(`/api/requests/${ref}/reschedule/answer`, { approve: false })).status, 409, 'nothing pending');
});

test('"on the way" reaches the customer once every 5 minutes at most', async () => {
  const customer = await registerVerified(ctx, { name: 'عميل ينتظر الفني' });
  const ref = await newRequest(customer);
  assert.equal((await company.owner.post(`/api/requests/${ref}/on-the-way`, { eta: 30 })).status, 409, 'accept first');
  await company.owner.post(`/api/requests/${ref}/status`, { status: 'accepted' });
  const res = await company.owner.post(`/api/requests/${ref}/on-the-way`, { eta: 30 });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal((await company.owner.post(`/api/requests/${ref}/on-the-way`, { eta: 20 })).status, 429);
  const view = (await customer.get(`/api/requests/${ref}`)).body.request;
  assert.equal(view.onTheWay.eta, 30);
  assert.ok(view.events.some((e) => e.status === 'on_the_way'));
  assert.equal((await customer.post(`/api/requests/${ref}/on-the-way`, {})).status, 403);
});

test('photos in the request chat are private to the two sides', async () => {
  const customer = await registerVerified(ctx, { name: 'عميل يصور المشكلة' });
  const ref = await newRequest(customer);
  const img = await makeImage(800, 600, 'jpeg');
  const f = new FormData();
  f.append('photo', new Blob([img.buffer], { type: img.type }), img.name);
  const sent = await customer.request('POST', `/api/requests/${ref}/messages`, { form: f });
  assert.equal(sent.status, 201, JSON.stringify(sent.body));
  assert.equal(sent.body.message.body, '');
  assert.match(sent.body.message.photo, /\/messages\/\d+\/photo$/);

  const empty = await customer.request('POST', `/api/requests/${ref}/messages`, { form: new FormData() });
  assert.equal(empty.status, 422, 'text or photo is required');

  const list = (await company.owner.get(`/api/requests/${ref}/messages`)).body.messages;
  const url = list.find((m) => m.photo).photo;
  const full = await company.owner.get(url);
  assert.equal(full.status, 200);
  const thumb = await customer.get(`${url}?size=thumb`);
  assert.equal(thumb.status, 200);
  const stranger = await registerVerified(ctx, { name: 'شخص ثاني' });
  assert.equal((await stranger.get(url)).status, 404);
});

test('cancelling with a reason tells the company why', async () => {
  const customer = await registerVerified(ctx, { name: 'عميل يلغي' });
  const ref = await newRequest(customer);
  const res = await customer.post(`/api/requests/${ref}/status`, { status: 'cancelled', reason: 'found_other', note: 'لقيت فني قريب مني' });
  assert.equal(res.status, 200);
  assert.equal(res.body.request.cancelReason, 'found_other');
  const n = (await company.owner.get('/api/me/notifications')).body.notifications.find((x) => x.type === 'request_cancelled' && x.data.ref === ref);
  assert.equal(n.data.reason, 'found_other');
});

test('visit reminders: the day before and two hours before, once each, for both sides', async () => {
  const { runAppointmentReminders, soonReminderDue } = await import('../src/services/reminders.js');
  assert.equal(soonReminderDue('afternoon', '11:05'), true);
  assert.equal(soonReminderDue('afternoon', '10:30'), false);
  assert.equal(soonReminderDue('any', '08:10'), true);

  const customer = await registerVerified(ctx, { name: 'عميل عنده موعد' });
  const ref = await newRequest(customer);
  // الساعة 10 الصبح بتوقيت الرياض اليوم، والموعد بكرة العصر
  const today = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);
  const at10 = Date.parse(`${today}T10:00:00+03:00`);
  const tomorrow = new Date(Date.parse(today) + 86_400_000).toISOString().slice(0, 10);
  await ctx.sql`UPDATE service_requests SET status = 'accepted', appointment_date = ${tomorrow}, appointment_time = 'afternoon' WHERE ref = ${ref}`;

  let r = await runAppointmentReminders(at10);
  assert.ok(r.day >= 1);
  await runAppointmentReminders(at10);
  let notes = (await customer.get('/api/me/notifications')).body.notifications.filter((n) => n.type === 'appointment_reminder' && n.data.ref === ref);
  assert.equal(notes.length, 1, 'once');
  assert.equal(notes[0].data.when, 'tomorrow');
  assert.ok((await company.owner.get('/api/me/notifications')).body.notifications.some((n) => n.type === 'appointment_reminder' && n.data.ref === ref));

  // يوم الموعد الساعة 11:30 (قبل العصر بساعة ونص)
  const nextDay11 = Date.parse(`${tomorrow}T11:30:00+03:00`);
  r = await runAppointmentReminders(nextDay11);
  assert.ok(r.soon >= 1);
  notes = (await customer.get('/api/me/notifications')).body.notifications.filter((n) => n.type === 'appointment_reminder' && n.data.ref === ref);
  assert.equal(notes.length, 2);
  assert.equal(notes[0].data.when, 'today');
});

test('upkeep reminder: six months after an AC job, unless the customer already ordered again', async () => {
  const { runUpkeepReminders } = await import('../src/services/reminders.js');
  const customer = await registerVerified(ctx, { name: 'عميل الصيانة الدورية' });
  const ref = await newRequest(customer);
  await ctx.sql`UPDATE service_requests SET status = 'completed', completed_at = now() - interval '6 months 3 days', created_at = now() - interval '6 months 5 days' WHERE ref = ${ref}`;
  const other = await registerVerified(ctx, { name: 'عميل طلب مرة ثانية' });
  const old = await newRequest(other);
  await ctx.sql`UPDATE service_requests SET status = 'completed', completed_at = now() - interval '6 months 3 days', created_at = now() - interval '6 months 5 days' WHERE ref = ${old}`;
  await newRequest(other); // طلب جديد بعده → ما يحتاج تذكير

  await runUpkeepReminders();
  await runUpkeepReminders();
  const mine = (await customer.get('/api/me/notifications')).body.notifications.filter((n) => n.type === 'upkeep_reminder');
  assert.equal(mine.length, 1);
  assert.equal(mine[0].link, `/companies/${company.slug}?again=${ref}`);
  assert.equal(mine[0].data.months, 6);
  assert.equal((await other.get('/api/me/notifications')).body.notifications.filter((n) => n.type === 'upkeep_reminder').length, 0);
});

test('saved addresses: up to 10 per customer, private to the owner', async () => {
  const customer = await registerVerified(ctx, { name: 'عميل العناوين' });
  const area = riyadh().areas[0];
  let res = await customer.post('/api/me/addresses', { label: 'البيت', kind: 'home', cityId: riyadh().id, areaId: area.id, address: 'شارع التحلية، عمارة 12' });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const id = res.body.addresses[0].id;
  res = await customer.post('/api/me/addresses', { label: 'غلط', cityId: riyadh().id, areaId: 999999 });
  assert.equal(res.status, 422);
  const stranger = await registerVerified(ctx, { name: 'غريب' });
  await stranger.del(`/api/me/addresses/${id}`);
  assert.equal((await customer.get('/api/me/addresses')).body.addresses.length, 1);
  res = await customer.put(`/api/me/addresses/${id}`, { label: 'بيت أهلي', kind: 'home', cityId: riyadh().id });
  assert.equal(res.body.addresses[0].label, 'بيت أهلي');
  assert.equal(res.body.addresses[0].areaId, null);
  // العنوان الوطني المختصر: يتوحّد (حروف كبيرة بدون مسافات) والصيغة الغلط ترجع 422
  res = await customer.put(`/api/me/addresses/${id}`, { label: 'بيت أهلي', cityId: riyadh().id, shortAddress: 'rrrd 2929' });
  assert.equal(res.body.addresses[0].shortAddress, 'RRRD2929');
  // الموقع على الخريطة: ينحفظ داخل السعودية بس، والإحداثيين مع بعض
  const spot = { label: 'بيت أهلي', cityId: riyadh().id, lat: 24.713612, lng: 46.675296 };
  const saved = await customer.put(`/api/me/addresses/${id}`, spot);
  assert.deepEqual([saved.body.addresses[0].lat, saved.body.addresses[0].lng], [24.713612, 46.675296]);
  assert.equal((await customer.put(`/api/me/addresses/${id}`, { ...spot, lng: null })).status, 422);
  assert.equal((await customer.put(`/api/me/addresses/${id}`, { ...spot, lat: 51.5, lng: -0.1 })).status, 422);
  assert.equal((await customer.put(`/api/me/addresses/${id}`, { label: 'x', cityId: riyadh().id, shortAddress: 'RR12' })).status, 422);
  assert.equal((await company.owner.post('/api/me/addresses', { label: 'المكتب', cityId: riyadh().id })).status, 403, 'customers only');
});

test('urgent request when everyone is closed: shows when the nearest companies open, then queues it for them', async () => {
  const { runOpeningNotices } = await import('../src/services/reminders.js');
  const urgentSvc = catalog.categories.flatMap((c) => c.services).find((s) => s.slug === 'towing');
  const towing = await verifiedCompany(ctx, admin, { name: 'سطحات الليل', serviceSlug: 'towing' });
  // مسكّرة الحين: تفتح بكرة (كل الأيام 06:00–06:01 بس، فأغلب الوقت مسكّرة)
  const now = new Date(Date.now() + 3 * 3600_000);
  const closedDay = now.getUTCDay();
  const hours = [0, 1, 2, 3, 4, 5, 6].map((day) => (day === closedDay ? { day, isClosed: true } : { day, isClosed: false, opens: '06:00', closes: '06:01' }));
  assert.equal((await towing.owner.put('/api/company/hours', { hours })).status, 200);

  const customer = await registerVerified(ctx, { name: 'عميل بالليل' });
  const fields = { serviceId: urgentSvc.id, cityId: riyadh().id, details: 'سيارتي متعطلة على الطريق وأحتاج سطحة', contactPhone: '0551231234' };
  let res = await customer.request('POST', '/api/requests/urgent', { form: form(fields) });
  assert.equal(res.status, 404);
  assert.equal(res.body.error.code, 'no_open_companies');
  assert.equal(res.body.error.upcoming.length, 1);
  assert.equal(res.body.error.upcoming[0].slug, towing.slug);
  assert.ok(Date.parse(res.body.error.upcoming[0].opensAt) > Date.now());

  res = await customer.request('POST', '/api/requests/urgent', { form: form({ ...fields, whenOpen: '1' }) });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.equal(res.body.queued, true);
  const ref = res.body.refs[0];
  const view = (await customer.get(`/api/requests/${ref}`)).body.request;
  assert.ok(view.opensAt);

  await ctx.sql`UPDATE service_requests SET opens_at = now() - interval '1 minute' WHERE ref = ${ref}`;
  await runOpeningNotices();
  await runOpeningNotices();
  const notes = (await towing.owner.get('/api/me/notifications')).body.notifications.filter((n) => n.type === 'urgent_request_waiting');
  assert.equal(notes.length, 1);
});

test('phone notifications: subscribe a device, receive an encrypted push, and drop dead devices', async (t) => {
  const key = (await ctx.client().get('/api/push/key')).body.publicKey;
  assert.match(key, /^[A-Za-z0-9_-]{80,}$/);

  // جهاز وهمي: مفتاح ECDH وسر المصادقة مثل المتصفح بالضبط
  const device = crypto.createECDH('prime256v1');
  device.generateKeys();
  const authSecret = crypto.randomBytes(16);
  const received = [];
  let status = 201;
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      received.push({ headers: req.headers, body: Buffer.concat(chunks) });
      res.writeHead(status).end();
    });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const endpoint = `http://127.0.0.1:${server.address().port}/push/abc`;

  const customer = await registerVerified(ctx, { name: 'عميل الجوال' });
  const sub = { endpoint, keys: { p256dh: device.getPublicKey().toString('base64url'), auth: authSecret.toString('base64url') } };
  assert.equal((await customer.post('/api/me/push', { ...sub, endpoint: 'https://evil.example.com/x' })).status, 422, 'unknown push hosts are refused');
  assert.equal((await customer.post('/api/me/push', sub)).status, 201);
  assert.equal((await customer.get('/api/me/push')).body.devices, 1);

  const ref = await newRequest(customer);
  await company.owner.post(`/api/requests/${ref}/status`, { status: 'accepted' });
  for (let i = 0; i < 50 && !received.length; i++) await new Promise((r) => setTimeout(r, 50));
  assert.equal(received.length, 1);
  assert.equal(received[0].headers['content-encoding'], 'aes128gcm');
  assert.match(received[0].headers.authorization, /^vapid t=/);
  const plain = JSON.parse(ece.decrypt(received[0].body, { version: 'aes128gcm', privateKey: device, authSecret }).toString('utf8'));
  assert.equal(plain.title, 'فزعة');
  assert.match(plain.body, /قبلت طلبك/);
  assert.equal(plain.url, `/account/requests/${ref}`);

  // الجهاز ألغى الاشتراك (410): ينشال تلقائيًا
  status = 410;
  await customer.post('/api/me/push/test');
  assert.equal((await customer.get('/api/me/push')).body.devices, 0);
});
