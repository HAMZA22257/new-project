import { sql, one } from '../db/index.js';
import { config } from '../config.js';
import { HttpError } from '../lib/errors.js';
import { randomRef } from '../lib/crypto.js';
import { DAY } from '../lib/time.js';
import { log } from '../lib/logger.js';
import * as gateway from '../integrations/moyasar.js';
import { notify, notifyAdmins } from './notifications.js';
import { isPro } from './companies.js';
import { features, getSetting, setSetting } from './settings.js';
import { normalizeSaudiIban } from '../lib/money.js';
import { applyCoupon, redeemCoupon } from './growth.js';

// الباقات والاشتراكات والمدفوعات.
// قواعد مهمة:
//  - السعر يُقرأ دائمًا من جدول plans في الخادم (لا يُقبل أي مبلغ من الواجهة)
//  - التفعيل يحدث فقط بعد التحقق من ميسّر مباشرة (الحالة + المبلغ + العملة + رقم العملية)
//  - حدود الباقة (عدد الصور والخدمات...) تُفرض في الخادم عند كل إضافة

// سقف حماية حتى للباقات "بلا حدود" (منع إساءة الاستخدام)
export const HARD_CAP = { photos: 200, services: 100 };

let plansCache = null;
export function invalidatePlans() {
  plansCache = null;
}

export async function listPlans({ includeInactive = false } = {}) {
  if (!plansCache || Date.now() - plansCache.at > 30_000) {
    plansCache = { at: Date.now(), rows: await sql`SELECT * FROM plans ORDER BY sort_order, id` };
  }
  return includeInactive ? plansCache.rows : plansCache.rows.filter((p) => p.is_active);
}

export async function freePlan() {
  const plans = await listPlans({ includeInactive: true });
  return plans.find((p) => p.tier === 'free');
}

export function planView(p) {
  return {
    id: p.id,
    code: p.code,
    tier: p.tier,
    billingPeriod: p.billing_period,
    nameAr: p.name_ar,
    nameEn: p.name_en,
    descriptionAr: p.description_ar,
    descriptionEn: p.description_en,
    price: p.price_halalas / 100,
    currency: p.currency,
    durationDays: p.duration_days,
    limits: { photos: p.max_photos, services: p.max_services },
    features: p.features || {},
    isActive: p.is_active,
    sortOrder: p.sort_order,
  };
}

/** الباقة الفعلية للشركة الآن (الاشتراك المنتهي يعود تلقائيًا للمجانية) */
// مزايا كل باقة (القيم الافتراضية — وتقدر تتغير من لوحة الإدارة لكل باقة)
export const FREE_FEATURES = { websiteLink: false, featured: false, analyticsDays: 30, teamMembers: 1, crm: false, autoReply: false, proBadge: false, searchBoost: false, marketCommissionDiscount: 0 };
export const PRO_FEATURES = { websiteLink: true, featured: true, analyticsDays: 365, teamMembers: 15, crm: true, autoReply: true, proBadge: true, searchBoost: true, marketCommissionDiscount: 50 };

export async function effectivePlan(company, q = sql) {
  if (isPro(company)) {
    const sub = await one(q`
      SELECT s.id AS subscription_id, s.cancel_at_period_end, s.current_period_end, p.*
      FROM subscriptions s JOIN plans p ON p.id = s.plan_id
      WHERE s.company_id = ${company.id} AND s.status = 'active'`);
    if (sub) {
      return {
        plan: 'pro',
        planCode: sub.code,
        expiresAt: sub.current_period_end,
        cancelAtPeriodEnd: sub.cancel_at_period_end,
        limits: { photos: sub.max_photos, services: sub.max_services },
        features: { ...PRO_FEATURES, ...(sub.features || {}) },
      };
    }
  }
  const free = await freePlan();
  return {
    plan: 'free',
    planCode: free?.code ?? 'free',
    expiresAt: null,
    cancelAtPeriodEnd: false,
    limits: { photos: free?.max_photos ?? 3, services: free?.max_services ?? 10 },
    features: { ...FREE_FEATURES, ...(free?.features || {}) },
  };
}

