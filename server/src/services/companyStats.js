import { sql } from '../db/index.js';

/**
 * سرعة رد كل شركة (الوسيط، آخر 60 يوم): أول رد = قبول/اعتذار، أو عرض سعر، أو رسالة من الشركة (غير الرد التلقائي).
 * تنحفظ في companies.response_minutes وتطلع منها شارة "يرد خلال ساعة" (services/companies.js → fastReply).
 */
export async function refreshResponseTimes() {
  const rows = await sql`
    WITH firsts AS (
      SELECT sr.company_id,
             extract(epoch FROM (LEAST(
               (SELECT min(e.created_at) FROM request_events e WHERE e.request_id = sr.id AND e.status IN ('accepted', 'rejected')),
               sr.quoted_at,
               (SELECT min(m.created_at) FROM request_messages m WHERE m.request_id = sr.id AND m.sender_side = 'company' AND NOT m.is_auto)
             ) - sr.created_at)) / 60 AS minutes
      FROM service_requests sr
      -- الحجز الفوري يتأكد تلقائيًا (صفر دقيقة) — ما ينحسب في سرعة رد الشركة
      WHERE sr.created_at > now() - interval '60 days' AND NOT sr.instant
    )
    SELECT company_id, COUNT(*) FILTER (WHERE minutes IS NOT NULL)::int AS n,
           percentile_cont(0.5) WITHIN GROUP (ORDER BY minutes) FILTER (WHERE minutes IS NOT NULL) AS median
    FROM firsts GROUP BY company_id`;
  const seen = new Set();
  for (const r of rows) {
    seen.add(r.company_id);
    await sql`
      UPDATE companies SET response_minutes = ${r.median == null ? null : Math.round(Number(r.median))}, response_sample = ${r.n}
      WHERE id = ${r.company_id}`;
  }
  // شركات ما جاها شي آخر 60 يوم: نصفّر الشارة
  await sql`UPDATE companies SET response_minutes = NULL, response_sample = 0 WHERE response_sample > 0 AND NOT (id = ANY(${[...seen]}::int[]))`;
  return { companies: rows.length };
}
