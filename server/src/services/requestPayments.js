import { sql, one } from '../db/index.js';
import { HttpError, forbidden } from '../lib/errors.js';
import { randomRef } from '../lib/crypto.js';
import { DAY } from '../lib/time.js';
import { log } from '../lib/logger.js';
import { config } from '../config.js';
import * as gateway from '../integrations/moyasar.js';
import { notify, notifyAdmins } from './notifications.js';
import { pointsBalance, redeemable, returnRedeemedPoints } from './loyalty.js';
import { getSetting, setSetting } from './settings.js';
import { isPro } from './companies.js';
import { isPlus, plusSettings } from './plus.js';
import { walletBalance } from './gifts.js';
import { checkCoupon, companyCouponDiscount } from './customerCoupons.js';

/*
  "ادفع عن طريق فزعة" لطلبات الخدمات (الدفع المضمون):
    1) بعد ما تقبل الشركة الطلب، العميل يدفع مبلغ عرض السعر (أو الباقة) — المبلغ ينحجز عند فزعة
    2) بعد ما يخلص الشغل: العميل يأكد ويحوّل للشركة، أو يتحول تلقائيًا بعد 3 أيام (لو ما فيه طلب ضمان مفتوح)
    3) انلغى أو انرفض الطلب وهو مدفوع: المبلغ يرجع للعميل كامل تلقائيًا (ونقاطه ترجع)
  الشركة تستلم قيمة الطلب ناقص عمولة فزعة (5% للعادي، 3% لـ Pro) ورسوم بوابة الدفع، على حساب الآيبان الموثّق.
  كل شي تلقائي — الإدارة بس تسوي التحويل البنكي وتكتب مرجعه.
*/
export const RELEASE_DAYS = 3;

// ——— عمولة فزعة على الخدمات (بس على المدفوع عن طريق فزعة): 7% للكل (نص السوق)، وتتعدل من لوحة الإدارة ———
const COMMISSION_KEY = 'services.commission';
export const COMMISSION_DEFAULTS = { regularPercent: 7, proPercent: 7 };
export async function serviceCommission() {
  return { ...COMMISSION_DEFAULTS, ...((await getSetting(COMMISSION_KEY)) || {}) };
}
export async function saveServiceCommission(input, userId) {
  const pct = (v) => Math.max(0, Math.min(20, Math.round(Number(v) * 10) / 10 || 0));
  const value = { regularPercent: pct(input.regularPercent), proPercent: pct(input.proPercent) };
  await setSetting(COMMISSION_KEY, value, userId);
  return value;
}
/** نسبة العمولة لشركة (حسب باقتها الحين) */
export async function commissionPercentFor(company) {
  const s = await serviceCommission();
  return isPro(company) ? s.proPercent : s.regularPercent;
}
const OPEN_STATUSES = ['accepted', 'in_progress'];
// دفعة ما اندفعت عندنا، وفاتورتها ممكن تندفع عند ميسّر للحين
const UNPAID = ['pending', 'failed', 'cancelled', 'expired'];
// اللي نسأل ميسّر عنها: المعلقة، واللي فشلت بطاقتها (العميل يعيد المحاولة في نفس الصفحة)،
// واللي لغيناها لما فتح العميل دفعة جديدة. الفاتورة تعيش يومين عند ميسّر
const PAYABLE = sql`(status = 'pending' OR ((status = 'failed' OR (status = 'cancelled' AND failure_reason = 'superseded')) AND created_at > now() - interval '2 days'))`;
// شركة ما تقدر تشتغل: موقوفة، أو انرفض سجلها (نزاع سجل تجاري)، أو انحذف حسابها
const BLOCKED_COMPANY = ['suspended', 'rejected', 'deleted'];
const toHalalas = (sar) => Math.round(Number(sar || 0) * 100);
export const payableHalalas = (row) => (row.deposit_halalas ? Number(row.deposit_halalas) : toHalalas(row.quote_amount ?? row.package_amount ?? 0));
export const paymentsEnabled = () => gateway.moyasarConfigured();
/** عرض بمدة (validDays) انتهت والعميل ما وافق عليه قبلها: السعر سقط، والشركة ترسل عرض جديد */
export function quoteExpired(row, now = Date.now()) {
  const days = row.quote_items?.validDays;
  if (!days || !row.quoted_at || row.quote_amount == null) return false;
  if (row.quote_signed_at && Number(row.quote_signed_amount) === Number(row.quote_amount)) return false;
  return now > new Date(row.quoted_at).getTime() + days * DAY;
}

