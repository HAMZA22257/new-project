import { sql } from '../db/index.js';

/** تقييم كل فني من الطلبات اللي اشتغلها (التقييمات المنشورة بس) — Map(userId → { rating, ratingCount, completedJobs }) */
/** شارات إنجاز الفني: 50 و100 طلب مكتمل، و5 نجوم في آخر 30 يوم (5 تقييمات على الأقل) */
export function techBadges(r) {
  return [r.completed >= 100 ? 'jobs100' : r.completed >= 50 ? 'jobs50' : null, r.month_count >= 5 && r.month_avg >= 4.9 ? 'stars_month' : null].filter(Boolean);
}

export async function technicianStats(userIds) {
  const ids = [...new Set(userIds.filter(Boolean))];
  if (!ids.length) return new Map();
  const rows = await sql`
    SELECT sr.assigned_to AS id,
           ROUND(AVG(COALESCE(rv.tech_rating, rv.rating))::numeric, 1)::float8 AS rating,
           COUNT(rv.id)::int AS rating_count,
           COUNT(*) FILTER (WHERE sr.status = 'completed')::int AS completed,
           COUNT(rv.id) FILTER (WHERE rv.created_at > now() - interval '30 days')::int AS month_count,
           AVG(COALESCE(rv.tech_rating, rv.rating)) FILTER (WHERE rv.created_at > now() - interval '30 days')::float8 AS month_avg
    FROM service_requests sr
    LEFT JOIN reviews rv ON rv.request_id = sr.id AND rv.status = 'published'
    WHERE sr.assigned_to IN ${sql(ids)}
    GROUP BY sr.assigned_to`;
  const verified = new Set((await sql`SELECT user_id FROM identity_checks WHERE user_id IN ${sql(ids)} AND status = 'verified' AND (expires_on IS NULL OR expires_on >= current_date)`).map((x) => x.user_id));
  const stats = new Map(ids.map((id) => [id, { rating: null, ratingCount: 0, completedJobs: 0, identityVerified: verified.has(id) }]));
  for (const r of rows) stats.set(r.id, { rating: r.rating_count ? r.rating : null, ratingCount: r.rating_count, completedJobs: r.completed, identityVerified: verified.has(r.id), badges: techBadges(r) });
  return stats;
}

/*
  حساب الفنيين: لكل فني نسبة من قيمة الطلب (سعر العرض أو الباقة) و/أو مبلغ ثابت لكل طلب خلّصه.
  الكشف بالشهر (بتوقيت الرياض): عدد الطلبات، قيمتها، التقييم، والمستحق.
*/
export const monthOf = (m) => (/^\d{4}-(0[1-9]|1[0-2])$/.test(m || '') ? m : new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 7));
const round2 = (n) => Math.round(n * 100) / 100;

export async function teamStatement(companyId, month, userId = null) {
  const rows = await sql`
    SELECT m.user_id, u.name, m.removed, m.pay_percent, m.pay_fixed::float8 AS pay_fixed,
           COUNT(sr.id)::int AS jobs,
           COALESCE(SUM(COALESCE(sr.quote_amount, sr.package_amount, 0)), 0)::float8 AS revenue,
           COALESCE(SUM(sr.tip_halalas), 0)::float8 / 100 AS tips,
           ROUND(AVG(rv.rating)::numeric, 1)::float8 AS rating
    FROM (
      SELECT company_id, user_id, pay_percent, pay_fixed, false AS removed FROM company_members WHERE company_id = ${companyId}
      UNION ALL
      SELECT company_id, user_id, pay_percent, pay_fixed, true FROM company_ex_members WHERE company_id = ${companyId}
    ) m JOIN users u ON u.id = m.user_id
    LEFT JOIN service_requests sr ON sr.assigned_to = m.user_id AND sr.company_id = m.company_id AND sr.status = 'completed'
      AND to_char(sr.completed_at AT TIME ZONE 'Asia/Riyadh', 'YYYY-MM') = ${month}
    LEFT JOIN reviews rv ON rv.request_id = sr.id AND rv.status = 'published'
    WHERE m.company_id = ${companyId} ${userId ? sql`AND m.user_id = ${userId}` : sql``}
    GROUP BY m.user_id, u.name, m.pay_percent, m.pay_fixed, m.removed
    HAVING NOT m.removed OR COUNT(sr.id) > 0
    ORDER BY revenue DESC`;
  const out = rows.map((r) => ({
    userId: r.user_id,
    name: r.name,
    removed: r.removed,
    payPercent: r.pay_percent,
    payFixed: r.pay_fixed,
    jobs: r.jobs,
    revenue: round2(r.revenue),
    rating: r.rating,
    tips: round2(r.tips),
    earning: round2((r.revenue * r.pay_percent) / 100 + r.jobs * r.pay_fixed + r.tips),
  }));
  return { month, rows: out, totals: { jobs: out.reduce((a, r) => a + r.jobs, 0), revenue: round2(out.reduce((a, r) => a + r.revenue, 0)), earning: round2(out.reduce((a, r) => a + r.earning, 0)) } };
}

