import { sql } from '../db/index.js';
import { searchTokens, escapeLike } from '../lib/text.js';
import { riyadhNow, isOpenAt } from '../lib/time.js';
import { findService, findCategory, findCity, findArea } from './catalog.js';
import { companyCard, vacationUntil } from './companies.js';
import { features } from './settings.js';
import { config } from '../config.js';

// البحث في قاعدة البيانات مباشرة (PostgreSQL) — كل الفلاتر والترتيب في الخادم.
// الترتيب العضوي عادل: لا تتقدم شركة لأنها دفعت. الشركات المميزة (Pro) تظهر في قسم منفصل ومُعلَّم بوضوح.

export const PAGE_SIZE = 12;
export const SORTS = ['best', 'score', 'rating', 'price', 'nearest', 'experience', 'popular'];

function priceSubquery(q, { serviceId, typeId, categoryId }) {
  const scope = serviceId
    ? q`cs.service_id = ${serviceId} ${typeId ? q`AND cs.service_type_id = ${typeId}` : q``}`
    : q`cs.service_id IN (SELECT id FROM services WHERE category_id = ${categoryId})`;
  return q`JOIN (
    SELECT cs.company_id,
           MIN(CASE WHEN pr.price_type = 'quote' THEN NULL ELSE COALESCE(pr.amount_min, pr.amount_max) END) AS price_from
    FROM company_services cs LEFT JOIN prices pr ON pr.company_service_id = cs.id
    WHERE ${scope}
    GROUP BY cs.company_id
  ) o ON o.company_id = c.id`;
}

function distanceExpr(q, lat, lng) {
  return q`(6371 * 2 * asin(sqrt(
    power(sin(radians(COALESCE(c.lat, cc.lat) - ${lat}) / 2), 2) +
    cos(radians(${lat})) * cos(radians(COALESCE(c.lat, cc.lat))) * power(sin(radians(COALESCE(c.lng, cc.lng) - ${lng}) / 2), 2))))`;
}

async function resolveFilters(p) {
  const service = p.service ? await findService(p.service) : null;
  const category = !service && p.category ? await findCategory(p.category) : null;
  const city = p.city ? await findCity(p.city) : null;
  const area = city && p.area ? await findArea(city.id, p.area) : null;
  const typeId = service && p.type && service.types.some((t) => t.id === p.type) ? p.type : null;

  // نقطة المرجع للمسافة: موقع المستخدم، ثم الحي، ثم مركز المدينة
  let origin = null;
  if (p.lat != null && p.lng != null) origin = { lat: p.lat, lng: p.lng, source: 'device' };
  else if (area?.lat != null) origin = { lat: area.lat, lng: area.lng, source: 'area' };
  else if (city?.lat != null) origin = { lat: city.lat, lng: city.lng, source: 'city' };

  return { service, category, city, area, typeId, origin };
}

function buildWhere(q, p, f, tokens, mode, price) {
  // تظهر للعامة فقط الشركة الموثقة التي تقدم خدمة واحدة على الأقل
  const where = [q`c.status = 'verified'`, q`EXISTS (SELECT 1 FROM company_services cs WHERE cs.company_id = c.id)`];

  if (f.city) {
    if (f.area) {
      where.push(q`(c.area_id = ${f.area.id} OR EXISTS (
        SELECT 1 FROM company_service_areas sa WHERE sa.company_id = c.id AND sa.city_id = ${f.city.id}
          AND (sa.area_id IS NULL OR sa.area_id = ${f.area.id})))`);
    } else {
      where.push(q`(c.city_id = ${f.city.id} OR EXISTS (
        SELECT 1 FROM company_service_areas sa WHERE sa.company_id = c.id AND sa.city_id = ${f.city.id}))`);
    }
  }

  if (tokens.length) {
    const parts = tokens.map((t) => (mode === 'fuzzy' ? q`word_similarity(${t}, c.search_text) >= ${FUZZY_MIN}` : q`c.search_text LIKE ${`%${escapeLike(t)}%`}`));
    where.push(parts.reduce((acc, part) => (mode === 'strict' ? q`${acc} AND ${part}` : q`${acc} OR ${part}`)));
  }

  if (p.priceMin != null) where.push(q`${price()} IS NOT NULL AND ${price()} >= ${p.priceMin}`);
  if (p.priceMax != null) where.push(q`${price()} IS NOT NULL AND ${price()} <= ${p.priceMax}`);
  if (p.rating) where.push(q`c.rating_count > 0 AND c.rating_avg >= ${p.rating}`);
  if (p.verified) where.push(q`c.cr_verified_at IS NOT NULL`);
  if (p.contactVerified) where.push(q`c.phone_verified_at IS NOT NULL`);
  // شركات (بسجل تجاري) أو فنيين مستقلين
  if (p.kind) where.push(q`c.kind = ${p.kind}`);
  // ⚡ عندها حجز فوري
  if (p.instant) where.push(instantExpr(q, f));
  if (p.warranty) where.push(q`c.warranty_days > 0`);
  if (p.femaleTeam) where.push(q`c.female_team`);
  if (p.accepting) where.push(q`c.accepts_requests AND (c.vacation_until IS NULL OR c.vacation_until < ${riyadhNow().date}::date)`);

  if (p.openNow) {
    const now = riyadhNow();
    const prev = (now.day + 6) % 7;
    // الشركة في إجازة مو «مفتوحة الحين» حتى لو دوامها يقول فاتحة
    where.push(q`(c.vacation_until IS NULL OR c.vacation_until < ${now.date}::date) AND EXISTS (SELECT 1 FROM company_hours h WHERE h.company_id = c.id AND NOT h.is_closed AND (
      (h.day = ${now.day} AND h.opens <= h.closes AND ${now.time} >= h.opens AND ${now.time} < h.closes) OR
      (h.day = ${now.day} AND h.opens > h.closes AND ${now.time} >= h.opens) OR
      (h.day = ${prev} AND h.opens > h.closes AND ${now.time} < h.closes)))`);
  }

  if (f.origin && p.distance) {
    where.push(q`COALESCE(c.lat, cc.lat) IS NOT NULL AND ${distanceExpr(q, f.origin.lat, f.origin.lng)} <= ${p.distance}`);
  }

  return where.reduce((acc, part) => q`${acc} AND ${part}`);
}

