import { sql } from '../db/index.js';
import { randomRef } from '../lib/crypto.js';
import { notify } from './notifications.js';

/*
  "ما تستناش": العميل وافق وهو يطلب إن طلبه يروح لغير الشركة لو ما ردت. بعد 3 ساعات (من وقت فتح الشركة لو كان الطلب بالليل)
  ننسخ الطلب لأحسن شركتين تقدم الخدمة في منطقته (الأعلى درجة فزعة)، والطلب الأصلي يبقى مفتوح لو ردت بعدين.
  الطلب اللي انتقل يحسب على الشركة في درجة فزعة (الالتزام).
*/
export const FORWARD_AFTER_HOURS = 3;
export const FORWARD_TO = 2;

export async function runAutoForward({ limit = 50 } = {}) {
  const due = await sql`
    SELECT sr.*, c.name AS company_name FROM service_requests sr JOIN companies c ON c.id = sr.company_id
      -- العميل الموقوف أو المحذوف: طلبه ما ينسخ لشركات جديدة (نفس قاعدة الزيارات المجدولة)
      JOIN users cu ON cu.id = sr.customer_id AND cu.status = 'active'
    WHERE sr.status = 'new' AND sr.auto_forward AND sr.forwarded_at IS NULL
      AND COALESCE(sr.opens_at, sr.created_at) < now() - make_interval(hours => ${FORWARD_AFTER_HOURS})
      AND sr.created_at > now() - interval '3 days'
    ORDER BY sr.created_at LIMIT ${limit}`;
  let forwarded = 0;
  for (const r of due) {
    const made = await sql.begin(async (tx) => {
      const [mine] = await tx`UPDATE service_requests SET forwarded_at = now() WHERE id = ${r.id} AND status = 'new' AND forwarded_at IS NULL RETURNING id`;
      if (!mine) return 0;
      const companies = await tx`
        SELECT c.id, c.owner_id, c.name FROM companies c
        WHERE c.status = 'verified' AND c.accepts_requests AND (c.vacation_until IS NULL OR c.vacation_until < current_date)
          AND c.id <> ${r.company_id} AND c.owner_id <> ${r.customer_id}
          AND EXISTS (SELECT 1 FROM company_services cs WHERE cs.company_id = c.id AND cs.service_id = ${r.service_id})
          AND (c.city_id = ${r.city_id} OR EXISTS (
            SELECT 1 FROM company_service_areas sa WHERE sa.company_id = c.id AND sa.city_id = ${r.city_id}
              AND (sa.area_id IS NULL OR ${r.area_id}::int IS NULL OR sa.area_id = ${r.area_id}::int)))
          AND NOT EXISTS (
            SELECT 1 FROM service_requests x WHERE x.customer_id = ${r.customer_id} AND x.company_id = c.id
              AND x.service_id = ${r.service_id} AND x.created_at > now() - interval '7 days')
        ORDER BY c.fazaa_score DESC NULLS LAST, c.rating_avg DESC NULLS LAST LIMIT ${FORWARD_TO}`;
      for (const c of companies) {
        const ref = `SL-${randomRef(8)}`;
        const [row] = await tx`
          INSERT INTO service_requests (ref, customer_id, company_id, service_id, service_type_id, details, city_id, area_id, district,
            address, budget, preferred_date, preferred_time, contact_phone, answers, forwarded_from, on_site_name, on_site_phone)
          VALUES (${ref}, ${r.customer_id}, ${c.id}, ${r.service_id}, ${r.service_type_id}, ${r.details}, ${r.city_id}, ${r.area_id}, ${r.district},
            ${r.address}, ${r.budget}, ${r.preferred_date}, ${r.preferred_time}, ${r.contact_phone}, ${tx.json(r.answers || [])}, ${r.id}, ${r.on_site_name}, ${r.on_site_phone})
          RETURNING id`;
        await tx`INSERT INTO request_events (request_id, actor_id, status, note) VALUES (${row.id}, ${r.customer_id}, 'new', 'auto_forward')`;
        await notify(c.owner_id, 'request_new', { ref, company: c.name }, `/company/requests/${ref}`, { email: true }, tx);
      }
      if (companies.length) await notify(r.customer_id, 'request_forwarded', { company: r.company_name, count: companies.length, ref: r.ref }, '/account/requests', { email: true }, tx);
      return companies.length;
    });
    if (made) forwarded++;
  }
  return { forwarded };
}
