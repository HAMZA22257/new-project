import { Router } from 'express';
import QRCode from 'qrcode';
import { sql, one } from '../db/index.js';
import { config } from '../config.js';
import { HttpError, badRequest } from '../lib/errors.js';
import { validate, z, zText, zEmail, zPassword, zMobile, optional, zBool } from '../lib/validation.js';
import { hashPassword, verifyPassword, verifyDummy, needsRehash, passwordProblem } from '../lib/password.js';
import { randomToken, sha256, hmac, encrypt, decrypt, randomRef, safeEqual, randomDigits } from '../lib/crypto.js';
import { checkEmailDeliverable } from '../lib/emailDomain.js';
import { generateTotpSecret, verifyTotp, otpauthUrl } from '../lib/totp.js';
import { MINUTE, addMs } from '../lib/time.js';
import { COOKIE, baseCookie, createSession, destroySession, destroyAllSessions } from '../services/sessions.js';
import { userPayload } from '../services/users.js';
import { features } from '../services/settings.js';
import { sendMail, emails, emailConfigured } from '../integrations/email.js';
import { audit } from '../lib/audit.js';
import { limits } from '../middleware/security.js';
import { requireAuth } from '../middleware/auth.js';

const r = Router();

const MAX_FAILED = 5;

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
  const result = await sendMail({ to: user.email, ...emails.verifyCode(user.name, code, link) });
  await sql`UPDATE email_codes SET delivered = ${!!result.delivered} WHERE id = ${row.id}`;
  return !!result.delivered;
}

async function assertDeliverable(email) {
  const problem = await checkEmailDeliverable(email);
  if (problem) throw new HttpError(422, 'validation_failed', { fields: { email: problem.code }, suggestion: problem.suggestion });
}

async function completeLogin(req, res, user, remember) {
  await createSession(req, res, user, { remember });
  await sql`UPDATE users SET last_login_at = now(), failed_logins = 0, locked_until = NULL WHERE id = ${user.id}`;
  await audit(req, 'auth.login', { actorId: user.id, targetType: 'user', targetId: user.id });
  // تنبيه فوري بالبريد عند كل دخول لحساب الإدارة
  if (user.role === 'admin') {
    const alert = emails.adminLogin(user.name, {
      ip: req.ip || '—',
      device: String(req.get('user-agent') || '—').slice(0, 160),
      time: new Date().toLocaleString('en-GB', { timeZone: 'Asia/Riyadh' }) + ' (Riyadh)',
    });
    sendMail({ to: user.email, ...alert }).catch(() => {});
  }
  return { user: await userPayload(user.id) };
}

function checkPasswordStrength(password, ctx, field = 'password') {
  const problem = passwordProblem(password, ctx);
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
  validate({
    body: z.object({
      name: zText(2, 80),
      email: zEmail,
      password: zPassword,
      phone: optional(zMobile),
      accountType: z.enum(['customer', 'company']),
      acceptTerms: z.literal(true, { errorMap: () => ({ message: 'must_accept_terms' }) }),
    }),
  }),
  async (req, res) => {
    const { name, email, password, phone, accountType } = req.v.body;
    const f = await features();
    if ((accountType === 'customer' && !f.customerRegistration) || (accountType === 'company' && !f.companyRegistration)) {
      throw new HttpError(403, 'registration_closed');
    }
    // لا نسمح بحسابات لا يمكن تأكيدها: التسجيل يتطلب أن يكون إرسال البريد مفعّلًا فعليًا
    if (!emailConfigured()) throw new HttpError(503, 'email_unavailable');
    checkPasswordStrength(password, { email, name });

    const exists = await one(sql`SELECT id FROM users WHERE email = ${email}`);
    if (exists) throw new HttpError(409, 'email_taken', { fields: { email: 'email_taken' } });
    await assertDeliverable(email);

    const hash = await hashPassword(password);
    let user;
    try {
      [user] = await sql`
        INSERT INTO users (name, email, phone, password_hash, role, password_changed_at)
        VALUES (${name}, ${email}, ${phone}, ${hash}, ${accountType}, now())
        RETURNING id, name, email, role`;
    } catch (err) {
      if (err.code === '23505') throw new HttpError(409, 'email_taken', { fields: { email: 'email_taken' } });
      throw err;
    }

    const emailSent = await sendVerificationEmail(user);
    await createSession(req, res, user, { remember: true });
    await audit(req, 'auth.register', { actorId: user.id, targetType: 'user', targetId: user.id, meta: { role: accountType, emailSent } });
    res.status(201).json({ user: await userPayload(user.id), emailSent });
  }
);

