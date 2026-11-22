// المصادقة: التسجيل، تأكيد البريد، الدخول والقفل، الجلسات، استعادة كلمة المرور، CSRF، التحقق بخطوتين
import { test, before, after } from 'node:test';
import { setup, assert, uniqueEmail, lastToken, registerVerified, createAdmin, outbox } from './helpers.js';

let ctx;
before(async () => {
  ctx = await setup();
});
after(() => ctx.close());

test('security headers are present and no server fingerprint', async () => {
  const res = await ctx.client().get('/api/auth/me');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-security-policy'), /default-src 'self'/);
  assert.match(res.headers.get('content-security-policy'), /frame-ancestors 'none'/);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('x-powered-by'), null);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.ok(res.headers.get('x-request-id'));
});

test('register does not sign in; the code confirms the email and signs in with a HttpOnly + SameSite cookie', async () => {
  const c = ctx.client();
  const email = uniqueEmail();
  const res = await c.request('POST', '/api/auth/register', {
    body: { name: 'سارة أحمد', email, password: 'Strong#Pass2026', accountType: 'customer', acceptTerms: true },
  });
  assert.equal(res.status, 201);
  assert.deepEqual(Object.keys(res.body).sort(), ['email', 'emailSent', 'pending']);
  assert.ok(!res.headers.getSetCookie().some((x) => x.startsWith('sallah_sid=')), 'no session before the email is confirmed');
  assert.equal((await c.get('/api/auth/me')).body.user, null);

  // كلمة المرور الصحيحة تدخّل الحساب غير المؤكد، بس ما يقدر يسوي إجراءات محمية
  const other = ctx.client();
  assert.equal((await other.post('/api/auth/login', { email, password: 'Strong#Pass2026' })).status, 200);
  const fav = await other.put('/api/me/favorites/1');
  assert.equal(fav.status, 403);
  assert.equal(fav.body.error.code, 'email_not_verified');

  const mail = [...(await outbox())].reverse().find((m) => m.to === email);
  const code = mail.subject.slice(0, 6);
  const wrong = await c.post('/api/auth/verify-email-code', { email, code: code === '000000' ? '111111' : '000000' });
  assert.equal(wrong.status, 422);
  assert.equal((await c.post('/api/auth/verify-email-code', { email: uniqueEmail(), code })).body.error.fields.code, 'code_expired', 'unknown email looks like an expired code');
  const ok = await c.post('/api/auth/verify-email-code', { email, code });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.user.emailVerified, true);
  const setCookie = ok.headers.getSetCookie().find((x) => x.startsWith('sallah_sid='));
  assert.match(setCookie, /HttpOnly/i);
  assert.match(setCookie, /SameSite=Lax/i);
  assert.equal((await c.get('/api/auth/me')).body.user.email, email);
  assert.equal((await ctx.client().post('/api/auth/verify-email-code', { email, code })).status, 422, 'a used code does not sign in again');
});

test('registration validation: weak password, duplicate email, terms required', async () => {
  const c = ctx.client();
  const email = uniqueEmail();
  const weak = await c.post('/api/auth/register', { name: 'علي', email, password: '12345678', accountType: 'customer', acceptTerms: true });
  assert.equal(weak.status, 422);
  assert.equal(weak.body.error.fields.password, 'password_common');
  const noTerms = await c.post('/api/auth/register', { name: 'علي', email, password: 'Strong#Pass2026', accountType: 'customer', acceptTerms: false });
  assert.equal(noTerms.status, 422);
  const badRole = await c.post('/api/auth/register', { name: 'علي', email, password: 'Strong#Pass2026', accountType: 'admin', acceptTerms: true });
  assert.equal(badRole.status, 422, 'role cannot be chosen by the client');
  await registerVerified(ctx, { email });
  // بريد مسجّل: نفس الرد بالضبط (ما نكشف إنه مسجّل)، وصاحبه يوصله تنبيه بدل رمز
  const fresh = await ctx.client().post('/api/auth/register', { name: 'علي', email: uniqueEmail(), password: 'Strong#Pass2026', accountType: 'customer', acceptTerms: true });
  const dup = await ctx.client().post('/api/auth/register', { name: 'علي', email, password: 'Other#Pass2026', accountType: 'customer', acceptTerms: true });
  assert.equal(dup.status, fresh.status);
  assert.deepEqual(Object.keys(dup.body).sort(), Object.keys(fresh.body).sort());
  assert.equal(dup.body.emailSent, fresh.body.emailSent);
  assert.match([...(await outbox())].reverse().find((m) => m.to === email).subject, /حاول يسجّل/);
  const [{ n }] = await ctx.sql`SELECT COUNT(*)::int AS n FROM users WHERE email = ${email}`;
  assert.equal(n, 1);
  // إعادة الإرسال قبل الدخول: نفس الرد لأي بريد
  const a = await ctx.client().post('/api/auth/resend-verification', { email });
  const b = await ctx.client().post('/api/auth/resend-verification', { email: uniqueEmail() });
  assert.deepEqual([a.status, a.body], [b.status, b.body]);
});

