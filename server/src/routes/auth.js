import { Router } from 'express';
import QRCode from 'qrcode';
import { sql, one } from '../db/index.js';
import { config } from '../config.js';
import { log } from '../lib/logger.js';
import { HttpError, badRequest } from '../lib/errors.js';
import { validate, z, zEmail, zPassword, zMobile, optional, zBool } from '../lib/validation.js';
import { zPublicName } from '../lib/reservedNames.js';

// اسم حساب قوقل يدخل بدون نموذج: لو ينتحل فزعة أو فيه رقم/تواصل ناخذ اسم محايد (يغيّره من حسابه)
const googleName = (identity) => zPublicName(2, 80).safeParse(identity.name || '').data || 'مستخدم جديد';
import { hashPassword, verifyPassword, verifyDummy, needsRehash, passwordProblem } from '../lib/password.js';
import { isLeakedPassword } from '../integrations/pwned.js';
import { requireHuman } from '../integrations/turnstile.js';
import { randomToken, sha256, hmac, encrypt, decrypt, randomRef, safeEqual, randomDigits } from '../lib/crypto.js';
import { checkEmailDeliverable } from '../lib/emailDomain.js';
import { generateTotpSecret, verifyTotp, otpauthUrl } from '../lib/totp.js';
import { MINUTE, addMs } from '../lib/time.js';
import { COOKIE, baseCookie, createSession, destroySession, destroyAllSessions } from '../services/sessions.js';
import { userPayload } from '../services/users.js';
import { features } from '../services/settings.js';
import { sendMail, emails, emailsFor, emailConfigured } from '../integrations/email.js';
import { audit } from '../lib/audit.js';
import { limits } from '../middleware/security.js';
import { requireAuth, STEP_UP_MINUTES } from '../middleware/auth.js';
import { googleStatus, buildAuthRequest, exchangeCode } from '../integrations/google.js';
import { trackDevice, listDevices, forgetDevice, deviceLabel } from '../services/devices.js';
import { notify } from '../services/notifications.js';

const r = Router();
const MAX_FAILED_WEEK = 10;


async function issueAuthToken(userId, purpose, ttlMs, q = sql) {
  await q`DELETE FROM auth_tokens WHERE user_id = ${userId} AND purpose = ${purpose}`;
  const token = randomToken(32);
  await q`INSERT INTO auth_tokens (user_id, purpose, token_hash, expires_at) VALUES (${userId}, ${purpose}, ${sha256(token)}, ${addMs(ttlMs)})`;
  return token;
}

function findValidToken(token, purpose, q = sql) {
  return one(q`
    SELECT * FROM auth_tokens WHERE token_hash = ${sha256(token)} AND purpose = ${purpose} AND used_at IS NULL AND expires_at > now()
    FOR UPDATE`);
}

/** يرسل رمزًا من 6 أرقام + رابط تأكيد إلى البريد. يعيد هل وصلت الرسالة فعلًا للمزود */
async function sendVerificationEmail(user) {
  const token = await issueAuthToken(user.id, 'verify_email', 24 * 60 * MINUTE);
  const link = `${config.appUrl}/verify-email?token=${encodeURIComponent(token)}`;
  const code = randomDigits(6);
  await sql`DELETE FROM email_codes WHERE user_id = ${user.id}`;
  const [row] = await sql`
    INSERT INTO email_codes (user_id, email, code_hash, expires_at)
    VALUES (${user.id}, ${user.email}, ${hmac(`email:${user.id}:${user.email.toLowerCase()}:${code}`)}, ${addMs(30 * MINUTE)})
    RETURNING id`;
  const result = await sendMail({ to: user.email, ...emailsFor(user.locale).verifyCode(user.name, code, link) });
  await sql`UPDATE email_codes SET delivered = ${!!result.delivered} WHERE id = ${row.id}`;
  return !!result.delivered;
}

async function assertDeliverable(email) {
  const problem = await checkEmailDeliverable(email);
  if (problem) throw new HttpError(422, 'validation_failed', { fields: { email: problem.code }, suggestion: problem.suggestion });
}

/**
 * بعد كل دخول ناجح (بكلمة المرور أو بجوجل): يسجل الجهاز ثم يسجل الدخول في السجل، وينبه:
 * حساب الإدارة ← بريد عند كل دخول. باقي الحسابات ← عند الدخول من جهاز جديد: بريد + إشعار في الموقع + إشعار على الجوال.
 * لازم يُستدعى قبل تسجيل هذا الدخول في audit_logs (فحص "نفس الشبكة" يقرأ الدخولات السابقة فقط).
 */
async function loginAlerts(req, res, user, method) {
  const device = await trackDevice(req, res, user.id);
  await audit(req, 'auth.login', { actorId: user.id, targetType: 'user', targetId: user.id, meta: method ? { method } : undefined });
  const details = {
    ip: req.ip || '—',
    device: `${device.label} — ${String(req.get('user-agent') || '—').slice(0, 120)}`,
    time: new Date().toLocaleString('en-GB', { timeZone: 'Asia/Riyadh' }) + ' (Riyadh)',
  };
  if (user.role === 'admin') {
    sendMail({ to: user.email, ...emails.adminLogin(user.name, details) }).catch(() => {});
  } else if (device.isNew) {
    sendMail({ to: user.email, ...emailsFor(user.locale).newDeviceLogin(user.name, details) }).catch(() => {});
    const link = user.role === 'staff' ? '/team/security' : '/account/security';
    await notify(user.id, 'new_device_login', { device: device.label }, link).catch(() => {});
  }
}

async function completeLogin(req, res, user, remember, { mfa = false } = {}) {
  await createSession(req, res, user, { remember, mfa });
  await sql`UPDATE users SET last_login_at = now(), failed_logins = 0, locked_until = NULL WHERE id = ${user.id}`;
  await loginAlerts(req, res, user);
  return { user: await userPayload(user.id) };
}

// ——— خطوة التحقق الثانية: رمز بالبريد (أساسي) أو تطبيق المصادقة / رموز الاسترداد (بديل) ———
const MFA_TTL = 10 * MINUTE;

function maskEmail(email) {
  const [local, domain] = String(email).split('@');
  return `${local.slice(0, 2)}${'•'.repeat(Math.max(2, local.length - 2))}@${domain}`;
}

