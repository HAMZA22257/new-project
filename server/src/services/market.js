import { sql, one } from '../db/index.js';
import { HttpError } from '../lib/errors.js';
import { normalizeArabic, searchTokens, escapeLike, buildSearchText } from '../lib/text.js';
import { detectContactInfo } from '../lib/contactGuard.js';
import { toSar } from '../lib/money.js';
import { publicUrl, thumbUrl } from '../integrations/storage.js';
import { findCity, findArea } from './catalog.js';
import { log } from '../lib/logger.js';

// فزعة ماركت: التصنيفات، المواد الممنوعة، أهلية البائع والمشتري، عرض الإعلانات، والبحث.

export const UNITS = ['kg', 'ton', 'piece', 'meter', 'm2', 'm3', 'liter', 'roll', 'pallet', 'box', 'set', 'lot'];
export const CONDITIONS = ['new', 'like_new', 'used', 'refurbished', 'scrap'];
export const PAGE_SIZE = 12;
export const MARKET_SORTS = ['relevant', 'newest', 'price_asc', 'price_desc', 'nearest'];

// ——— التصنيفات (ذاكرة مؤقتة قصيرة) ———
let categoriesCache = null;
export function invalidateMarketCategories() {
  categoriesCache = null;
}

export async function marketCategories() {
  if (!categoriesCache || Date.now() - categoriesCache.at > 30_000) {
    const rows = await sql`SELECT * FROM market_categories ORDER BY sort_order, id`;
    categoriesCache = { at: Date.now(), rows };
  }
  return categoriesCache.rows;
}

export function categoryView(c) {
  return {
    id: c.id,
    parentId: c.parent_id,
    slug: c.slug,
    nameAr: c.name_ar,
    nameEn: c.name_en,
    descriptionAr: c.description_ar,
    descriptionEn: c.description_en,
    icon: c.icon,
    sortOrder: c.sort_order,
    isActive: c.is_active,
  };
}

/** شجرة التصنيفات الفعّالة (للواجهة العامة) */
export async function categoryTree({ includeInactive = false } = {}) {
  const rows = (await marketCategories()).filter((c) => includeInactive || c.is_active);
  const tops = rows.filter((c) => c.parent_id == null);
  return tops.map((t) => ({
    ...categoryView(t),
    children: rows.filter((c) => c.parent_id === t.id).map(categoryView),
  }));
}

export async function findMarketCategory(idOrSlug) {
  const rows = await marketCategories();
  const isId = /^\d+$/.test(String(idOrSlug));
  return rows.find((c) => (isId ? c.id === Number(idOrSlug) : c.slug === idOrSlug)) || null;
}

/** التصنيف وكل الأنواع تحته (للبحث بالتصنيف الرئيسي) */
export async function categoryWithChildren(categoryId) {
  const rows = await marketCategories();
  return [categoryId, ...rows.filter((c) => c.parent_id === categoryId).map((c) => c.id)];
}

// ——— المواد الممنوعة ———
let termsCache = null;
export function invalidateProhibitedTerms() {
  termsCache = null;
}

async function activeTerms() {
  if (!termsCache || Date.now() - termsCache.at > 30_000) {
    termsCache = { at: Date.now(), rows: await sql`SELECT * FROM market_prohibited_terms WHERE is_active` };
  }
  return termsCache.rows;
}

const PREFIXES = ['وال', 'بال', 'فال', 'كال', 'لل', 'ال', 'و', 'ب', 'ل', 'ف'];
function wordForms(word) {
  const forms = new Set([word]);
  for (const p of PREFIXES) if (word.startsWith(p) && word.length - p.length >= 2) forms.add(word.slice(p.length));
  for (const f of [...forms]) {
    if (/^[a-z]+$/.test(f)) {
      if (f.endsWith('es') && f.length > 4) forms.add(f.slice(0, -2));
      if (f.endsWith('s') && f.length > 3) forms.add(f.slice(0, -1));
    }
  }
  return forms;
}

/**
 * مطابقة كلمات كاملة (وليس أجزاء كلمات) حتى لا تُرفض كلمة سليمة تحتوي حروف كلمة ممنوعة.
 * يعيد { blocked: [...], review: [...] } بأسماء الكلمات المطابقة.
 */
