// شركة تجريبية موثقة لكل خدمة في الكتالوج (للتجربة قبل الإطلاق). يشتغل على قاعدة فزعة المحلية:
//   node scripts/seed-demo-companies.mjs        (من مجلد server، والموقع مقفول أو شغال عادي)
// يتخطى أي خدمة لها شركة تجريبية من قبل، فتشغيله مرتين ما يكرر. البريد ما يتبعت فعليًا (وضع الاختبار).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SERVER = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = path.join(SERVER, 'data');
if (!process.env.DATABASE_URL) {
  const pass = fs.readFileSync(path.join(dataDir, '.local-db-password'), 'utf8').trim();
  process.env.DATABASE_URL = `postgres://fazaa:${encodeURIComponent(pass)}@127.0.0.1:${process.env.LOCAL_DB_PORT || 54329}/fazaa`;
}
process.env.NODE_ENV = 'test'; // البريد يروح لصندوق داخلي بدل ما يتبعت
process.env.FAZAA_SKIP_ENV_FILE = '1';
process.env.DATA_DIR = dataDir;
process.chdir(SERVER);

const imp = (p) => import(pathToFileURL(path.join(SERVER, p)).href);
const H = await imp('test/helpers.js');
const { sql } = await imp('src/db/index.js');
const { createApp } = await imp('src/app.js');
const [{ db }] = await sql`SELECT current_database() AS db`;
if (db !== 'fazaa') throw new Error(`unexpected database ${db}`);

const server = createApp().listen(4198, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const base = 'http://127.0.0.1:4198';
const ctx = { base, sql, client: () => new H.Client(base) };

const TAG = 'شركة تجريبية';
const admin = await H.createAdmin(ctx, `demo-seed-admin.${Date.now()}@example.com`);
const done = [];
try {
  const probe = ctx.client();
  const catalog = (await probe.get('/api/catalog')).body;
  const riyadh = catalog.cities.find((c) => c.slug === 'riyadh');
  const existing = new Set((await sql`SELECT name FROM companies WHERE name LIKE ${'%' + TAG + '%'}`).map((r) => r.name));
  const services = catalog.categories.flatMap((c) => c.services);
  for (const [i, s] of services.entries()) {
    const name = `${s.nameAr || s.name_ar || s.name} — ${TAG}`;
    if (existing.has(name)) continue;
    const owner = await H.registerVerified(ctx, { accountType: 'company', name: `مالك ${name}`, email: `demo.${s.slug}.${Date.now().toString(36)}@example.com` });
    const created = await owner.post('/api/company', { crNumber: H.uniqueCr(), name, cityId: riyadh.id, phone: `05${String(50000000 + i * 7919).slice(0, 8)}` });
    if (created.status !== 201) throw new Error(`${s.slug}: ${JSON.stringify(created.body)}`);
    const companyId = created.body.company.id;
    await owner.patch('/api/company', { description: `شركة وهمية للتجربة فقط: تقدم خدمة ${s.nameAr || s.name} بأسعار ومواعيد تجريبية. لا تتواصل معها بطلب حقيقي.`, foundedYear: 2015 + (i % 9) });
    await owner.upload('/api/company/logo', 'logo', await H.makeImage());
    await owner.upload('/api/company/documents', 'file', H.makePdf());
    const off = await owner.post('/api/company/offerings', { serviceId: s.id, title: `${s.nameAr || s.name} (تجريبي)`, prices: [{ priceType: 'from', min: 100 + (i % 8) * 25 }] });
    if (off.status !== 201) throw new Error(`${s.slug} offering: ${JSON.stringify(off.body)}`);
    const sub = await owner.post('/api/company/submit');
    if (sub.status !== 200) throw new Error(`${s.slug} submit: ${JSON.stringify(sub.body)}`);
    const docs = (await admin.get(`/api/admin/companies/${companyId}`)).body.documents;
    await admin.post(`/api/admin/companies/${companyId}/documents/${docs[0].id}`, { action: 'accept' });
    const ok = await admin.post(`/api/admin/companies/${companyId}/status`, { action: 'approve' });
    if (ok.status !== 200) throw new Error(`${s.slug} approve: ${JSON.stringify(ok.body)}`);
    done.push(s.slug);
  }
  console.log(`services: ${services.length}, new demo companies: ${done.length}`);
} finally {
  // حساب المدير المؤقت ما يفضل قابل للدخول
  const [{ id }] = await sql`SELECT id FROM users WHERE email = ${admin.email}`;
  try {
    await sql`DELETE FROM users WHERE id = ${id}`;
  } catch {
    await sql`UPDATE users SET role = 'customer', password_hash = ${'disabled:' + crypto.randomUUID()}, totp_enabled = false, totp_secret_enc = null WHERE id = ${id}`;
  }
  server.close();
  await sql.end();
}
