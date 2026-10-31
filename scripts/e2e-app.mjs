// يشغّله scripts/e2e-server.mjs: الخادم على قاعدة فاضية + بيانات تجريبية (شركات، عميل، طلب خلص عليه ضمان)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const imp = (p) => import(pathToFileURL(path.join(ROOT, 'server', p)).href);
const H = await imp('test/helpers.js');
const { sql } = await imp('src/db/index.js');
const { runMigrations } = await imp('src/db/migrate.js');
// أمان: نمسح قاعدة اختبار بس (اسمها فيه test) — أبدًا قاعدة حقيقية
const [{ db }] = await sql`SELECT current_database() AS db`;
if (!/test/.test(db)) throw new Error(`Refusing to reset non-test database "${db}"`);
await sql.unsafe('DROP SCHEMA public CASCADE; CREATE SCHEMA public;').simple();
await runMigrations();
const { createApp } = await imp('src/app.js');
const port = Number(process.env.E2E_PORT || 4199);
const server = createApp().listen(port, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const base = `http://127.0.0.1:${port}`;
const ctx = { base, sql, client: () => new H.Client(base) };

const admin = await H.createAdmin(ctx);
const ac = await H.verifiedCompany(ctx, admin, { name: 'مؤسسة البرودة للتكييف' });
await ac.owner.patch('/api/company', { warrantyDays: 30 });
await H.verifiedCompany(ctx, admin, { name: 'شركة النسيم للتكييف والتبريد' });
await H.verifiedCompany(ctx, admin, { name: 'مؤسسة السباكة السريعة', serviceSlug: 'plumbing' });

const password = 'Strong#Pass2026';
const customerEmail = 'e2e.customer@example.com';
const customer = await H.registerVerified(ctx, { email: customerEmail, name: 'عميل الاختبار' });
const f = new FormData();
for (const [k, v] of Object.entries({ companyId: ac.companyId, serviceId: ac.service.id, details: 'صيانة مكيف سبليت في الصالة', cityId: ac.city.id, contactPhone: '0551112233' })) f.append(k, String(v));
const ref = (await customer.request('POST', '/api/requests', { form: f })).body.ref;
for (const status of ['accepted', 'in_progress', 'completed']) await ac.owner.post(`/api/requests/${ref}/status`, { status });
await sql`UPDATE companies SET fazaa_score = 82, fazaa_score_at = now()`;
const [{ email: ownerEmail }] = await sql`SELECT u.email FROM users u JOIN companies c ON c.owner_id = u.id WHERE c.id = ${ac.companyId}`;

const info = { base, ref, companySlug: ac.slug, customer: { email: customerEmail, password }, owner: { email: ownerEmail, password }, admin: { email: admin.email, password: 'Owner#Pass2026!', totpSecret: admin.totpSecret } };
// صندوق الإيميلات التجريبي (روابط التفعيل والدعوات) على المنفذ اللي بعده — للاختبارات بس
const { testOutbox } = await imp('src/integrations/email.js');
const { createServer } = await import('node:http');
createServer((_q, s) => s.setHeader('content-type', 'application/json').end(JSON.stringify(testOutbox.slice(-50)))).listen(port + 1, '127.0.0.1');
info.outbox = `http://127.0.0.1:${port + 1}`;
fs.writeFileSync(process.env.E2E_INFO || path.join(os.tmpdir(), 'fazaa-e2e.json'), JSON.stringify(info, null, 2));
console.log(`E2E READY ${base}`);