export async function checkProhibited(texts) {
  const words = normalizeArabic(texts.filter(Boolean).join(' ')).split(' ').filter(Boolean);
  const forms = words.map(wordForms);
  const blocked = [];
  const review = [];
  for (const t of await activeTerms()) {
    const parts = t.term_norm.split(' ').filter(Boolean);
    if (!parts.length) continue;
    let hit = false;
    for (let i = 0; i + parts.length <= forms.length && !hit; i++) {
      hit = parts.every((p, j) => forms[i + j].has(p));
    }
    if (hit) (t.action === 'block' ? blocked : review).push({ term: t.term, reasonAr: t.reason_ar, reasonEn: t.reason_en });
  }
  return { blocked, review };
}

// ——— حماية التواصل في النصوص الظاهرة للطرف الآخر ———
/** يرفض (422) أي حقل يحتوي وسيلة تواصل مباشرة. fields = { name: text } */
export function assertNoContactInfo(fields) {
  const bad = {};
  const kinds = new Set();
  for (const [name, value] of Object.entries(fields)) {
    if (!value) continue;
    const text = Array.isArray(value) ? value.map((s) => `${s.label} ${s.value}`).join(' \n ') : String(value);
    const result = detectContactInfo(text);
    if (result.found) {
      bad[name] = 'contact_info_not_allowed';
      result.kinds.forEach((k) => kinds.add(k));
    }
  }
  if (Object.keys(bad).length) throw new HttpError(422, 'validation_failed', { fields: bad, contactKinds: [...kinds] });
}

// ——— الأهلية ———
/** البائع: شركة موثّقة (نفس نظام التحقق في فزعة) وغير موقوفة في السوق */
export function sellerEligibility(company) {
  if (!company) return { canSell: false, reason: 'company_not_created' };
  if (company.status === 'suspended') return { canSell: false, reason: 'company_suspended' };
  if (company.status !== 'verified') return { canSell: false, reason: 'company_not_verified' };
  if (company.market_suspended_at) return { canSell: false, reason: 'market_seller_suspended' };
  // فزعة ماركت سوق بين المنشآت: الفني المستقل يشتري بس
  if (company.kind === 'individual') return { canSell: false, reason: 'market_business_only' };
  return { canSell: true, reason: null };
}

export function assertCanSell(company) {
  const e = sellerEligibility(company);
  if (!e.canSell) throw new HttpError(403, e.reason);
}

/** المشتري: أي حساب مؤكد (عميل أو شركة) غير موقوف في السوق — الإدارة لا تشتري */
export async function assertCanBuy(user) {
  if (user.role === 'admin') throw new HttpError(403, 'forbidden');
  if (!user.emailVerified) throw new HttpError(403, 'email_not_verified');
  const u = await one(sql`SELECT market_suspended_at FROM users WHERE id = ${user.id}`);
  if (u?.market_suspended_at) throw new HttpError(403, 'market_buyer_suspended');
}

export async function ownCompany(userId, q = sql, { lock = false } = {}) {
  return one(q`SELECT * FROM companies WHERE owner_id = ${userId} ${lock ? q`FOR UPDATE` : q``}`);
}

// ——— السجلات ———
/** سجل عمليات السوق (داخل نفس المعاملة إن مُررت q) */
export async function marketLog(q, { entityType, entityId = null, orderId = null, actorId = null, actorRole, action, from = null, to = null, note = null, data = null, ip = null }) {
  await q`
    INSERT INTO market_audit_logs (entity_type, entity_id, order_id, actor_id, actor_role, action, from_status, to_status, note, data, ip)
    VALUES (${entityType}, ${entityId}, ${orderId}, ${actorId}, ${actorRole}, ${action}, ${from}, ${to}, ${note},
            ${data == null ? null : q.json(data)}, ${ip})`;
}

/** تسجيل نشاط مشبوه لمراجعة الإدارة (لا يفشل العملية الأصلية) */
export async function raiseFlag({ userId = null, companyId = null, kind, severity = 'low', listingId = null, orderId = null, threadId = null, data = null }, q = sql) {
  try {
    await q`
      INSERT INTO market_flags (user_id, company_id, kind, severity, listing_id, order_id, thread_id, data)
      VALUES (${userId}, ${companyId}, ${kind}, ${severity}, ${listingId}, ${orderId}, ${threadId}, ${data == null ? null : q.json(data)})`;
  } catch (err) {
    if (q !== sql) throw err;
    log.error('market flag write failed', { kind, err });
  }
}