/** يرسل رمز دخول جديدًا مرتبطًا بمحاولة الدخول. يعيد true فقط إذا خرجت الرسالة فعلًا إلى البريد */
async function sendLoginCode(challengeId, user) {
  // الإدارة: الإيميل مو خطوة ثانية حقيقية (كلمة مرور + إيميل مسروق يكفون)، فالتطبيق أو رمز الاسترداد بس
  if (!emailConfigured() || user.role === 'admin') return false;
  const code = randomDigits(6);
  await sql`
    UPDATE mfa_challenges SET email_code_hash = ${hmac(`mfa:${challengeId}:${code}`)}, email_code_sent_at = now(),
      email_code_expires_at = ${addMs(MFA_TTL)}
    WHERE id = ${challengeId}`;
  const result = await sendMail({ to: user.email, ...emailsFor(user.locale).loginCode(user.name, code) });
  if (!result.delivered) await sql`UPDATE mfa_challenges SET email_code_hash = NULL WHERE id = ${challengeId}`;
  // وضع التطوير بدون SMTP يطبع الرمز في نافذة الخادم فقط — لا نقول للمستخدم إنه أُرسل لبريده
  return !!result.delivered && !result.dev;
}

async function checkPasswordStrength(password, ctx, field = 'password') {
  let problem = passwordProblem(password, ctx);
  if (!problem && (await isLeakedPassword(password))) problem = 'password_leaked';
  if (problem) throw new HttpError(422, 'validation_failed', { fields: { [field]: problem } });
}

// ——— المسارات ———

r.get('/csrf', (req, res) => {
  res.json({ csrfToken: req.csrfToken });
});

r.get('/me', async (req, res) => {
  res.json({ user: req.user ? await userPayload(req.user.id) : null });
});

r.post(
  '/register',
  limits.register,
  requireHuman,
  // التسجيل بحساب جوجل فقط (طلب المالك): متى كان الدخول بجوجل مُعدًّا يُغلق إنشاء الحسابات بالبريد وكلمة المرور.
  // بدون إعداد جوجل (مثل جهاز جديد قبل SETUP-FAZAA) يبقى التسجيل بالبريد متاحًا حتى لا يتوقف التسجيل تمامًا.
  (_req, _res, next) => next(googleStatus().configured && !config.google.trialEmailSignup ? new HttpError(403, 'google_only') : undefined),
  validate({
    body: z.object({
      name: zPublicName(2, 80),
      email: zEmail,
      password: zPassword,
      phone: optional(zMobile),
      // technician = فني مستقل (حساب شركة بدون سجل تجاري)
      accountType: z.enum(['customer', 'company', 'technician']),
      acceptTerms: z.literal(true, { error: 'must_accept_terms' }),
    }),
  }),
  async (req, res) => {
    const { name, email, password, phone } = req.v.body;
    const accountType = req.v.body.accountType === 'technician' ? 'company' : req.v.body.accountType;
    const businessKind = req.v.body.accountType === 'technician' ? 'individual' : accountType === 'company' ? 'business' : null;
    const f = await features();
    if ((accountType === 'customer' && !f.customerRegistration) || (accountType === 'company' && !f.companyRegistration)) {
      throw new HttpError(403, 'registration_closed');
    }
    // لا نسمح بحسابات لا يمكن تأكيدها: التسجيل يتطلب أن يكون إرسال البريد مفعّلًا فعليًا
    if (!emailConfigured()) throw new HttpError(503, 'email_unavailable');
    await checkPasswordStrength(password, { email, name });

    await assertDeliverable(email);

    // نفس الرد ونفس الوقت تقريبًا سواء البريد مسجّل أو لا (ما نكشف مين عنده حساب):
    // الحساب الجديد ما يدخل إلا بعد ما يأكد بريده بالرمز، وصاحب البريد المسجّل يوصله تنبيه بدل الرمز
    const hash = await hashPassword(password);
    let user = null;
    if (!(await one(sql`SELECT id FROM users WHERE email = ${email}`))) {
      try {
        [user] = await sql`
          INSERT INTO users (name, email, phone, password_hash, role, business_kind, password_changed_at)
          VALUES (${name}, ${email}, ${phone}, ${hash}, ${accountType}, ${businessKind}, now())
          RETURNING id, name, email, role`;
      } catch (err) {
        if (err.code !== '23505') throw err;
      }
    }
    let emailSent;
    if (user) {
      emailSent = await sendVerificationEmail(user);
      await audit(req, 'auth.register', { actorId: user.id, targetType: 'user', targetId: user.id, meta: { role: accountType, emailSent } });
    } else {
      const owner = await one(sql`SELECT id, name FROM users WHERE email = ${email}`);
      const sent = await sendMail({ to: email, ...emails.registrationAttempt(owner?.name || '', `${config.appUrl}/login`, `${config.appUrl}/forgot-password`) });
      emailSent = !!sent.delivered;
      await audit(req, 'auth.register_existing', { targetType: 'user', targetId: owner?.id ?? null });
    }
    res.status(201).json({ pending: true, email, emailSent });
  }
);

// تأكيد البريد بالرمز المكون من 6 أرقام
r.post(
  '/verify-email-code',
  limits.mfa,
  validate({ body: z.object({ code: z.string().trim().regex(/^\d{6}$/), email: optional(zEmail) }) }),
  async (req, res) => {
    if (req.user?.emailVerified) return res.json({ user: await userPayload(req.user.id) });
    // بعد التسجيل مباشرة ما فيه جلسة: الحساب يتعرف بالبريد، والرمز نفسه هو الإثبات (5 محاولات للرمز)
    const pending = req.user
      ? { id: req.user.id, email: req.user.email }
      : req.v.body.email && (await one(sql`SELECT * FROM users WHERE email = ${req.v.body.email} AND status = 'active' AND email_verified_at IS NULL`));
    const row = pending && (await one(sql`SELECT * FROM email_codes WHERE user_id = ${pending.id} AND expires_at > now() ORDER BY id DESC LIMIT 1`));
    // المحاولة تنحسب قبل الفحص (ذريًا): طلبات متزامنة ما تتجاوز الحد
    const [slot] = row && row.email.toLowerCase() === pending.email.toLowerCase()
      ? await sql`UPDATE email_codes SET attempts = attempts + 1 WHERE id = ${row.id} AND attempts < 5 RETURNING attempts`
      : [];
    if (!slot) throw new HttpError(422, 'validation_failed', { fields: { code: 'code_expired' } });
    const expected = hmac(`email:${pending.id}:${pending.email.toLowerCase()}:${req.v.body.code}`);
    if (!safeEqual(row.code_hash, expected)) {
      await audit(req, 'auth.email_code_failed');
      throw new HttpError(422, 'validation_failed', { fields: { code: 'invalid_code' }, attemptsLeft: Math.max(0, 5 - slot.attempts) });
    }
    await sql.begin(async (tx) => {
      await tx`UPDATE users SET email_verified_at = now(), updated_at = now() WHERE id = ${pending.id}`;
      await tx`DELETE FROM email_codes WHERE user_id = ${pending.id}`;
      await tx`DELETE FROM auth_tokens WHERE user_id = ${pending.id} AND purpose = 'verify_email'`;
      await audit(req, 'auth.email_verified', { actorId: pending.id, targetType: 'user', targetId: pending.id, meta: { method: 'code' } }, tx);
    });
    if (!req.user) {
      // أول دخول للحساب الجديد (كلمة المرور انكتبت وقت التسجيل). الإدارة والتحقق بخطوتين يدخلون من صفحة الدخول
      if (!['customer', 'company'].includes(pending.role) || pending.totp_enabled) return res.json({ user: null });
      await createSession(req, res, pending, { remember: true });
      await sql`UPDATE users SET last_login_at = now() WHERE id = ${pending.id}`;
      await trackDevice(req, res, pending.id);
      await audit(req, 'auth.login', { actorId: pending.id, targetType: 'user', targetId: pending.id, meta: { method: 'signup' } });
    }
    res.json({ user: await userPayload(pending.id) });
  }
);