export function limitFor(plan, key) {
  const v = plan.limits[key];
  return v == null ? HARD_CAP[key] : Math.min(v, HARD_CAP[key]);
}

export function paymentView(p) {
  return {
    ref: p.ref,
    planCode: p.plan_code ?? null,
    planNameAr: p.plan_name_ar ?? null,
    planNameEn: p.plan_name_en ?? null,
    amount: p.amount_halalas / 100,
    currency: p.currency,
    status: p.status,
    provider: p.provider,
    testMode: p.test_mode,
    failureReason: p.failure_reason,
    note: p.provider === 'manual' ? p.note : undefined,
    payerName: p.provider === 'bank_transfer' ? p.payer_name : undefined,
    payerReference: p.provider === 'bank_transfer' ? p.payer_reference : undefined,
    discount: p.discount_halalas ? p.discount_halalas / 100 : 0,
    reviewedAt: p.reviewed_at ?? null,
    periodStart: p.period_start,
    periodEnd: p.period_end,
    paidAt: p.paid_at,
    createdAt: p.created_at,
  };
}

export async function companyPayments(companyId, limit = 50) {
  return sql`
    SELECT pay.*, pl.code AS plan_code, pl.name_ar AS plan_name_ar, pl.name_en AS plan_name_en
    FROM payments pay JOIN plans pl ON pl.id = pay.plan_id
    WHERE pay.company_id = ${companyId} ORDER BY pay.id DESC LIMIT ${limit}`;
}

