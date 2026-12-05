// الجولة 9: الأجهزة المعروفة، فحص النسخ الاحتياطي والمجلد الثاني، تنبيه الأخطاء المتكررة، "ابعت موقعي"،
// اختيار إشعارات الجوال، أسئلة صفحة الخدمة لجوجل، وتنظيف صور المحادثات القديمة
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test, before, after } from 'node:test';
import { setup, assert, createAdmin, verifiedCompany, registerVerified, uniqueEmail, makeImage, Client } from './helpers.js';

let ctx;
let admin;
let company;
let catalog;
let config;
const backupDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fazaa-r9-backup-'));
const mirrorDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fazaa-r9-mirror-'));

before(async () => {
  ctx = await setup({ BACKUP_DIR: backupDir });
  ({ config } = await import('../src/config.js'));
  admin = await createAdmin(ctx);
  company = await verifiedCompany(ctx, admin, { name: 'مؤسسة الجولة التاسعة' });
  catalog = (await ctx.client().get('/api/catalog')).body;
});
after(async () => {
  await ctx.close();
  for (const d of [backupDir, mirrorDir]) fs.rmSync(d, { recursive: true, force: true });
});

const riyadh = () => catalog.cities.find((c) => c.slug === 'riyadh');
async function openRequest(customer) {
  const f = new FormData();
  for (const [k, v] of Object.entries({ companyId: company.companyId, serviceId: company.service.id, details: 'تسريب ماء تحت المغسلة', cityId: riyadh().id, contactPhone: '0551112233' })) f.append(k, String(v));
  return (await customer.request('POST', '/api/requests', { form: f })).body.ref;
}

test('known devices: listed on the security page; forgetting one makes the next sign-in alert again', async () => {
  const email = uniqueEmail('devices9');
  const browser = await registerVerified(ctx, { email });
  const list = (await browser.get('/api/auth/devices')).body.devices;
  assert.equal(list.length, 1);
  assert.equal(list[0].current, true);
  const phone = new Client(ctx.base);
  const ua = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1';
  assert.equal((await phone.post('/api/auth/login', { email, password: 'Strong#Pass2026' }, { headers: { 'user-agent': ua } })).status, 200);
  const devices = (await browser.get('/api/auth/devices')).body.devices;
  assert.equal(devices.length, 2);
  const iphone = devices.find((d) => d.label === 'Safari · iPhone');
  assert.equal((await browser.del(`/api/auth/devices/${iphone.id}`)).status, 204);
  const [{ id }] = await ctx.sql`SELECT id FROM users WHERE email = ${email}`;
  const alerts = async () => (await ctx.sql`SELECT COUNT(*)::int AS n FROM notifications WHERE user_id = ${id} AND type = 'new_device_login'`)[0].n;
  const beforeN = await alerts();
  assert.equal((await phone.post('/api/auth/login', { email, password: 'Strong#Pass2026' }, { headers: { 'user-agent': ua } })).status, 200);
  assert.equal(await alerts(), beforeN + 1, 'forgotten device alerts again');
});

test('backups: weekly self-test restores into temporary tables; a broken file is caught; a second folder gets a copy', async () => {
  const { verifyBackup, runBackupCheck } = await import('../src/services/backup.js');
  let res = await admin.put('/api/admin/backups/mirror', { dir: 'relative/folder' });
  assert.equal(res.status, 422);
  assert.equal(res.body.error.fields.dir, 'not_absolute');
  assert.equal((await admin.put('/api/admin/backups/mirror', { dir: backupDir })).body.error.fields.dir, 'same_as_main');
  res = await admin.put('/api/admin/backups/mirror', { dir: mirrorDir });
  assert.equal(res.status, 200, JSON.stringify(res.body));

  const created = (await admin.post('/api/admin/backups')).body.backup;
  assert.equal(created.mirrored, path.resolve(mirrorDir));
  assert.ok(fs.existsSync(path.join(mirrorDir, created.name, 'manifest.json')), 'copied to the second folder');
  const check = (await admin.post(`/api/admin/backups/${created.name}/verify`)).body.check;
  assert.equal(check.ok, true, JSON.stringify(check.problems));
  assert.ok(check.rows > 0 && check.tables > 20);
  assert.ok((await runBackupCheck()).rows > 0);
  // ملف خربان ← الفحص يلقطه، والبيانات الحالية ما تتأثر
  const before = (await ctx.sql`SELECT COUNT(*)::int AS n FROM companies`)[0].n;
  fs.writeFileSync(path.join(backupDir, created.name, 'companies.csv.gz'), 'not gzip');
  const broken = await verifyBackup(created.name);
  assert.equal(broken.ok, false);
  assert.ok(broken.problems.some((p) => p.startsWith('companies')));
  await assert.rejects(runBackupCheck(), /failed the check/);
  assert.equal((await ctx.sql`SELECT COUNT(*)::int AS n FROM companies`)[0].n, before);
  const status = (await admin.get('/api/admin/backups')).body;
  assert.equal(status.mirror.dir, path.resolve(mirrorDir));
});