// تصحيح البريد قبل تأكيده (إذا كتبه المستخدم خطأ)
r.post('/change-email', requireAuth, limits.emailResend, validate({ body: z.object({ email: zEmail }) }), async (req, res) => {
  if (req.user.emailVerified) throw new HttpError(403, 'email_change_locked');
  const { email } = req.v.body;
  if (email === req.user.email.toLowerCase()) throw new HttpError(422, 'validation_failed', { fields: { email: 'same_email' } });
  if (await one(sql`SELECT id FROM users WHERE email = ${email} AND id <> ${req.user.id}`)) {
    throw new HttpError(409, 'email_taken', { fields: { email: 'email_taken' } });
  }
  await assertDeliverable(email);
  // روابط التأكيد واسترجاع كلمة المرور مربوطة بالحساب مو بالبريد: نلغيها مع تغيير البريد في نفس العملية،
  // وإلا رابط وصل للبريد القديم يأكّد (أو يسترجع) البريد الجديد اللي صاحبه ما أثبته
  const changed = await sql.begin(async (tx) => {
    const [u] = await tx`UPDATE users SET email = ${email}, updated_at = now() WHERE id = ${req.user.id} AND email_verified_at IS NULL RETURNING id`;
    if (!u) return false;
    await tx`DELETE FROM auth_tokens WHERE user_id = ${req.user.id} AND purpose IN ('verify_email', 'reset_password')`;
    return true;
  });
  if (!changed) throw new HttpError(403, 'email_change_locked');
  await audit(req, 'auth.email_changed_before_verify', { targetType: 'user', targetId: req.user.id });
  const emailSent = await sendVerificationEmail({ ...req.user, email });
  res.json({ user: await userPayload(req.user.id), emailSent });
});

r.post(
  '/login',
  limits.login,
  limits.loginAccount,
  requireHuman,
  validate({
    body: z.object({
      email: z.string().trim().toLowerCase().min(3).max(254),
      password: z.string().min(1).max(200),
      remember: zBool.optional().default(false),
    }),
  }),
  async (req, res) => {
    const { email, password, remember } = req.v.body;
    const user = await one(sql`SELECT * FROM users WHERE email = ${email} AND status <> 'deleted'`);

    if (!user) {
      await verifyDummy(password);
      throw new HttpError(401, 'invalid_credentials');
    }

    if (user.locked_until && user.locked_until.getTime() > Date.now()) {
      await verifyDummy(password);
      throw new HttpError(429, 'account_locked', { retryAfter: Math.ceil((user.locked_until.getTime() - Date.now()) / 1000) });
    }

    const ok = await verifyPassword(password, user.password_hash);
    if (!ok) {
      // قرار المالك: أكثر من 10 محاولات فاشلة خلال 7 أيام تقفل الحساب 7 أيام (يفكّه تغيير كلمة المرور أو الإدارة).
      // العداد يبدأ من جديد لو مرّ أسبوع على أول محاولة، ويُحدّث ذريًا ضد الطلبات المتزامنة.
      const [{ failed_logins: failed }] = await sql`
        UPDATE users SET
          failed_logins = CASE WHEN failed_window_start IS NULL OR failed_window_start < now() - interval '7 days' THEN 1 ELSE failed_logins + 1 END,
          failed_window_start = CASE WHEN failed_window_start IS NULL OR failed_window_start < now() - interval '7 days' THEN now() ELSE failed_window_start END
        WHERE id = ${user.id} RETURNING failed_logins`;
      if (failed > MAX_FAILED_WEEK) {
        await sql`UPDATE users SET locked_until = ${addMs(7 * 24 * 60 * MINUTE)} WHERE id = ${user.id}`;
      }
      await audit(req, 'auth.login_failed', { actorId: user.id, targetType: 'user', targetId: user.id, meta: { failed } });
      throw new HttpError(401, 'invalid_credentials');
    }

    if (user.status === 'suspended') throw new HttpError(403, 'account_suspended');

    if (needsRehash(user.password_hash)) {
      await sql`UPDATE users SET password_hash = ${await hashPassword(password)} WHERE id = ${user.id}`;
    }

    if (user.totp_enabled) {
      const emailSent = await startMfaChallenge(res, user, remember);
      return res.json({ mfaRequired: true, emailSent, emailAllowed: user.role !== 'admin', emailHint: maskEmail(user.email) });
    }

    res.json(await completeLogin(req, res, user, remember));
  }
);

/** الخطوة الأولى تمت (كلمة المرور أو جوجل): نفتح تحدي الرمز ونرسل رمز بديل على الإيميل */
async function startMfaChallenge(res, user, remember) {
  const token = randomToken(32);
  const challengeId = sha256(token);
  await sql.begin(async (tx) => {
    await tx`DELETE FROM mfa_challenges WHERE user_id = ${user.id}`;
    await tx`INSERT INTO mfa_challenges (id, user_id, remember, expires_at) VALUES (${challengeId}, ${user.id}, ${remember}, ${addMs(MFA_TTL)})`;
    await tx`UPDATE users SET failed_logins = 0, locked_until = NULL WHERE id = ${user.id}`;
  });
  res.cookie(COOKIE.mfa, token, { ...baseCookie(res.req), sameSite: 'strict', maxAge: MFA_TTL });
  return sendLoginCode(challengeId, user);
}

