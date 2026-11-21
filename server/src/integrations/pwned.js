import crypto from 'node:crypto';
import { config } from '../config.js';
import { log } from '../lib/logger.js';

/**
 * هل كلمة المرور هذي ظهرت في اختراقات سابقة؟ (Have I Been Pwned — Pwned Passwords)
 * نرسل أول 5 خانات من بصمة SHA-1 فقط، والمقارنة تتم عندنا، فما تطلع الكلمة ولا بصمتها الكاملة.
 * إذا تعذر الوصول للخدمة نقبل الكلمة (ما نمنع التسجيل بسبب عطل عند طرف ثالث).
 */
export async function isLeakedPassword(password) {
  if (!config.pwned.enabled) return false;
  const hash = crypto.createHash('sha1').update(String(password), 'utf8').digest('hex').toUpperCase();
  const prefix = hash.slice(0, 5);
  const suffix = hash.slice(5);
  try {
    const res = await fetch(`${config.pwned.apiBase}/range/${prefix}`, {
      headers: { 'Add-Padding': 'true', 'User-Agent': 'fazaa-password-check' },
      signal: AbortSignal.timeout(2500),
    });
    if (!res.ok) return false;
    for (const line of (await res.text()).split('\n')) {
      const [s, count] = line.trim().split(':');
      // الأسطر المحشوة (Add-Padding) عدّادها 0 وما تُحسب
      if (s === suffix && Number(count) > 0) return true;
    }
    return false;
  } catch (err) {
    log.warn('leaked-password check unavailable', { error: String(err.message || err).slice(0, 120) });
    return false;
  }
}
