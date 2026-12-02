import { sql, one } from '../db/index.js';
import { config } from '../config.js';
import { randomToken, sha256 } from '../lib/crypto.js';
import { HOUR, DAY, MINUTE } from '../lib/time.js';
import { log } from '../lib/logger.js';

// الجلسات على الخادم: الكوكي يحمل رمزًا عشوائيًا (256 بت) وقاعدة البيانات تحفظ بصمته فقط.
// - انتهاء مطلق (expires_at) + انتهاء بعد الخمول (idleDays)
// - تدوير الرمز دوريًا (rotateMinutes) مع فترة سماح قصيرة للطلبات المتزامنة
// - إيقاف الحساب أو تغيير كلمة المرور يُنهي الجلسات فورًا

const prefix = config.isProd ? '__Host-' : '';
export const COOKIE = {
  session: `${prefix}fazaa_sid`,
  csrf: `${prefix}fazaa_csrf`,
  mfa: `${prefix}fazaa_mfa`,
  // حالة الدخول بجوجل (state + nonce + PKCE) مشفرة، لمدة 10 دقائق
  oauth: `${prefix}fazaa_oauth`,
  // رقم المتصفح (سنتين) — لتنبيه "دخول من جهاز جديد" فقط
  device: `${prefix}fazaa_device`,
};

const ROTATION_GRACE_MS = 2 * MINUTE;

export function baseCookie(req) {
  return { httpOnly: true, secure: config.isProd || !!req?.secure, sameSite: 'lax', path: '/' };
}

function sessionTtl(role, remember) {
  if (role === 'admin') return config.session.adminHours * HOUR;
  return remember ? config.session.rememberDays * DAY : config.session.shortHours * HOUR;
}

function setSessionCookie(req, res, token, { remember, role, expiresAt }) {
  const cookie = baseCookie(req);
  if (remember || role === 'admin') cookie.maxAge = Math.max(0, expiresAt.getTime() - Date.now());
  res.cookie(COOKIE.session, token, cookie);
}

/**
 * إنشاء جلسة جديدة (رمز جديد في كل دخول لمنع تثبيت الجلسة).
 * mfa = الدخول اكتمل بالتحقق بخطوتين الآن ← يُحسب كتأكيد هوية حديث للعمليات الحساسة (انظر requireRecentMfa).
 */
export async function createSession(req, res, user, { remember = false, mfa = false } = {}) {
  const existing = req.cookies?.[COOKIE.session];
  if (existing) await sql`DELETE FROM sessions WHERE id = ${sha256(existing)}`;

  const token = randomToken(32);
  const expiresAt = new Date(Date.now() + sessionTtl(user.role, remember));
  await sql`
    INSERT INTO sessions (id, user_id, remember, expires_at, ip, user_agent, mfa_at)
    VALUES (${sha256(token)}, ${user.id}, ${remember}, ${expiresAt}, ${req.ip ?? null}, ${String(req.get('user-agent') || '').slice(0, 300)},
            ${mfa ? new Date() : null})`;
  setSessionCookie(req, res, token, { remember, role: user.role, expiresAt });
}

export async function destroySession(req, res) {
  const token = req.cookies?.[COOKIE.session];
  // الرمز القديم (خلال دقيقتين بعد التدوير) يقفل نفس الجلسة: وإلا الخروج يترك الجلسة الجديدة شغّالة
  if (token) await sql`DELETE FROM sessions WHERE id = ${sha256(token)} OR prev_id = ${sha256(token)}`;
  res.clearCookie(COOKIE.session, baseCookie(req));
}

export async function destroyAllSessions(userId, { exceptId = null } = {}, q = sql) {
  if (exceptId) await q`DELETE FROM sessions WHERE user_id = ${userId} AND id <> ${exceptId}`;
  else await q`DELETE FROM sessions WHERE user_id = ${userId}`;
  // جهاز مسروق أو مشترك: ما يظل يستقبل إشعارات الحساب بعد "اطلع من كل الأجهزة" أو تغيير كلمة المرور.
  // الجهاز الحالي يرجع يشترك لحاله أول ما يفتح الموقع (refreshPush في الواجهة)
  await q`DELETE FROM push_subscriptions WHERE user_id = ${userId}`;
}