function checkRecoveryCode(user, input) {
  const normalized = String(input).toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (normalized.length !== 10) return null;
  const hashes = Array.isArray(user.recovery_codes) ? [...user.recovery_codes] : [];
  const target = hmac(`recovery:${normalized}`);
  const index = hashes.findIndex((h) => safeEqual(h, target));
  if (index === -1) return null;
  hashes.splice(index, 1);
  return hashes;
}

r.post('/login/mfa', limits.mfa, validate({ body: z.object({ code: z.string().trim().min(6).max(20) }) }), async (req, res) => {
  const token = req.cookies?.[COOKIE.mfa];
  // المحاولة تنحسب قبل الفحص (ذريًا): طلبات متزامنة ما تتجاوز الحد
  const [challenge] = token
    ? await sql`UPDATE mfa_challenges SET attempts = attempts + 1 WHERE id = ${sha256(token)} AND expires_at > now() AND attempts < 5 RETURNING *`
    : [];
  if (!challenge) {
    if (token) await sql`DELETE FROM mfa_challenges WHERE id = ${sha256(token)}`;
    res.clearCookie(COOKIE.mfa, { ...baseCookie(res.req), sameSite: 'strict' });
    throw new HttpError(401, 'mfa_expired');
  }

  const user = await one(sql`SELECT * FROM users WHERE id = ${challenge.user_id}`);
  if (!user || user.status !== 'active' || !user.totp_enabled) throw new HttpError(401, 'mfa_expired');
  // كلمة المرور صحيحة تفتح تحدي جديد كل مرة: نحسب الأكواد الغلط على الحساب نفسه (20 في اليوم ← يتوقف)
  const [{ fails }] = await sql`SELECT count(*)::int AS fails FROM audit_logs WHERE actor_id = ${user.id} AND action = 'auth.mfa_failed' AND created_at > now() - interval '1 day'`;
  if (fails >= 20) throw new HttpError(429, 'account_locked');

  const { code } = req.v.body;
  const digits = code.replace(/\s/g, '');
  let success = false;
  let method = null;
  if (/^\d{6}$/.test(digits)) {
    // 1) رمز البريد المرتبط بنفس محاولة الدخول (يُستخدم مرة واحدة: تُحذف المحاولة بعد النجاح)
    const emailValid =
      challenge.email_code_hash && challenge.email_code_expires_at > new Date() && safeEqual(challenge.email_code_hash, hmac(`mfa:${challenge.id}:${digits}`));
    if (emailValid) {
      success = true;
      method = 'email';
    } else {
      // 2) تطبيق المصادقة
      const step = verifyTotp(decrypt(user.totp_secret_enc), digits, user.totp_last_step == null ? null : Number(user.totp_last_step));
      if (step != null) {
        // منع إعادة استخدام نفس الرمز (تحديث مشروط ذري)
        const updated = await sql`
          UPDATE users SET totp_last_step = ${step} WHERE id = ${user.id} AND (totp_last_step IS NULL OR totp_last_step < ${step}) RETURNING id`;
        success = updated.count === 1;
        method = 'app';
      }
    }
  } else {
    const remaining = checkRecoveryCode(user, code);
    if (remaining) {
      await sql`UPDATE users SET recovery_codes = ${sql.json(remaining)} WHERE id = ${user.id}`;
      await audit(req, 'auth.recovery_code_used', { actorId: user.id, meta: { remaining: remaining.length } });
      success = true;
      method = 'recovery';
    }
  }

  if (!success) {
    await audit(req, 'auth.mfa_failed', { actorId: user.id });
    throw new HttpError(401, 'invalid_code', { attemptsLeft: Math.max(0, 5 - challenge.attempts) });
  }

  await sql`DELETE FROM mfa_challenges WHERE id = ${challenge.id}`;
  res.clearCookie(COOKIE.mfa, { ...baseCookie(res.req), sameSite: 'strict' });
  await audit(req, 'auth.mfa_passed', { actorId: user.id, meta: { method } });
  res.json(await completeLogin(req, res, user, challenge.remember, { mfa: true }));
});

// ——— تأكيد الهوية للعمليات الحساسة (Step-up): رمز تطبيق المصادقة أو رمز يُرسل للبريد ———
// العمليات اللي فيها فلوس أو حذف أو ربط واتساب تطلب تحققًا خلال آخر 15 دقيقة (middleware/auth.js ← requireRecentMfa)
const STEP_UP_CODE_TTL = 10 * MINUTE;

r.post('/step-up/email', requireAuth, limits.mfa, async (req, res) => {
  if (req.user.role === 'admin') throw new HttpError(403, 'admin_app_only');
  const s = await one(sql`SELECT stepup_sent_at FROM sessions WHERE id = ${req.sessionId}`);
  if (!s) throw new HttpError(401, 'auth_required');
  const since = s.stepup_sent_at ? Date.now() - s.stepup_sent_at.getTime() : Infinity;
  if (since < 60_000) throw new HttpError(429, 'otp_cooldown', { retryAfter: Math.ceil((60_000 - since) / 1000) });
  const code = randomDigits(6);
  await sql`
    UPDATE sessions SET stepup_code_hash = ${hmac(`stepup:${req.user.id}:${code}`)}, stepup_sent_at = now(), stepup_attempts = 0
    WHERE id = ${req.sessionId}`;
  const result = await sendMail({ to: req.user.email, ...emailsFor(req.user.locale).stepUpCode(req.user.name, code) });
  if (!result.delivered) {
    await sql`UPDATE sessions SET stepup_code_hash = NULL WHERE id = ${req.sessionId}`;
    throw new HttpError(502, 'email_send_failed');
  }
  await audit(req, 'auth.step_up_code_sent');
  res.json({ sent: true, email: maskEmail(req.user.email) });
});