// ——— "عندي مشكلة" قبل التحويل ———
export const ISSUE_REASONS = ['not_done', 'poor_quality', 'no_show', 'overcharged', 'other'];
export const ISSUE_REFUND_DAYS = 7;
export const ISSUE_CONFIRM_DAYS = 3;
const ACTIVE_ISSUE = ['open', 'company_fixed', 'escalated'];
export const issueView = (i, side) =>
  i && {
    status: i.status,
    reason: i.reason,
    details: i.details,
    createdAt: i.created_at,
    refundBy: i.status === 'open' ? new Date(new Date(i.created_at).getTime() + ISSUE_REFUND_DAYS * DAY) : null,
    releaseBy: i.status === 'company_fixed' && i.company_fixed_at ? new Date(new Date(i.company_fixed_at).getTime() + ISSUE_CONFIRM_DAYS * DAY) : null,
    canEscalate: side === 'customer' && i.status === 'company_fixed',
    canMarkFixed: side === 'company' && i.status === 'open',
    canRefund: side === 'company' && ACTIVE_ISSUE.includes(i.status),
  };

/** قسم الدفع في صفحة الطلب */
export function paymentView(row, side, issue = null, commissionPercent = null) {
  const paid = row.paid_halalas != null ? row.paid_halalas / 100 : null;
  if (side === 'company') return row.pay_status === 'none' ? null : { status: row.pay_status, paid, gross: paid != null ? paid - (row.tip_halalas || 0) / 100 + ((row.pay_discount_halalas || 0) - (row.pay_own_discount_halalas || 0)) / 100 : null, ownDiscount: (row.pay_own_discount_halalas || 0) / 100, tip: (row.tip_halalas || 0) / 100, commissionPercent, issue: issueView(issue, side) };
  if (side !== 'customer') return row.pay_status === 'none' ? null : { status: row.pay_status, paid };
  const amount = payableHalalas(row);
  const canPay = paymentsEnabled() && row.pay_status === 'none' && OPEN_STATUSES.includes(row.status) && amount >= 100 && !quoteExpired(row);
  if (row.pay_status === 'none' && !canPay) return null;
  return {
    status: row.pay_status,
    amount: amount / 100,
    paid,
    discount: (row.pay_discount_halalas || 0) / 100,
    tip: (row.tip_halalas || 0) / 100,
    canPay,
    canRelease: row.pay_status === 'held' && row.status === 'completed' && issue?.status !== 'escalated',
    canIssue: row.pay_status === 'held' && !issue,
    // عربون الحجز الفوري: يدفعه خلال ساعة وإلا الحجز ينلغي
    deposit: !!row.deposit_halalas,
    depositDueAt: row.deposit_halalas && row.pay_status === 'none' ? row.deposit_due_at : null,
    issue: issueView(issue, side),
    releaseAt: row.pay_status === 'held' && row.status === 'completed' && row.completed_at ? new Date(new Date(row.completed_at).getTime() + RELEASE_DAYS * DAY) : null,
  };
}

