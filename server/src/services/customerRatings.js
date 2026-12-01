import { sql, one } from '../db/index.js';

/*
  تقييم الشركات للعملاء: بعد ما يخلص الطلب الشركة تعطي نجوم + صفات (محترم، في الموعد، ...).
  الشركة اللي يوصلها طلب جديد تشوف ملخص بس: متوسط النجوم، عدد الطلبات المكتملة، والإلغاءات —
  بدون أسماء الشركات الثانية ولا تعليقات.
*/
export const CUSTOMER_TAGS = ['respectful', 'on_time', 'clear', 'paid_fast', 'late', 'rude', 'changed_terms'];
const EDIT_DAYS = 7;

export async function customerSummary(customerId) {
  const [s] = await sql`
    SELECT
      (SELECT ROUND(AVG(stars)::numeric, 1)::float8 FROM customer_ratings WHERE customer_id = ${customerId}) AS rating,
      (SELECT COUNT(*)::int FROM customer_ratings WHERE customer_id = ${customerId}) AS ratings,
      (SELECT COUNT(*)::int FROM service_requests WHERE customer_id = ${customerId} AND status = 'completed') AS completed,
      (SELECT COUNT(*)::int FROM service_requests WHERE customer_id = ${customerId} AND status = 'cancelled' AND cancel_reason IS NOT NULL AND accepted_at IS NOT NULL AND updated_at > now() - interval '1 year') AS cancelled,
      (SELECT COUNT(*)::int FROM service_requests WHERE customer_id = ${customerId} AND late_cancelled AND updated_at > now() - interval '1 year') AS late_cancelled`;
  const tags = await sql`
    SELECT t AS tag, COUNT(*)::int AS n FROM customer_ratings, unnest(tags) AS t
    WHERE customer_id = ${customerId} GROUP BY t HAVING COUNT(*) >= 2 ORDER BY n DESC LIMIT 3`;
  return { rating: s.ratings ? s.rating : null, ratings: s.ratings, completed: s.completed, cancelled: s.cancelled, lateCancelled: s.late_cancelled, tags: tags.map((t) => t.tag) };
}

export async function ownCustomerRating(requestId) {
  const r = await one(sql`SELECT stars, tags, created_at FROM customer_ratings WHERE request_id = ${requestId}`);
  return r && { stars: r.stars, tags: r.tags, canEdit: Date.now() - new Date(r.created_at).getTime() < EDIT_DAYS * 86_400_000 };
}

export async function rateCustomer(row, { stars, tags }) {
  const [saved] = await sql`
    INSERT INTO customer_ratings (request_id, company_id, customer_id, stars, tags)
    VALUES (${row.id}, ${row.company_id}, ${row.customer_id}, ${stars}, ${tags})
    ON CONFLICT (request_id) DO UPDATE SET stars = EXCLUDED.stars, tags = EXCLUDED.tags, updated_at = now()
      WHERE customer_ratings.created_at > now() - ${`${EDIT_DAYS} days`}::interval
    RETURNING request_id`;
  return !!saved;
}
