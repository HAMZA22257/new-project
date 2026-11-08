import { sql } from '../db/index.js';

/** «سنتك مع فزعة»: كم طلب خلص، كم صرف ووفّر، أكثر خدماته وشركاته، ونقاطه — لسنة وحدة (بتوقيت الرياض) */
export async function yearInReview(userId, year) {
  const from = `${year}-01-01T00:00:00+03:00`;
  const to = `${year + 1}-01-01T00:00:00+03:00`;
  const [[totals], services, companies, [points], [reviews]] = await Promise.all([
    sql`
      SELECT COUNT(*)::int AS completed,
             COALESCE(SUM(COALESCE(sr.paid_halalas::numeric / 100, sr.quote_amount, sr.package_amount, 0)), 0)::float8 AS spent,
             COALESCE(SUM(sr.pay_discount_halalas), 0)::float8 / 100 AS saved
      FROM service_requests sr WHERE sr.customer_id = ${userId} AND sr.status = 'completed' AND sr.completed_at >= ${from} AND sr.completed_at < ${to}`,
    sql`
      SELECT s.slug, s.name_ar, s.name_en, s.icon, COUNT(*)::int AS n FROM service_requests sr JOIN services s ON s.id = sr.service_id
      WHERE sr.customer_id = ${userId} AND sr.status = 'completed' AND sr.completed_at >= ${from} AND sr.completed_at < ${to}
      GROUP BY s.id ORDER BY n DESC LIMIT 3`,
    sql`
      SELECT c.slug, c.name, COUNT(*)::int AS n FROM service_requests sr JOIN companies c ON c.id = sr.company_id
      WHERE sr.customer_id = ${userId} AND sr.status = 'completed' AND sr.completed_at >= ${from} AND sr.completed_at < ${to}
      GROUP BY c.id ORDER BY n DESC LIMIT 3`,
    sql`SELECT COALESCE(SUM(points) FILTER (WHERE points > 0), 0)::int AS earned FROM loyalty_ledger WHERE user_id = ${userId} AND created_at >= ${from} AND created_at < ${to}`,
    sql`SELECT COUNT(*)::int AS n FROM reviews WHERE customer_id = ${userId} AND created_at >= ${from} AND created_at < ${to}`,
  ]);
  return {
    year,
    completed: totals.completed,
    spent: Math.round(totals.spent),
    saved: Math.round(totals.saved),
    pointsEarned: points.earned,
    reviews: reviews.n,
    services: services.map((s) => ({ slug: s.slug, nameAr: s.name_ar, nameEn: s.name_en, icon: s.icon, count: s.n })),
    companies: companies.map((c) => ({ slug: c.slug, name: c.name, count: c.n })),
  };
}