/** العميل يبدأ الدفع: فاتورة ميسّر (مع خصم النقاط لو اختار) */
// preview: نفس الحساب بالضبط بدون ما ننشئ فاتورة — عشان المبلغ اللي يشوفه العميل هو اللي ينطلب منه
export async function createRequestCheckout(user, requestId, { usePoints = false, useWallet = false, tipHalalas = 0, couponCode = null, preview = false } = {}) {
  if (!paymentsEnabled()) throw new HttpError(503, 'payments_not_configured');
  const testMode = !!gateway.moyasarStatus().testMode;
  // المعاينة تحسب داخل المعاملة ثم تتراجع عنها: ما تلغي فاتورة ولا ترجّع نقاط فعلًا
  const rollback = {};
  // تنقرأ قبل المعاملة: قراءتها تحت قفل الطلب تحتاج اتصال ثاني، وطلبات متزامنة تجمّد القاعدة
  const plus = await plusSettings();
  const prep = await sql.begin(async (tx) => {
    const [r] = await tx`SELECT * FROM service_requests WHERE id = ${requestId} FOR UPDATE`;
    if (!r || r.customer_id !== user.id) throw forbidden();
    if (r.pay_status !== 'none' || !OPEN_STATUSES.includes(r.status)) throw new HttpError(409, 'invalid_transition');
    if (quoteExpired(r)) throw new HttpError(409, 'quote_expired');
    // ما نحجز فلوس العميل لشركة موقوفة (ما تقدر تشتغل على الطلب)
    if (BLOCKED_COMPANY.includes((await one(tx`SELECT status FROM companies WHERE id = ${r.company_id}`))?.status)) throw new HttpError(409, 'company_suspended');
    const gross = payableHalalas(r);
    if (gross < 100) throw new HttpError(409, 'nothing_to_pay');
    // إكرامية للفني (اختيارية، لين 500 ريال وما تزيد على سعر الطلب)
    // الإكرامية بدون عمولة، فحدها 50 ريال (نفس خيارات الواجهة) — وإلا الشركة تسعّر بريال والباقي "إكرامية" وتهرب من العمولة
    const tip = Math.max(0, Math.min(Math.round(tipHalalas) || 0, 5000, gross));
    // فاتورة معلقة حديثة بنفس الاختيارات: نرجّعها بدل ما ننشئ ثانية (ولو غيّر النقاط أو الرصيد أو الكود، فاتورة جديدة تطبّقها)
    const wanted = couponCode ? await one(tx`SELECT id FROM customer_coupons WHERE code = ${String(couponCode).trim().toUpperCase()}`) : null;
    const recent = await one(tx`
      SELECT ref, checkout_url FROM request_payments
      WHERE request_id = ${r.id} AND kind = 'charge' AND status = 'pending' AND gross_halalas = ${gross} AND tip_halalas = ${tip}
        AND (points_used > 0) = ${!!usePoints} AND (wallet_used_halalas > 0) = ${!!useWallet} AND coupon_id IS NOT DISTINCT FROM ${wanted?.id ?? null}
        AND checkout_url IS NOT NULL AND created_at > now() - interval '30 minutes'
      ORDER BY id DESC LIMIT 1`);
    if (recent && !preview) return { reused: recent };
    // فاتورة سابقة لنفس الطلب ما اندفعت وحاجزة نقاط أو رصيد أو كود: نلغيها ونرجّعها، عشان الدفعة الجديدة تحسبها
    // (وإلا «الكود مستخدم» لين تنتهي الفاتورة القديمة بعد يومين). لو اندفعت القديمة بعدين ترجع للعميل.
    // اللي لسه تنشأ فاتورتها (بدون رابط) أو تتفعّل الحين (مقفولة) ما نلمسها
    const stale = await tx`
      SELECT * FROM request_payments
      WHERE request_id = ${r.id} AND kind = 'charge' AND status = 'pending' AND checkout_url IS NOT NULL
        AND (points_used > 0 OR wallet_used_halalas > 0 OR coupon_id IS NOT NULL)
      FOR UPDATE SKIP LOCKED`;
    for (const old of stale) {
      await tx`UPDATE request_payments SET status = 'cancelled', failure_reason = 'superseded', updated_at = now() WHERE id = ${old.id}`;
      await returnRedeemedPoints(old, tx);
    }
    let points = 0;
    // قفل لكل عميل: ما تنصرف نفس النقاط على دفعتين بنفس اللحظة
    if (usePoints) await tx`SELECT pg_advisory_xact_lock(73215400, ${user.id})`;
    const checked = couponCode ? await checkCoupon(couponCode, { user, request: r, gross, q: tx, lock: true }) : null;
    // كود الشركة نفسها ينحسب أول، وخصومات فزعة (بلس والنقاط) على السعر بعده: العمولة تنحسب على هالسعر،
    // ولو انحسبت الخصومات على السعر الأصلي فزعة تحوّل للشركة أكثر من اللي دفعه العميل
    const ownCoupon = !!checked?.coupon.company_id;
    const own = ownCoupon ? Math.max(0, Math.min(checked.discount, gross - 100)) : 0;
    const price = gross - own;
    let discount = own;
    let plusOff = 0;
    let pointsOff = 0;
    // فزعة بلس: خصم إضافي (تتحمله فزعة)
    const [cu] = await tx`SELECT plus_until FROM users WHERE id = ${user.id}`;
    if (isPlus(cu)) {
      discount += plusOff = Math.min(Math.floor((price * plus.payDiscountPercent) / 100), plus.payDiscountMaxSar * 100, Math.max(0, price - 100));
    }
    if (usePoints) {
      const red = redeemable(await pointsBalance(user.id, tx), price);
      points = red.points;
      discount += pointsOff = red.discountHalalas;
    }
    // كود خصم من الإدارة (تتحمله فزعة): على الباقي بعد بلس والنقاط
    let coupon = null;
    if (checked) {
      coupon = { id: checked.coupon.id, discount: ownCoupon ? own : Math.max(0, Math.min(checked.discount, gross - discount - 100)) };
      if (!ownCoupon) discount += coupon.discount;
    }
    // رصيد فزعة (بطاقات الهدايا): ينخصم من الباقي، ويبقى ريال واحد على الأقل يندفع بالبطاقة
    let wallet = 0;
    if (useWallet) {
      await tx`SELECT pg_advisory_xact_lock(73215401, ${user.id})`;
      wallet = Math.max(0, Math.min(await walletBalance(user.id, tx), gross - discount - 100));
      discount += wallet;
    }
    if (preview) {
      const sar = (h) => h / 100;
      rollback.preview = { total: sar(gross - discount + tip), amount: sar(gross), points, pointsOff: sar(pointsOff), plusOff: sar(plusOff), couponOff: sar(coupon?.discount ?? 0), wallet: sar(wallet), tip: sar(tip) };
      throw rollback;
    }
    const [p] = await tx`
      INSERT INTO request_payments (ref, request_id, user_id, kind, amount_halalas, gross_halalas, points_used, wallet_used_halalas, tip_halalas, coupon_id, status, test_mode)
      VALUES (${`RP-${randomRef(10)}`}, ${r.id}, ${user.id}, 'charge', ${gross - discount + tip}, ${gross}, ${points}, ${wallet}, ${tip}, ${coupon?.id ?? null}, 'pending', ${testMode})
      RETURNING *`;
    if (coupon) {
      await tx`INSERT INTO customer_coupon_uses (coupon_id, user_id, payment_id, discount) VALUES (${coupon.id}, ${user.id}, ${p.id}, ${coupon.discount})`;
      await tx`UPDATE customer_coupons SET used_count = used_count + 1 WHERE id = ${coupon.id}`;
    }
    if (wallet) await tx`INSERT INTO wallet_ledger (user_id, amount_halalas, reason, payment_id) VALUES (${user.id}, ${-wallet}, 'payment', ${p.id})`;
    if (points) await tx`INSERT INTO loyalty_ledger (user_id, points, reason, request_id, payment_id) VALUES (${user.id}, ${-points}, 'redeem', ${r.id}, ${p.id})`;
    return { r, p };
  }).catch((err) => {
    if (err === rollback) return rollback;
    throw err;
  });
  if (prep.preview) return prep.preview;
  if (prep.reused) return { ref: prep.reused.ref, url: prep.reused.checkout_url, reused: true };

  const { r, p } = prep;
  try {
    const invoice = await gateway.createInvoice({
      amount: p.amount_halalas,
      currency: 'SAR',
      description: `Fazaa ${r.ref}`,
      callbackUrl: `${config.apiPublicUrl}/api/payments/moyasar/callback`,
      successUrl: `${config.appUrl}/account/requests/${r.ref}?payment=${p.ref}`,
      backUrl: `${config.appUrl}/account/requests/${r.ref}`,
      expiresAt: new Date(Date.now() + 2 * DAY),
      metadata: { payment_ref: p.ref, kind: 'service', request_ref: r.ref },
    });
    await sql`UPDATE request_payments SET provider_id = ${invoice.id}, checkout_url = ${invoice.url}, updated_at = now() WHERE id = ${p.id}`;
    return { ref: p.ref, url: invoice.url, reused: false };
  } catch (err) {
    await sql.begin(async (tx) => {
      await tx`UPDATE request_payments SET status = 'failed', failure_reason = ${err.code || 'gateway_error'}, updated_at = now() WHERE id = ${p.id}`;
      await returnRedeemedPoints(p, tx);
    });
    if (err instanceof gateway.GatewayError) {
      throw new HttpError(err.code === 'payments_not_configured' ? 503 : 502, err.code === 'payments_not_configured' ? err.code : 'payment_gateway_error');
    }
    throw err;
  }
}

