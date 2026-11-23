// تقوية الأمان قبل الفلوس الحقيقية:
// 1) تأكيد الهوية من جديد (Step-up) للعمليات المالية والحساسة  2) سجلات التدقيق للإضافة فقط  3) تنبيه الدخول من جهاز جديد
import { test, before, after } from 'node:test';
import { setup, assert, createAdmin, registerVerified, verifiedCompany, outbox, uniqueEmail } from './helpers.js';

let ctx;
let admin;
before(async () => {
  ctx = await setup();
  admin = await createAdmin(ctx);
});
after(() => ctx.close());

const ageAdminSession = (minutes) =>
  ctx.sql`UPDATE sessions SET mfa_at = now() - make_interval(mins => ${minutes}) WHERE user_id = (SELECT id FROM users WHERE email = ${admin.email})`;

test('money and sensitive admin actions need a fresh two-step confirmation (step-up)', async () => {
  const { companyId } = await verifiedCompany(ctx, admin, { name: 'شركة الصلاحيات' });
  const grant = () => admin.post(`/api/admin/companies/${companyId}/plan`, { action: 'grant', planCode: 'pro_monthly', note: 'تحويل بنكي' });

  // بعد الدخول بالتحقق بخطوتين مباشرة: مسموح
  const fresh = await grant();
  assert.notEqual(fresh.status, 403, JSON.stringify(fresh.body));

  // بعد 20 دقيقة: مرفوض حتى يؤكد هويته من جديد
  await ageAdminSession(20);
  const stale = await grant();
  assert.equal(stale.status, 403);
  assert.equal(stale.body.error.code, 'reauth_required');
  for (const [method, url] of [
    ['post', '/api/admin/market/payouts/1'],
    ['post', '/api/admin/market/payout-accounts/1'],
    ['post', '/api/admin/market/orders/MO-XXXXXXXXXX/actions'],
    ['put', '/api/admin/market/settings'],
    ['del', '/api/admin/integrations/whatsapp-link'],
    // وثائق وصور هوية وأرقام IBAN كاملة + بدء نسخة احتياطية
    ['get', '/api/admin/companies/1/documents/1'],
    ['get', '/api/admin/identity/1/photo'],
    ['get', '/api/admin/market/payouts/1'],
    ['get', '/api/admin/market/service-payouts/1'],
    ['post', '/api/admin/backups'],
  ]) {
    const res = await admin[method](url, {});
    assert.equal(res.body?.error?.code, 'reauth_required', `${method} ${url}`);
  }
  // العمليات العادية (قراءة، مراجعة) لا تحتاج تأكيدًا إضافيًا
  assert.equal((await admin.get('/api/admin/stats')).status, 200);

  // رمز خاطئ ← رفض
  const wrong = await admin.post('/api/auth/step-up', { code: '000000' });
  assert.equal(wrong.status, 422);

  // الإدارة: رمز الإيميل مقفول، والتطبيق يؤكد الهوية لمدة 15 دقيقة
  const { totpCode, currentStep } = await import('../src/lib/totp.js');
  const emailed = await admin.post('/api/auth/step-up/email');
  assert.equal(emailed.status, 403);
  assert.equal(emailed.body.error.code, 'admin_app_only');
  assert.ok(!(await outbox()).some((m) => m.to === admin.email && /تأكيد عملية حساسة/.test(m.subject)), 'no step-up code is emailed to admins');
  await ctx.sql`UPDATE users SET totp_last_step = NULL WHERE email = ${admin.email}`;
  const ok = await admin.post('/api/auth/step-up', { code: totpCode(admin.totpSecret, currentStep()) });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal(ok.body.method, 'app');
  const again = await grant();
  assert.notEqual(again.status, 403, JSON.stringify(again.body));

  const [row] = await ctx.sql`SELECT meta FROM audit_logs WHERE action = 'auth.step_up_passed' ORDER BY id DESC LIMIT 1`;
  assert.equal(row.meta.method, 'app');
});