test('passwords are stored as Argon2id hashes only', async () => {
  const email = uniqueEmail();
  await registerVerified(ctx, { email });
  const [u] = await ctx.sql`SELECT password_hash FROM users WHERE email = ${email}`;
  assert.match(u.password_hash, /^\$argon2id\$/);
  assert.ok(!u.password_hash.includes('Strong#Pass2026'));
});

test('login: same error for unknown user and wrong password; progressive lockout after 5 failures', async () => {
  const email = uniqueEmail();
  await registerVerified(ctx, { email });
  const c = ctx.client();
  const unknown = await c.post('/api/auth/login', { email: uniqueEmail(), password: 'whatever123' });
  assert.equal(unknown.status, 401);
  assert.equal(unknown.body.error.code, 'invalid_credentials');
  for (let i = 0; i < 5; i++) {
    const bad = await c.post('/api/auth/login', { email, password: 'Wrong#Pass2026' });
    assert.equal(bad.status, 401);
    assert.equal(bad.body.error.code, 'invalid_credentials');
  }
  const locked = await c.post('/api/auth/login', { email, password: 'Strong#Pass2026' });
  assert.equal(locked.status, 429);
  assert.equal(locked.body.error.code, 'account_locked');
  // القفل على (العنوان + البريد) فقط: الحساب نفسه غير مقفول، فصاحبه من جهاز آخر يدخل عادي
  const [u] = await ctx.sql`SELECT failed_logins, locked_until FROM users WHERE email = ${email}`;
  assert.equal(u.failed_logins, 5);
  assert.equal(u.locked_until, null);
  // البريد غير الموجود يُقفل بنفس الطريقة، فالرد لا يكشف وجود الحساب
  const ghost = uniqueEmail();
  for (let i = 0; i < 5; i++) await c.post('/api/auth/login', { email: ghost, password: 'whatever123' });
  const ghostLocked = await c.post('/api/auth/login', { email: ghost, password: 'whatever123' });
  assert.equal(ghostLocked.body.error.code, 'account_locked');
});

test('login: more than 10 failures within 7 days locks the account itself; an older window starts over', async () => {
  const email = uniqueEmail();
  await registerVerified(ctx, { email });
  // 10 فاشلة سابقًا (من عناوين مختلفة) — الحادية عشرة تقفل الحساب
  await ctx.sql`UPDATE users SET failed_logins = 10, failed_window_start = now() - interval '2 days' WHERE email = ${email}`;
  const c = ctx.client();
  assert.equal((await c.post('/api/auth/login', { email, password: 'Wrong#Pass2026' })).status, 401);
  const locked = await c.post('/api/auth/login', { email, password: 'Strong#Pass2026' });
  assert.equal(locked.status, 429);
  assert.equal(locked.body.error.code, 'account_locked');
  const [u] = await ctx.sql`SELECT failed_logins, locked_until FROM users WHERE email = ${email}`;
  assert.equal(u.failed_logins, 11);
  assert.ok(u.locked_until > new Date(Date.now() + 6 * 24 * 3600e3));

  // نافذة أقدم من أسبوع: العداد يبدأ من 1 ولا قفل
  const email2 = uniqueEmail();
  await registerVerified(ctx, { email: email2 });
  await ctx.sql`UPDATE users SET failed_logins = 10, failed_window_start = now() - interval '8 days' WHERE email = ${email2}`;
  assert.equal((await c.post('/api/auth/login', { email: email2, password: 'Wrong#Pass2026' })).status, 401);
  const [u2] = await ctx.sql`SELECT failed_logins, locked_until FROM users WHERE email = ${email2}`;
  assert.equal(u2.failed_logins, 1);
  assert.equal(u2.locked_until, null);
  assert.equal((await c.post('/api/auth/login', { email: email2, password: 'Strong#Pass2026' })).status, 200);
});

test('logout destroys the server-side session', async () => {
  const c = await registerVerified(ctx);
  assert.ok((await c.get('/api/auth/me')).body.user);
  const sid = c.cookies.get('sallah_sid');
  assert.equal((await c.post('/api/auth/logout')).status, 204);
  assert.equal((await c.get('/api/auth/me')).body.user, null);
  // إعادة استخدام الرمز القديم لا تعمل (حُذف من قاعدة البيانات)
  const replay = ctx.client();
  replay.cookies.set('sallah_sid', sid);
  assert.equal((await replay.get('/api/auth/me')).body.user, null);
});

