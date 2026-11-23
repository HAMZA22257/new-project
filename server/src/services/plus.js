import { sql, one } from '../db/index.js';
import { HttpError } from '../lib/errors.js';
import { randomRef } from '../lib/crypto.js';
import { DAY } from '../lib/time.js';
import { log } from '../lib/logger.js';
import { config } from '../config.js';
import * as gateway from '../integrations/moyasar.js';
import { getSetting, setSetting } from './settings.js';
import { notify } from './notifications.js';

/*
  "فزعة بلس" (للعملاء): اشتراك شهري أو سنوي عن طريق ميسّر — بدون تجديد تلقائي (يدفع لما يبي يمدد).
  المزايا: نقاط مضاعفة على كل طلب يخلص، خصم إضافي لما يدفع عن طريق فزعة، والحجز الفوري يلغيه بدون ما ينحسب متأخر.
  الأسعار والمزايا تتعدل من لوحة الإدارة.
*/
const KEY = 'plus.settings';
export const PLUS_DEFAULTS = { enabled: true, monthly: 19, yearly: 190, pointsMultiplier: 2, payDiscountPercent: 5, payDiscountMaxSar: 50 };
export async function plusSettings() {
  return { ...PLUS_DEFAULTS, ...((await getSetting(KEY)) || {}) };
}
export async function savePlusSettings(input, userId) {
  const n = (v, min, max, d) => Math.max(min, Math.min(max, Number(v ?? d)));
  const value = {
    enabled: !!input.enabled,
    monthly: n(input.monthly, 1, 1000, 19),
    yearly: n(input.yearly, 1, 10000, 190),
    pointsMultiplier: Math.round(n(input.pointsMultiplier, 1, 5, 2)),
    payDiscountPercent: Math.round(n(input.payDiscountPercent, 0, 20, 5)),
    payDiscountMaxSar: Math.round(n(input.payDiscountMaxSar, 0, 1000, 50)),
  };
  await setSetting(KEY, value, userId);
  return value;
}

export const isPlus = (user) => !!user?.plus_until && new Date(user.plus_until).getTime() > Date.now();

export async function plusStatus(userId) {
  const [u] = await sql`SELECT plus_until FROM users WHERE id = ${userId}`;
  const s = await plusSettings();
  return {
    active: isPlus(u),
    until: u?.plus_until || null,
    available: s.enabled && gateway.moyasarConfigured(),
    prices: { monthly: s.monthly, yearly: s.yearly },
    perks: { pointsMultiplier: s.pointsMultiplier, payDiscountPercent: s.payDiscountPercent, payDiscountMaxSar: s.payDiscountMaxSar },
  };
}

export async function createPlusCheckout(user, period) {
  const s = await plusSettings();
  if (!s.enabled) throw new HttpError(403, 'feature_disabled', { feature: 'plus' });
  if (!gateway.moyasarConfigured()) throw new HttpError(503, 'payments_not_configured');
  const amount = Math.round((period === 'yearly' ? s.yearly : s.monthly) * 100);
  const recent = await one(sql`
    SELECT ref, checkout_url FROM plus_payments WHERE user_id = ${user.id} AND period = ${period} AND status = 'pending'
      AND amount_halalas = ${amount} AND checkout_url IS NOT NULL AND created_at > now() - interval '30 minutes' ORDER BY id DESC LIMIT 1`);
  if (recent) return { ref: recent.ref, url: recent.checkout_url };
  const [p] = await sql`
    INSERT INTO plus_payments (ref, user_id, period, amount_halalas, test_mode)
    VALUES (${`PL-${randomRef(10)}`}, ${user.id}, ${period}, ${amount}, ${!!gateway.moyasarStatus().testMode}) RETURNING *`;
  try {
    const inv = await gateway.createInvoice({
      amount,
      currency: 'SAR',
      description: `Fazaa Plus (${period})`,
      callbackUrl: `${config.apiPublicUrl}/api/payments/moyasar/callback`,
      successUrl: `${config.appUrl}/account/plus?payment=${p.ref}`,
      backUrl: `${config.appUrl}/account/plus`,
      expiresAt: new Date(Date.now() + DAY),
      metadata: { payment_ref: p.ref, kind: 'plus' },
    });
    await sql`UPDATE plus_payments SET provider_id = ${inv.id}, checkout_url = ${inv.url}, updated_at = now() WHERE id = ${p.id}`;
    return { ref: p.ref, url: inv.url };
  } catch (err) {
    await sql`UPDATE plus_payments SET status = 'failed', updated_at = now() WHERE id = ${p.id}`;
    if (err instanceof gateway.GatewayError) throw new HttpError(502, 'payment_gateway_error');
    throw err;
  }
}

