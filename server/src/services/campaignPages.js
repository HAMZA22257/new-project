import { sql, one } from '../db/index.js';
import { companyCard } from './companies.js';
import { liveWhere, offerView } from './offers.js';
import { publicUrl } from '../integrations/storage.js';

/*
  صفحات الحملات الموسمية: الإدارة تختار العنوان والخدمات (والمدينة وكود الخصم لو تبي)،
  والصفحة تجيب لحالها أفضل الشركات والعروض الشغّالة لهالخدمات. تشتغل بين تاريخين.
*/
export const pageView = (p) => ({
  id: p.id,
  slug: p.slug,
  title: p.title,
  subtitle: p.subtitle,
  body: p.body,
  emoji: p.emoji,
  serviceIds: p.service_ids || [],
  cityId: p.city_id,
  couponCode: p.coupon_code,
  startsOn: p.starts_on ? new Date(p.starts_on).toISOString().slice(0, 10) : null,
  endsOn: p.ends_on ? new Date(p.ends_on).toISOString().slice(0, 10) : null,
  isActive: p.is_active,
});

export async function livePage(slug) {
  return one(sql`
    SELECT * FROM campaign_pages WHERE slug = ${slug} AND is_active
      AND (starts_on IS NULL OR starts_on <= (now() AT TIME ZONE 'Asia/Riyadh')::date)
      AND (ends_on IS NULL OR ends_on >= (now() AT TIME ZONE 'Asia/Riyadh')::date)`);
}

export async function campaignPayload(p) {
  const ids = p.service_ids?.length ? p.service_ids : [0];
  const companies = await sql`
    SELECT c.* FROM companies c
    WHERE c.status = 'verified' AND EXISTS (SELECT 1 FROM company_services cs WHERE cs.company_id = c.id AND cs.service_id IN ${sql(ids)})
      ${p.city_id ? sql`AND (c.city_id = ${p.city_id} OR EXISTS (SELECT 1 FROM company_service_areas sa WHERE sa.company_id = c.id AND sa.city_id = ${p.city_id}))` : sql``}
    ORDER BY c.fazaa_score DESC NULLS LAST, c.rating_avg DESC NULLS LAST LIMIT 6`;
  const offers = await sql`
    SELECT o.*, c.name AS company_name, c.slug AS company_slug, c.logo AS company_logo FROM company_offers o JOIN companies c ON c.id = o.company_id AND c.status = 'verified'
    WHERE o.service_id IN ${sql(ids)} AND ${liveWhere()}
    ORDER BY o.discount_percent DESC NULLS LAST LIMIT 8`;
  return {
    page: pageView(p),
    companies: companies.map((c) => companyCard(c)),
    offers: offers.map((o) => ({ ...offerView(o), company: { name: o.company_name, slug: o.company_slug, logo: publicUrl(o.company_logo) } })),
  };
}