r.post('/step-up', requireAuth, limits.mfa, validate({ body: z.object({ code: z.string().trim().min(6).max(20) }) }), async (req, res) => {
  const digits = req.v.body.code.replace(/\s/g, '');
  // المحاولة تنحسب قبل الفحص (ذريًا): طلبات متزامنة ما تتجاوز الحد
  const [s] = await sql`
    UPDATE sessions SET stepup_attempts = stepup_attempts + 1 WHERE id = ${req.sessionId} AND stepup_attempts < 5
    RETURNING stepup_code_hash, stepup_sent_at`;
  if (!s) {
    await sql`UPDATE sessions SET stepup_code_hash = NULL WHERE id = ${req.sessionId}`;
    throw new HttpError(429, 'too_many_requests');
  }
  const user = await one(sql`SELECT id, totp_enabled, totp_secret_enc, totp_last_step FROM users WHERE id = ${req.user.id}`);
  let method = null;
  if (/^\d{6}$/.test(digits)) {
    const emailValid =
      s.stepup_code_hash && s.stepup_sent_at && Date.now() - s.stepup_sent_at.getTime() < STEP_UP_CODE_TTL &&
      safeEqual(s.stepup_code_hash, hmac(`stepup:${user.id}:${digits}`));
    if (emailValid) method = 'email';
    else if (user.totp_enabled) {
      const step = verifyTotp(decrypt(user.totp_secret_enc), digits, user.totp_last_step == null ? null : Number(user.totp_last_step));
      if (step != null) {
        // نفس الرمز لا يُقبل مرتين (تحديث مشروط ذري)
        const updated = await sql`
          UPDATE users SET totp_last_step = ${step} WHERE id = ${user.id} AND (totp_last_step IS NULL OR totp_last_step < ${step}) RETURNING id`;
        if (updated.count === 1) method = 'app';
      }
    }
  }
  if (!method) {
    await audit(req, 'auth.step_up_failed');
    throw new HttpError(422, 'validation_failed', { fields: { code: 'invalid_code' } });
  }
  await sql`UPDATE sessions SET mfa_at = now(), stepup_code_hash = NULL, stepup_attempts = 0 WHERE id = ${req.sessionId}`;
  await audit(req, 'auth.step_up_passed', { meta: { method } });
  res.json({ ok: true, validMinutes: STEP_UP_MINUTES, method });
});

/** إعادة إرسال رمز الدخول للبريد (مرة كل دقيقة، ولنفس محاولة الدخول فقط) */
r.post('/login/mfa/email', limits.emailResend, async (req, res) => {
  const token = req.cookies?.[COOKIE.mfa];
  const challenge = token ? await one(sql`SELECT * FROM mfa_challenges WHERE id = ${sha256(token)} AND expires_at > now()`) : null;
  if (!challenge || challenge.attempts >= 5) throw new HttpError(401, 'mfa_expired');
  if (challenge.email_code_sent_at) {
    const wait = Math.ceil((60_000 - (Date.now() - challenge.email_code_sent_at.getTime())) / 1000);
    if (wait > 0) throw new HttpError(429, 'email_cooldown', { retryAfter: wait });
  }
  const user = await one(sql`SELECT * FROM users WHERE id = ${challenge.user_id} AND status = 'active'`);
  if (!user) throw new HttpError(401, 'mfa_expired');
  if (user.role === 'admin') throw new HttpError(403, 'admin_app_only');
  // نمد صلاحية المحاولة حتى يتسع الوقت لاستخدام الرمز الجديد
  await sql`UPDATE mfa_challenges SET expires_at = ${addMs(MFA_TTL)} WHERE id = ${challenge.id}`;
  res.cookie(COOKIE.mfa, token, { ...baseCookie(res.req), sameSite: 'strict', maxAge: MFA_TTL });
  const emailSent = await sendLoginCode(challenge.id, user);
  if (!emailSent) throw new HttpError(503, 'email_unavailable');
  res.json({ emailSent: true, emailHint: maskEmail(user.email) });
});

r.post('/logout', async (req, res) => {
  if (req.user) await audit(req, 'auth.logout');
  await destroySession(req, res);
  res.status(204).end();
});

r.post('/logout-all', requireAuth, async (req, res) => {
  await destroyAllSessions(req.user.id);
  res.clearCookie(COOKIE.session, baseCookie(res.req));
  await audit(req, 'auth.logout_all');
  res.status(204).end();
});

r.post('/verify-email', limits.passwordReset, validate({ body: z.object({ token: z.string().min(20).max(100) }) }), async (req, res) => {
  const ok = await sql.begin(async (tx) => {
    const row = await findValidToken(req.v.body.token, 'verify_email', tx);
    if (!row) return false;
    await tx`UPDATE users SET email_verified_at = COALESCE(email_verified_at, now()), updated_at = now() WHERE id = ${row.user_id}`;
    await tx`UPDATE auth_tokens SET used_at = now() WHERE id = ${row.id}`;
    await tx`DELETE FROM email_codes WHERE user_id = ${row.user_id}`;
    await audit(req, 'auth.email_verified', { actorId: row.user_id, targetType: 'user', targetId: row.user_id, meta: { method: 'link' } }, tx);
    return true;
  });
  if (!ok) throw badRequest('invalid_token');
  res.json({ ok: true });
});

/**
 * سقف يومي للموقع كله على الإيميلات اللي يطلبها زائر بدون دخول (استرجاع + إعادة رمز التأكيد):
 * سكربت يغيّر عناوينه ما يقدر يستهلك حصة الإرسال فتتوقف رموز التأكيد والدخول عن الكل. الرد يبقى نفسه.
 */
async function anonEmailsLeft() {
  // عدّاد لكل رسالة: صفوف الرموز تنحذف مع كل طلب جديد وعند انتهائها، فعدّها كان يحسب الحسابات لا الرسائل (حساب واحد = رسالة كل دقيقة بلا سقف).
  // كود التسجيل الأول ما يمر من هنا فما ينحسب.
  const [{ hits }] = await sql`
    INSERT INTO rate_limits (key, hits, reset_at) VALUES ('anon-emails-day', 1, now() + interval '1 day')
    ON CONFLICT (key) DO UPDATE SET
      hits = CASE WHEN rate_limits.reset_at <= now() THEN 1 ELSE rate_limits.hits + 1 END,
      reset_at = CASE WHEN rate_limits.reset_at <= now() THEN EXCLUDED.reset_at ELSE rate_limits.reset_at END
    RETURNING hits`;
  if (hits <= config.anonEmailsDailyLimit) return true;
  log.warn('anonymous email daily limit reached', { limit: config.anonEmailsDailyLimit });
  return false;
}