/** نتأكد من ميسّر مباشرة؛ الدفعة المؤكدة تمدد الاشتراك (من نهايته الحالية لو لسه شغّال) */
export async function verifyPlusPayment(p) {
  // «failed» مو نهائي: العميل ممكن يرجع لنفس صفحة الدفع ويدفع بعد بطاقة مرفوضة، فنفعّل لو ميسّر صار يقول مدفوع
  if (!['pending', 'failed'].includes(p.status) || !p.provider_id) return { status: p.status };
  let inv;
  try {
    inv = await gateway.getInvoice(p.provider_id);
  } catch {
    return { status: p.status };
  }
  const matches = inv?.id === p.provider_id && Number(inv.amount) === Number(p.amount_halalas) && String(inv.currency || '').toUpperCase() === p.currency;
  if (inv?.status === 'paid' && matches) {
    const attempt = Array.isArray(inv.payments) ? inv.payments.find((x) => x.status === 'paid' || x.status === 'captured') : null;
    const done = await sql.begin(async (tx) => {
      const [u] = await tx`UPDATE plus_payments SET status = 'paid', provider_payment_id = ${attempt?.id ?? null}, paid_at = now(), updated_at = now() WHERE id = ${p.id} AND status IN ('pending', 'failed') RETURNING *`;
      if (!u) return false;
      const days = p.period === 'yearly' ? 365 : 30;
      await tx`
        UPDATE users SET plus_until = GREATEST(COALESCE(plus_until, now()), now()) + make_interval(days => ${days}) WHERE id = ${p.user_id}`;
      await notify(p.user_id, 'plus_active', { period: p.period }, '/account/plus', { email: true }, tx);
      return true;
    });
    return { status: done ? 'paid' : 'paid' };
  }
  if (inv?.status === 'paid' && !matches) {
    log.error('SECURITY: paid plus invoice does not match', { ref: p.ref });
    return { status: p.status, error: 'payment_mismatch' };
  }
  const next = { expired: 'expired', canceled: 'cancelled', voided: 'cancelled', failed: 'failed' }[inv?.status];
  if (next) await sql`UPDATE plus_payments SET status = ${next}, updated_at = now() WHERE id = ${p.id} AND status = 'pending'`;
  return { status: next || 'pending' };
}

export async function handlePlusGatewayNotification(invoiceIds) {
  if (!invoiceIds.length) return { status: 'ignored' };
  const rows = await sql`SELECT * FROM plus_payments WHERE provider_id IN ${sql(invoiceIds)}`;
  if (!rows.length) return { status: 'ignored' };
  let last = null;
  for (const p of rows) last = await verifyPlusPayment(p);
  return { status: last?.status || 'processed' };
}

export async function syncPlusPayments(userId) {
  const rows = await sql`
    SELECT * FROM plus_payments WHERE user_id = ${userId} AND provider_id IS NOT NULL
      AND (status = 'pending' OR (status = 'failed' AND created_at > now() - interval '1 day')) ORDER BY id DESC LIMIT 3`;
  for (const p of rows) await verifyPlusPayment(p);
}
