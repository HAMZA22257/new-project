import { config } from '../config.js';
import { HttpError } from '../lib/errors.js';
import { log } from '../lib/logger.js';

/**
 * Cloudflare Turnstile (مجاني): يفرّق الزائر الحقيقي من البرنامج الآلي بدون أحاجي مزعجة.
 * يشتغل لما يتحط TURNSTILE_SITE_KEY و TURNSTILE_SECRET_KEY، وبدونهم تبقى الحماية مطفية.
 * إذا تعذر الوصول لكلاودفلير نمرر الطلب (ما نقفل الموقع على الناس بسبب عطل عند طرف ثالث)؛ حدود المحاولات تبقى شغالة.
 */
export function turnstileStatus() {
  const { siteKey, secretKey } = config.turnstile;
  return { configured: !!(siteKey && secretKey), siteKey: siteKey && secretKey ? siteKey : '' };
}

export async function verifyTurnstile(token, ip) {
  const body = new URLSearchParams({ secret: config.turnstile.secretKey, response: token });
  if (ip) body.set('remoteip', ip);
  let res;
  try {
    res = await fetch(`${config.turnstile.apiBase}/turnstile/v0/siteverify`, { method: 'POST', body, signal: AbortSignal.timeout(4000) });
  } catch (err) {
    log.warn('turnstile unreachable, letting the request through', { error: String(err.message || err).slice(0, 120) });
    return { ok: true, skipped: true };
  }
  if (res.status >= 500) {
    log.warn('turnstile error, letting the request through', { status: res.status });
    return { ok: true, skipped: true };
  }
  const data = await res.json().catch(() => ({}));
  return { ok: data.success === true };
}

/** يُوضع قبل التحقق من الحقول: يقرأ turnstileToken من جسم الطلب ويرفض البرامج الآلية */
export async function requireHuman(req, _res, next) {
  try {
    if (!turnstileStatus().configured) return next();
    const token = typeof req.body?.turnstileToken === 'string' ? req.body.turnstileToken.slice(0, 2100) : '';
    if (!token) throw new HttpError(403, 'captcha_required');
    const result = await verifyTurnstile(token, req.ip);
    if (!result.ok) throw new HttpError(403, 'captcha_failed');
    next();
  } catch (err) {
    next(err);
  }
}