// تأكيد البريد بالرمز المكون من 6 أرقام
r.post(
  '/verify-email-code',
  requireAuth,
  limits.mfa,
  validate({ body: z.object({ code: z.string().trim().regex(/^\d{6}$/) }) }),
  async (req, res) => {
    if (req.user.emailVerified) return res.json({ user: await userPayload(req.user.id) });
    const row = await one(sql`SELECT * FROM email_codes WHERE user_id = ${req.user.id} AND expires_at > now() ORDER BY id DESC LIMIT 1`);
    if (!row || row.attempts >= 5 || row.email.toLowerCase() !== req.user.email.toLowerCase()) {
      throw new HttpError(422, 'validation_failed', { fields: { code: 'code_expired' } });
    }
    const expected = hmac(`email:${req.user.id}:${req.user.email.toLowerCase()}:${req.v.body.code}`);
    if (!safeEqual(row.code_hash, expected)) {
      await sql`UPDATE email_codes SET attempts = attempts + 1 WHERE id = ${row.id}`;
      await audit(req, 'auth.email_code_failed');
      throw new HttpError(422, 'validation_failed', { fields: { code: 'invalid_code' }, attemptsLeft: Math.max(0, 4 - row.attempts) });
    }
    await sql.begin(async (tx) => {
      await tx`UPDATE users SET email_verified_at = now(), updated_at = now() WHERE id = ${req.user.id}`;
      await tx`DELETE FROM email_codes WHERE user_id = ${req.user.id}`;
      await tx`DELETE FROM auth_tokens WHERE user_id = ${req.user.id} AND purpose = 'verify_email'`;
      await audit(req, 'auth.email_verified', { targetType: 'user', targetId: req.user.id, meta: { method: 'code' } }, tx);
    });
    res.json({ user: await userPayload(req.user.id) });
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
  await sql`UPDATE users SET email = ${email}, updated_at = now() WHERE id = ${req.user.id}`;
  await audit(req, 'auth.email_changed_before_verify', { targetType: 'user', targetId: req.user.id });
  const emailSent = await sendVerificationEmail({ ...req.user, email });
  res.json({ user: await userPayload(req.user.id), emailSent });
});

r.post(
  '/login',
  limits.login,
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
      // قفل متصاعد: 15 دقيقة ثم 30 ثم 60... بحد أقصى 24 ساعة (العداد يُحدّث ذريًا لمنع التجاوز بالطلبات المتزامنة)
      const [{ failed_logins: failed }] = await sql`
        UPDATE users SET failed_logins = failed_logins + 1 WHERE id = ${user.id} RETURNING failed_logins`;
      if (failed >= MAX_FAILED) {
        const minutes = Math.min(15 * 2 ** (failed - MAX_FAILED), 24 * 60);
        await sql`UPDATE users SET locked_until = ${addMs(minutes * MINUTE)} WHERE id = ${user.id}`;
      }
      await audit(req, 'auth.login_failed', { actorId: user.id, targetType: 'user', targetId: user.id, meta: { failed } });
      throw new HttpError(401, 'invalid_credentials');
    }

    if (user.status === 'suspended') throw new HttpError(403, 'account_suspended');

    if (needsRehash(user.password_hash)) {
      await sql`UPDATE users SET password_hash = ${await hashPassword(password)} WHERE id = ${user.id}`;
    }

    if (user.totp_enabled) {
      const token = randomToken(32);
      await sql.begin(async (tx) => {
        await tx`DELETE FROM mfa_challenges WHERE user_id = ${user.id}`;
        await tx`INSERT INTO mfa_challenges (id, user_id, remember, expires_at) VALUES (${sha256(token)}, ${user.id}, ${remember}, ${addMs(5 * MINUTE)})`;
        await tx`UPDATE users SET failed_logins = 0, locked_until = NULL WHERE id = ${user.id}`;
      });
      res.cookie(COOKIE.mfa, token, { ...baseCookie(), sameSite: 'strict', maxAge: 5 * MINUTE });
      return res.json({ mfaRequired: true });
    }

    res.json(await completeLogin(req, res, user, remember));
  }
);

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
  const challenge = token ? await one(sql`SELECT * FROM mfa_challenges WHERE id = ${sha256(token)} AND expires_at > now()`) : null;
  if (!challenge || challenge.attempts >= 5) {
    if (challenge) await sql`DELETE FROM mfa_challenges WHERE id = ${challenge.id}`;
    res.clearCookie(COOKIE.mfa, { ...baseCookie(), sameSite: 'strict' });
    throw new HttpError(401, 'mfa_expired');
  }

  const user = await one(sql`SELECT * FROM users WHERE id = ${challenge.user_id}`);
  if (!user || user.status !== 'active' || !user.totp_enabled) throw new HttpError(401, 'mfa_expired');

  const { code } = req.v.body;
  let success = false;
  if (/^\d{6}$/.test(code.replace(/\s/g, ''))) {
    const step = verifyTotp(decrypt(user.totp_secret_enc), code, user.totp_last_step == null ? null : Number(user.totp_last_step));
    if (step != null) {
      // منع إعادة استخدام نفس الرمز (تحديث مشروط ذري)
      const updated = await sql`
        UPDATE users SET totp_last_step = ${step} WHERE id = ${user.id} AND (totp_last_step IS NULL OR totp_last_step < ${step}) RETURNING id`;
      success = updated.count === 1;
    }
  } else {
    const remaining = checkRecoveryCode(user, code);
    if (remaining) {
      await sql`UPDATE users SET recovery_codes = ${sql.json(remaining)} WHERE id = ${user.id}`;
      await audit(req, 'auth.recovery_code_used', { actorId: user.id, meta: { remaining: remaining.length } });
      success = true;
    }
  }

  if (!success) {
    await sql`UPDATE mfa_challenges SET attempts = attempts + 1 WHERE id = ${challenge.id}`;
    await audit(req, 'auth.mfa_failed', { actorId: user.id });
    throw new HttpError(401, 'invalid_code');
  }

  await sql`DELETE FROM mfa_challenges WHERE id = ${challenge.id}`;
  res.clearCookie(COOKIE.mfa, { ...baseCookie(), sameSite: 'strict' });
  res.json(await completeLogin(req, res, user, challenge.remember));
});

