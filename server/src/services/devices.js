import { sql, one } from '../db/index.js';
import { randomToken, sha256 } from '../lib/crypto.js';
import { DAY } from '../lib/time.js';
import { COOKIE, baseCookie } from './sessions.js';

/*
  الأجهزة اللي دخل منها كل مستخدم — عشان تنبيه "دخول من جهاز جديد" يكون صادق:
    - كل متصفح ياخذ كوكي طويلة المدى (رقم عشوائي، وقاعدة البيانات تحفظ بصمته فقط)
    - لو انمسحت الكوكيز: نفس نوع المتصفح والنظام من نفس الشبكة خلال 180 يوم = جهاز معروف
    - تحديث المتصفح (رقم إصدار جديد) ما يعتبر جهاز جديد
    - أول دخول (أو أول دخول بعد إضافة الميزة) ينحفظ بدون تنبيه
*/

const KEEP = 20;
const ID_RE = /^[A-Za-z0-9_-]{20,80}$/;

/** "Chrome · Windows" من نص المتصفح، بدون أرقام الإصدارات */
export function deviceLabel(ua = '') {
  const s = String(ua || '');
  const browser = /Edg(e|A|iOS)?\//.test(s)
    ? 'Edge'
    : /OPR\/|Opera/.test(s)
      ? 'Opera'
      : /SamsungBrowser/.test(s)
        ? 'Samsung Internet'
        : /Firefox\/|FxiOS/.test(s)
          ? 'Firefox'
          : /Chrome\/|CriOS/.test(s)
            ? 'Chrome'
            : /Safari\//.test(s)
              ? 'Safari'
              : null;
  const os = /iPhone/.test(s)
    ? 'iPhone'
    : /iPad/.test(s)
      ? 'iPad'
      : /Android/.test(s)
        ? 'Android'
        : /Windows/.test(s)
          ? 'Windows'
          : /Mac OS X|Macintosh/.test(s)
            ? 'Mac'
            : /CrOS/.test(s)
              ? 'ChromeOS'
              : /Linux/.test(s)
                ? 'Linux'
                : null;
  if (!browser && !os) return 'جهاز غير معروف';
  return `${browser || 'متصفح'} · ${os || 'جهاز'}`;
}

/** بصمة جهاز الطلب الحالي (من الكوكي) أو null */
export function currentDevice(req) {
  const id = String(req.cookies?.[COOKIE.device] || '');
  return ID_RE.test(id) ? sha256(`device:${id}`) : null;
}

/** الأجهزة المعروفة للمستخدم (لصفحة الأمان) — المعرّف أول 16 حرف من البصمة */
export async function listDevices(req, userId) {
  const current = currentDevice(req);
  const rows = await sql`SELECT device, label, first_seen, last_seen FROM user_devices WHERE user_id = ${userId} ORDER BY last_seen DESC`;
  return rows.map((d) => ({ id: d.device.slice(0, 16), label: d.label, firstSeen: d.first_seen, lastSeen: d.last_seen, current: d.device === current }));
}

/** "انسَ الجهاز": الدخول منه مرة ثانية يرسل تنبيه جهاز جديد */
export async function forgetDevice(userId, id) {
  const rows = await sql`DELETE FROM user_devices WHERE user_id = ${userId} AND left(device, 16) = ${id} RETURNING label`;
  return rows[0] || null;
}

/**
 * يسجل الجهاز بعد دخول ناجح، ويرجع { label, isNew }.
 * isNew = true فقط لو عند المستخدم أجهزة محفوظة قبل، وهذا مو منها.
 */
export async function trackDevice(req, res, userId) {
  const label = deviceLabel(req.get('user-agent'));
  let id = String(req.cookies?.[COOKIE.device] || '');
  if (!ID_RE.test(id)) id = randomToken(24);
  res.cookie(COOKIE.device, id, { ...baseCookie(req), maxAge: 2 * 365 * DAY });
  const device = sha256(`device:${id}`);

  const known = await sql`SELECT device, label FROM user_devices WHERE user_id = ${userId}`;
  let isNew = false;
  if (known.length > 0 && !known.some((d) => d.device === device)) {
    const sameKindSameNetwork =
      known.some((d) => d.label === label) &&
      !!req.ip &&
      !!(await one(sql`
        SELECT 1 FROM audit_logs
        WHERE actor_id = ${userId} AND action = 'auth.login' AND ip = ${req.ip} AND created_at > now() - interval '180 days'
        LIMIT 1`));
    isNew = !sameKindSameNetwork;
  }
  await sql`
    INSERT INTO user_devices (user_id, device, label) VALUES (${userId}, ${device}, ${label})
    ON CONFLICT (user_id, device) DO UPDATE SET last_seen = now(), label = EXCLUDED.label`;
  await sql`
    DELETE FROM user_devices WHERE user_id = ${userId} AND device NOT IN (
      SELECT device FROM user_devices WHERE user_id = ${userId} ORDER BY last_seen DESC LIMIT ${KEEP})`;
  return { label, isNew };
}
