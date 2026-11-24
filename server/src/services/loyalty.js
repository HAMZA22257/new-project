import { sql, one } from '../db/index.js';
import { randomRef } from '../lib/crypto.js';
import { notify } from './notifications.js';
import { plusSettings } from './plus.js';
import { returnWallet } from './gifts.js';
import { returnCoupon } from './customerCoupons.js';

/*
  نقاط فزعة (للعملاء) — كلها تلقائية:
    +20 لكل طلب يخلص، +10 لكل تقييم منشور
    دعوة صديق: لما يخلص أول طلب له، أنت وهو تاخذون 100 نقطة (لين 20 دعوة بالسنة)
  الاستخدام: كل 100 نقطة = خصم 5 ريال لما تدفع عن طريق فزعة (لين 20% من المبلغ).
  الخصم تتحمله فزعة — الشركة تستلم قيمة الطلب كاملة.
*/
export const POINTS = { requestCompleted: 20, review: 10, referral: 100 };
// مستويات العملاء حسب الطلبات المكتملة: كل مستوى نقاطه أكثر (بلس ياخذ الأعلى بينهم)
export const TIERS = [
  { name: 'gold', min: 10, multiplier: 1.5 },
  { name: 'silver', min: 3, multiplier: 1.25 },
];
export function tierFor(completed) {
  const tier = TIERS.find((t) => completed >= t.min) || null;
  const next = [...TIERS].reverse().find((t) => completed < t.min) || null;
  return { name: tier?.name ?? null, multiplier: tier?.multiplier ?? 1, completed, next: next ? { name: next.name, at: next.min } : null };
}
export const REDEEM = { block: 100, sarPerBlock: 5, maxShare: 0.2 };
const REFERRAL_YEARLY_CAP = 20;
const MONTHLY_REQUEST_AWARDS = 5;

export async function pointsBalance(userId, q = sql) {
  const [{ n }] = await q`SELECT COALESCE(SUM(points), 0)::int AS n FROM loyalty_ledger WHERE user_id = ${userId}`;
  return n;
}

/** كم نقطة تنفع على مبلغ (بالهللة): بلوكات 100 نقطة، والخصم لين 20% من المبلغ */
export function redeemable(balance, amountHalalas) {
  const blockHalalas = REDEEM.sarPerBlock * 100;
  const blocks = Math.min(Math.floor(balance / REDEEM.block), Math.floor((amountHalalas * REDEEM.maxShare) / blockHalalas));
  return blocks > 0 ? { points: blocks * REDEEM.block, discountHalalas: blocks * blockHalalas } : { points: 0, discountHalalas: 0 };
}

/** النقاط ترجع لو الدفعة ما كملت أو انردت (مرة وحدة لكل دفعة) */
export async function returnRedeemedPoints(payment, q = sql) {
  await returnWallet(payment, q);
  await returnCoupon(payment, q);
  if (!payment?.points_used) return;
  await q`
    INSERT INTO loyalty_ledger (user_id, points, reason, request_id, payment_id)
    VALUES (${payment.user_id}, ${payment.points_used}, 'redeem_refund', ${payment.request_id}, ${payment.id})
    ON CONFLICT DO NOTHING`;
}

/** كود الدعوة للعميل (يبدأ بـ U عشان ما يتلخبط مع أكواد الشركات) */
export async function userReferralCode(userId) {
  for (let i = 0; i < 5; i++) {
    const u = await one(sql`SELECT referral_code FROM users WHERE id = ${userId}`);
    if (u?.referral_code) return u.referral_code;
    try {
      await sql`UPDATE users SET referral_code = ${`U${randomRef(7)}`} WHERE id = ${userId} AND referral_code IS NULL`;
    } catch {
      // نفس الكود موجود (نادر جدًا): نجرب كود ثاني
    }
  }
  throw new Error('referral code unavailable');
}

/** ربط عميل جديد بكود صديقه: أول أسبوع من التسجيل وقبل أول طلب مكتمل */
export async function attachUserReferral(userId, code) {
  const c = String(code || '').trim().toUpperCase();
  if (!/^U[23456789A-HJKMNP-Z]{7}$/.test(c)) return false;
  const inviter = await one(sql`SELECT id FROM users WHERE referral_code = ${c} AND id <> ${userId} AND status = 'active'`);
  if (!inviter) return false;
  const rows = await sql`
    UPDATE users SET referred_by = ${inviter.id}
    WHERE id = ${userId} AND referred_by IS NULL AND role = 'customer' AND created_at > now() - interval '7 days'
      AND NOT EXISTS (SELECT 1 FROM service_requests WHERE customer_id = ${userId} AND status = 'completed')
    RETURNING id`;
  return rows.length > 0;
}

export async function loyaltySummary(userId) {
  const [balance, history, code, [invites], [done]] = await Promise.all([
    pointsBalance(userId),
    sql`
      SELECT l.points, l.reason, l.created_at, sr.ref FROM loyalty_ledger l LEFT JOIN service_requests sr ON sr.id = l.request_id
      WHERE l.user_id = ${userId} ORDER BY l.id DESC LIMIT 20`,
    userReferralCode(userId),
    sql`
      SELECT COUNT(*)::int AS invited,
             COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM loyalty_ledger l WHERE l.user_id = u.id AND l.reason = 'referral_invitee'))::int AS rewarded
      FROM users u WHERE u.referred_by = ${userId}`,
    sql`SELECT COUNT(*)::int AS n FROM service_requests WHERE customer_id = ${userId} AND status = 'completed'`,
  ]);
  return {
    balance,
    worth: redeemable(balance, Number.MAX_SAFE_INTEGER).discountHalalas / 100,
    rules: { ...POINTS, ...REDEEM },
    history: history.map((h) => ({ points: h.points, reason: h.reason, ref: h.ref, createdAt: h.created_at })),
    referral: { code, invited: invites.invited, rewarded: invites.rewarded },
    tier: tierFor(done.n),
  };
}