test('repeated errors alert the owner (failed automatic tasks right away)', async () => {
  const { recordError, shouldAlert } = await import('../src/services/errorLog.js');
  assert.equal(shouldAlert('server', 1), false);
  assert.equal(shouldAlert('server', 5), true);
  assert.equal(shouldAlert('job', 1), true);
  const [{ id: adminId }] = await ctx.sql`SELECT id FROM users WHERE role = 'admin' LIMIT 1`;
  const count = async () => (await ctx.sql`SELECT COUNT(*)::int AS n FROM notifications WHERE user_id = ${adminId} AND type = 'error_repeating'`)[0].n;
  const start = await count();
  for (let i = 0; i < 4; i++) await recordError({ source: 'server', message: 'TypeError: boom in round 9', path: '/api/x' });
  assert.equal(await count(), start, 'not yet');
  await recordError({ source: 'server', message: 'TypeError: boom in round 9', path: '/api/x' });
  assert.equal(await count(), start + 1, 'fifth time → alert');
  await recordError({ source: 'job', message: 'backup: disk full', path: 'job:backup' });
  assert.equal(await count(), start + 2, 'failed task → alert at once');
});

test('chat: "send my location" arrives as a map link; outside Saudi Arabia is refused', async () => {
  const customer = await registerVerified(ctx);
  const ref = await openRequest(customer);
  let res = await customer.post(`/api/requests/${ref}/messages`, { lat: 24.774265, lng: 46.738586 });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.deepEqual(res.body.message.location, { lat: 24.774265, lng: 46.738586 });
  const seen = (await company.owner.get(`/api/requests/${ref}/messages`)).body.messages.at(-1);
  assert.deepEqual(seen.location, { lat: 24.774265, lng: 46.738586 });
  res = await customer.post(`/api/requests/${ref}/messages`, { lat: 51.5, lng: -0.12 });
  assert.equal(res.status, 422);
});

test('phone notifications: each person picks what reaches the phone; security always does', async () => {
  const { pushGroup } = await import('../src/services/notifications.js');
  assert.equal(pushGroup('request_message'), 'messages');
  assert.equal(pushGroup('quote_received'), 'requests');
  assert.equal(pushGroup('market_order_paid'), 'market');
  assert.equal(pushGroup('upkeep_reminder'), 'reminders');
  assert.equal(pushGroup('new_device_login'), null);
  assert.equal(pushGroup('payment_failed'), null);
  const c = await registerVerified(ctx);
  assert.deepEqual((await c.get('/api/me/push')).body.prefs, { requests: true, messages: true, market: true, reminders: true, quiet: false });
  const res = await c.put('/api/me/push/prefs', { reminders: false, market: false });
  assert.deepEqual(res.body.prefs, { requests: true, messages: true, market: false, reminders: false, quiet: false });
  assert.equal((await c.put('/api/me/push/prefs', { quiet: true })).body.prefs.quiet, true);
  const { isQuietHour } = await import('../src/services/notifications.js');
  assert.equal(isQuietHour(new Date('2026-01-01T21:00:00Z')), true); // 12 بالليل في الرياض
  assert.equal(isQuietHour(new Date('2026-01-01T04:30:00Z')), false); // 7:30 الصبح
  assert.equal(isQuietHour(new Date('2026-01-01T03:59:00Z')), true); // 6:59 الصبح
  assert.equal((await c.put('/api/me/push/prefs', { reminders: 'nope' })).status, 422);
});

