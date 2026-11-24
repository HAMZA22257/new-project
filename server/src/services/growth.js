import { sql, one } from '../db/index.js';
import { config } from '../config.js';
import { HttpError } from '../lib/errors.js';
import { randomRef, sha256 } from '../lib/crypto.js';
import { DAY } from '../lib/time.js';
import { notify } from './notifications.js';
import { getSetting, setSetting } from './settings.js';

/*
  نمو الشركات (كله تلقائي بدون تدخل الإدارة):
    - تجربة Pro مجانية لكل شركة جديدة أول ما تتوثّق (مرة وحدة)، وبعدها ترجع للمجانية لوحدها (مهمة الاشتراكات)
    - برنامج الدعوة: الشركة الجديدة اللي سجلت بكود شركة ثانية — الاثنين ياخذون شهر Pro بعد ما تتوثّق
    - أكواد الخصم على الاشتراك (تعملها الإدارة)
*/

const GROWTH_KEY = 'billing.growth';
// في الاختبارات الآلية التجربة مقفلة افتراضيًا (اختبارات الباقة المجانية) — اختبار النمو يفعّلها بنفسه
const GROWTH_DEFAULTS = { trialDays: config.isTest ? 0 : 14, referralDays: 30, referralMaxPerYear: 12 };

export async function growthSettings() {
  return { ...GROWTH_DEFAULTS, ...((await getSetting(GROWTH_KEY)) || {}) };
}
export async function saveGrowthSettings(input, userId) {
  const clamp = (v, max) => Math.max(0, Math.min(max, Math.round(Number(v) || 0)));
  const value = { trialDays: clamp(input.trialDays, 90), referralDays: clamp(input.referralDays, 90), referralMaxPerYear: clamp(input.referralMaxPerYear, 50) };
  await setSetting(GROWTH_KEY, value, userId);
  return value;
}

/** كود دعوة الشركة (8 حروف) — يتولد أول مرة يُطلب */
export async function referralCodeOf(companyId) {
  const c = await one(sql`SELECT referral_code FROM companies WHERE id = ${companyId}`);
  if (c?.referral_code) return c.referral_code;
  for (let i = 0; i < 5; i++) {
    const code = randomRef(8);
    const rows = await sql`UPDATE companies SET referral_code = ${code} WHERE id = ${companyId} AND referral_code IS NULL RETURNING referral_code`;
    if (rows.count) return code;
    const again = await one(sql`SELECT referral_code FROM companies WHERE id = ${companyId}`);
    if (again?.referral_code) return again.referral_code;
  }
  throw new HttpError(500, 'server_error');
}

/** أول باقة Pro مفعّلة (للتجربة والمكافآت — بدون أي مبلغ) */
async function proPlan(q) {
  return one(q`SELECT * FROM plans WHERE tier = 'pro' AND is_active ORDER BY (billing_period = 'monthly') DESC, sort_order, id LIMIT 1`);
}

/** يمنح الشركة أيام Pro مجانية (يمدد الاشتراك الحالي أو يفتح واحد جديد) ويسجلها كعملية بصفر ريال */
export async function grantProDays(companyId, days, reason, q = sql) {
  const plan = await proPlan(q);
  if (!plan || days <= 0) return null;
  const company = await one(q`SELECT * FROM companies WHERE id = ${companyId} FOR UPDATE`);
  const active = await one(q`SELECT * FROM subscriptions WHERE company_id = ${companyId} AND status = 'active' FOR UPDATE`);
  const now = Date.now();
  const start = new Date(Math.max(now, active ? active.current_period_end.getTime() : 0));
  const end = new Date(start.getTime() + days * DAY);
  let subscriptionId;
  if (active) {
    await q`UPDATE subscriptions SET current_period_end = ${end}, cancel_at_period_end = false, cancelled_at = NULL, reminded_at = NULL, updated_at = now() WHERE id = ${active.id}`;
    subscriptionId = active.id;
  } else {
    const [sub] = await q`
      INSERT INTO subscriptions (company_id, plan_id, status, current_period_start, current_period_end)
      VALUES (${companyId}, ${plan.id}, 'active', ${new Date(now)}, ${end}) RETURNING id`;
    subscriptionId = sub.id;
  }
  await q`
    INSERT INTO payments (ref, company_id, user_id, plan_id, subscription_id, amount_halalas, currency, status, provider, note, period_start, period_end, paid_at)
    VALUES (${`PAY-${randomRef(10)}`}, ${companyId}, ${company.owner_id}, ${plan.id}, ${subscriptionId}, 0, 'SAR', 'paid', 'manual', ${reason}, ${start}, ${end}, now())`;
  await q`UPDATE companies SET plan = 'pro', plan_expires_at = ${end}, updated_at = now() WHERE id = ${companyId}`;
  return { until: end, owner: company.owner_id };
}