/** دفعة مؤكدة من ميسّر: تنطبق على الطلب مرة وحدة. اللي توصل بعد الإلغاء أو مكررة ترجع للعميل تلقائيًا */
export async function activateRequestPayment(paymentId, { providerPaymentId = null, fee = null } = {}) {
  const res = await sql.begin(async (tx) => {
    const [p] = await tx`SELECT * FROM request_payments WHERE id = ${paymentId} FOR UPDATE`;
    if (!p || !UNPAID.includes(p.status)) return { status: 'paid' };
    const [r] = await tx`
      SELECT sr.*, c.owner_id AS company_owner, c.name AS company_name FROM service_requests sr JOIN companies c ON c.id = sr.company_id
      WHERE sr.id = ${p.request_id} FOR UPDATE OF sr`;
    // فاتورة قديمة والسعر تغيّر بعدها: ما تنحسب سداد للطلب، وترجع للعميل ويدفع السعر الجديد
    // دفعة انلغت أو فشلت ورجّعنا نقاطها ورصيدها وكودها: ما تنطبق بمبلغها المخفّض، ترجع للعميل
    const kept = p.status === 'pending' || !(p.points_used || Number(p.wallet_used_halalas) || p.coupon_id);
    const apply = kept && r.pay_status === 'none' && [...OPEN_STATUSES, 'completed'].includes(r.status) && Number(p.gross_halalas) === payableHalalas(r);
    await tx`
      UPDATE request_payments SET status = 'paid', applied = ${apply}, provider_payment_id = ${providerPaymentId}, fee_halalas = ${fee}, paid_at = now(), updated_at = now()
      WHERE id = ${p.id}`;
    if (!apply) return { status: 'paid', orphan: p.id };
    await tx`
      UPDATE service_requests SET pay_status = 'held', paid_halalas = ${p.amount_halalas}, pay_discount_halalas = ${p.gross_halalas - (p.amount_halalas - Number(p.tip_halalas || 0))}, pay_own_discount_halalas = ${await companyCouponDiscount(p.id, tx)}, tip_halalas = ${p.tip_halalas || 0},
        counter_amount = NULL, counter_note = NULL, counter_at = NULL, updated_at = now()
      WHERE id = ${r.id}`;
    await tx`INSERT INTO request_events (request_id, actor_id, status) VALUES (${r.id}, ${p.user_id}, 'paid')`;
    await notify(r.company_owner, 'request_paid', { ref: r.ref, amount: p.gross_halalas / 100 }, `/company/requests/${r.ref}`, { email: true }, tx);
    await notify(r.customer_id, 'request_payment_received', { ref: r.ref, amount: p.amount_halalas / 100, company: r.company_name }, `/account/requests/${r.ref}`, {}, tx);
    if (Number(p.tip_halalas) > 0) {
      const to = r.assigned_to || r.company_owner;
      await notify(to, 'request_tip', { ref: r.ref, amount: Number(p.tip_halalas) / 100 }, to === r.company_owner ? `/company/requests/${r.ref}` : `/team/jobs/${r.ref}`, {}, tx);
    }
    return { status: 'paid' };
  });
  if (res.orphan) await refundCharge(res.orphan).catch((err) => log.error('orphan request payment refund failed', { err }));
  return res;
}

