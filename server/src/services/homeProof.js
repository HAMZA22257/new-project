import { sql } from '../db/index.js';

// الأرقام والآراء في الرئيسية: حقيقية من قاعدة البيانات، وما تظهر إلا لما تكون كافية.
// رقم صغير يضر أكثر مما ينفع، فقبل الحدود دي القسم يختفي لحاله.
const MIN = { companies: 10, completed: 25, ratings: 10, reviews: 3 };
const TTL = 10 * 60_000;
let cache = { at: 0, value: null };

async function load(min) {
  const [counts] = await sql`
    SELECT (SELECT COUNT(*)::int FROM companies WHERE status = 'verified') AS companies,
           (SELECT COUNT(*)::int FROM service_requests WHERE status = 'completed') AS completed,
           (SELECT COUNT(*)::int FROM reviews WHERE status = 'published') AS ratings,
           (SELECT AVG(rating) FROM reviews WHERE status = 'published') AS average`;
  const stats =
    counts.companies >= min.companies && counts.completed >= min.completed
      ? {
          companies: counts.companies,
          completed: counts.completed,
          ratings: counts.ratings,
          rating: counts.ratings >= min.ratings ? Math.round(Number(counts.average) * 10) / 10 : null,
        }
      : null;

  // أحدث تقييم حلو لكل شركة (عشان ما تتكرر شركة وحدة). الاسم الأول بس، حفاظًا على خصوصية العميل
  const rows = await sql`
    SELECT * FROM (
      SELECT DISTINCT ON (r.company_id)
             r.id, r.rating, r.comment, r.created_at, split_part(trim(u.name), ' ', 1) AS customer,
             c.name AS company, c.slug AS company_slug, s.name_ar AS service_ar, s.name_en AS service_en
      FROM reviews r
      JOIN users u ON u.id = r.customer_id AND u.status = 'active'
      JOIN companies c ON c.id = r.company_id AND c.status = 'verified'
      JOIN service_requests sr ON sr.id = r.request_id
      JOIN services s ON s.id = sr.service_id
      WHERE r.status = 'published' AND r.rating >= 4 AND char_length(r.comment) BETWEEN 20 AND 220
      ORDER BY r.company_id, r.created_at DESC
    ) picked
    ORDER BY rating DESC, created_at DESC
    LIMIT 6`;
  const reviews =
    rows.length >= min.reviews
      ? rows.map((r) => ({
          id: r.id,
          rating: Number(r.rating),
          comment: r.comment,
          customer: r.customer,
          company: r.company,
          companySlug: r.company_slug,
          serviceAr: r.service_ar,
          serviceEn: r.service_en,
        }))
      : [];
  return { stats, reviews };
}

export async function homeProof({ fresh = false, min = MIN } = {}) {
  if (fresh) return load(min);
  if (cache.value && Date.now() - cache.at < TTL) return cache.value;
  cache = { at: Date.now(), value: await load(min) };
  return cache.value;
}
