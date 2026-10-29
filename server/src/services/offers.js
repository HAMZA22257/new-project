import { sql } from '../db/index.js';
import { isPro } from './companies.js';

/*
  عروض الشركات: خصم محدود المدة (نسبة أو سعر خاص) على خدمة.
  العادي: عرض واحد شغّال، و Pro: لين 3. العرض ينتهي لحاله بتاريخه أو لما يخلص عدده.
*/
export const MAX_ACTIVE = { free: 1, pro: 3 };
export const liveWhere = (alias = 'o') => sql`
  ${sql(alias)}.is_active AND ${sql(alias)}.starts_on <= (now() AT TIME ZONE 'Asia/Riyadh')::date
  AND ${sql(alias)}.ends_on >= (now() AT TIME ZONE 'Asia/Riyadh')::date
  AND (${sql(alias)}.max_uses IS NULL OR ${sql(alias)}.used_count < ${sql(alias)}.max_uses)`;

export const offerView = (o) => ({
  id: o.id,
  companyId: o.company_id,
  serviceId: o.service_id,
  title: o.title,
  details: o.details,
  percent: o.discount_percent,
  price: o.offer_price != null ? Number(o.offer_price) : null,
  startsOn: o.starts_on ? new Date(o.starts_on).toISOString().slice(0, 10) : null,
  endsOn: new Date(o.ends_on).toISOString().slice(0, 10),
  remaining: o.max_uses != null ? Math.max(0, o.max_uses - o.used_count) : null,
  active: o.is_active,
  used: o.used_count,
});

/** أفضل عرض شغّال لكل شركة (لبطاقات البحث) */
export async function bestOffers(companyIds) {
  if (!companyIds.length) return new Map();
  const rows = await sql`
    SELECT DISTINCT ON (o.company_id) o.* FROM company_offers o
    WHERE o.company_id IN ${sql(companyIds)} AND ${liveWhere()}
    ORDER BY o.company_id, o.discount_percent DESC NULLS LAST, o.ends_on`;
  return new Map(rows.map((o) => [o.company_id, offerView(o)]));
}

export async function companyOffers(companyId) {
  return (await sql`SELECT o.* FROM company_offers o WHERE o.company_id = ${companyId} AND ${liveWhere()} ORDER BY o.ends_on`).map(offerView);
}

export const maxActiveFor = (company) => (isPro(company) ? MAX_ACTIVE.pro : MAX_ACTIVE.free);

/** العرض يتسجل على الطلب (ويزيد عدّاد الاستخدام) — يرجع وصف الباقة والسعر */
export async function applyOffer(offerId, companyId, serviceId, q = sql) {
  const [o] = await q`
    UPDATE company_offers o SET used_count = used_count + 1
    WHERE o.id = ${offerId} AND o.company_id = ${companyId} AND o.service_id = ${serviceId} AND ${liveWhere()}
    RETURNING o.*`;
  if (!o) return null;
  const label = o.discount_percent ? `عرض: ${o.title} — خصم ${o.discount_percent}%` : `عرض: ${o.title}`;
  return { label: label.slice(0, 200), amount: o.offer_price != null ? o.offer_price : null };
}

/** عروض الأسبوع (الصفحة الرئيسية): من شركات موثّقة، الأكبر خصمًا أول */
export async function featuredOffers({ cityId = null, limit = 8 } = {}) {
  const rows = await sql`
    SELECT o.*, c.name AS company_name, c.slug AS company_slug, c.logo AS company_logo, c.city_id
    FROM company_offers o JOIN companies c ON c.id = o.company_id
    WHERE ${liveWhere()} AND c.status = 'verified' AND c.accepts_requests
      ${cityId ? sql`AND (c.city_id = ${cityId} OR EXISTS (SELECT 1 FROM company_service_areas sa WHERE sa.company_id = c.id AND sa.city_id = ${cityId}))` : sql``}
    ORDER BY o.discount_percent DESC NULLS LAST, o.ends_on LIMIT ${limit}`;
  return rows;
}

