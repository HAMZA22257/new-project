import { sql } from '../db/index.js';

/** تقييم كل فني من الطلبات اللي اشتغلها (التقييمات المنشورة بس) — Map(userId → { rating, ratingCount, completedJobs }) */
export async function technicianStats(userIds) {
  const ids = [...new Set(userIds.filter(Boolean))];
  if (!ids.length) return new Map();
  const rows = await sql`
    SELECT sr.assigned_to AS id,
           ROUND(AVG(rv.rating)::numeric, 1)::float8 AS rating,
           COUNT(rv.id)::int AS rating_count,
           COUNT(*) FILTER (WHERE sr.status = 'completed')::int AS completed
    FROM service_requests sr
    LEFT JOIN reviews rv ON rv.request_id = sr.id AND rv.status = 'published'
    WHERE sr.assigned_to IN ${sql(ids)}
    GROUP BY sr.assigned_to`;
  const verified = new Set((await sql`SELECT user_id FROM identity_checks WHERE user_id IN ${sql(ids)} AND status = 'verified'`).map((x) => x.user_id));
  const stats = new Map(ids.map((id) => [id, { rating: null, ratingCount: 0, completedJobs: 0, identityVerified: verified.has(id) }]));
  for (const r of rows) stats.set(r.id, { rating: r.rating_count ? r.rating : null, ratingCount: r.rating_count, completedJobs: r.completed, identityVerified: verified.has(r.id) });
  return stats;
}