/** نتأكد من حالة الدفعة من ميسّر مباشرة (ما نثق بأي شي يجي من المتصفح) */
export async function verifyRequestPayment(payment) {
  if (!UNPAID.includes(payment.status) || payment.kind !== 'charge' || !payment.provider_id) return { status: payment.status };
  if (!paymentsEnabled()) return { status: payment.status, error: 'payments_not_configured' };
  let inv;
  try {
    inv = await gateway.getInvoice(payment.provider_id);
  } catch (err) {
    return { status: payment.status, error: err.code || 'payment_gateway_error' };
  }
  const matches =
    inv?.id === payment.provider_id &&
    Number(inv.amount) === Number(payment.amount_halalas) &&
    String(inv.currency || '').toUpperCase() === payment.currency &&
    (!inv.metadata?.payment_ref || inv.metadata.payment_ref === payment.ref);
  const attempt = Array.isArray(inv?.payments) ? inv.payments.find((x) => x.status === 'paid' || x.status === 'captured') : null;
  if (inv?.status === 'paid' && matches) {
    let fee = Number.isFinite(Number(attempt?.fee)) ? Number(attempt.fee) : null;
    if (fee == null && attempt?.id) fee = await gateway.getPayment(attempt.id).then((x) => (Number.isFinite(Number(x?.fee)) ? Number(x.fee) : null)).catch(() => null);
    return activateRequestPayment(payment.id, { providerPaymentId: attempt?.id ?? null, fee });
  }
  if (inv?.status === 'paid' && !matches) {
    log.error('SECURITY: paid service invoice does not match the payment record', { ref: payment.ref });
    await sql`UPDATE request_payments SET failure_reason = 'mismatch', updated_at = now() WHERE id = ${payment.id}`;
    await notifyAdmins('payment_mismatch', { ref: payment.ref }, '/admin/market/payouts').catch(() => {});
    return { status: payment.status, error: 'payment_mismatch' };
  }
  const next = { expired: 'expired', canceled: 'cancelled', voided: 'cancelled', failed: 'failed' }[inv?.status];
  if (next) {
    await sql.begin(async (tx) => {
      const [u] = await tx`UPDATE request_payments SET status = ${next}, updated_at = now() WHERE id = ${payment.id} AND status = 'pending' RETURNING *`;
      if (u) await returnRedeemedPoints(u, tx);
    });
    return { status: next };
  }
  return { status: 'pending' };
}

export async function syncRequestPayments(requestId) {
  const rows = await sql`SELECT * FROM request_payments WHERE request_id = ${requestId} AND kind = 'charge' AND ${PAYABLE} AND provider_id IS NOT NULL ORDER BY id DESC LIMIT 5`;
  for (const p of rows) await verifyRequestPayment(p);
}

/** إشعار ميسّر (webhook / callback) — يرجع ignored لو الفاتورة مو لطلب خدمة */
export async function handleRequestGatewayNotification(invoiceIds) {
  if (!invoiceIds.length) return { status: 'ignored' };
  const rows = await sql`SELECT * FROM request_payments WHERE provider_id IN ${sql(invoiceIds)} AND kind = 'charge'`;
  if (!rows.length) return { status: 'ignored' };
  let last = null;
  for (const p of rows) last = await verifyRequestPayment(p);
  return { status: last?.status || 'processed' };
}

