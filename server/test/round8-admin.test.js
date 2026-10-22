// الجولة 8 — الإدارة: الكلام المسيء، التقييمات الوهمية، الإجراءات الجماعية، النمو الأسبوعي، تصدير Excel،
// سجل الأخطاء، والنسخ الاحتياطي اليومي مع الاسترجاع من اللوحة
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { test, before, after } from 'node:test';
import { setup, assert, createAdmin, verifiedCompany, registerVerified } from './helpers.js';

let ctx;
let admin;
let company;
let catalog;
const backupDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fazaa-admin-backup-'));

before(async () => {
  ctx = await setup({ BACKUP_DIR: backupDir, FAKE_REVIEW_CHECKS: '1' });
  admin = await createAdmin(ctx);
  company = await verifiedCompany(ctx, admin, { name: 'مؤسسة الإشراف للتكييف' });
  catalog = (await ctx.client().get('/api/catalog')).body;
});
after(async () => {
  await ctx.close();
  fs.rmSync(backupDir, { recursive: true, force: true });
});

const riyadh = () => catalog.cities.find((c) => c.slug === 'riyadh');
async function completedRequest(customer) {
  const f = new FormData();
  for (const [k, v] of Object.entries({ companyId: company.companyId, serviceId: company.service.id, details: 'صيانة مكيف سبليت في الصالة', cityId: riyadh().id, contactPhone: '0551112233' })) f.append(k, String(v));
  const ref = (await customer.request('POST', '/api/requests', { form: f })).body.ref;
  for (const status of ['accepted', 'in_progress', 'completed']) await company.owner.post(`/api/requests/${ref}/status`, { status });
  // طلب عادي (مو "خلص بعد دقايق")
  await ctx.sql`UPDATE service_requests SET created_at = now() - interval '3 days', completed_at = now() - interval '2 days' WHERE ref = ${ref}`;
  return ref;
}
const review = (customer, ref, comment) =>
  customer.request('POST', `/api/requests/${ref}/review`, {
    form: (() => {
      const f = new FormData();
      for (const [k, v] of Object.entries({ quality: 1, punctuality: 1, conduct: 1, value: 1, comment })) f.append(k, String(v));
      return f;
    })(),
  });

test('abusive words: masked in chat messages, and an abusive review is held until the admin decides', async () => {
  const { findAbuse, maskAbuse } = await import('../src/services/moderation.js');
  assert.equal(findAbuse('الفني محترم والشغل ممتاز').length, 0);
  assert.equal(findAbuse('المكيف كان وسخ ونظفوه').length, 0, 'describing dirt is fine');
  assert.ok(findAbuse('انت حمار').length > 0);
  assert.equal(maskAbuse('يا كلب').text, '** ***');

  const customer = await registerVerified(ctx, { name: 'عميل معصب' });
  const ref = await completedRequest(customer);
  // المحادثة تبقى مفتوحة بعد الإنجاز (أسئلة الضمان) — والكلام المسيء ينخفى
  const sent = await customer.post(`/api/requests/${ref}/messages`, { body: 'متى توصلون يا حمار' });
  assert.equal(sent.status, 201, JSON.stringify(sent.body));
  assert.equal(sent.body.message.body, 'متى توصلون ** ****');
  const seen = (await company.owner.get(`/api/requests/${ref}/messages`)).body.messages.at(-1);
  assert.equal(seen.body, 'متى توصلون ** ****', 'the company never sees the insult');

  const res = await review(customer, ref, 'شغلكم زبالة يا حيوان');
  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.equal(res.body.held, 'abuse');
  const pub = (await ctx.client().get(`/api/companies/${company.slug}/reviews`)).body;
  assert.equal(pub.total, 0, 'not public');
  const flagged = (await admin.get('/api/admin/reviews?status=flagged')).body.reviews;
  assert.equal(flagged.length, 1);
  assert.equal(flagged[0].autoFlag, 'abuse');
  // الإدارة تنشره (أو تخليه مخفي)
  assert.equal((await admin.post('/api/admin/reviews/bulk', { ids: [flagged[0].id], status: 'published' })).body.updated, 1);
  assert.equal((await ctx.client().get(`/api/companies/${company.slug}/reviews`)).body.total, 1);
});