/** بعد أول توثيق للشركة: التجربة المجانية + مكافأة الدعوة (داخل نفس المعاملة) */
export async function onCompanyVerified(companyId, q) {
  const s = await growthSettings();
  const c = await one(q`SELECT id, owner_id, name, cr_number, trial_used_at, referred_by, referral_rewarded_at FROM companies WHERE id = ${companyId}`);
  if (!c) return;
  // أول مرة يتوثق هذا السجل؟ (لو انحذف حساب قبل بنفس السجل، ما فيه تجربة ولا مكافأة دعوة ثانية)
  const firstCr = !c.cr_number || (await q`INSERT INTO trial_crs (cr_hash) VALUES (${sha256(c.cr_number)}) ON CONFLICT DO NOTHING RETURNING cr_hash`).length > 0;
  if (!firstCr) return;
  if (!c.trial_used_at && s.trialDays > 0) {
    await q`UPDATE companies SET trial_used_at = now() WHERE id = ${c.id}`;
    const g = await grantProDays(c.id, s.trialDays, 'trial', q);
    if (g) await notify(c.owner_id, 'trial_started', { days: s.trialDays, until: g.until.toISOString().slice(0, 10) }, '/company/billing', { email: true }, q);
  }
  if (c.referred_by && !c.referral_rewarded_at && s.referralDays > 0) {
    const ref = await one(q`SELECT id, owner_id, name, status FROM companies WHERE id = ${c.referred_by}`);
    if (!ref || ref.status !== 'verified') return;
    const [{ n }] = await q`
      SELECT COUNT(*)::int AS n FROM companies WHERE referred_by = ${ref.id} AND referral_rewarded_at > now() - interval '1 year'`;
    await q`UPDATE companies SET referral_rewarded_at = now() WHERE id = ${c.id}`;
    const mine = await grantProDays(c.id, s.referralDays, 'referral', q);
    if (mine) await notify(c.owner_id, 'referral_reward', { days: s.referralDays, company: ref.name, side: 'new' }, '/company/billing', { email: true }, q);
    // سقف سنوي لمكافآت الشركة اللي تدعو (يمنع إساءة الاستخدام)
    if (n < s.referralMaxPerYear) {
      const theirs = await grantProDays(ref.id, s.referralDays, 'referral', q);
      if (theirs) await notify(ref.owner_id, 'referral_reward', { days: s.referralDays, company: c.name, side: 'referrer' }, '/company/billing', { email: true }, q);
    }
  }
}

/** ربط الشركة الجديدة بكود الدعوة (وقت إنشائها) */
export async function attachReferral(companyId, code, q = sql) {
  if (!code) return;
  const ref = await one(q`SELECT id FROM companies WHERE referral_code = ${String(code).trim().toUpperCase()} AND id <> ${companyId}`);
  if (ref) await q`UPDATE companies SET referred_by = ${ref.id} WHERE id = ${companyId} AND referred_by IS NULL`;
}

// ——— أكواد الخصم ———
export function couponView(c) {
  return {
    id: c.id,
    code: c.code,
    percentOff: c.percent_off,
    amountOff: c.amount_off == null ? null : c.amount_off / 100,
    planCodes: c.plan_codes || [],
    maxUses: c.max_uses,
    usedCount: c.used_count,
    expiresAt: c.expires_at,
    isActive: c.is_active,
    note: c.note,
    createdAt: c.created_at,
  };
}

/** يفحص الكود ويرجع { coupon, discount, final } بالهللة — يرمي خطأ مفهوم لو ما ينفع */
export async function applyCoupon(code, plan, companyId, q = sql, { reserve = false } = {}) {
  // وقت الحجز نقفل صف الكود: تفعيل دفعة ثانية (يحدّث used_count) ما يكتمل في نص فحوصاتنا، وإلا يمر طلبين على كود بحد واحد (سباق نادر شفناه في الاختبار)
  const c = await one(q`SELECT * FROM coupons WHERE code = ${String(code).trim().toUpperCase()} ${reserve ? q`FOR UPDATE` : q``}`);
  const fail = (reason) => new HttpError(422, 'validation_failed', { fields: { couponCode: reason } });
  if (!c || !c.is_active) throw fail('coupon_invalid');
  if (c.expires_at && c.expires_at.getTime() < Date.now()) throw fail('coupon_expired');
  if (c.max_uses != null && c.used_count >= c.max_uses) throw fail('coupon_used_up');
  if (c.plan_codes?.length && !c.plan_codes.includes(plan.code)) throw fail('coupon_not_for_plan');
  if (await one(q`SELECT 1 FROM coupon_redemptions WHERE coupon_id = ${c.id} AND company_id = ${companyId}`)) throw fail('coupon_already_used');
  if (reserve) {
    // الاستخدام يتسجّل وقت التفعيل، فالدفعات المعلّقة اللي تحمل الكود تُحسب كأنها محجوزة (يُستدعى تحت قفل على الكود)
    if (await one(q`SELECT 1 FROM payments WHERE coupon_id = ${c.id} AND company_id = ${companyId} AND status = 'pending' AND (provider = 'bank_transfer' OR created_at > now() - interval '7 days')`)) throw fail('coupon_already_used');
    if (c.max_uses != null) {
      const { n } = await one(q`SELECT count(DISTINCT company_id)::int AS n FROM payments WHERE coupon_id = ${c.id} AND status = 'pending' AND (provider = 'bank_transfer' OR created_at > now() - interval '7 days')`);
      if (c.used_count + n >= c.max_uses) throw fail('coupon_used_up');
    }
  }
  const price = plan.price_halalas;
  const discount = Math.min(price, c.percent_off ? Math.round((price * c.percent_off) / 100) : c.amount_off);
  return { coupon: c, discount, final: price - discount };
}

/** تسجيل استخدام الكود (مرة وحدة لكل شركة) — وقت تفعيل الاشتراك */
export async function redeemCoupon(couponId, companyId, paymentId, q) {
  const rows = await q`
    INSERT INTO coupon_redemptions (coupon_id, company_id, payment_id) VALUES (${couponId}, ${companyId}, ${paymentId})
    ON CONFLICT DO NOTHING RETURNING coupon_id`;
  if (rows.count) await q`UPDATE coupons SET used_count = used_count + 1 WHERE id = ${couponId}`;
}