function orderBy(q, sort, f) {
  const bayes = q`((c.rating_count * c.rating_avg + 5 * 3.5) / (c.rating_count + 5))`;
  const trust = q`((c.cr_verified_at IS NOT NULL)::int * 0.25 + (c.phone_verified_at IS NOT NULL)::int * 0.1)`;
  switch (sort) {
    // درجة فزعة (الجديد بلا درجة يعتبر متوسط)
    case 'score':
      return q`COALESCE(c.fazaa_score, 50) DESC, c.rating_avg DESC, c.rating_count DESC`;
    case 'rating':
      return q`(c.rating_count > 0) DESC, ${bayes} DESC, c.rating_count DESC`;
    case 'price':
      return q`price_from ASC NULLS LAST`;
    case 'nearest':
      return f.origin ? q`distance_km ASC NULLS LAST` : q`${bayes} + ${trust} DESC`;
    case 'experience':
      return q`c.founded_year ASC NULLS LAST`;
    case 'popular':
      return q`(
        (SELECT COUNT(*) FROM service_requests sr WHERE sr.company_id = c.id
           AND sr.status IN ('accepted', 'in_progress', 'completed') AND sr.updated_at > now() - interval '90 days') * 3 +
        (SELECT COUNT(*) FROM company_events e WHERE e.company_id = c.id AND e.day >= current_date - 30)
      ) DESC, c.last_active_at DESC NULLS LAST`;
    default:
      // Pro: دفعة بسيطة بين الشركات المتقاربة (الجودة والتقييم يبقون الأساس)
      // درجة فزعة (الجودة الحقيقية) + دفعة صغيرة لـ Pro بين المتقاربين — الجديد بلا درجة يعتبر متوسط (50)
      return q`score DESC, COALESCE(c.fazaa_score, 50) + (c.plan = 'pro' AND c.plan_expires_at > now())::int * 8 DESC, ${bayes} + ${trust} DESC`;
  }
}

/** الشركة عندها سعر "حجز فوري" (للخدمة المختارة لو فيه خدمة) */
const instantExpr = (q, f) =>
  q`EXISTS (SELECT 1 FROM prices ip JOIN company_services ics ON ics.id = ip.company_service_id
    WHERE ics.company_id = c.id AND ip.instant ${f.service ? q`AND ics.service_id = ${f.service.id}` : q``})`;