/** استرداد كامل لدفعة (طلب انلغى/انرفض، أو دفعة مكررة) — استرداد واحد لكل دفعة، ويعيد المحاولة لو فشل */
export async function refundCharge(chargeId) {
  const charge = await one(sql`SELECT * FROM request_payments WHERE id = ${chargeId} AND kind = 'charge' AND status = 'paid'`);
  if (!charge?.provider_payment_id) return false;
  // نقفل الطلب ونتأكد إن المبلغ لسه محجوز قبل ما نلمس البوابة، ونسجّل الاسترداد "قيد التنفيذ" في نفس اللحظة:
  // التحويل للشركة (releaseRequestPayment) يشوف هذا السجل ويرفض، وبدون كذا الاثنين ينجحون ونرجّع المبلغ للعميل ونحوّله للشركة (ندفع مرتين)
  const refund = await sql.begin(async (tx) => {
    const done = await one(tx`SELECT * FROM request_payments WHERE parent_payment_id = ${charge.id} AND kind = 'refund' AND status = 'succeeded'`);
    if (done) return done;
    if (charge.applied) {
      const [r] = await tx`SELECT pay_status FROM service_requests WHERE id = ${charge.request_id} FOR UPDATE`;
      if (r?.pay_status !== 'held') return null;
    }
    await tx`
      INSERT INTO request_payments (ref, request_id, user_id, kind, amount_halalas, status, parent_payment_id, test_mode)
      VALUES (${`RP-${randomRef(10)}`}, ${charge.request_id}, ${charge.user_id}, 'refund', ${charge.amount_halalas}, 'pending', ${charge.id}, ${charge.test_mode})
      ON CONFLICT DO NOTHING`;
    return one(tx`SELECT * FROM request_payments WHERE parent_payment_id = ${charge.id} AND kind = 'refund'`);
  });
  if (!refund) return false;
  if (refund.status === 'succeeded') return true;
  try {
    await gateway.refundPayment(charge.provider_payment_id, Number(charge.amount_halalas));
  } catch (err) {
    // الرد ضاع (مهلة أو انقطاع) وميسّر نفّذ الاسترداد فعلًا: نسأله قبل ما نسجّل الفشل، وإلا المبلغ يبقى «محجوز» عندنا ويتحول للشركة بعد ما رجع للعميل
    const refunded = await gateway.getPayment(charge.provider_payment_id).then((x) => Number(x?.refunded) >= Number(charge.amount_halalas), () => false);
    if (!refunded) {
      // ضغطتين مع بعض: الثانية ترجع خطأ من البوابة، وما تمسح نجاح الأولى
      await sql`UPDATE request_payments SET status = 'failed', failure_reason = ${err.code || 'gateway_error'}, updated_at = now() WHERE id = ${refund.id} AND status <> 'succeeded'`;
      log.error('request refund failed', { ref: refund.ref, err });
      return false;
    }
  }
  await sql.begin(async (tx) => {
    await tx`UPDATE request_payments SET status = 'succeeded', paid_at = now(), updated_at = now() WHERE id = ${refund.id}`;
    await returnRedeemedPoints(charge, tx);
    if (charge.applied) {
      const [r] = await tx`UPDATE service_requests SET pay_status = 'refunded', updated_at = now() WHERE id = ${charge.request_id} AND pay_status = 'held' RETURNING ref, customer_id`;
      if (r) await notify(r.customer_id, 'request_refunded', { ref: r.ref, amount: charge.amount_halalas / 100 }, `/account/requests/${r.ref}`, { email: true }, tx);
    } else {
      const [r] = await tx`SELECT ref, customer_id FROM service_requests WHERE id = ${charge.request_id}`;
      await notify(r.customer_id, 'request_refunded', { ref: r.ref, amount: charge.amount_halalas / 100 }, `/account/requests/${r.ref}`, { email: true }, tx);
    }
  });
  return true;
}