test('fake reviews: same network as the owner, instant job on a brand-new account, or a burst of new accounts', async () => {
  const { reviewSignals } = await import('../src/services/moderation.js');
  const customer = await registerVerified(ctx, { name: 'عميل جديد جدًا' });
  const [owner] = await ctx.sql`SELECT owner_id FROM companies WHERE id = ${company.companyId}`;
  const [{ id: customerId }] = await ctx.sql`SELECT id FROM users WHERE name = 'عميل جديد جدًا'`;
  // جلسة صاحب الشركة من عنوان حقيقي
  await ctx.sql`
    INSERT INTO sessions (id, user_id, expires_at, ip, user_agent) VALUES (${'s' + Date.now()}, ${owner.owner_id}, now() + interval '1 day', '203.0.113.9', 'x')`;
  const oldJob = { created_at: new Date(Date.now() - 3 * 86_400_000), completed_at: new Date(Date.now() - 2 * 86_400_000) };
  let s = await reviewSignals({ companyId: company.companyId, customerId, request: oldJob, ip: '203.0.113.9' });
  assert.equal(s.suspicious, true);
  assert.equal(s.signals.sameNetworkAsOwner, true);
  s = await reviewSignals({ companyId: company.companyId, customerId, request: oldJob, ip: '198.51.100.7' });
  assert.equal(s.signals.sameNetworkAsOwner, undefined);
  // الأجهزة المحلية (127.0.0.1) ما تنحسب
  s = await reviewSignals({ companyId: company.companyId, customerId, request: oldJob, ip: '127.0.0.1' });
  assert.equal(s.signals.sameNetworkAsOwner, undefined);
  const instant = { created_at: new Date(Date.now() - 10 * 60_000), completed_at: new Date() };
  s = await reviewSignals({ companyId: company.companyId, customerId, request: instant, ip: '198.51.100.7' });
  assert.ok(s.signals.instantJobNewAccount);

  // طلب "خلص" بعد دقايق من حساب جديد ← التقييم ينوقف
  const f = new FormData();
  for (const [k, v] of Object.entries({ companyId: company.companyId, serviceId: company.service.id, details: 'صيانة مكيف سبليت في الصالة', cityId: riyadh().id, contactPhone: '0551112233' })) f.append(k, String(v));
  const ref = (await customer.request('POST', '/api/requests', { form: f })).body.ref;
  for (const status of ['accepted', 'in_progress', 'completed']) await company.owner.post(`/api/requests/${ref}/status`, { status });
  const res = await review(customer, ref, 'أفضل شركة في العالم');
  assert.equal(res.body.held, 'suspected_fake');
  const flagged = (await admin.get('/api/admin/reviews?status=flagged')).body.reviews.find((r) => r.ref === ref);
  assert.ok(flagged.autoSignals.instantJobNewAccount);
});

test('bulk actions: suspend and reinstate several companies, approve several market listings', async () => {
  const a = await verifiedCompany(ctx, admin, { name: 'شركة جماعية أولى', serviceSlug: 'plumbing' });
  const b = await verifiedCompany(ctx, admin, { name: 'شركة جماعية ثانية', serviceSlug: 'plumbing' });
  assert.equal((await admin.post('/api/admin/companies/bulk', { ids: [a.companyId, b.companyId], action: 'suspend' })).body.failed.length, 2, 'reason required');
  let res = await admin.post('/api/admin/companies/bulk', { ids: [a.companyId, b.companyId], action: 'suspend', reason: 'مراجعة دورية' });
  assert.equal(res.body.done, 2);
  res = await admin.post('/api/admin/companies/bulk', { ids: [a.companyId, b.companyId, company.companyId], action: 'reinstate' });
  assert.equal(res.body.done, 2);
  assert.equal(res.body.failed[0].id, company.companyId, 'already verified → skipped');
  const customer = await registerVerified(ctx, { name: 'عميل عادي' });
  assert.equal((await customer.post('/api/admin/companies/bulk', { ids: [a.companyId], action: 'suspend', reason: 'x' })).status, 403);
});