async function runSearch(p, f, tokens, mode) {
  const q = sql;
  const hasPriceJoin = !!(f.service || f.category);
  const price = () => (hasPriceJoin ? q`o.price_from` : q`c.min_price`);
  const join = () =>
    hasPriceJoin ? priceSubquery(q, { serviceId: f.service?.id, typeId: f.typeId, categoryId: f.category?.id }) : q``;
  const where = () => buildWhere(q, p, f, tokens, mode, price);
  const score = () =>
    tokens.length
      ? tokens
          .map((t) => (mode === 'fuzzy' ? q`word_similarity(${t}, c.search_text)` : q`(c.search_text LIKE ${`%${escapeLike(t)}%`})::int`))
          .reduce((a, b) => q`${a} + ${b}`)
      : q`0`;
  const distance = () =>
    f.origin
      ? q`CASE WHEN COALESCE(c.lat, cc.lat) IS NULL THEN NULL ELSE ${distanceExpr(q, f.origin.lat, f.origin.lng)} END`
      : q`NULL::float8`;

  const [{ n: total }] = await q`
    SELECT COUNT(*)::int AS n FROM companies c LEFT JOIN cities cc ON cc.id = c.city_id ${join()} WHERE ${where()}`;
  const rows = await q`
    SELECT c.*, cc.lat AS city_lat, cc.lng AS city_lng, ${price()} AS price_from, ${score()} AS score, ${distance()} AS distance_km, (c.lat IS NULL) AS distance_approx,
      ${instantExpr(q, f)} AS has_instant
    FROM companies c LEFT JOIN cities cc ON cc.id = c.city_id ${join()}
    WHERE ${where()}
    ORDER BY ${orderBy(q, p.sort, f)}, c.id ASC
    LIMIT ${PAGE_SIZE} OFFSET ${(p.page - 1) * PAGE_SIZE}`;

  let featured = [];
  if (p.page === 1 && (await features()).featuredListings) {
    // الشركات المميزة: مشتركة في Pro وتطابق نفس الفلاتر — بترتيب دوري عادل يتغير يوميًا
    featured = await q`
      SELECT c.*, cc.lat AS city_lat, cc.lng AS city_lng, ${price()} AS price_from, ${distance()} AS distance_km, (c.lat IS NULL) AS distance_approx,
        ${instantExpr(q, f)} AS has_instant
      FROM companies c LEFT JOIN cities cc ON cc.id = c.city_id ${join()}
      WHERE ${where()} AND c.plan = 'pro' AND c.plan_expires_at > now()
        AND EXISTS (SELECT 1 FROM subscriptions s JOIN plans pl ON pl.id = s.plan_id
                    WHERE s.company_id = c.id AND s.status = 'active' AND COALESCE((pl.features->>'featured')::boolean, true))
      ORDER BY md5(c.id::text || current_date::text)
      LIMIT 2`;
  }
  return { total, rows, featured };
}

/** بدائل لما البحث ما يطلع نتايج: مدن قريبة فيها الخدمة + خدمات من نفس التصنيف في نفس المدينة */
async function searchAlternatives(f) {
  const visible = sql`c.status = 'verified' AND EXISTS (SELECT 1 FROM company_services x WHERE x.company_id = c.id)`;
  const cities = await sql`
    SELECT ci.slug, ci.name_ar, ci.name_en, ci.lat, ci.lng, COUNT(DISTINCT c.id)::int AS n
    FROM companies c JOIN company_services cs ON cs.company_id = c.id AND cs.service_id = ${f.service.id}
    JOIN cities ci ON ci.is_active AND (ci.id = c.city_id OR EXISTS (SELECT 1 FROM company_service_areas sa WHERE sa.company_id = c.id AND sa.city_id = ci.id))
    WHERE ${visible} ${f.city ? sql`AND ci.id <> ${f.city.id}` : sql``}
    GROUP BY ci.id`;
  const from = f.city?.lat != null ? f.city : null;
  const km = (x) =>
    from && x.lat != null
      ? 6371 * 2 * Math.asin(Math.sqrt(Math.sin(((x.lat - from.lat) * Math.PI) / 360) ** 2 + Math.cos((from.lat * Math.PI) / 180) * Math.cos((x.lat * Math.PI) / 180) * Math.sin(((x.lng - from.lng) * Math.PI) / 360) ** 2))
      : null;
  const nearCities = cities
    .map((x) => ({ slug: x.slug, nameAr: x.name_ar, nameEn: x.name_en, count: x.n, distanceKm: km(x) == null ? null : Math.round(km(x)) }))
    .sort((a, b) => (a.distanceKm ?? 1e9) - (b.distanceKm ?? 1e9) || b.count - a.count)
    .slice(0, 3);
  let services = [];
  if (f.city) {
    const rows = await sql`
      SELECT s.slug, s.name_ar, s.name_en, s.icon, COUNT(DISTINCT c.id)::int AS n
      FROM services s JOIN company_services cs ON cs.service_id = s.id JOIN companies c ON c.id = cs.company_id
      WHERE s.is_active AND s.id <> ${f.service.id} AND s.category_id = (SELECT category_id FROM services WHERE id = ${f.service.id})
        AND ${visible}
        AND (c.city_id = ${f.city.id} OR EXISTS (SELECT 1 FROM company_service_areas sa WHERE sa.company_id = c.id AND sa.city_id = ${f.city.id}))
      GROUP BY s.id ORDER BY n DESC LIMIT 4`;
    services = rows.map((x) => ({ slug: x.slug, nameAr: x.name_ar, nameEn: x.name_en, icon: x.icon, count: x.n }));
  }
  return { cities: nearCities, services };
}

