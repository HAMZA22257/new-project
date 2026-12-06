import { sql } from '../db/index.js';
import { riyadhNow } from '../lib/time.js';
import { companyCard } from './companies.js';
import { getCatalog } from './catalog.js';

/*
  صفحات تجيب زوار من جوجل وتفيد العميل:
    - دليل الأسعار: "تنظيف مكيف في الرياض عادةً من 120 لـ 200 ريال" — من عروض الأسعار الحقيقية (أو أسعار الشركات المعلنة)
    - صفحة المدينة: كل خدماتها وشركاتها
    - "أفضل شركات [خدمة] في [مدينة]": ترتيب شهري ثابت حسب التقييمات الموثّقة
*/

const MIN_SAMPLES = 3;

function quantile(sorted, q) {
  if (!sorted.length) return null;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}
/** تقريب مريح للعين: 117 ← 120، 1,234 ← 1,250 */
function nice(n) {
  if (n == null) return null;
  const step = n < 100 ? 5 : n < 1000 ? 10 : n < 10_000 ? 50 : 500;
  return Math.max(step, Math.round(n / step) * step);
}
function range(values) {
  const s = values.filter((v) => Number.isFinite(v) && v > 0).sort((a, b) => a - b);
  if (s.length < MIN_SAMPLES) return null;
  const low = nice(quantile(s, 0.25));
  const high = Math.max(low, nice(quantile(s, 0.75)));
  return { low, high, median: nice(quantile(s, 0.5)), count: s.length };
}

const servesCity = (cityId) =>
  sql`(c.city_id = ${cityId} OR EXISTS (SELECT 1 FROM company_service_areas sa WHERE sa.company_id = c.id AND sa.city_id = ${cityId}))`;

/**
 * دليل الأسعار لخدمة (في مدينة أو كل السعودية): من عروض الأسعار الحقيقية آخر سنة،
 * وإذا ما كفت نستخدم الأسعار اللي معلنتها الشركات. يرجع null لو البيانات قليلة.
 */
export async function priceGuide(serviceId, cityId = null, areaId = null) {
  const quotes = await sql`
    SELECT sr.quote_amount::float8 AS amount, sr.service_type_id AS type_id
    FROM service_requests sr
    WHERE sr.service_id = ${serviceId} AND sr.quote_amount IS NOT NULL AND sr.quoted_at > now() - interval '12 months'
      ${cityId ? sql`AND sr.city_id = ${cityId}` : sql``}
      ${cityId && areaId ? sql`AND sr.area_id = ${areaId}` : sql``}`;
  let source = 'quotes';
  let overall = range(quotes.map((q) => q.amount));
  // الحي: عروض حقيقية فيه بس (الأسعار المعلنة ما تختلف بالحي)
  if (!overall && areaId) return null;
  if (!overall) {
    const listed = await sql`
      SELECT p.amount_min::float8 AS lo, COALESCE(p.amount_max, p.amount_min)::float8 AS hi, cs.service_type_id AS type_id
      FROM prices p JOIN company_services cs ON cs.id = p.company_service_id JOIN companies c ON c.id = cs.company_id
      WHERE cs.service_id = ${serviceId} AND c.status = 'verified' AND p.price_type <> 'quote' AND p.amount_min > 0
        ${cityId ? sql`AND ${servesCity(cityId)}` : sql``}`;
    overall = range(listed.flatMap((p) => (p.hi !== p.lo ? [p.lo, p.hi] : [p.lo])));
    source = 'listed';
    if (!overall) return null;
    return { ...overall, source, types: [] };
  }
  // حسب نوع الخدمة (تنظيف، تركيب...) لو فيه عينات كفاية
  const { categories } = await getCatalog();
  const service = categories.flatMap((c) => c.services).find((s) => s.id === serviceId);
  const types = (service?.types || [])
    .map((t) => {
      const r = range(quotes.filter((q) => q.type_id === t.id).map((q) => q.amount));
      return r ? { id: t.id, nameAr: t.nameAr, nameEn: t.nameEn, ...r } : null;
    })
    .filter(Boolean);
  return { ...overall, source, types };
}

/** الأحياء اللي فيها عروض أسعار كفاية لخدمة في مدينة (لصفحات "الأسعار حسب الحي") */
export async function areasWithPrices(serviceId, cityId) {
  const rows = await sql`
    SELECT sr.area_id AS id, COUNT(*)::int AS n FROM service_requests sr
    WHERE sr.service_id = ${serviceId} AND sr.city_id = ${cityId} AND sr.area_id IS NOT NULL
      AND sr.quote_amount > 0 AND sr.quoted_at > now() - interval '12 months'
    GROUP BY sr.area_id HAVING COUNT(*) >= ${MIN_SAMPLES}`;
  return new Map(rows.map((r) => [r.id, r.n]));
}

/** كل صفحات "خدمة + مدينة + حي" اللي لها بيانات (لخريطة الموقع) */
export async function areaPriceCombos() {
  return sql`
    SELECT s.slug AS service, ci.slug AS city, a.slug AS area FROM service_requests sr
    JOIN services s ON s.id = sr.service_id AND s.is_active
    JOIN cities ci ON ci.id = sr.city_id AND ci.is_active
    JOIN areas a ON a.id = sr.area_id
    WHERE sr.quote_amount > 0 AND sr.quoted_at > now() - interval '12 months'
    GROUP BY s.slug, ci.slug, a.slug HAVING COUNT(*) >= ${MIN_SAMPLES}
    LIMIT 5000`;
}