// ——— نص البحث ———
export async function refreshListingSearch(listingId, q = sql) {
  const l = await one(q`
    SELECT l.title, l.material, l.description, l.grade, l.specs, l.city_id, l.area_id, l.condition,
           c.name_ar, c.name_en, p.name_ar AS parent_ar, p.name_en AS parent_en, co.name AS company_name
    FROM market_listings l
    JOIN market_categories c ON c.id = l.category_id
    LEFT JOIN market_categories p ON p.id = c.parent_id
    JOIN companies co ON co.id = l.company_id
    WHERE l.id = ${listingId}`);
  if (!l) return;
  const city = await findCity(l.city_id);
  const area = l.area_id ? await findArea(l.city_id, l.area_id) : null;
  const text = buildSearchText(
    l.title,
    l.material,
    l.grade,
    l.description,
    (l.specs || []).map((s) => `${s.label} ${s.value}`),
    [l.name_ar, l.name_en, l.parent_ar, l.parent_en],
    city ? [city.nameAr, city.nameEn] : [],
    area ? [area.nameAr, area.nameEn] : [],
    l.company_name
  ).slice(0, 8000);
  await q`UPDATE market_listings SET search_text = ${text} WHERE id = ${listingId}`;
}

// ——— العرض ———
export function sellerBadges(row) {
  return {
    verifiedBusiness: row.company_status === 'verified',
    crVerified: !!row.cr_verified_at,
    contactVerified: !!row.phone_verified_at,
  };
}

export function listingCard(row, extra = {}) {
  return {
    id: row.id,
    title: row.title,
    titleEn: row.title_en || null,
    titleUr: row.title_ur || null,
    material: row.material,
    categoryId: row.category_id,
    condition: row.condition,
    grade: row.grade,
    unit: row.unit,
    quantityAvailable: row.quantity_available,
    minOrderQty: row.min_order_qty,
    unitPrice: toSar(row.unit_price_halalas),
    priceNegotiable: row.price_negotiable,
    vatIncluded: row.vat_included,
    cityId: row.city_id,
    areaId: row.area_id,
    pickupAvailable: row.pickup_available,
    deliveryAvailable: row.delivery_available,
    availableFrom: row.available_from,
    availableUntil: row.available_until,
    status: row.status,
    image: publicUrl(row.cover_key) || null,
    imageThumb: thumbUrl(row.cover_key) || null,
    imagesCount: row.images_count ?? undefined,
    seller: {
      companyId: row.company_id,
      name: row.company_name,
      slug: row.company_slug,
      logo: publicUrl(row.company_logo),
      ...sellerBadges(row),
    },
    publishedAt: row.published_at,
    createdAt: row.created_at,
    fairPrice: row.peer_avg_price != null && Number(row.unit_price_halalas) <= Number(row.peer_avg_price) * 0.9,
    ...extra,
  };
}

/** أعمدة مشتركة لعرض الإعلانات (الإعلان + صورة الغلاف + بيانات البائع العامة فقط) */
export function listingSelect(q) {
  return q`
    l.*, co.name AS company_name, co.slug AS company_slug, co.logo AS company_logo, co.status AS company_status,
    co.cr_verified_at, co.phone_verified_at, co.market_suspended_at AS company_market_suspended_at,
    (SELECT storage_key FROM market_listing_images i WHERE i.listing_id = l.id ORDER BY i.sort_order, i.id LIMIT 1) AS cover_key,
    (SELECT COUNT(*) FROM market_listing_images i WHERE i.listing_id = l.id)::int AS images_count,
    (SELECT avg(o.unit_price_halalas) FROM market_listings o
      WHERE o.category_id = l.category_id AND o.unit = l.unit AND o.status = 'published' AND o.id <> l.id
      HAVING COUNT(*) >= 2) AS peer_avg_price`;
}

/** شروط ظهور الإعلان للعامة: منشور + بائع موثّق وغير موقوف */
export function publicListingWhere(q) {
  return q`l.status = 'published' AND co.status = 'verified' AND co.market_suspended_at IS NULL`;
}

// ——— البحث ———
function distanceExpr(q, lat, lng) {
  return q`(6371 * 2 * asin(sqrt(
    power(sin(radians(ci.lat - ${lat}) / 2), 2) +
    cos(radians(${lat})) * cos(radians(ci.lat)) * power(sin(radians(ci.lng - ${lng}) / 2), 2))))`;
}