test('step-up brute force is capped', async () => {
  const { totpCode, currentStep } = await import('../src/lib/totp.js');
  await ageAdminSession(30);
  await ctx.sql`UPDATE sessions SET stepup_attempts = 0 WHERE user_id = (SELECT id FROM users WHERE email = ${admin.email})`;
  for (let i = 0; i < 5; i++) assert.equal((await admin.post('/api/auth/step-up', { code: String(100000 + i) })).status, 422);
  assert.equal((await admin.post('/api/auth/step-up', { code: '123456' })).status, 429, 'locked after 5 wrong codes');
  await ctx.sql`UPDATE sessions SET stepup_attempts = 0 WHERE user_id = (SELECT id FROM users WHERE email = ${admin.email})`;
  await ctx.sql`UPDATE users SET totp_last_step = NULL WHERE email = ${admin.email}`;
  const res = await admin.post('/api/auth/step-up', { code: totpCode(admin.totpSecret, currentStep()) });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.method, 'app');
});

test('audit logs are append-only, even from inside the database', async () => {
  const [row] = await ctx.sql`SELECT id FROM audit_logs ORDER BY id DESC LIMIT 1`;
  await assert.rejects(ctx.sql`UPDATE audit_logs SET action = 'tampered' WHERE id = ${row.id}`, /append-only/);
  await assert.rejects(ctx.sql`DELETE FROM audit_logs WHERE id = ${row.id}`, /append-only/);
  const [m] = await ctx.sql`INSERT INTO market_audit_logs (entity_type, actor_role, action) VALUES ('settings', 'system', 'test.entry') RETURNING id`;
  await assert.rejects(ctx.sql`UPDATE market_audit_logs SET note = 'x' WHERE id = ${m.id}`, /append-only/);
  await assert.rejects(ctx.sql`DELETE FROM market_audit_logs WHERE id = ${m.id}`, /append-only/);

  // حذف مستخدم نهائيًا من قاعدة البيانات يبقى ممكنًا: سجلاته تبقى كما هي لكن بدون هويته (ON DELETE SET NULL)
  const [u] = await ctx.sql`INSERT INTO users (name, email, password_hash, role) VALUES ('مؤقت', ${uniqueEmail('bye')}, 'x', 'customer') RETURNING id`;
  const [a] = await ctx.sql`INSERT INTO audit_logs (actor_id, action) VALUES (${u.id}, 'test.action') RETURNING id`;
  await ctx.sql`DELETE FROM users WHERE id = ${u.id}`;
  const [kept] = await ctx.sql`SELECT actor_id, action FROM audit_logs WHERE id = ${a.id}`;
  assert.deepEqual({ ...kept }, { actor_id: null, action: 'test.action' });
});

test('signing in from a new device sends a security alert email (not on the first sign-in)', async () => {
  const email = uniqueEmail('device');
  // المتصفح اللي سجّل منه الحساب يصير أول جهاز معروف
  const browser = await registerVerified(ctx, { email });
  const login = (c, ua) => c.post('/api/auth/login', { email, password: 'Strong#Pass2026' }, { headers: { 'user-agent': ua } });
  const alerts = async () => [...(await outbox())].filter((m) => m.to === email && /جهاز جديد/.test(m.subject)).length;

  assert.equal((await login(browser, 'Mozilla/5.0 (Windows NT 10.0) Chrome/140')).status, 200);
  assert.equal(await alerts(), 0, 'first sign-in on the sign-up browser: no alert');
  assert.equal((await login(browser, 'Mozilla/5.0 (Windows NT 10.0) Chrome/141')).status, 200);
  assert.equal(await alerts(), 0, 'same device after a browser update: no alert');
  assert.equal((await login(ctx.client(), 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) Safari/604.1')).status, 200);
  assert.equal(await alerts(), 1, 'new device: alert');
});

test('تحويل HTTPS ما يروح لنطاق خارجي من اسم المضيف', async () => {
  const { forceHttps } = await import('../src/middleware/security.js');
  const { config } = await import('../src/config.js');
  const go = (host) => {
    let to;
    forceHttps({ secure: false, get: () => host, originalUrl: '/x?y=1' }, { set: () => {}, redirect: (_c, u) => (to = u) }, () => {});
    return to;
  };
  for (const evil of ['evil.com', 'evil.com?a.localhost', 'evil.com/.localhost', '']) assert.equal(go(evil), `${config.appUrl}/x?y=1`, evil);
  const own = `shop.${config.siteRootDomain}`;
  assert.equal(go(own), `https://${own}/x?y=1`);
});