test('session token is stored hashed and rotated after the rotation window', async () => {
  const c = await registerVerified(ctx);
  const before = c.cookies.get('sallah_sid');
  const [row] = await ctx.sql`SELECT id FROM sessions ORDER BY created_at DESC LIMIT 1`;
  assert.notEqual(row.id, before, 'raw token must never be stored');
  // نقدّم وقت آخر تدوير لنحاكي مرور المدة
  await ctx.sql`UPDATE sessions SET rotated_at = now() - interval '2 hours'`;
  const me = await c.get('/api/auth/me');
  assert.ok(me.body.user);
  const after = c.cookies.get('sallah_sid');
  assert.notEqual(after, before, 'cookie rotated');
  assert.ok((await c.get('/api/auth/me')).body.user, 'new token works');
});

test('password reset: generic response, single-use token, all sessions revoked', async () => {
  const email = uniqueEmail();
  const c = await registerVerified(ctx, { email });
  const anon = ctx.client();
  assert.equal((await anon.post('/api/auth/forgot-password', { email: uniqueEmail() })).status, 200, 'unknown email gets the same response');
  assert.equal((await anon.post('/api/auth/forgot-password', { email })).status, 200);
  const token = await lastToken(email, '/reset-password');
  const reset = await anon.post('/api/auth/reset-password', { token, password: 'Brand#New2026x' });
  assert.equal(reset.status, 200);
  assert.equal((await anon.post('/api/auth/reset-password', { token, password: 'Another#2026xx' })).status, 400, 'token is single use');
  assert.equal((await c.get('/api/auth/me')).body.user, null, 'old session revoked');
  const login = await ctx.client().post('/api/auth/login', { email, password: 'Brand#New2026x' });
  assert.equal(login.status, 200);
});

test('change password requires the current password and keeps only this session', async () => {
  const email = uniqueEmail();
  const c = await registerVerified(ctx, { email });
  const other = ctx.client();
  assert.equal((await other.post('/api/auth/login', { email, password: 'Strong#Pass2026' })).status, 200);
  const wrong = await c.post('/api/auth/change-password', { currentPassword: 'nope', newPassword: 'Next#Pass2026x' });
  assert.equal(wrong.status, 422);
  const ok = await c.post('/api/auth/change-password', { currentPassword: 'Strong#Pass2026', newPassword: 'Next#Pass2026x' });
  assert.equal(ok.status, 200);
  assert.ok((await c.get('/api/auth/me')).body.user);
  assert.equal((await other.get('/api/auth/me')).body.user, null);
});

test('CSRF: missing token, wrong token, and foreign Origin are rejected', async () => {
  const c = await registerVerified(ctx);
  const noToken = await c.request('PATCH', '/api/me', { body: { name: 'تغيير' }, csrf: false });
  assert.equal(noToken.status, 403);
  assert.equal(noToken.body.error.code, 'csrf_failed');
  const badToken = await c.request('PATCH', '/api/me', { body: { name: 'تغيير' }, csrf: false, headers: { 'x-csrf-token': 'x'.repeat(43) } });
  assert.equal(badToken.status, 403);
  const foreign = await c.request('PATCH', '/api/me', { body: { name: 'تغيير' }, origin: 'https://evil.example' });
  assert.equal(foreign.status, 403);
  const crossSite = await c.request('PATCH', '/api/me', { body: { name: 'تغيير' }, headers: { 'sec-fetch-site': 'cross-site' } });
  assert.equal(crossSite.status, 403);
  const ok = await c.patch('/api/me', { name: 'اسم جديد' });
  assert.equal(ok.status, 200);
});

test('admin login requires TOTP; replaying the same code is rejected', async () => {
  const admin = await createAdmin(ctx);
  assert.equal((await admin.get('/api/admin/stats')).status, 200);
  const { totpCode } = await import('../src/lib/totp.js');
  const c = ctx.client();
  const first = await c.post('/api/auth/login', { email: admin.email, password: 'Owner#Pass2026!' });
  assert.equal(first.body.mfaRequired, true);
  // نفس الرمز الذي استُخدم في createAdmin لا يُقبل مرة أخرى
  const [{ totp_last_step: usedStep }] = await ctx.sql`SELECT totp_last_step FROM users WHERE email = ${admin.email}`;
  const replay = await c.post('/api/auth/login/mfa', { code: totpCode(admin.totpSecret, Number(usedStep)) });
  assert.equal(replay.status, 401);
});