r.post('/resend-verification', limits.emailResend, validate({ body: z.object({ email: optional(zEmail) }) }), async (req, res) => {
  if (!req.user) {
    // قبل الدخول: نفس الرد دائمًا (ما نكشف إن البريد مسجّل أو مأكّد)
    const pending = req.v.body.email && (await one(sql`SELECT * FROM users WHERE email = ${req.v.body.email} AND status = 'active' AND email_verified_at IS NULL`));
    const last = pending && (await one(sql`SELECT created_at FROM email_codes WHERE user_id = ${pending.id} ORDER BY id DESC LIMIT 1`));
    if (pending && !(last && Date.now() - last.created_at.getTime() < 60_000) && (await anonEmailsLeft())) await sendVerificationEmail(pending);
    return res.json({ ok: true, emailSent: true });
  }
  if (req.user.emailVerified) throw badRequest('already_verified');
  const last = await one(sql`SELECT created_at FROM email_codes WHERE user_id = ${req.user.id} ORDER BY id DESC LIMIT 1`);
  const wait = last ? 60_000 - (Date.now() - last.created_at.getTime()) : 0;
  if (wait > 0) throw new HttpError(429, 'email_cooldown', { retryAfter: Math.ceil(wait / 1000) });
  const emailSent = await sendVerificationEmail(req.user);
  res.json({ ok: true, emailSent });
});

r.post('/forgot-password', limits.passwordReset, requireHuman, validate({ body: z.object({ email: zEmail }) }), async (req, res) => {
  const user = await one(sql`SELECT id, name, email FROM users WHERE email = ${req.v.body.email} AND status = 'active'`);
  // رسالة وحدة كل دقيقة لنفس الحساب (نفس الرد للكل): ما يقدر أحد يغرق إيميل غيره أو يستهلك حصة الإرسال
  const recent = user && (await one(sql`SELECT 1 FROM auth_tokens WHERE user_id = ${user.id} AND purpose = 'reset_password' AND created_at > now() - interval '1 minute'`));
  if (user && !recent && (await anonEmailsLeft())) {
    const token = await issueAuthToken(user.id, 'reset_password', 30 * MINUTE);
    const link = `${config.appUrl}/reset-password?token=${encodeURIComponent(token)}`;
    // بدون انتظار الإرسال: وقت الرد ما يكشف إن البريد مسجّل (sendMail ما يرمي خطأ)
    sendMail({ to: user.email, ...emailsFor(user.locale).resetPassword(user.name, link) });
    await audit(req, 'auth.password_reset_requested', { actorId: user.id });
  } else {
    await verifyDummy('x'); // زمن استجابة متقارب
  }
  // نفس الرد دائمًا حتى لا يُعرف إن كان البريد مسجلًا
  res.json({ ok: true });
});

r.post(
  '/reset-password',
  limits.passwordReset,
  validate({ body: z.object({ token: z.string().min(20).max(100), password: zPassword }) }),
  async (req, res) => {
    const pending = await one(sql`
      SELECT t.id, u.id AS user_id, u.name, u.email, u.locale FROM auth_tokens t JOIN users u ON u.id = t.user_id
      WHERE t.token_hash = ${sha256(req.v.body.token)} AND t.purpose = 'reset_password' AND t.used_at IS NULL AND t.expires_at > now() AND u.status = 'active'`);
    if (!pending) throw badRequest('invalid_token');
    await checkPasswordStrength(req.v.body.password, pending);
    const hash = await hashPassword(req.v.body.password);
    const done = await sql.begin(async (tx) => {
      const row = await findValidToken(req.v.body.token, 'reset_password', tx);
      if (!row) return false;
      await tx`
        UPDATE users SET password_hash = ${hash}, password_changed_at = now(), failed_logins = 0, locked_until = NULL,
          email_verified_at = COALESCE(email_verified_at, now()), updated_at = now()
        WHERE id = ${row.user_id}`;
      await tx`UPDATE auth_tokens SET used_at = now() WHERE id = ${row.id}`;
      await tx`DELETE FROM mfa_challenges WHERE user_id = ${row.user_id}`;
      await destroyAllSessions(row.user_id, {}, tx);
      await audit(req, 'auth.password_reset', { actorId: row.user_id }, tx);
      return true;
    });
    if (!done) throw badRequest('invalid_token');
    sendMail({ to: pending.email, ...emailsFor(pending.locale).passwordChanged(pending.name) }).catch(() => {});
    res.json({ ok: true });
  }
);

r.post(
  '/change-password',
  requireAuth,
  limits.passwordReset,
  validate({ body: z.object({ currentPassword: z.string().min(1).max(200), newPassword: zPassword }) }),
  async (req, res) => {
    const user = await one(sql`SELECT * FROM users WHERE id = ${req.user.id}`);
    if (!(await verifyPassword(req.v.body.currentPassword, user.password_hash))) {
      throw new HttpError(422, 'validation_failed', { fields: { currentPassword: 'wrong_password' } });
    }
    await checkPasswordStrength(req.v.body.newPassword, user, 'newPassword');
    const hash = await hashPassword(req.v.body.newPassword);
    await sql.begin(async (tx) => {
      await tx`UPDATE users SET password_hash = ${hash}, password_changed_at = now(), updated_at = now() WHERE id = ${user.id}`;
      await destroyAllSessions(user.id, { exceptId: req.sessionId }, tx);
      // رابط استعادة قديم (مثلاً في بريد مخترق) ما يرجع يغيّر كلمة المرور الجديدة
      await tx`DELETE FROM auth_tokens WHERE user_id = ${user.id} AND purpose = 'reset_password'`;
      await audit(req, 'auth.password_changed', {}, tx);
    });
    sendMail({ to: user.email, ...emailsFor(user.locale).passwordChanged(user.name) }).catch(() => {});
    res.json({ ok: true });
  }
);

// ——— الأجهزة المتصلة ———
r.get('/sessions', requireAuth, async (req, res) => {
  const rows = await sql`
    SELECT id, created_at, last_seen_at, ip, user_agent FROM sessions WHERE user_id = ${req.user.id} AND expires_at > now()
    ORDER BY last_seen_at DESC`;
  res.json({
    sessions: rows.map((s) => ({
      id: s.id.slice(0, 24),
      createdAt: s.created_at,
      lastSeenAt: s.last_seen_at,
      ip: s.ip,
      userAgent: s.user_agent,
      current: s.id === req.sessionId,
    })),
  });
});