/** يقرأ الجلسة من الكوكي ويضع بيانات المستخدم في req.user */
export async function loadSession(req, res, next) {
  const token = req.cookies?.[COOKIE.session];
  if (!token || token.length > 100) return next();

  const hash = sha256(token);
  const row = await one(sql`
    SELECT s.id AS sid, s.prev_id, s.remember, s.rotated_at, s.last_seen_at, s.expires_at, s.mfa_at,
           u.id, u.name, u.email, u.phone, u.role, u.status, u.email_verified_at, u.totp_enabled, u.locale, u.admin_scopes
    FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.id = ${hash} OR (s.prev_id = ${hash} AND s.rotated_at > now() - make_interval(secs => ${ROTATION_GRACE_MS / 1000}))`);

  const now = Date.now();
  const expired =
    !row ||
    row.expires_at.getTime() <= now ||
    row.last_seen_at.getTime() + config.session.idleDays * DAY <= now ||
    row.status !== 'active';

  if (expired) {
    if (row) await sql`DELETE FROM sessions WHERE id = ${row.sid}`;
    res.clearCookie(COOKIE.session, baseCookie(req));
    return next();
  }

  let sessionId = row.sid;
  const usingCurrentToken = row.sid === hash;

  // تدوير الرمز: رمز جديد في الكوكي، والقديم يبقى صالحًا لدقيقتين فقط (للطلبات المتزامنة)
  if (usingCurrentToken && now - row.rotated_at.getTime() > config.session.rotateMinutes * MINUTE) {
    const fresh = randomToken(32);
    const freshHash = sha256(fresh);
    try {
      const updated = await sql`
        UPDATE sessions SET id = ${freshHash}, prev_id = ${hash}, rotated_at = now(), last_seen_at = now()
        WHERE id = ${hash} RETURNING id`;
      if (updated.count) {
        sessionId = freshHash;
        setSessionCookie(req, res, fresh, { remember: row.remember, role: row.role, expiresAt: row.expires_at });
      }
    } catch (err) {
      log.warn('session rotation skipped', { message: err.message });
    }
  } else if (now - row.last_seen_at.getTime() > 5 * MINUTE) {
    await sql`UPDATE sessions SET last_seen_at = now() WHERE id = ${row.sid}`;
  }

  req.sessionId = sessionId;
  req.sessionMfaAt = row.mfa_at;
  req.user = {
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    role: row.role,
    emailVerified: !!row.email_verified_at,
    totpEnabled: row.totp_enabled,
    locale: row.locale,
    // مساعد إدارة: أقسامه بس (فاضي = صاحب الموقع)
    adminScopes: row.role === 'admin' ? row.admin_scopes || null : null,
  };
  next();
}

/** تنظيف دوري للبيانات المنتهية */
export async function cleanupExpired() {
  await sql`DELETE FROM sessions WHERE expires_at <= now() OR last_seen_at <= now() - make_interval(days => ${config.session.idleDays})`;
  await sql`DELETE FROM mfa_challenges WHERE expires_at <= now()`;
  await sql`DELETE FROM auth_tokens WHERE expires_at <= now() OR used_at IS NOT NULL`;
  await sql`DELETE FROM email_codes WHERE expires_at <= now() - interval '1 day'`;
  await sql`DELETE FROM phone_otps WHERE expires_at <= now()`;
  await sql`DELETE FROM rate_limits WHERE reset_at <= now()`;
  // حذف بصمات الزوار الأقدم من 400 يوم
  await sql`DELETE FROM company_events WHERE day < (now() - interval '400 days')::date`;
}