/** المبلغ يتحول للشركة (العميل أكّد، أو مرت 3 أيام من انتهاء الشغل) */
export async function releaseRequestPayment(requestId, { force = false } = {}) {
  // تنقرأ قبل المعاملة: قراءتها جوّا (والطلب مقفول وباقي الطلبات تنتظره) تاخذ اتصال ثاني وتخلّص اتصالات القاعدة
  const rates = await serviceCommission();
  return sql.begin(async (tx) => {
    const [r] = await tx`
      SELECT sr.*, c.owner_id AS company_owner, c.plan, c.plan_expires_at, c.status AS company_status FROM service_requests sr JOIN companies c ON c.id = sr.company_id
      WHERE sr.id = ${requestId} FOR UPDATE OF sr`;
    if (!r || r.pay_status !== 'held' || (r.status !== 'completed' && !force)) return null;
    // استرداد جاري أو تم لهذا المبلغ: ما نحوّله للشركة (refundCharge يسجّله تحت نفس القفل قبل ما يكلم البوابة)
    // (استرداد دفعة مكررة غير المطبّقة ما يمنع التحويل)
    if (await one(tx`
      SELECT 1 FROM request_payments rf JOIN request_payments ch ON ch.id = rf.parent_payment_id
      WHERE rf.request_id = ${r.id} AND rf.kind = 'refund' AND rf.status IN ('pending', 'succeeded') AND ch.applied`)) return null;
    // العميل أكد أو الإدارة قررت: المشكلة تنقفل
    await tx`UPDATE payment_issues SET status = 'released', resolved_at = now() WHERE request_id = ${r.id} AND status IN ('open', 'company_fixed', 'escalated')`;
    const charge = await one(tx`SELECT * FROM request_payments WHERE request_id = ${r.id} AND kind = 'charge' AND applied ORDER BY id DESC LIMIT 1`);
    if (!charge) return null;
    const fee = Number(charge.fee_halalas || 0);
    const gross = Number(charge.gross_halalas || charge.amount_halalas);
    // كود خصم الشركة نفسها: ينقص من مبلغها، والعمولة على السعر بعد خصمها
    const price = gross - (await companyCouponDiscount(charge.id, tx));
    const percent = isPro(r) ? rates.proPercent : rates.regularPercent;
    const commission = Math.round((price * percent) / 100);
    // الإكرامية توصل كاملة (بدون عمولة)
    const tip = Number(charge.tip_halalas || 0);
    const amount = Math.max(0, price - fee - commission) + tip;
    const acct = await one(tx`SELECT * FROM market_payout_accounts WHERE company_id = ${r.company_id}`);
    // الشركة الموقوفة: المبلغ ينحجز لين تقرر الإدارة (ما يطلع تلقائيًا لشركة ممنوعة تشتغل)
    const suspended = BLOCKED_COMPANY.includes(r.company_status);
    const ready = acct?.status === 'verified' && !suspended;
    const holdReason = suspended ? 'company_suspended' : ready ? null : 'no_payout_account';
    await tx`
      INSERT INTO request_payouts (request_id, company_id, amount_halalas, fee_halalas, commission_halalas, commission_percent, tip_halalas, status, hold_reason, beneficiary_name, iban_last4)
      VALUES (${r.id}, ${r.company_id}, ${amount}, ${fee}, ${commission}, ${percent}, ${tip}, ${ready ? 'pending' : 'on_hold'}, ${holdReason}, ${acct?.beneficiary_name ?? null}, ${acct?.iban_last4 ?? null})
      ON CONFLICT (request_id) DO NOTHING`;
    await tx`UPDATE service_requests SET pay_status = 'released', pay_released_at = now(), updated_at = now() WHERE id = ${r.id}`;
    if (!suspended) await notify(r.company_owner, ready ? 'request_payout_ready' : 'request_payout_needs_account', { ref: r.ref, amount: amount / 100 }, ready ? `/company/requests/${r.ref}` : '/market/seller/payouts', { email: true }, tx);
    return { amount, ready };
  });
}