// بحث يستحمل أخطاء الكتابة ("مكيييف"، "تكيف"، "سباكت"): لو ما فيه نتائج، نجرب كلمات قريبة بالحروف
const FUZZY_MIN = 0.5;
const fuzzyTokens = (tokens) => [...new Set(tokens.map((t) => t.replace(/(.)\1{2,}/gu, '$1')).filter((t) => t.length >= 3))];

// نتائج البحث المتكررة (للزوار بدون حساب) تنحفظ دقيقة — يخفف الضغط وقت الإعلانات
let cacheMs = config.isTest ? 0 : 60_000;
const CACHE_MAX = 500;
const cache = new Map();
export const setSearchCacheMs = (ms) => {
  cacheMs = ms;
  cache.clear();
};

export async function searchCompanies(p, { userId = null } = {}) {
  const key = !userId && cacheMs ? JSON.stringify(Object.entries(p).filter(([, v]) => v !== undefined && v !== '').sort()) : null;
  const hit = key && cache.get(key);
  if (hit && hit.at > Date.now() - cacheMs) return hit.value;
  const value = await runSearchCompanies(p, userId);
  if (key) {
    cache.delete(key);
    cache.set(key, { at: Date.now(), value });
    if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
  }
  return value;
}

async function runSearchCompanies(p, userId) {
  const f = await resolveFilters(p);
  const tokens = p.q ? searchTokens(p.q) : [];
  let result = await runSearch(p, f, tokens, 'strict');
  let relaxed = false;
  let fuzzy = false;
  if (result.total === 0 && tokens.length > 1) {
    result = await runSearch(p, f, tokens, 'relaxed');
    relaxed = true;
  }
  if (result.total === 0 && fuzzyTokens(tokens).length) {
    // pg_trgm ممكن يكون مو متاح على بعض الخوادم — وقتها نكتفي بالنتيجة العادية
    const near = await runSearch(p, f, fuzzyTokens(tokens), 'fuzzy').catch(() => null);
    if (near?.total) {
      result = near;
      fuzzy = true;
    }
  }

  const ids = [...new Set([...result.rows, ...result.featured].map((r) => r.id))];
  const hours = ids.length ? await sql`SELECT * FROM company_hours WHERE company_id IN ${sql(ids)}` : [];
  // خدمات كل شركة (لعرض أبرزها في بطاقتها)
  const svcRows = ids.length
    ? await sql`
        SELECT DISTINCT ON (cs.company_id, s.id) cs.company_id, s.slug, s.name_ar, s.name_en, s.icon
        FROM company_services cs JOIN services s ON s.id = cs.service_id
        WHERE cs.company_id IN ${sql(ids)} ORDER BY cs.company_id, s.id`
    : [];
  const servicesOf = (id) =>
    svcRows.filter((r) => r.company_id === id).slice(0, 4).map((r) => ({ slug: r.slug, nameAr: r.name_ar, nameEn: r.name_en, icon: r.icon }));
  const favs =
    userId && ids.length
      ? new Set((await sql`SELECT company_id FROM favorites WHERE user_id = ${userId} AND company_id IN ${sql(ids)}`).map((x) => x.company_id))
      : new Set();
  const now = riyadhNow();
  const card = (row, extra = {}) =>
    companyCard(row, {
      distanceKm: row.distance_km != null ? Math.round(row.distance_km * 10) / 10 : null,
      distanceApprox: row.distance_km != null ? row.distance_approx : undefined,
      openNow: !vacationUntil(row) && isOpenAt(hours.filter((h) => h.company_id === row.id), now),
      isFavorite: favs.has(row.id),
      services: servicesOf(row.id),
      // موقع الشركة على الخريطة: الموقع الذي حددته الشركة، أو مركز مدينتها (تقريبي) إن لم تحدده
      map:
        row.lat != null
          ? { lat: Number(row.lat), lng: Number(row.lng), approx: false }
          : row.city_lat != null
            ? { lat: Number(row.city_lat), lng: Number(row.city_lng), approx: true }
            : null,
      ...extra,
    });

  const brief = (x) => (x ? { id: x.id, slug: x.slug, nameAr: x.nameAr, nameEn: x.nameEn } : null);
  // ما فيه نتايج: نقترح أقرب مدن فيها نفس الخدمة، وخدمات قريبة منها في نفس المدينة
  const alternatives = result.total === 0 && p.page === 1 && f.service ? await searchAlternatives(f) : null;
  return {
    alternatives,
    total: result.total,
    page: p.page,
    pageSize: PAGE_SIZE,
    relaxed,
    fuzzy,
    service: brief(f.service),
    category: brief(f.category),
    city: brief(f.city),
    area: brief(f.area),
    origin: f.origin ? { source: f.origin.source } : null,
    featured: result.featured.map((row) => card(row, { featured: true })),
    results: result.rows.map((row) => card(row)),
  };
}