test('admins sign in with the app or a recovery code only: no emailed code', async () => {
  const admin = await createAdmin(ctx);
  const c = ctx.client();
  const first = await c.post('/api/auth/login', { email: admin.email, password: 'Owner#Pass2026!' });
  assert.equal(first.body.mfaRequired, true);
  assert.equal(first.body.emailSent, false);
  assert.equal(first.body.emailAllowed, false);
  assert.ok(!(await outbox()).some((m) => m.to === admin.email && /رمز الدخول/.test(m.subject)));
  const resend = await c.post('/api/auth/login/mfa/email');
  assert.equal(resend.status, 403);
  assert.equal(resend.body.error.code, 'admin_app_only');
});

test('sign-in code by email for other two-step accounts: sent after the right password, single use, bound to the attempt, resend has a cooldown', async () => {
  const admin = await createAdmin(ctx);
  await ctx.sql`UPDATE users SET role = 'customer' WHERE email = ${admin.email}`;
  const box = await outbox();
  const codeFromMail = () => {
    const mail = [...box].reverse().find((m) => m.to === admin.email && /رمز الدخول/.test(m.subject));
    assert.ok(mail, 'login code email was sent');
    return mail.subject.match(/^(\d{6})/)[1];
  };
  const before = box.length;

  // كلمة مرور خاطئة: لا يُرسل أي رمز
  const wrong = await ctx.client().post('/api/auth/login', { email: admin.email, password: 'wrong-password-1' });
  assert.equal(wrong.status, 401);
  assert.equal(box.length, before, 'no code is sent for a wrong password');

  const c = ctx.client();
  const first = await c.post('/api/auth/login', { email: admin.email, password: 'Owner#Pass2026!' });
  assert.equal(first.body.mfaRequired, true);
  assert.equal(first.body.emailSent, true);
  assert.match(first.body.emailHint, /^ow•+@gmail\.com$/);
  const code = codeFromMail();
  const [challenge] = await ctx.sql`SELECT email_code_hash FROM mfa_challenges mc JOIN users u ON u.id = mc.user_id WHERE u.email = ${admin.email}`;
  assert.ok(challenge.email_code_hash && !challenge.email_code_hash.includes(code), 'only a hash of the code is stored');

  // إعادة الإرسال فورًا ممنوعة (دقيقة انتظار)
  const tooSoon = await c.post('/api/auth/login/mfa/email');
  assert.equal(tooSoon.status, 429);
  assert.equal(tooSoon.body.error.code, 'email_cooldown');

  // جلسة أخرى (بدون نفس محاولة الدخول) لا تستطيع استخدام الرمز
  const stranger = ctx.client();
  assert.equal((await stranger.post('/api/auth/login/mfa', { code })).status, 401);

  const ok = await c.post('/api/auth/login/mfa', { code });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal(ok.body.user.role, 'customer');

  // نفس الرمز لا يُقبل في محاولة دخول جديدة
  const c2 = ctx.client();
  await c2.post('/api/auth/login', { email: admin.email, password: 'Owner#Pass2026!' });
  assert.equal((await c2.post('/api/auth/login/mfa', { code })).status, 401);
  // ورمز المحاولة الجديدة يعمل
  assert.equal((await c2.post('/api/auth/login/mfa', { code: codeFromMail() })).status, 200);
  const audits = await ctx.sql`SELECT meta FROM audit_logs WHERE action = 'auth.mfa_passed' ORDER BY id DESC LIMIT 1`;
  assert.equal(audits[0].meta.method, 'email');
});

test('admin without 2FA cannot open the admin API', async () => {
  const { hashPassword } = await import('../src/lib/password.js');
  const email = uniqueEmail('admin2');
  await ctx.sql`
    INSERT INTO users (name, email, password_hash, role, email_verified_at) VALUES ('مدير', ${email}, ${await hashPassword('Owner#Pass2026!')}, 'admin', now())`;
  const c = ctx.client();
  assert.equal((await c.post('/api/auth/login', { email, password: 'Owner#Pass2026!' })).status, 200);
  const res = await c.get('/api/admin/stats');
  assert.equal(res.status, 403);
  assert.equal(res.body.error.code, 'mfa_setup_required');
});

test('suspended accounts cannot log in and lose existing sessions', async () => {
  const admin = await createAdmin(ctx);
  const email = uniqueEmail();
  const c = await registerVerified(ctx, { email });
  const [u] = await ctx.sql`SELECT id FROM users WHERE email = ${email}`;
  assert.equal((await admin.post(`/api/admin/users/${u.id}/status`, { action: 'suspend', reason: 'مخالفة' })).status, 200);
  assert.equal((await c.get('/api/auth/me')).body.user, null);
  const login = await ctx.client().post('/api/auth/login', { email, password: 'Strong#Pass2026' });
  assert.equal(login.status, 403);
  assert.equal(login.body.error.code, 'account_suspended');
});