r.delete('/sessions/:id', requireAuth, validate({ params: z.object({ id: z.string().regex(/^[a-f0-9]{24}$/) }) }), async (req, res) => {
  await sql`DELETE FROM sessions WHERE user_id = ${req.user.id} AND left(id, 24) = ${req.v.params.id}`;
  await audit(req, 'auth.session_revoked');
  res.status(204).end();
});

// سجل الدخول: آخر 20 دخول للحساب (من سجل العمليات)
r.get('/logins', requireAuth, async (req, res) => {
  const rows = await sql`
    SELECT created_at, ip, user_agent, meta->>'method' AS method FROM audit_logs
    WHERE actor_id = ${req.user.id} AND action = 'auth.login' ORDER BY id DESC LIMIT 20`;
  res.json({ logins: rows.map((l) => ({ at: l.created_at, ip: l.ip, device: deviceLabel(l.user_agent), method: l.method === 'google' ? 'google' : 'password' })) });
});

// الأجهزة المعروفة (اللي ما يجي منها تنبيه "جهاز جديد")
r.get('/devices', requireAuth, async (req, res) => {
  res.json({ devices: await listDevices(req, req.user.id) });
});
r.delete('/devices/:id', requireAuth, validate({ params: z.object({ id: z.string().regex(/^[a-f0-9]{16}$/) }) }), async (req, res) => {
  const gone = await forgetDevice(req.user.id, req.v.params.id);
  if (gone) await audit(req, 'auth.device_forgotten', { meta: { label: gone.label } });
  res.status(204).end();
});

// ——— التحقق بخطوتين (TOTP) ———
function generateRecoveryCodes() {
  const codes = Array.from({ length: 10 }, () => randomRef(10));
  return {
    display: codes.map((c) => `${c.slice(0, 5)}-${c.slice(5)}`),
    hashes: codes.map((c) => hmac(`recovery:${c}`)),
  };
}

r.post('/2fa/setup', requireAuth, limits.mfa, async (req, res) => {
  const user = await one(sql`SELECT totp_enabled FROM users WHERE id = ${req.user.id}`);
  if (user.totp_enabled) throw badRequest('mfa_already_enabled');
  const secret = generateTotpSecret();
  await sql`UPDATE users SET totp_secret_enc = ${encrypt(secret)} WHERE id = ${req.user.id}`;
  const url = otpauthUrl(secret, req.user.email, 'Fazaa');
  const qr = await QRCode.toDataURL(url, { margin: 1, width: 220 });
  res.json({ secret, otpauthUrl: url, qr });
});

r.post('/2fa/enable', requireAuth, limits.mfa, validate({ body: z.object({ code: z.string().trim().regex(/^\d{6}$/) }) }), async (req, res) => {
  const user = await one(sql`SELECT totp_enabled, totp_secret_enc FROM users WHERE id = ${req.user.id}`);
  if (user.totp_enabled) throw badRequest('mfa_already_enabled');
  if (!user.totp_secret_enc) throw badRequest('mfa_setup_missing');
  const step = verifyTotp(decrypt(user.totp_secret_enc), req.v.body.code);
  if (step == null) throw new HttpError(422, 'validation_failed', { fields: { code: 'invalid_code' } });
  const codes = generateRecoveryCodes();
  await sql.begin(async (tx) => {
    await tx`
      UPDATE users SET totp_enabled = true, totp_last_step = ${step}, recovery_codes = ${tx.json(codes.hashes)}, updated_at = now()
      WHERE id = ${req.user.id}`;
    // إنهاء الجلسات الأخرى؛ الجلسة الحالية أثبتت امتلاك الرمز
    await destroyAllSessions(req.user.id, { exceptId: req.sessionId }, tx);
    await audit(req, 'auth.mfa_enabled', {}, tx);
  });
  res.json({ recoveryCodes: codes.display });
});

r.post(
  '/2fa/disable',
  requireAuth,
  limits.mfa,
  validate({ body: z.object({ password: z.string().min(1).max(200), code: z.string().trim().min(6).max(20) }) }),
  async (req, res) => {
    if (req.user.role === 'admin' && config.adminRequireMfa) throw new HttpError(403, 'admin_mfa_required');
    const user = await one(sql`SELECT * FROM users WHERE id = ${req.user.id}`);
    if (!user.totp_enabled) throw badRequest('mfa_not_enabled');
    if (!(await verifyPassword(req.v.body.password, user.password_hash))) {
      throw new HttpError(422, 'validation_failed', { fields: { password: 'wrong_password' } });
    }
    const code = req.v.body.code;
    const valid = /^\d{6}$/.test(code)
      ? verifyTotp(decrypt(user.totp_secret_enc), code, user.totp_last_step == null ? null : Number(user.totp_last_step)) != null
      : !!checkRecoveryCode(user, code);
    if (!valid) throw new HttpError(422, 'validation_failed', { fields: { code: 'invalid_code' } });
    await sql`
      UPDATE users SET totp_enabled = false, totp_secret_enc = NULL, totp_last_step = NULL, recovery_codes = NULL, updated_at = now()
      WHERE id = ${user.id}`;
    await audit(req, 'auth.mfa_disabled');
    res.json({ ok: true });
  }
);

r.post('/2fa/recovery-codes', requireAuth, limits.mfa, validate({ body: z.object({ code: z.string().trim().regex(/^\d{6}$/) }) }), async (req, res) => {
  const user = await one(sql`SELECT * FROM users WHERE id = ${req.user.id}`);
  if (!user.totp_enabled) throw badRequest('mfa_not_enabled');
  const step = verifyTotp(decrypt(user.totp_secret_enc), req.v.body.code, user.totp_last_step == null ? null : Number(user.totp_last_step));
  if (step == null) throw new HttpError(422, 'validation_failed', { fields: { code: 'invalid_code' } });
  const codes = generateRecoveryCodes();
  await sql`UPDATE users SET recovery_codes = ${sql.json(codes.hashes)}, totp_last_step = ${step} WHERE id = ${user.id}`;
  await audit(req, 'auth.recovery_codes_regenerated');
  res.json({ recoveryCodes: codes.display });
});

// ——— الدخول بحساب جوجل ———
// /google/start ← صفحة جوجل ← /google/callback ← جلسة جديدة ثم العودة للموقع.
// حسابات الإدارة والحسابات المفعّل عليها التحقق بخطوتين لا تدخل بجوجل (تدخل بالباسورد + الرمز فقط).
const OAUTH_TTL = 10 * MINUTE;
// eslint-disable-next-line no-control-regex
const safePath = (p) => (typeof p === 'string' && p.startsWith('/') && !p.startsWith('//') && !p.startsWith('/\\') && !/[\x00-\x1f\\]/.test(p) && p.length <= 300 ? p : null);

