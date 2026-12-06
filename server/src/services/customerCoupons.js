import { sql, one } from '../db/index.js';
import { HttpError } from '../lib/errors.js';
import { z, zOptText, optional, zId } from '../lib/validation.js';
import { isPro } from './companies.js';

// نفس الحقول للإدارة وللشركات (الشركة ما تحدد مدينة ولا خدمة: الكود على كل شغلها)
export const customerCouponSchema = z
  .object({
    code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{3,30}$/),
    percentOff: optional(z.coerce.number().int().min(1).max(90)),
    amountOff: optional(z.coerce.number().min(1).max(10_000)),
    maxDiscount: optional(z.coerce.number().min(1).max(10_000)),
    minAmount: optional(z.coerce.number().min(1).max(100_000)),
    maxUses: optional(z.coerce.number().int().min(1).max(100_000)),
    firstOrderOnly: z.boolean().default(false),
    cityId: optional(zId),
    serviceId: optional(zId),
    expiresAt: optional(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)),
    note: zOptText(200),
  })
  .refine((b) => (b.percentOff == null) !== (b.amountOff == null), { message: 'one_discount', path: ['percentOff'] });

/** يحفظ كود جديد (للإدارة companyId = null) */
export async function createCustomerCoupon(b, { userId, companyId = null, q = sql }) {
  const h = (v) => (v == null ? null : Math.round(v * 100));
  try {
    await q`
      INSERT INTO customer_coupons (code, percent_off, amount_off, max_discount, min_amount, max_uses, first_order_only, city_id, service_id, expires_at, note, created_by, company_id)
      VALUES (${b.code}, ${b.percentOff ?? null}, ${h(b.amountOff)}, ${h(b.maxDiscount)}, ${h(b.minAmount)}, ${b.maxUses ?? null}, ${b.firstOrderOnly},
              ${companyId ? null : (b.cityId ?? null)}, ${companyId ? null : (b.serviceId ?? null)}, ${b.expiresAt ? `${b.expiresAt}T23:59:59+03:00` : null}, ${b.note}, ${userId}, ${companyId})`;
  } catch (err) {
    if (err.code === '23505') throw new HttpError(422, 'validation_failed', { fields: { code: 'coupon_exists' } });
    throw err;
  }
}

/** خصم كود الشركة على دفعة (من مبلغ الشركة، مو من فزعة) */
export async function companyCouponDiscount(paymentId, q = sql) {
  const row = await one(q`
    SELECT u.discount FROM customer_coupon_uses u JOIN customer_coupons c ON c.id = u.coupon_id
    WHERE u.payment_id = ${paymentId} AND c.company_id IS NOT NULL`);
  return Number(row?.discount || 0);
}

/*
  أكواد خصم العملاء: من لوحة الإدارة (الخصم تتحمله فزعة، والشركة تاخذ حقها كامل)،
  أو من الشركة لعملائها (ميزة Pro: الكود على شغلها بس، والخصم ينقص من مبلغها).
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
  companyId: c.company_id ?? null,
  companyName: c.company_name ?? undefined,
  createdAt: c.created_at,
});

/** يتحقق من الكود لطلب معيّن ويرجع الخصم بالهللة (بدون ما يسجّله) */
export async function checkCoupon(code, { user, request, gross, q = sql, lock = false }) {
  const c = await one(q`SELECT * FROM customer_coupons WHERE code = ${String(code || '').trim().toUpperCase()} ${lock ? q`FOR UPDATE` : q``}`);
  if (!c || !c.is_active || (c.expires_at && new Date(c.expires_at) < new Date())) throw new HttpError(422, 'coupon_invalid');
  if (c.max_uses && c.used_count >= c.max_uses) throw new HttpError(422, 'coupon_used_up');
  if (c.city_id && c.city_id !== request.city_id) throw new HttpError(422, 'coupon_not_here');
  if (c.service_id && c.service_id !== request.service_id) throw new HttpError(422, 'coupon_not_here');
  if (c.company_id) {
    if (c.company_id !== request.company_id) throw new HttpError(422, 'coupon_not_here');
    // من مزايا Pro: لو انتهى الاشتراك يوقف الكود
    if (!isPro(await one(q`SELECT plan, plan_expires_at FROM companies WHERE id = ${c.company_id}`))) throw new HttpError(422, 'coupon_invalid');
  }
  if (c.min_amount && gross < Number(c.min_amount)) throw new HttpError(422, 'coupon_min_amount', { min: Number(c.min_amount) / 100 });
  if (await one(q`SELECT 1 FROM customer_coupon_uses WHERE coupon_id = ${c.id} AND user_id = ${user.id}`)) throw new HttpError(422, 'coupon_already_used');
  if (c.first_order_only && (await one(q`SELECT 1 FROM service_requests WHERE customer_id = ${user.id} AND status = 'completed' ${c.company_id ? q`AND company_id = ${c.company_id}` : q``} LIMIT 1`))) throw new HttpError(422, 'coupon_first_order');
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