/** المهمة (كل 10 دقايق) */
export async function runRequestPaymentJobs() {
  const out = { requestRefunds: 0, requestReleases: 0, requestPaymentsSynced: 0 };
  // 1) مدفوع وانلغى/انرفض، أو دفعة ما انطبقت (مكررة/بعد الإلغاء) — استرداد (والفاشل يعاد كل ساعة)
  const toRefund = await sql`
    SELECT p.id FROM request_payments p JOIN service_requests sr ON sr.id = p.request_id
    WHERE p.kind = 'charge' AND p.status = 'paid'
      AND ((p.applied AND sr.pay_status = 'held' AND sr.status IN ('cancelled', 'rejected') AND NOT (sr.late_cancelled AND sr.deposit_halalas IS NOT NULL)) OR NOT p.applied)
      AND NOT EXISTS (
        SELECT 1 FROM request_payments rf WHERE rf.parent_payment_id = p.id AND rf.kind = 'refund'
          AND (rf.status = 'succeeded' OR rf.updated_at > now() - interval '1 hour'))
    LIMIT 20`;
  for (const { id } of toRefund) if (await refundCharge(id).catch(() => false)) out.requestRefunds++;
  // 2) خلص الشغل من 3 أيام وما فيه طلب ضمان مفتوح: المبلغ يتحول للشركة
  const toRelease = await sql`
    SELECT sr.id FROM service_requests sr
    WHERE sr.pay_status = 'held' AND sr.status = 'completed' AND sr.completed_at < now() - ${`${RELEASE_DAYS} days`}::interval
      AND NOT EXISTS (SELECT 1 FROM warranty_claims w WHERE w.request_id = sr.id AND w.status IN ('open', 'scheduled'))
      AND NOT EXISTS (SELECT 1 FROM payment_issues pi WHERE pi.request_id = sr.id AND pi.status IN ('open', 'company_fixed', 'escalated'))
    LIMIT 50`;
  for (const { id } of toRelease) if (await releaseRequestPayment(id).catch((err) => log.error('release failed', { id, err }))) out.requestReleases++;
  // 2أ) عربون حجز فوري والعميل ألغى متأخر: العربون يتحول للشركة (تعويض الموعد)
  const lateDeposits = await sql`
    SELECT id FROM service_requests WHERE pay_status = 'held' AND status = 'cancelled' AND late_cancelled AND deposit_halalas IS NOT NULL LIMIT 50`;
  for (const { id } of lateDeposits) if (await releaseRequestPayment(id, { force: true }).catch(() => null)) out.requestReleases++;
  // 2ب) حجز فوري بعربون ما انْدفع خلال ساعة: الحجز ينلغي والموعد يفضى
  const unpaid = await sql`
    UPDATE service_requests SET status = 'cancelled', cancel_reason = 'other', updated_at = now()
    WHERE deposit_halalas IS NOT NULL AND pay_status = 'none' AND status = 'accepted' AND deposit_due_at < now()
      AND NOT EXISTS (SELECT 1 FROM request_payments p WHERE p.request_id = service_requests.id AND p.kind = 'charge' AND p.status = 'paid')
    RETURNING id, ref, customer_id, company_id`;
  for (const x of unpaid) {
    await sql`INSERT INTO request_events (request_id, actor_id, status, note) VALUES (${x.id}, ${null}, 'cancelled', 'deposit_unpaid')`;
    const [c] = await sql`SELECT owner_id, name FROM companies WHERE id = ${x.company_id}`;
    await notify(x.customer_id, 'deposit_expired', { ref: x.ref, company: c?.name }, `/account/requests/${x.ref}`, {}).catch(() => {});
    if (c) await notify(c.owner_id, 'deposit_expired_company', { ref: x.ref }, `/company/requests/${x.ref}`, {}).catch(() => {});
  }
  out.depositsExpired = unpaid.length;
  // 2ج) مشاكل الدفع: الشركة ما سوت شي 7 أيام ← يرجع للعميل. "حلّيتها" والعميل ما رد 3 أيام ← تنقفل ويكمل التحويل
  const ignored = await sql`
    SELECT pi.id, p.id AS charge_id FROM payment_issues pi
    JOIN request_payments p ON p.request_id = pi.request_id AND p.kind = 'charge' AND p.applied AND p.status = 'paid'
    WHERE pi.status = 'open' AND pi.created_at < now() - ${`${ISSUE_REFUND_DAYS} days`}::interval LIMIT 20`;
  for (const x of ignored) {
    if (await refundCharge(x.charge_id).catch(() => false)) {
      await sql`UPDATE payment_issues SET status = 'refunded', resolved_at = now() WHERE id = ${x.id}`;
      out.requestRefunds++;
    }
  }
  await sql`
    UPDATE payment_issues SET status = 'released', resolved_at = now()
    WHERE status = 'company_fixed' AND company_fixed_at < now() - ${`${ISSUE_CONFIRM_DAYS} days`}::interval`;
  // 3) المستحقات المعلقة: أول ما يتوثق حساب الآيبان تصير جاهزة للتحويل
  await sql`
    UPDATE request_payouts p SET status = 'pending', hold_reason = NULL, beneficiary_name = a.beneficiary_name, iban_last4 = a.iban_last4, updated_at = now()
    FROM market_payout_accounts a
    WHERE a.company_id = p.company_id AND a.status = 'verified' AND p.status = 'on_hold' AND p.hold_reason = 'no_payout_account'`;
  // 4) دفعات معلقة: نسأل ميسّر عن حالتها (لو ما وصلنا الإشعار)
  const pending = await sql`
    SELECT * FROM request_payments WHERE kind = 'charge' AND ${PAYABLE} AND provider_id IS NOT NULL
      AND created_at < now() - interval '10 minutes' AND created_at > now() - interval '4 days'
    ORDER BY updated_at, id LIMIT 20`;
  for (const p of pending) {
    await verifyRequestPayment(p).catch(() => {});
    // الأقدم فحصًا أول: الفواتير المتروكة ما تحجز الدور عن دفعة ضاع إشعارها
    await sql`UPDATE request_payments SET updated_at = now() WHERE id = ${p.id} AND status <> 'paid'`;
    out.requestPaymentsSynced++;
  }
  // فاتورة ما انفتحت أصلًا من 4 أيام: تنتهي وترجع النقاط
  const stale = await sql`
    UPDATE request_payments SET status = 'expired', updated_at = now()
    WHERE kind = 'charge' AND status = 'pending' AND created_at < now() - interval '4 days' RETURNING *`;
  for (const p of stale) await returnRedeemedPoints(p);
  return out;
}

/** الشركة ترجّع المبلغ للعميل بنفسها (أو الإدارة تقرر) */
export async function refundForIssue(requestId) {
  const charge = await one(sql`SELECT id FROM request_payments WHERE request_id = ${requestId} AND kind = 'charge' AND applied AND status = 'paid' ORDER BY id DESC LIMIT 1`);
  if (!charge || !(await refundCharge(charge.id))) return false;
  await sql`UPDATE payment_issues SET status = 'refunded', resolved_at = now() WHERE request_id = ${requestId} AND status IN ('open', 'company_fixed', 'escalated')`;
  return true;
}