test('weekly growth numbers and branded Excel exports', async () => {
  const insights = (await admin.get('/api/admin/insights?weeks=8')).body.weeks;
  assert.equal(insights.length, 8);
  assert.ok(insights.at(-1).companies >= 1);
  assert.ok('marketGmv' in insights[0]);
  for (const kind of ['companies', 'customers', 'requests', 'reviews', 'payments', 'market-orders']) {
    const res = await admin.request('GET', `/api/admin/export/${kind}`);
    assert.equal(res.status, 200, kind);
    assert.match(res.headers.get('content-type'), /spreadsheetml/);
    assert.equal(res.buffer.readUInt32LE(0), 0x04034b50);
  }
  // ورقة الشركات فيها اسم الشركة
  const buf = (await admin.request('GET', '/api/admin/export/companies')).buffer;
  const end = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  let p = buf.readUInt32LE(end + 16);
  let sheet = '';
  for (let i = 0; i < buf.readUInt16LE(end + 10); i++) {
    const nameLen = buf.readUInt16LE(p + 28);
    const name = buf.subarray(p + 46, p + 46 + nameLen).toString();
    if (name === 'xl/worksheets/sheet1.xml') {
      const off = buf.readUInt32LE(p + 42);
      const ln = buf.readUInt16LE(off + 26);
      sheet = zlib.inflateRawSync(buf.subarray(off + 30 + ln, off + 30 + ln + buf.readUInt32LE(p + 20))).toString();
    }
    p += 46 + nameLen;
  }
  assert.match(sheet, /مؤسسة الإشراف للتكييف/);
  assert.match(sheet, /<autoFilter/);
  const audit = (await admin.get('/api/admin/audit?action=admin.exported')).body;
  assert.ok((audit.entries || audit.logs || audit.audit || []).length >= 1 || audit.total >= 1);
  assert.equal((await company.owner.request('GET', '/api/admin/export/companies')).status, 403);
});

test('error log: server, job and browser errors are grouped and can be resolved', async () => {
  const { recordError } = await import('../src/services/errorLog.js');
  await recordError({ source: 'job', message: 'reminders: boom', path: 'job:reminders' });
  await recordError({ source: 'job', message: 'reminders: boom', path: 'job:reminders' });
  assert.equal((await ctx.client().post('/api/client-errors', { message: 'TypeError: x is undefined', path: '/companies/123' })).status, 204);
  let list = (await admin.get('/api/admin/errors')).body;
  const job = list.errors.find((e) => e.source === 'job');
  assert.equal(job.count, 2);
  assert.ok(list.errors.some((e) => e.source === 'client' && e.path === '/companies/:id'));
  assert.equal((await admin.post(`/api/admin/errors/${job.id}/resolve`)).status, 200);
  list = (await admin.get('/api/admin/errors')).body;
  assert.equal(list.errors.some((e) => e.id === job.id), false);
  assert.equal((await company.owner.get('/api/admin/errors')).status, 403);
});

test('backups: create from the admin panel, list them, and restore (with a safety copy first)', async () => {
  let res = await admin.post('/api/admin/backups');
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const name = res.body.backup.name;
  assert.match(name, /^sallah-\d{4}-/);
  const manifest = JSON.parse(fs.readFileSync(path.join(backupDir, name, 'manifest.json'), 'utf8'));
  const tables = manifest.tables.map((t) => t.name);
  // كل الجداول الجديدة داخل النسخة تلقائيًا، والجلسات لا
  for (const t of ['company_members', 'coupons', 'request_messages', 'user_addresses', 'company_reply_templates', 'error_logs']) assert.ok(tables.includes(t), t);
  assert.ok(!tables.includes('sessions'));
  assert.equal((await admin.get('/api/admin/backups')).body.backups[0].name, name);

  // بعد النسخة: بيانات جديدة تنحذف بالاسترجاع
  await ctx.sql`UPDATE companies SET description = 'نص بعد النسخة' WHERE id = ${company.companyId}`;
  assert.equal((await admin.post(`/api/admin/backups/${name}/restore`, { confirm: 'لا' })).status, 422);
  res = await admin.post(`/api/admin/backups/${name}/restore`, { confirm: 'استرجاع' });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.relogin, true);
  const [c] = await ctx.sql`SELECT description FROM companies WHERE id = ${company.companyId}`;
  assert.notEqual(c.description, 'نص بعد النسخة');
  assert.equal((await admin.get('/api/admin/backups')).status, 401, 'everyone signs in again');
  assert.ok(fs.readdirSync(backupDir).filter((f) => f.startsWith('sallah-')).length >= 2, 'safety copy taken before restoring');
});