r.post('/logout', async (req, res) => {
  if (req.user) await audit(req, 'auth.logout');
  await destroySession(req, res);
  res.status(204).end();
});

r.post('/logout-all', requireAuth, async (req, res) => {
  await destroyAllSessions(req.user.id);
  res.clearCookie(COOKIE.session, baseCookie());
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

r.post('/resend-verification', requireAuth, limits.emailResend, async (req, res) => {
  if (req.user.emailVerified) throw badRequest('already_verified');
  const last = await one(sql`SELECT created_at FROM email_codes WHERE user_id = ${req.user.id} ORDER BY id DESC LIMIT 1`);
  const wait = last ? 60_000 - (Date.now() - last.created_at.getTime()) : 0;
  if (wait > 0) throw new HttpError(429, 'email_cooldown', { retryAfter: Math.ceil(wait / 1000) });
  const emailSent = await sendVerificationEmail(req.user);
  res.json({ ok: true, emailSent });
});

r.post('/forgot-password', limits.passwordReset, validate({ body: z.object({ email: zEmail }) }), async (req, res) => {
  const user = await one(sql`SELECT id, name, email FROM users WHERE email = ${req.v.body.email} AND status = 'active'`);
  if (user) {
    const token = await issueAuthToken(user.id, 'reset_password', 30 * MINUTE);
    const link = `${config.appUrl}/reset-password?token=${encodeURIComponent(token)}`;
    await sendMail({ to: user.email, ...emails.resetPassword(user.name, link) });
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
      SELECT t.id, u.id AS user_id, u.name, u.email FROM auth_tokens t JOIN users u ON u.id = t.user_id
      WHERE t.token_hash = ${sha256(req.v.body.token)} AND t.purpose = 'reset_password' AND t.used_at IS NULL AND t.expires_at > now()`);
    if (!pending) throw badRequest('invalid_token');
    checkPasswordStrength(req.v.body.password, pending);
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
    sendMail({ to: pending.email, ...emails.passwordChanged(pending.name) }).catch(() => {});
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
    checkPasswordStrength(req.v.body.newPassword, user, 'newPassword');
    const hash = await hashPassword(req.v.body.newPassword);
    await sql.begin(async (tx) => {
      await tx`UPDATE users SET password_hash = ${hash}, password_changed_at = now(), updated_at = now() WHERE id = ${user.id}`;
      await destroyAllSessions(user.id, { exceptId: req.sessionId }, tx);
      await audit(req, 'auth.password_changed', {}, tx);
    });
    sendMail({ to: user.email, ...emails.passwordChanged(user.name) }).catch(() => {});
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
  const url = otpauthUrl(secret, req.user.email, 'Sallah');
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

export default r;