test('service pages: questions and answers built from real data, the same text goes to Google', async () => {
  const res = await ctx.client().get('/api/service-faq?service=ac&city=riyadh');
  assert.equal(res.status, 200);
  const items = res.body.items;
  assert.ok(items.length >= 4);
  assert.ok(items.some((x) => /موثّقة في الرياض/.test(x.qAr)), 'company count question');
  assert.ok(items.every((x) => x.qAr && x.aAr && x.qEn && x.aEn));
  const dist = path.join(config.clientDist, 'index.html');
  if (fs.existsSync(dist)) {
    const html = await (await fetch(`${ctx.base}/services/ac/riyadh`)).text();
    assert.match(html, /"@type":"FAQPage"/);
    assert.ok(html.includes(items[0].qAr.replace(/"/g, '\\"')) || html.includes(items[0].qAr), 'same text as the page');
  }
});

test('old chat photos are removed after the chosen period (text stays); 0 keeps them forever', async () => {
  const { pruneOldChatPhotos } = await import('../src/services/retention.js');
  const customer = await registerVerified(ctx);
  const ref = await openRequest(customer);
  const up = await customer.upload(`/api/requests/${ref}/messages`, 'photo', await makeImage(120, 90), { body: 'هذي صورة التسريب' });
  assert.equal(up.status, 201, JSON.stringify(up.body));
  // رسالة صورة بس (بدون نص)
  assert.equal((await customer.upload(`/api/requests/${ref}/messages`, 'photo', await makeImage(80, 60))).status, 201);
  const [m] = await ctx.sql`SELECT id, image_key FROM request_messages WHERE body = 'هذي صورة التسريب'`;
  const file = path.join(config.storage.localDir, m.image_key);
  assert.ok(fs.existsSync(file));
  await ctx.sql`UPDATE service_requests SET status = 'completed', completed_at = now() - interval '8 months' WHERE ref = ${ref}`;

  assert.equal((await admin.put('/api/admin/storage/retention', { chatPhotoMonths: 7 })).status, 422);
  assert.equal((await admin.put('/api/admin/storage/retention', { chatPhotoMonths: 0 })).status, 200);
  assert.equal(await pruneOldChatPhotos(), 0, 'never');
  assert.equal((await admin.put('/api/admin/storage/retention', { chatPhotoMonths: 12 })).status, 200);
  assert.equal(await pruneOldChatPhotos(), 0, '8 months < 12');
  assert.equal((await admin.put('/api/admin/storage/retention', { chatPhotoMonths: 6 })).status, 200);
  assert.ok((await pruneOldChatPhotos()) >= 2);
  const [after] = await ctx.sql`SELECT image_key, body FROM request_messages WHERE id = ${m.id}`;
  assert.equal(after.image_key, null);
  assert.equal(after.body, 'هذي صورة التسريب');
  const photoOnly = await ctx.sql`SELECT body FROM request_messages WHERE request_id = (SELECT id FROM service_requests WHERE ref = ${ref}) AND id <> ${m.id}`;
  assert.equal(photoOnly[0].body, '(انحذفت الصورة)');
  assert.ok(!fs.existsSync(file), 'file removed');
});

test('voice search can use the microphone on the site itself', async () => {
  const res = await fetch(`${ctx.base}/healthz`);
  assert.match(res.headers.get('permissions-policy'), /microphone=\(self\)/);
});

test('sign-in history: the last sign-ins with device and method, only for the account itself', async () => {
  const email = uniqueEmail('history');
  await registerVerified(ctx, { email });
  const c = new Client(ctx.base);
  await c.post('/api/auth/login', { email, password: 'Strong#Pass2026' }, { headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0) Chrome/141.0 Safari/537.36' } });
  const res = await c.get('/api/auth/logins');
  assert.equal(res.status, 200);
  assert.equal(res.body.logins[0].device, 'Chrome · Windows');
  assert.equal(res.body.logins[0].method, 'password');
  assert.equal((await ctx.client().get('/api/auth/logins')).status, 401);
});

test('download my data: one JSON file with everything, and no secrets', async () => {
  const email = uniqueEmail('export');
  const c = await registerVerified(ctx, { email, name: 'عميل يطلب بياناته' });
  await openRequest(c);
  const res = await c.request('GET', '/api/me/export');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-disposition'), /fazaa-data-/);
  const data = res.body;
  assert.equal(data.account.email, email);
  assert.equal(data.requests.length, 1);
  const text = JSON.stringify(data);
  assert.doesNotMatch(text, /password_hash|totp|recovery|\$argon|\$2[aby]\$/);
});

test('edit a review within 7 days; abusive edits are held; the company is told', async () => {
  const customer = await registerVerified(ctx);
  const ref = await openRequest(customer);
  for (const status of ['accepted', 'in_progress', 'completed']) await company.owner.post(`/api/requests/${ref}/status`, { status });
  const f = new FormData();
  for (const [k, v] of Object.entries({ quality: 2, punctuality: 2, conduct: 2, value: 2, comment: 'تأخروا' })) f.append(k, String(v));
  assert.equal((await customer.request('POST', `/api/requests/${ref}/review`, { form: f })).status, 201);
  assert.equal((await customer.get(`/api/requests/${ref}`)).body.request.review.canEdit, true);
  let res = await customer.put(`/api/requests/${ref}/review`, { quality: 5, punctuality: 4, conduct: 5, value: 5, comment: 'رجعوا وصلحوها، شكرًا' });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const review = (await customer.get(`/api/requests/${ref}`)).body.request.review;
  assert.equal(review.rating, 4.75);
  res = await customer.put(`/api/requests/${ref}/review`, { quality: 1, punctuality: 1, conduct: 1, value: 1, comment: 'يا حمار' });
  assert.equal(res.body.held, 'abuse');
  assert.equal((await company.owner.put(`/api/requests/${ref}/review`, { quality: 5, punctuality: 5, conduct: 5, value: 5 })).status, 403);
  await ctx.sql`UPDATE reviews SET created_at = now() - interval '8 days' WHERE request_id = (SELECT id FROM service_requests WHERE ref = ${ref})`;
  res = await customer.put(`/api/requests/${ref}/review`, { quality: 5, punctuality: 5, conduct: 5, value: 5, comment: 'تمام' });
  assert.equal(res.body.error.code, 'review_edit_closed');
});

test('add the visit to the phone calendar (.ics with a reminder)', async () => {
  const customer = await registerVerified(ctx);
  const ref = await openRequest(customer);
  assert.equal((await customer.request('GET', `/api/requests/${ref}/calendar.ics`)).status, 404, 'no visit yet');
  const day = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10); // موعد قدّام دايمًا (التاريخ الثابت انتهى)
  await company.owner.post(`/api/requests/${ref}/status`, { status: 'accepted', appointmentDate: day, appointmentTime: 'evening' });
  const res = await customer.request('GET', `/api/requests/${ref}/calendar.ics`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/calendar/);
  const ics = Buffer.from(res.buffer).toString('utf8');
  assert.ok(ics.includes(`DTSTART;TZID=Asia/Riyadh:${day.replaceAll('-', '')}T170000`), ics);
  assert.match(ics, /BEGIN:VALARM/);
  assert.equal((await new Client(ctx.base).request('GET', `/api/requests/${ref}/calendar.ics`)).status, 401);
});

test('Pro perks: yearly 1990 SAR, team size, Pro badge, half market commission', async () => {
  const plans = (await company.owner.get('/api/company/billing')).body.plans;
  assert.equal(plans.find((p) => p.code === 'pro_yearly').price, 1990);
  const free = await verifiedCompany(ctx, admin, { name: 'شركة مجانية للفريق', serviceSlug: 'plumbing' });
  assert.equal((await free.owner.get('/api/company/team')).body.max, 1);
  assert.equal((await free.owner.post('/api/company/team', { name: 'فني أول', email: uniqueEmail('t1') })).status, 201);
  const second = await free.owner.post('/api/company/team', { name: 'فني ثاني', email: uniqueEmail('t2') });
  assert.equal(second.body.error.code, 'team_limit');
  assert.equal((await admin.post(`/api/admin/companies/${free.companyId}/plan`, { action: 'grant', planCode: 'pro_monthly', amount: 150, note: 'اختبار' })).status, 200);
  assert.equal((await free.owner.get('/api/company/team')).body.max, 15);
  assert.equal((await free.owner.post('/api/company/team', { name: 'فني ثاني', email: uniqueEmail('t3') })).status, 201);
  const [{ slug }] = await ctx.sql`SELECT slug FROM companies WHERE id = ${free.companyId}`;
  assert.equal((await ctx.client().get(`/api/companies/${slug}`)).body.company.pro, true);
  const { effectivePlan } = await import('../src/services/billing.js');
  const [row] = await ctx.sql`SELECT * FROM companies WHERE id = ${free.companyId}`;
  assert.equal((await effectivePlan(row)).features.marketCommissionDiscount, 50);
});

test('account photo: upload, shown in the account data, removable; the mobile number is set once', async () => {
  const c = await registerVerified(ctx);
  let res = await c.upload('/api/me/avatar', 'photo', await makeImage(300, 300));
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.match(res.body.user.avatar, /avatars\//);
  assert.equal(res.body.user.hasOwnAvatar, true);
  const [{ avatar }] = await ctx.sql`SELECT avatar FROM users WHERE email = ${res.body.user.email}`;
  const file = path.join(config.storage.localDir, avatar);
  assert.ok(fs.existsSync(file));
  res = await c.del('/api/me/avatar');
  assert.equal(res.body.user.avatar, null);
  assert.ok(!fs.existsSync(file), 'old file removed');
  // الشركة بدون صورة: يظهر شعارها
  const me = (await company.owner.get('/api/auth/me')).body.user;
  assert.ok('avatar' in me);
  assert.equal(me.company.crNumber.length, 10);
  // الجوال: ينضاف مرة، وتغييره ممنوع من هنا
  assert.equal((await c.patch('/api/me', { phone: '0551234567' })).status, 200);
  assert.equal((await c.patch('/api/me', { phone: '0559999999' })).body.error.code, 'phone_locked');
  assert.equal((await c.patch('/api/me', { name: 'اسم جديد' })).status, 200, 'other fields still editable');
});
