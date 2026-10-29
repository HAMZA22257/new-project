import { sql, one } from '../db/index.js';
import { HttpError } from '../lib/errors.js';

/*
  أكواد خصم العملاء (من لوحة الإدارة): تنطبق على الدفع عن طريق فزعة، والخصم تتحمله فزعة (الشركة تاخذ حقها كامل).
  الشروط: فعّال وما انتهى، ما خلص عدد استخدامه، العميل ما استخدمه قبل، الحد الأدنى، والمدينة/الخدمة لو محددة، و"أول طلب بس".
  لو الدفعة ما كملت أو انردت، الاستخدام يرجع.
*/
export const couponView = (c) => ({
  id: c.id,
  code: c.code,
  percentOff: c.percent_off,
  amountOff: c.amount_off != null ? Number(c.amount_off) / 100 : null,
  maxDiscount: c.max_discount != null ? Number(c.max_discount) / 100 : null,
  minAmount: c.min_amount != null ? Number(c.min_amount) / 100 : null,
  maxUses: c.max_uses,
  usedCount: c.used_count,
  firstOrderOnly: c.first_order_only,
  cityId: c.city_id,
  serviceId: c.service_id,
  expiresAt: c.expires_at,
  isActive: c.is_active,
  note: c.note,
  createdAt: c.created_at,
});

/** يتحقق من الكود لطلب معيّن ويرجع الخصم بالهللة (بدون ما يسجّله) */
export async function checkCoupon(code, { user, request, gross, q = sql, lock = false }) {
  const c = await one(q`SELECT * FROM customer_coupons WHERE code = ${String(code || '').trim().toUpperCase()} ${lock ? q`FOR UPDATE` : q``}`);
  if (!c || !c.is_active || (c.expires_at && new Date(c.expires_at) < new Date())) throw new HttpError(422, 'coupon_invalid');
  if (c.max_uses && c.used_count >= c.max_uses) throw new HttpError(422, 'coupon_used_up');
  if (c.city_id && c.city_id !== request.city_id) throw new HttpError(422, 'coupon_not_here');
  if (c.service_id && c.service_id !== request.service_id) throw new HttpError(422, 'coupon_not_here');
  if (c.min_amount && gross < Number(c.min_amount)) throw new HttpError(422, 'coupon_min_amount', { min: Number(c.min_amount) / 100 });
  if (await one(q`SELECT 1 FROM customer_coupon_uses WHERE coupon_id = ${c.id} AND user_id = ${user.id}`)) throw new HttpError(422, 'coupon_already_used');
  if (c.first_order_only && (await one(q`SELECT 1 FROM service_requests WHERE customer_id = ${user.id} AND status = 'completed' LIMIT 1`))) throw new HttpError(422, 'coupon_first_order');
  let discount = c.percent_off ? Math.floor((gross * c.percent_off) / 100) : Number(c.amount_off);
  if (c.max_discount) discount = Math.min(discount, Number(c.max_discount));
  return { coupon: c, discount };
}

/** الدفعة ما كملت أو انردت: الاستخدام يرجع (مرة وحدة) */
export async function returnCoupon(payment, q = sql) {
  if (!payment?.coupon_id) return;
  const [u] = await q`DELETE FROM customer_coupon_uses WHERE payment_id = ${payment.id} RETURNING coupon_id`;
  if (u) await q`UPDATE customer_coupons SET used_count = GREATEST(used_count - 1, 0) WHERE id = ${u.coupon_id}`;
}