/** الفني: طلباته اللي خلّصها بالشهر ومستحقه من كل واحد */
export async function myEarnings(userId, month) {
  const member = (await sql`SELECT company_id, pay_percent, pay_fixed::float8 AS pay_fixed FROM company_members WHERE user_id = ${userId}`)[0];
  if (!member) return { month, jobs: [], totals: { jobs: 0, revenue: 0, earning: 0 }, pay: null };
  const jobs = await sql`
    SELECT sr.ref, sr.completed_at, s.name_ar, s.name_en, COALESCE(sr.quote_amount, sr.package_amount, 0)::float8 AS value, sr.tip_halalas::float8 / 100 AS tip
    FROM service_requests sr JOIN services s ON s.id = sr.service_id
    WHERE sr.assigned_to = ${userId} AND sr.company_id = ${member.company_id} AND sr.status = 'completed'
      AND to_char(sr.completed_at AT TIME ZONE 'Asia/Riyadh', 'YYYY-MM') = ${month}
    ORDER BY sr.completed_at DESC`;
  const list = jobs.map((j) => ({ ref: j.ref, completedAt: j.completed_at, serviceAr: j.name_ar, serviceEn: j.name_en, value: round2(j.value), tip: round2(j.tip), earning: round2((j.value * member.pay_percent) / 100 + member.pay_fixed + j.tip) }));
  return {
    month,
    jobs: list,
    totals: { jobs: list.length, revenue: round2(list.reduce((a, j) => a + j.value, 0)), earning: round2(list.reduce((a, j) => a + j.earning, 0)) },
    pay: { percent: member.pay_percent, fixed: member.pay_fixed },
  };
}

/** الشركة مفعّلة التوزيع التلقائي: الطلب المقبول يروح للفني اللي عنده شغل مفتوح أقل (وبعدها اللي أخذ آخر طلب من زمان) */
export async function autoAssign(tx, row, actorId) {
  if (row.assigned_to) return null;
  const co = await tx`SELECT auto_assign FROM companies WHERE id = ${row.company_id}`;
  if (!co[0]?.auto_assign) return null;
  const [tech] = await tx`
    SELECT u.id, u.name FROM company_members m JOIN users u ON u.id = m.user_id AND u.status = 'active'
    WHERE m.company_id = ${row.company_id}
    ORDER BY (SELECT COUNT(*) FROM service_requests sr WHERE sr.assigned_to = u.id AND sr.status IN ('accepted', 'in_progress')),
             (SELECT MAX(sr.accepted_at) FROM service_requests sr WHERE sr.assigned_to = u.id) NULLS FIRST, u.id
    LIMIT 1`;
  if (!tech) return null;
  await tx`UPDATE service_requests SET assigned_to = ${tech.id}, updated_at = now() WHERE id = ${row.id}`;
  await tx`INSERT INTO request_events (request_id, actor_id, status, note) VALUES (${row.id}, ${actorId}, 'assigned', ${`${tech.name} (تلقائي)`})`;
  return tech;
}
