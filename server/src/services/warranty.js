import { sql } from '../db/index.js';
import { DAY } from '../lib/time.js';
import { notify } from './notifications.js';

/*
  "ضمان فزعة": الشركة تختار مدة ضمان على شغلها (تظهر شارة في بطاقتها وصفحتها).
  بعد ما يخلص الطلب، العميل يقدر يطلب الضمان بضغطة لين تنتهي المدة:
    مفتوح ← الشركة ترد خلال 48 ساعة: تحدد زيارة مجانية، أو تعتذر بسبب واضح
    ما ردت خلال 48 ساعة ← "ما ردت" تلقائيًا، وتنحسب عليها في درجة فزعة (الالتزام)
    الزيارة صارت ← العميل يأكد إنها انحلت، أو تنقفل تلقائيًا بعد 7 أيام من الزيارة
  كل شي تلقائي — بدون أي تدخل من الإدارة.
*/

export const WARRANTY_CHOICES = [0, 7, 14, 30, 60, 90];
export const RESPONSE_HOURS = 48;
const AUTO_RESOLVE_DAYS = 7;

/** نهاية الضمان لطلب خلص (أو null لو ما عليه ضمان) */
export function warrantyUntil(row) {
  if (row.status !== 'completed' || !row.warranty_days) return null;
  const done = new Date(row.completed_at || row.updated_at).getTime();
  return new Date(done + row.warranty_days * DAY);
}

export const claimView = (c) =>
  c && {
    status: c.status,
    reason: c.reason,
    visitDate: c.visit_date ? new Date(c.visit_date).toISOString().slice(0, 10) : null,
    visitTime: c.visit_time,
    companyNote: c.company_note,
    createdAt: c.created_at,
    respondBy: new Date(new Date(c.created_at).getTime() + RESPONSE_HOURS * 3600_000),
    respondedAt: c.responded_at,
    resolvedAt: c.resolved_at,
  };

/** قسم الضمان في صفحة الطلب */
export function warrantyView(row, claim, side) {
  const until = warrantyUntil(row);
  if (!until && !claim) return null;
  return {
    days: row.warranty_days,
    until,
    canClaim: side === 'customer' && !claim && !!until && until.getTime() > Date.now(),
    claim: claimView(claim),
  };
}

/** المهمة (كل 10 دقايق مع التذكيرات) */
export async function runWarrantyJobs() {
  const late = await sql`
    UPDATE warranty_claims w SET status = 'ignored', updated_at = now()
    FROM service_requests sr
    WHERE sr.id = w.request_id AND w.status = 'open' AND w.created_at < now() - ${`${RESPONSE_HOURS} hours`}::interval
    RETURNING sr.ref, sr.customer_id, sr.company_id`;
  for (const x of late) {
    const [c] = await sql`SELECT name, owner_id FROM companies WHERE id = ${x.company_id}`;
    await notify(x.customer_id, 'warranty_ignored', { ref: x.ref, company: c?.name }, `/account/requests/${x.ref}`, { email: true }).catch(() => {});
    if (c) await notify(c.owner_id, 'warranty_ignored_company', { ref: x.ref }, `/company/requests/${x.ref}`, { email: true }).catch(() => {});
  }
  const closed = await sql`
    UPDATE warranty_claims w SET status = 'resolved', resolved_at = now(), updated_at = now()
    FROM service_requests sr
    WHERE sr.id = w.request_id AND w.status = 'scheduled' AND w.visit_date < (now() AT TIME ZONE 'Asia/Riyadh')::date - ${AUTO_RESOLVE_DAYS}::int
    RETURNING sr.ref, sr.customer_id`;
  for (const x of closed) await askForReview(x.customer_id, x.ref).catch(() => {});
  return { warrantyIgnored: late.length, warrantyAutoResolved: closed.length };
}

// بعد الضمان: نطلب من العميل يقيّم (أو يحدّث تقييمه) — الشركات اللي تلتزم بالضمان تطلع في التقييمات
export const REVIEW_AFTER_WARRANTY_DAYS = 14;
export async function askForReview(customerId, ref, q = sql) {
  await notify(customerId, 'warranty_review', { ref }, `/account/requests/${ref}`, {}, q);
}

/** تقييم موجود ينفتح للتعديل 14 يوم بعد ما تنحل مشكلة الضمان (حتى لو عدّت مدة التعديل العادية) */
export const reviewReopenedByWarranty = (claim) => claim?.status === 'resolved' && claim.resolved_at && Date.now() - new Date(claim.resolved_at).getTime() < REVIEW_AFTER_WARRANTY_DAYS * DAY;