export async function searchListings(p, { userId = null } = {}) {
  const q = sql;
  const category = p.category ? await findMarketCategory(p.category) : null;
  const city = p.city ? await findCity(p.city) : null;
  const tokens = p.q ? searchTokens(p.q) : [];

  let origin = null;
  if (p.lat != null && p.lng != null) origin = { lat: p.lat, lng: p.lng, source: 'device' };
  else if (city?.lat != null) origin = { lat: city.lat, lng: city.lng, source: 'city' };

  const where = [publicListingWhere(q)];
  if (category) where.push(q`l.category_id IN ${q(await categoryWithChildren(category.id))}`);
  if (city) where.push(q`l.city_id = ${city.id}`);
  if (p.minQty != null) where.push(q`l.quantity_available >= ${p.minQty}`);
  if (p.priceMin != null) where.push(q`l.unit_price_halalas >= ${Math.round(p.priceMin * 100)}`);
  if (p.priceMax != null) where.push(q`l.unit_price_halalas <= ${Math.round(p.priceMax * 100)}`);
  if (p.condition) where.push(q`l.condition = ${p.condition}`);
  if (p.unit) where.push(q`l.unit = ${p.unit}`);
  if (p.verified) where.push(q`co.cr_verified_at IS NOT NULL`);
  if (p.available) where.push(q`(l.available_from IS NULL OR l.available_from <= current_date) AND (l.available_until IS NULL OR l.available_until >= current_date)`);
  if (p.delivery === 'delivery') where.push(q`l.delivery_available`);
  if (p.delivery === 'pickup') where.push(q`l.pickup_available`);
  if (p.negotiable) where.push(q`l.price_negotiable`);
  if (tokens.length) {
    where.push(tokens.map((t) => q`l.search_text LIKE ${`%${escapeLike(t)}%`}`).reduce((a, b) => q`${a} AND ${b}`));
  }
  const whereSql = where.reduce((a, b) => q`${a} AND ${b}`);
  const score = tokens.length
    ? tokens.map((t) => q`(l.search_text LIKE ${`%${escapeLike(t)}%`})::int + (lower(l.title) LIKE ${`%${escapeLike(t)}%`})::int`).reduce((a, b) => q`${a} + ${b}`)
    : q`0`;
  const distance = origin ? q`CASE WHEN ci.lat IS NULL THEN NULL ELSE ${distanceExpr(q, origin.lat, origin.lng)} END` : q`NULL::float8`;

  const order = {
    newest: q`l.published_at DESC`,
    price_asc: q`l.unit_price_halalas ASC`,
    price_desc: q`l.unit_price_halalas DESC`,
    nearest: origin ? q`distance_km ASC NULLS LAST` : q`l.published_at DESC`,
    relevant: q`score DESC, (co.cr_verified_at IS NOT NULL) DESC, l.published_at DESC`,
  }[p.sort || 'relevant'];

  const [{ n: total }] = await q`
    SELECT COUNT(*)::int AS n FROM market_listings l JOIN companies co ON co.id = l.company_id WHERE ${whereSql}`;
  const rows = await q`
    SELECT ${listingSelect(q)}, ${score} AS score, ${distance} AS distance_km
    FROM market_listings l JOIN companies co ON co.id = l.company_id JOIN cities ci ON ci.id = l.city_id
    WHERE ${whereSql}
    ORDER BY ${order}, l.id DESC
    LIMIT ${PAGE_SIZE} OFFSET ${(p.page - 1) * PAGE_SIZE}`;

  const ids = rows.map((r) => r.id);
  const favs =
    userId && ids.length
      ? new Set((await q`SELECT listing_id FROM market_favorites WHERE user_id = ${userId} AND listing_id IN ${q(ids)}`).map((x) => x.listing_id))
      : new Set();

  return {
    total,
    page: p.page,
    pageSize: PAGE_SIZE,
    category: category ? categoryView(category) : null,
    city: city ? { id: city.id, slug: city.slug, nameAr: city.nameAr, nameEn: city.nameEn } : null,
    origin: origin ? { source: origin.source } : null,
    results: rows.map((r) =>
      listingCard(r, {
        isFavorite: favs.has(r.id),
        distanceKm: r.distance_km != null ? Math.round(r.distance_km) : null,
      })
    ),
  };
}