function googleFail(res, reason) {
  res.clearCookie(COOKIE.oauth, baseCookie(res.req));
  res.redirect(302, `/login?google=${encodeURIComponent(reason)}`);
}

r.get(
  '/google/start',
  limits.login,
  validate({ query: z.object({ type: z.enum(['customer', 'company', 'technician']).optional(), next: z.string().max(300).optional() }) }),
  async (req, res) => {
    if (!googleStatus().configured) return googleFail(res, 'unavailable');
    const { url, state, nonce, verifier } = buildAuthRequest();
    const payload = { state, nonce, verifier, type: req.v.query.type || 'customer', next: safePath(req.v.query.next), exp: Date.now() + OAUTH_TTL };
    // Lax (وليس Strict) حتى يُرسل الكوكي عند رجوع المتصفح من جوجل إلى موقعنا
    res.cookie(COOKIE.oauth, encrypt(JSON.stringify(payload)), { ...baseCookie(res.req), sameSite: 'lax', maxAge: OAUTH_TTL });
    res.redirect(302, url);
  }
);

r.get('/google/callback', limits.login, async (req, res) => {
  let saved = null;
  try {
    saved = JSON.parse(decrypt(req.cookies?.[COOKIE.oauth] || ''));
  } catch {
    saved = null;
  }
  const state = typeof req.query.state === 'string' ? req.query.state : '';
  const code = typeof req.query.code === 'string' ? req.query.code : '';
  if (!saved || !(saved.exp > Date.now()) || !safeEqual(saved.state, state)) return googleFail(res, 'expired');
  if (req.query.error || !code) return googleFail(res, 'cancelled');
  res.clearCookie(COOKIE.oauth, baseCookie(res.req));

  let identity;
  try {
    identity = await exchangeCode(code, saved);
  } catch (err) {
    return googleFail(res, err.message === 'google_email_unverified' ? 'email_unverified' : 'failed');
  }

  let user = await one(sql`SELECT * FROM users WHERE google_sub = ${identity.sub}`);
  if (!user) user = await one(sql`SELECT * FROM users WHERE email = ${identity.email}`);

  let created = false;
  if (user) {
    if (user.status !== 'active') return googleFail(res, user.status === 'suspended' ? 'suspended' : 'failed');
    if (user.role === 'admin') return googleFail(res, 'admin');
    if (user.google_sub && user.google_sub !== identity.sub) return googleFail(res, 'failed');
    // حساب ما تأكد بريده: ممكن واحد سجّله ببريد غيره قبل صاحبه. جوجل أثبت المالك، فكلمة المرور والجلسات القديمة تنشال
    // وحساب الفني: رابط دعوته يوصل صاحب الشركة، فأول دخول بجوجل هو أول إثبات حقيقي للبريد
    // يتم هذا قبل فرع التحقق بخطوتين: وإلا بقي الباسورد والـTOTP اللي ضبطهم غير المالك الحقيقي
    const evict = !user.email_verified_at || (user.role === 'staff' && !user.google_sub);
    if (evict) {
      await sql`
        UPDATE users SET password_hash = ${await hashPassword(randomToken(32))}, password_changed_at = now(),
          totp_enabled = false, totp_secret_enc = NULL, totp_last_step = NULL, recovery_codes = NULL
        WHERE id = ${user.id}`;
      // روابط الدعوة والتفعيل المعلّقة (مثل رابط الدعوة اللي وصل صاحب الشركة) ما تنفع بعد الآن
      await sql`DELETE FROM auth_tokens WHERE user_id = ${user.id} AND purpose IN ('reset_password', 'verify_email')`;
      await sql`DELETE FROM mfa_challenges WHERE user_id = ${user.id}`;
      await destroyAllSessions(user.id);
    }
    // جوجل يثبت الخطوة الأولى بس: أصحاب التحقق بخطوتين لازم يكتبون الرمز بعده
    if (user.totp_enabled && !evict) {
      const emailSent = await startMfaChallenge(res, user, true);
      const query = new URLSearchParams({ mfa: '1', ...(emailSent ? { sent: '1' } : {}), ...(saved.next ? { next: saved.next } : {}) });
      return res.redirect(302, `/login?${query}`);
    }
    // ربط حساب جوجل بالحساب الموجود بنفس البريد (جوجل أكّد ملكية البريد) — ويُعتبر البريد مؤكدًا
    await sql`
      UPDATE users SET google_sub = ${identity.sub}, email_verified_at = COALESCE(email_verified_at, now()), updated_at = now()
      WHERE id = ${user.id}`;
  } else {
    const f = await features();
    const type = saved.type === 'company' || saved.type === 'technician' ? 'company' : 'customer';
    const businessKind = saved.type === 'technician' ? 'individual' : type === 'company' ? 'business' : null;
    if ((type === 'customer' && !f.customerRegistration) || (type === 'company' && !f.companyRegistration)) return googleFail(res, 'registration_closed');
    // باسورد عشوائي لا يعرفه أحد — يستطيع المستخدم تعيين باسورد لاحقًا من "نسيت كلمة المرور"
    const hash = await hashPassword(randomToken(32));
    try {
      [user] = await sql`
        INSERT INTO users (name, email, password_hash, role, business_kind, email_verified_at, google_sub, password_changed_at)
        VALUES (${googleName(identity)}, ${identity.email}, ${hash}, ${type}, ${businessKind}, now(), ${identity.sub}, now())
        RETURNING *`;
    } catch (err) {
      if (err.code === '23505') return googleFail(res, 'failed');
      throw err;
    }
    created = true;
    await audit(req, 'auth.register', { actorId: user.id, targetType: 'user', targetId: user.id, meta: { role: type, method: 'google' } });
  }

  await createSession(req, res, user, { remember: true });
  await sql`UPDATE users SET last_login_at = now(), failed_logins = 0, locked_until = NULL WHERE id = ${user.id}`;
  await loginAlerts(req, res, user, 'google');
  const company = user.role === 'company' ? await one(sql`SELECT id FROM companies WHERE owner_id = ${user.id}`) : null;
  const home = user.role === 'company' ? (company ? '/company' : '/company/onboarding') : '/account';
  res.redirect(302, created && user.role === 'company' ? '/company/onboarding' : saved.next || home);
});

export default r;
