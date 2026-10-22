import { sql, one } from '../db/index.js';
import { publicUrl } from '../integrations/storage.js';

// "نصائح فزعة": مقالات قصيرة. النص بصيغة بسيطة (فقرات، "## " عنوان، "- " قائمة) ويُعرض كنص فقط — لا HTML.

const WORDS_PER_MINUTE = 180;

export function readMinutes(text) {
  const words = String(text || '').split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / WORDS_PER_MINUTE));
}

/** بطاقة المقال في القوائم */
export function articleCard(a) {
  return {
    id: a.id,
    slug: a.slug,
    titleAr: a.title_ar,
    titleEn: a.title_en,
    excerptAr: a.excerpt_ar,
    excerptEn: a.excerpt_en,
    cover: publicUrl(a.cover),
    service: a.service_slug ? { slug: a.service_slug, nameAr: a.service_ar, nameEn: a.service_en, icon: a.service_icon } : null,
    status: a.status,
    publishedAt: a.published_at,
    readMinutes: readMinutes(a.body_ar),
  };
}

export function articleFull(a) {
  return { ...articleCard(a), bodyAr: a.body_ar, bodyEn: a.body_en, serviceId: a.service_id, updatedAt: a.updated_at };
}

const select = () => sql`
  SELECT a.*, s.slug AS service_slug, s.name_ar AS service_ar, s.name_en AS service_en, s.icon AS service_icon
  FROM articles a LEFT JOIN services s ON s.id = a.service_id`;

export async function listArticles({ page = 1, size = 12, serviceId = null, publishedOnly = true } = {}) {
  // دالة وليست قطعة SQL واحدة: كل استعلام يحتاج نسخته الخاصة
  const where = () => sql`
    ${publishedOnly ? sql`a.status = 'published' AND a.published_at <= now()` : sql`TRUE`}
    ${serviceId ? sql`AND a.service_id = ${serviceId}` : sql``}`;
  const [{ n: total }] = await sql`SELECT COUNT(*)::int AS n FROM articles a WHERE ${where()}`;
  const rows = await sql`
    ${select()} WHERE ${where()}
    ORDER BY ${publishedOnly ? sql`a.published_at DESC` : sql`a.status = 'draft' DESC, COALESCE(a.published_at, a.created_at) DESC`}, a.id DESC
    LIMIT ${size} OFFSET ${(page - 1) * size}`;
  return { total, page, pageSize: size, articles: rows.map(articleCard) };
}

export async function findArticle({ slug, id }, { publishedOnly = true } = {}) {
  return one(sql`
    ${select()} WHERE ${slug ? sql`a.slug = ${slug}` : sql`a.id = ${id}`}
    ${publishedOnly ? sql`AND a.status = 'published' AND a.published_at <= now()` : sql``}`);
}

/** مقالات مقترحة: نفس الخدمة أولًا ثم الأحدث */
export async function relatedArticles(a, limit = 3) {
  const rows = await sql`
    ${select()} WHERE a.status = 'published' AND a.published_at <= now() AND a.id <> ${a.id}
    ORDER BY (a.service_id IS NOT DISTINCT FROM ${a.service_id}) DESC, a.published_at DESC LIMIT ${limit}`;
  return rows.map(articleCard);
}