/** المهمة: نقاط الطلبات المكتملة والتقييمات ومكافأة الدعوة (كل وحدة مرة وحدة بس) */
export async function runLoyaltyJobs() {
  const plus = await plusSettings();
  const completed = await sql`
    INSERT INTO loyalty_ledger (user_id, points, reason, request_id)
    SELECT sr.customer_id, ROUND(${POINTS.requestCompleted}::int * GREATEST(CASE WHEN u.plus_until > now() THEN ${plus.pointsMultiplier}::int ELSE 1 END,
             (SELECT CASE WHEN COUNT(*) >= ${TIERS[0].min} THEN ${TIERS[0].multiplier}::numeric WHEN COUNT(*) >= ${TIERS[1].min} THEN ${TIERS[1].multiplier}::numeric ELSE 1 END FROM service_requests x WHERE x.customer_id = sr.customer_id AND x.status = 'completed')))::int, 'request_completed', sr.id
    FROM service_requests sr JOIN users u ON u.id = sr.customer_id AND u.status = 'active' AND u.role = 'customer'
    JOIN companies c ON c.id = sr.company_id AND c.owner_id <> sr.customer_id
    -- النقاط على الشغل المدفوع عن طريق فزعة بس (الكاش برّه الموقع ممكن يكون طلبات وهمية لجمع خصومات)
    WHERE sr.status = 'completed' AND sr.pay_status = 'released' AND sr.completed_at > now() - interval '30 days'
      AND (SELECT COUNT(*) FROM loyalty_ledger l WHERE l.user_id = sr.customer_id AND l.reason = 'request_completed' AND l.created_at > now() - interval '30 days') < ${MONTHLY_REQUEST_AWARDS}
    ON CONFLICT DO NOTHING RETURNING id`;
  const reviewed = await sql`
    INSERT INTO loyalty_ledger (user_id, points, reason, request_id)
    SELECT rv.customer_id, ${POINTS.review}, 'review', rv.request_id
    FROM reviews rv JOIN users u ON u.id = rv.customer_id AND u.status = 'active' AND u.role = 'customer'
    WHERE rv.status = 'published' AND rv.created_at > now() - interval '30 days'
      AND EXISTS (SELECT 1 FROM loyalty_ledger l WHERE l.user_id = rv.customer_id AND l.reason = 'request_completed' AND l.request_id = rv.request_id)
    ON CONFLICT DO NOTHING RETURNING id`;
  // الدعوات: أول طلب مكتمل ومدفوع عن طريق فزعة للصديق
  const invitees = await sql`
    SELECT u.id, u.referred_by AS inviter,
           (SELECT sr.id FROM service_requests sr WHERE sr.customer_id = u.id AND sr.status = 'completed' AND sr.pay_status = 'released' ORDER BY sr.completed_at LIMIT 1) AS request_id
    FROM users u
    WHERE u.referred_by IS NOT NULL AND u.status = 'active'
      AND EXISTS (SELECT 1 FROM service_requests sr WHERE sr.customer_id = u.id AND sr.status = 'completed' AND sr.pay_status = 'released')
      AND NOT EXISTS (SELECT 1 FROM loyalty_ledger l WHERE l.user_id = u.id AND l.reason = 'referral_invitee')
    LIMIT 100`;
  let referrals = 0;
  for (const x of invitees) {
    await sql.begin(async (tx) => {
      const [mine] = await tx`
        INSERT INTO loyalty_ledger (user_id, points, reason, request_id) VALUES (${x.id}, ${POINTS.referral}, 'referral_invitee', ${x.request_id})
        ON CONFLICT DO NOTHING RETURNING id`;
      if (!mine) return;
      await notify(x.id, 'loyalty_referral', { points: POINTS.referral, side: 'invitee' }, '/account', {}, tx);
      const [{ n }] = await tx`SELECT COUNT(*)::int AS n FROM loyalty_ledger WHERE user_id = ${x.inviter} AND reason = 'referral_inviter' AND created_at > now() - interval '1 year'`;
      const inviter = await one(tx`SELECT status FROM users WHERE id = ${x.inviter}`);
      if (n < REFERRAL_YEARLY_CAP && inviter?.status === 'active') {
        await tx`INSERT INTO loyalty_ledger (user_id, points, reason, request_id) VALUES (${x.inviter}, ${POINTS.referral}, 'referral_inviter', ${x.request_id}) ON CONFLICT DO NOTHING`;
        await notify(x.inviter, 'loyalty_referral', { points: POINTS.referral, side: 'inviter' }, '/account', {}, tx);
      }
      referrals++;
    });
  }
  return { loyaltyCompleted: completed.length, loyaltyReviews: reviewed.length, loyaltyReferrals: referrals };
}