/** صفحة المدينة: التصنيفات والخدمات اللي فيها شركات + أعلى الشركات تقييمًا */
export async function cityOverview(city) {
  const counts = await sql`
    SELECT cs.service_id, COUNT(DISTINCT c.id)::int AS n
    FROM companies c JOIN company_services cs ON cs.company_id = c.id
    WHERE c.status = 'verified' AND ${servesCity(city.id)}
    GROUP BY cs.service_id`;
  const byService = new Map(counts.map((x) => [x.service_id, x.n]));
  const { categories } = await getCatalog();
  const cats = categories
    .map((cat) => ({
      slug: cat.slug,
      nameAr: cat.nameAr,
      nameEn: cat.nameEn,
      icon: cat.icon,
      services: cat.services.filter((s) => byService.has(s.id)).map((s) => ({ slug: s.slug, nameAr: s.nameAr, nameEn: s.nameEn, icon: s.icon, count: byService.get(s.id) })),
    }))
    .filter((c) => c.services.length);
  const [{ total }] = await sql`
    SELECT COUNT(*)::int AS total FROM companies c
    WHERE c.status = 'verified' AND EXISTS (SELECT 1 FROM company_services cs WHERE cs.company_id = c.id) AND ${servesCity(city.id)}`;
  const top = await sql`
    SELECT c.* FROM companies c
    WHERE c.status = 'verified' AND EXISTS (SELECT 1 FROM company_services cs WHERE cs.company_id = c.id) AND ${servesCity(city.id)}
    ORDER BY ((c.rating_count * c.rating_avg + 5 * 3.5) / (c.rating_count + 5)) DESC, c.completed_count DESC, c.id
    LIMIT 6`;
  return { total, categories: cats, top: top.map((row) => companyCard(row)) };
}

// ——— "أفضل شركات [خدمة] في [مدينة]" (ترتيب ثابت لكل شهر) ———
const BEST_MIN = 3;
const BEST_MAX = 10;
export const currentMonth = () => `${riyadhNow().date.slice(0, 7)}-01`;

async function rankCompanies(serviceId, cityId) {
  return sql`
    SELECT c.id FROM companies c
    WHERE c.status = 'verified' AND ${servesCity(cityId)}
      AND EXISTS (SELECT 1 FROM company_services cs WHERE cs.company_id = c.id AND cs.service_id = ${serviceId})
    ORDER BY (
      (c.rating_count * c.rating_avg + 5 * 3.5) / (c.rating_count + 5)
      + LEAST(ln(1 + c.completed_count) * 0.08, 0.4)
      + (c.cr_verified_at IS NOT NULL)::int * 0.15 + (c.phone_verified_at IS NOT NULL)::int * 0.05
    ) DESC, c.rating_count DESC, c.id
    LIMIT ${BEST_MAX}`;
}

/** القائمة لهذا الشهر (تُحسب أول مرة في الشهر وتنحفظ) — null لو أقل من 3 شركات */
export async function bestList(serviceId, cityId) {
  const month = currentMonth();
  let [row] = await sql`SELECT company_ids, created_at FROM best_lists WHERE service_id = ${serviceId} AND city_id = ${cityId} AND month = ${month}`;
  if (!row) {
    const ids = (await rankCompanies(serviceId, cityId)).map((x) => x.id);
    // قائمة ناقصة ما تنحفظ: كانت تقفل الصفحة على 404 لآخر الشهر حتى بعد انضمام شركة ثالثة
    if (ids.length < BEST_MIN) return null;
    [row] = await sql`
      INSERT INTO best_lists (service_id, city_id, month, company_ids) VALUES (${serviceId}, ${cityId}, ${month}, ${ids})
      ON CONFLICT (service_id, city_id, month) DO UPDATE SET company_ids = best_lists.company_ids
      RETURNING company_ids, created_at`;
  }
  const ids = row.company_ids || [];
  if (ids.length < BEST_MIN) return null;
  // الشركات اللي انوقفت أو انحذفت خلال الشهر تطلع من القائمة
  const rows = await sql`SELECT * FROM companies WHERE id IN ${sql(ids)} AND status = 'verified'`;
  const byId = new Map(rows.map((r) => [r.id, r]));
  const companies = ids.map((id) => byId.get(id)).filter(Boolean);
  if (companies.length < BEST_MIN) return null;
  return { month, updatedAt: row.created_at, companies: companies.map((c, i) => companyCard(c, { rank: i + 1 })) };
}

/** كل صفحات "أفضل شركات" اللي فيها 3 شركات أو أكثر (لخريطة الموقع) */
export async function bestCombos() {
  return sql`
    SELECT s.slug AS service, ci.slug AS city FROM services s JOIN cities ci ON ci.is_active
    WHERE s.is_active AND (
      SELECT COUNT(DISTINCT c.id) FROM companies c JOIN company_services cs ON cs.company_id = c.id AND cs.service_id = s.id
      WHERE c.status = 'verified' AND (c.city_id = ci.id OR EXISTS (SELECT 1 FROM company_service_areas sa WHERE sa.company_id = c.id AND sa.city_id = ci.id))
    ) >= ${BEST_MIN}`;
}