// ——— بدء الدفع ———
/** كود خصم يغطي السعر كله: الاشتراك يتفعّل على طول بدون دفع */
/** يحجز كود الخصم تحت قفل: يعيد الفحص (مع حساب الدفعات المعلّقة) ثم يسجّل الدفعة، فلا تمر طلبات متوازية بنفس الكود */
function withCouponLock(coupon, plan, companyId, insert) {
  return sql.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(73215500, ${coupon.id})`;
    await applyCoupon(coupon.code, plan, companyId, tx, { reserve: true });
    return insert(tx);
  });
}

async function activateFree({ company, userId, plan, coupon, discount }) {
  const p = await withCouponLock(coupon, plan, company.id, (q) => one(q`
    INSERT INTO payments (ref, company_id, user_id, plan_id, amount_halalas, currency, status, provider, note, coupon_id, discount_halalas)
    VALUES (${`PAY-${randomRef(10)}`}, ${company.id}, ${userId}, ${plan.id}, 0, ${plan.currency}, 'pending', 'manual', ${`coupon ${coupon.code}`}, ${coupon.id}, ${discount})
    RETURNING id, ref`));
  const result = await activatePayment(p.id);
  return { ref: p.ref, activated: true, until: result.until };
}

export async function createCheckout({ company, userId, planCode, couponCode = null }) {
  if (!(await features()).subscriptions) throw new HttpError(403, 'subscriptions_disabled');
  if (company.status !== 'verified') throw new HttpError(403, 'company_not_verified');

  const plan = (await listPlans()).find((p) => p.code === planCode && p.tier === 'pro');
  if (!plan) throw new HttpError(422, 'validation_failed', { fields: { planCode: 'invalid' } });
  const deal = couponCode ? await applyCoupon(couponCode, plan, company.id) : null;
  if (deal && deal.final === 0) return activateFree({ company, userId, plan, coupon: deal.coupon, discount: deal.discount });
  if (!gateway.moyasarConfigured()) throw new HttpError(503, 'payments_not_configured');
  const price = deal ? deal.final : plan.price_halalas;

  // منع تكدّس الفواتير: فاتورة معلقة واحدة لكل باقة خلال 30 دقيقة تُعاد بدل إنشاء أخرى
  const recent = await one(sql`
    SELECT ref, checkout_url FROM payments
    WHERE company_id = ${company.id} AND plan_id = ${plan.id} AND status = 'pending' AND provider = 'moyasar'
      AND amount_halalas = ${price} AND checkout_url IS NOT NULL AND created_at > now() - interval '30 minutes'
    ORDER BY id DESC LIMIT 1`);
  if (recent) return { ref: recent.ref, url: recent.checkout_url, reused: true };

  const status = gateway.moyasarStatus();
  const ref = `PAY-${randomRef(10)}`;
  const insertPayment = (q) => one(q`
    INSERT INTO payments (ref, company_id, user_id, plan_id, amount_halalas, currency, status, provider, test_mode, coupon_id, discount_halalas)
    VALUES (${ref}, ${company.id}, ${userId}, ${plan.id}, ${price}, ${plan.currency}, 'pending', 'moyasar', ${status.testMode}, ${deal?.coupon.id ?? null}, ${deal?.discount ?? 0})
    RETURNING id`);
  const payment = deal ? await withCouponLock(deal.coupon, plan, company.id, insertPayment) : await insertPayment(sql);

  try {
    const invoice = await gateway.createInvoice({
      amount: price,
      currency: plan.currency,
      description: `Fazaa Pro (${plan.billing_period}) — ${company.name}`,
      callbackUrl: `${config.apiPublicUrl}/api/payments/moyasar/callback`,
      successUrl: `${config.appUrl}/company/billing?payment=${ref}`,
      backUrl: `${config.appUrl}/company/billing`,
      expiresAt: new Date(Date.now() + 2 * DAY),
      metadata: { payment_ref: ref, company_id: String(company.id), plan_code: plan.code },
    });
    await sql`UPDATE payments SET provider_id = ${invoice.id}, checkout_url = ${invoice.url}, updated_at = now() WHERE id = ${payment.id}`;
    return { ref, url: invoice.url, reused: false };
  } catch (err) {
    await sql`UPDATE payments SET status = 'failed', failure_reason = ${err.code || 'gateway_error'}, updated_at = now() WHERE id = ${payment.id}`;
    if (err instanceof gateway.GatewayError) {
      throw new HttpError(err.code === 'payments_not_configured' ? 503 : 502, err.code === 'payments_not_configured' ? err.code : 'payment_gateway_error');
    }
    throw err;
  }
}

// ——— التفعيل (مرة واحدة فقط لكل عملية) ———
export async function activatePayment(paymentId, { providerPaymentId = null } = {}) {
  return sql.begin(async (tx) => {
    const p = await one(tx`SELECT * FROM payments WHERE id = ${paymentId} FOR UPDATE`);
    if (!p) throw new HttpError(404, 'not_found');
    if (p.status === 'paid') return { activated: false, alreadyPaid: true };
    if (!['pending', 'failed', 'expired'].includes(p.status)) return { activated: false, status: p.status };

    const company = await one(tx`SELECT * FROM companies WHERE id = ${p.company_id} FOR UPDATE`);
    const plan = await one(tx`SELECT * FROM plans WHERE id = ${p.plan_id}`);
    if (!plan || plan.tier !== 'pro' || !plan.duration_days) throw new HttpError(409, 'invalid_plan');

    const active = await one(tx`SELECT * FROM subscriptions WHERE company_id = ${company.id} AND status = 'active' FOR UPDATE`);
    const now = Date.now();
    const start = new Date(Math.max(now, active ? active.current_period_end.getTime() : 0));
    const end = new Date(start.getTime() + plan.duration_days * DAY);

    let subscriptionId;
    if (active) {
      await tx`
        UPDATE subscriptions SET plan_id = ${plan.id}, current_period_end = ${end}, cancel_at_period_end = false,
          cancelled_at = NULL, reminded_at = NULL, updated_at = now()
        WHERE id = ${active.id}`;
      subscriptionId = active.id;
    } else {
      const [sub] = await tx`
        INSERT INTO subscriptions (company_id, plan_id, status, current_period_start, current_period_end)
        VALUES (${company.id}, ${plan.id}, 'active', ${new Date(now)}, ${end}) RETURNING id`;
      subscriptionId = sub.id;
    }

    await tx`
      UPDATE payments SET status = 'paid', paid_at = now(), period_start = ${start}, period_end = ${end},
        subscription_id = ${subscriptionId}, provider_payment_id = COALESCE(${providerPaymentId}, provider_payment_id),
        failure_reason = NULL, updated_at = now()
      WHERE id = ${p.id}`;
    await tx`UPDATE companies SET plan = 'pro', plan_expires_at = ${end}, updated_at = now() WHERE id = ${company.id}`;
    if (p.coupon_id) await redeemCoupon(p.coupon_id, company.id, p.id, tx);
    await notify(company.owner_id, 'plan_activated', { until: end.toISOString().slice(0, 10) }, '/company/billing', { email: true }, tx);
    return { activated: true, until: end, subscriptionId };
  });
}

/**
 * التحقق من حالة الدفع من ميسّر مباشرة. نتأكد من: الحالة، المبلغ، العملة، وأن الفاتورة تخص نفس العملية.
 */
export async function verifyPayment(payment) {
  if (payment.status === 'paid') return { status: 'paid' };
  if (payment.provider !== 'moyasar' || !payment.provider_id) return { status: payment.status };
  if (!gateway.moyasarConfigured()) return { status: payment.status, error: 'payments_not_configured' };

  let inv;
  try {
    inv = await gateway.getInvoice(payment.provider_id);
  } catch (err) {
    return { status: payment.status, error: err.code || 'payment_gateway_error' };
  }

  const matches =
    inv?.id === payment.provider_id &&
    Number(inv.amount) === payment.amount_halalas &&
    String(inv.currency || '').toUpperCase() === payment.currency &&
    (!inv.metadata?.payment_ref || inv.metadata.payment_ref === payment.ref);

  const paidAttempt = Array.isArray(inv?.payments) ? inv.payments.find((x) => x.status === 'paid' || x.status === 'captured') : null;

  if (inv?.status === 'paid' && matches) {
    await activatePayment(payment.id, { providerPaymentId: paidAttempt?.id ?? null });
    return { status: 'paid' };
  }
  if (inv?.status === 'paid' && !matches) {
    log.error('SECURITY: paid invoice does not match the payment record', { ref: payment.ref });
    await sql`UPDATE payments SET failure_reason = 'mismatch', updated_at = now() WHERE id = ${payment.id}`;
    return { status: payment.status, error: 'payment_mismatch' };
  }
  const map = { expired: 'expired', canceled: 'cancelled', voided: 'cancelled', failed: 'failed', refunded: 'refunded' };
  const next = map[inv?.status];
  if (next && next !== payment.status) {
    await sql`UPDATE payments SET status = ${next}, updated_at = now() WHERE id = ${payment.id}`;
    if (next === 'failed') {
      const [c] = await sql`SELECT owner_id FROM companies WHERE id = ${payment.company_id}`;
      if (c) await notify(c.owner_id, 'payment_failed', { ref: payment.ref }, '/company/billing');
    }
    if (next === 'refunded') log.warn('payment refunded at the gateway — review the subscription', { ref: payment.ref });
    return { status: next };
  }
  return { status: next || 'pending' };
}

/** إشعار من ميسّر: نستخرج رقم الفاتورة فقط ثم نتحقق منها بأنفسنا */
export async function handleGatewayNotification(invoiceIds) {
  for (const id of invoiceIds) {
    const payment = await one(sql`SELECT * FROM payments WHERE provider = 'moyasar' AND provider_id = ${id}`);
    if (payment) return verifyPayment(payment);
  }
  return { status: 'ignored' };
}

// ——— الإلغاء ———
export async function setCancelAtPeriodEnd(companyId, cancel) {
  const rows = await sql`
    UPDATE subscriptions SET cancel_at_period_end = ${cancel}, cancelled_at = ${cancel ? new Date() : null}, updated_at = now()
    WHERE company_id = ${companyId} AND status = 'active' RETURNING id`;
  if (!rows.count) throw new HttpError(404, 'no_active_subscription');
}

// ——— التحويل البنكي ———
// حساب فزعة البنكي يُدار من لوحة الإدارة. الشركة تحوّل ثم تُدخل اسم المحوِّل ورقم العملية،
// والإدارة تؤكد وصول المبلغ بضغطة واحدة فيتفعّل الاشتراك تلقائيًا (نفس مسار التفعيل في الدفع الإلكتروني).
const BANK_KEY = 'billing.bank';
const BANK_DEFAULTS = { enabled: false, bankName: '', beneficiary: '', iban: '' };

export async function bankSettings() {
  return { ...BANK_DEFAULTS, ...((await getSetting(BANK_KEY)) || {}) };
}

export function bankReady(b) {
  return !!(b?.enabled && b.bankName && b.beneficiary && b.iban);
}

export async function saveBankSettings(input, userId) {
  const iban = input.iban ? normalizeSaudiIban(input.iban) : '';
  if (input.iban && !iban) throw new HttpError(422, 'validation_failed', { fields: { iban: 'invalid_iban' } });
  const value = { enabled: !!input.enabled, bankName: input.bankName || '', beneficiary: input.beneficiary || '', iban };
  if (value.enabled && !bankReady(value)) throw new HttpError(422, 'validation_failed', { fields: { iban: 'bank_details_required' } });
  await setSetting(BANK_KEY, value, userId);
  return value;
}

export async function submitBankTransfer({ company, userId, planCode, payerName, payerReference, couponCode = null }) {
  if (!(await features()).subscriptions) throw new HttpError(403, 'subscriptions_disabled');
  if (company.status !== 'verified') throw new HttpError(403, 'company_not_verified');
  if (!bankReady(await bankSettings())) throw new HttpError(503, 'bank_transfer_unavailable');
  const plan = (await listPlans()).find((p) => p.code === planCode && p.tier === 'pro');
  if (!plan) throw new HttpError(422, 'validation_failed', { fields: { planCode: 'invalid' } });
  const deal = couponCode ? await applyCoupon(couponCode, plan, company.id) : null;
  if (deal && deal.final === 0) return (await activateFree({ company, userId, plan, coupon: deal.coupon, discount: deal.discount })).ref;
  const price = deal ? deal.final : plan.price_halalas;

  const ref = `PAY-${randomRef(10)}`;
  const insertTransfer = (q) => q`
    INSERT INTO payments (ref, company_id, user_id, plan_id, amount_halalas, currency, status, provider, payer_name, payer_reference, coupon_id, discount_halalas)
    VALUES (${ref}, ${company.id}, ${userId}, ${plan.id}, ${price}, ${plan.currency}, 'pending', 'bank_transfer',
            ${payerName}, ${payerReference || null}, ${deal?.coupon.id ?? null}, ${deal?.discount ?? 0})`;
  try {
    await (deal ? withCouponLock(deal.coupon, plan, company.id, insertTransfer) : insertTransfer(sql));
  } catch (err) {
    if (err.code === '23505') throw new HttpError(409, 'transfer_pending');
    throw err;
  }
  await notifyAdmins('bank_transfer_submitted', { company: company.name, ref, amount: price / 100 }, '/admin/billing');
  return ref;
}

export async function cancelBankTransfer(companyId, ref) {
  const rows = await sql`
    UPDATE payments SET status = 'cancelled', updated_at = now()
    WHERE ref = ${ref} AND company_id = ${companyId} AND provider = 'bank_transfer' AND status = 'pending' RETURNING id`;
  if (!rows.count) throw new HttpError(404, 'not_found');
}

/** تأكيد الإدارة: approve = وصل المبلغ (يتفعّل الاشتراك)، وإلا يُرفض مع السبب ويُبلَّغ صاحب الشركة */
export async function reviewBankTransfer({ ref, adminId, approve, reason }) {
  const p = await one(sql`SELECT * FROM payments WHERE ref = ${ref} AND provider = 'bank_transfer'`);
  if (!p) throw new HttpError(404, 'not_found');
  if (p.status !== 'pending') throw new HttpError(409, 'payment_not_pending');
  if (approve) {
    await sql`UPDATE payments SET reviewed_by = ${adminId}, reviewed_at = now() WHERE id = ${p.id}`;
    return activatePayment(p.id);
  }
  const rows = await sql`
    UPDATE payments SET status = 'failed', failure_reason = ${reason || 'transfer_not_received'}, reviewed_by = ${adminId}, reviewed_at = now(), updated_at = now()
    WHERE id = ${p.id} AND status = 'pending' RETURNING company_id`;
  if (!rows.count) throw new HttpError(409, 'payment_not_pending');
  const [c] = await sql`SELECT owner_id FROM companies WHERE id = ${p.company_id}`;
  if (c) await notify(c.owner_id, 'bank_transfer_rejected', { ref, reason: reason || '' }, '/company/billing', { email: true });
  return { activated: false };
}

/** منح اشتراك يدويًا من الإدارة (مثل الدفع بالتحويل البنكي) */
export async function grantManually({ companyId, adminId, planCode, amountSar = 0, note }) {
  const plan = (await listPlans({ includeInactive: true })).find((p) => p.code === planCode && p.tier === 'pro');
  if (!plan) throw new HttpError(422, 'validation_failed', { fields: { planCode: 'invalid' } });
  const [p] = await sql`
    INSERT INTO payments (ref, company_id, user_id, plan_id, amount_halalas, currency, status, provider, note)
    VALUES (${`PAY-${randomRef(10)}`}, ${companyId}, ${adminId}, ${plan.id}, ${Math.round(amountSar * 100)}, 'SAR', 'pending', 'manual',
            ${note || 'Manual grant by admin'})
    RETURNING id`;
  return activatePayment(p.id);
}

/** إلغاء فوري من الإدارة */
export async function revokeNow(companyId) {
  await sql.begin(async (tx) => {
    await tx`
      UPDATE subscriptions SET status = 'cancelled', cancelled_at = now(), current_period_end = GREATEST(current_period_start + interval '1 second', now()), updated_at = now()
      WHERE company_id = ${companyId} AND status = 'active'`;
    await tx`UPDATE companies SET plan = 'free', plan_expires_at = NULL, updated_at = now() WHERE id = ${companyId}`;
  });
}

// ——— المهام الدورية ———
export async function runBillingJobs() {
  // 1) تذكير قبل انتهاء الاشتراك بسبعة أيام
  const expiring = await sql`
    SELECT s.id, s.current_period_end, c.owner_id FROM subscriptions s JOIN companies c ON c.id = s.company_id
    WHERE s.status = 'active' AND NOT s.cancel_at_period_end AND s.reminded_at IS NULL
      AND s.current_period_end > now() AND s.current_period_end <= now() + interval '7 days'`;
  for (const s of expiring) {
    await notify(s.owner_id, 'plan_expiring', { until: s.current_period_end.toISOString().slice(0, 10) }, '/company/billing', { email: true });
    await sql`UPDATE subscriptions SET reminded_at = now() WHERE id = ${s.id}`;
  }

  // 2) إنهاء الاشتراكات المنتهية وإرجاع الشركة للباقة المجانية
  const ended = await sql.begin(async (tx) => {
    const rows = await tx`
      UPDATE subscriptions SET status = CASE WHEN cancel_at_period_end THEN 'cancelled' ELSE 'expired' END, updated_at = now()
      WHERE status = 'active' AND current_period_end <= now()
      RETURNING company_id`;
    for (const r of rows) {
      await tx`UPDATE companies SET plan = 'free', plan_expires_at = NULL, updated_at = now() WHERE id = ${r.company_id}`;
    }
    return rows;
  });
  for (const r of ended) {
    const [c] = await sql`SELECT owner_id FROM companies WHERE id = ${r.company_id}`;
    if (c) await notify(c.owner_id, 'plan_expired', {}, '/company/billing', { email: true });
  }

  // 3) مزامنة الفواتير المعلقة مع ميسّر (يلتقط أي إشعار لم يصل)، ثم إنهاء القديمة
  if (gateway.moyasarConfigured()) {
    const pending = await sql`
      SELECT * FROM payments WHERE status = 'pending' AND provider = 'moyasar' AND provider_id IS NOT NULL
        AND created_at < now() - interval '10 minutes' AND created_at > now() - interval '3 days'
      ORDER BY id LIMIT 25`;
    for (const p of pending) await verifyPayment(p).catch((err) => log.error('pending payment sync failed', { ref: p.ref, err }));
  }
  // التحويلات البنكية لا تنتهي تلقائيًا: تبقى حتى تؤكدها الإدارة أو تلغيها الشركة
  await sql`
    UPDATE payments SET status = 'expired', updated_at = now()
    WHERE status = 'pending' AND provider <> 'bank_transfer' AND created_at < now() - interval '3 days'`;
  return { reminded: expiring.length, expired: ended.length };
}
