import { sql, one } from '../db/index.js';
import { buildSearchText } from '../lib/text.js';
import { HttpError } from '../lib/errors.js';
import { publicUrl } from '../integrations/storage.js';
import { findCity } from './catalog.js';

/** تحديث نص البحث وأقل سعر للشركة (الاسم + الوصف + المدن والأحياء + الخدمات وكلماتها المفتاحية) */
export async function refreshCompanySearch(companyId, q = sql) {
  const c = await one(q`SELECT id, name, description, city_id FROM companies WHERE id = ${companyId}`);
  if (!c) return;
  const offerings = await q`
    SELECT cs.title, s.name_ar, s.name_en, s.keywords, t.name_ar AS t_ar, t.name_en AS t_en
    FROM company_services cs JOIN services s ON s.id = cs.service_id
    LEFT JOIN service_types t ON t.id = cs.service_type_id
    WHERE cs.company_id = ${companyId}`;
  const areas = await q`
    SELECT ci.name_ar, ci.name_en, a.name_ar AS area_ar, a.name_en AS area_en
    FROM company_service_areas sa JOIN cities ci ON ci.id = sa.city_id LEFT JOIN areas a ON a.id = sa.area_id
    WHERE sa.company_id = ${companyId}`;
  const city = c.city_id ? await findCity(c.city_id) : null;
  const text = buildSearchText(
    c.name,
    c.description,
    city ? [city.nameAr, city.nameEn] : [],
    areas.map((a) => [a.name_ar, a.name_en, a.area_ar, a.area_en]),
    offerings.map((o) => [o.title, o.name_ar, o.name_en, o.keywords, o.t_ar, o.t_en])
  ).slice(0, 8000);

  await q`
    UPDATE companies SET search_text = ${text},
      min_price = (SELECT MIN(COALESCE(p.amount_min, p.amount_max)) FROM prices p
                   JOIN company_services cs ON cs.id = p.company_service_id
                   WHERE cs.company_id = ${companyId} AND p.price_type <> 'quote'),
      updated_at = now()
    WHERE id = ${companyId}`;
}

/** إعادة حساب متوسط التقييم من التقييمات المنشورة فقط */
export async function refreshCompanyRating(companyId, q = sql) {
  await q`
    UPDATE companies c SET
      rating_avg = COALESCE((SELECT ROUND(AVG(rating), 2) FROM reviews WHERE company_id = c.id AND status = 'published'), 0),
      rating_count = (SELECT COUNT(*) FROM reviews WHERE company_id = c.id AND status = 'published')
    WHERE c.id = ${companyId}`;
}

export function maskName(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '—';
  if (parts.length === 1) return parts[0];
  let last = parts[parts.length - 1];
  if (last.startsWith('ال') && last.length > 3) last = last.slice(2); // "العتيبي" ← "ع."
  return `${parts[0]} ${last[0]}.`;
}

export function isPro(c) {
  return c.plan === 'pro' && !!c.plan_expires_at && new Date(c.plan_expires_at).getTime() > Date.now();
}

export function companyCard(row, extra = {}) {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    logo: publicUrl(row.logo),
    description: String(row.description || '').slice(0, 200),
    rating: Math.round((row.rating_avg || 0) * 10) / 10,
    ratingCount: row.rating_count || 0,
    crVerified: !!row.cr_verified_at,
    contactVerified: !!row.phone_verified_at,
    cityId: row.city_id,
    areaId: row.area_id,
    priceFrom: row.price_from ?? row.min_price ?? null,
    acceptsRequests: !!row.accepts_requests,
    foundedYear: row.founded_year,
    completedCount: row.completed_count || 0,
    phone: row.phone,
    whatsapp: row.whatsapp,
    status: row.status,
    ...extra,
  };
}

/** شروط اكتمال ملف الشركة قبل إرساله للمراجعة */
export async function companyCompleteness(company, q = sql) {
  const [{ offerings, hours, docs, areas }] = await q`
    SELECT
      (SELECT COUNT(*) FROM company_services WHERE company_id = ${company.id})::int AS offerings,
      (SELECT COUNT(*) FROM company_hours WHERE company_id = ${company.id})::int AS hours,
      (SELECT COUNT(*) FROM commercial_documents WHERE company_id = ${company.id} AND kind = 'cr' AND status <> 'rejected')::int AS docs,
      (SELECT COUNT(*) FROM company_service_areas WHERE company_id = ${company.id})::int AS areas`;
  const checks = {
    name: !!company.name,
    crDocument: docs > 0,
    logo: !!company.logo,
    city: !!company.city_id,
    phone: !!company.phone,
    description: String(company.description || '').length >= 30,
    offerings: offerings > 0,
    hours: hours > 0,
    areas: areas > 0,
  };
  const required = Object.keys(checks);
  return { checks, ready: required.every((k) => checks[k]), missing: required.filter((k) => !checks[k]) };
}

// ——— مسار التحقق من الشركة ———
// draft → submitted → under_review → verified | rejected ; rejected → submitted ; verified ⇄ suspended
export const COMPANY_TRANSITIONS = {
  submit: { actor: 'owner', from: ['draft', 'rejected'], to: 'submitted' },
  start_review: { actor: 'admin', from: ['submitted'], to: 'under_review', notice: 'company_review_started' },
  approve: { actor: 'admin', from: ['submitted', 'under_review'], to: 'verified', notice: 'company_verified' },
  reject: { actor: 'admin', from: ['submitted', 'under_review'], to: 'rejected', notice: 'company_rejected', needsReason: true },
  suspend: { actor: 'admin', from: ['verified', 'submitted', 'under_review'], to: 'suspended', notice: 'company_suspended', needsReason: true },
  reinstate: { actor: 'admin', from: ['suspended'], to: 'verified', notice: 'company_verified' },
};

/** سجل في company_verifications (يُستدعى داخل نفس المعاملة) */
export async function logVerification(q, companyId, { action, from = null, to = null, method = null, note = null, evidence = null, actorId = null }) {
  await q`
    INSERT INTO company_verifications (company_id, action, from_status, to_status, method, note, evidence, actor_id)
    VALUES (${companyId}, ${action}, ${from}, ${to}, ${method}, ${note}, ${evidence == null ? null : q.json(evidence)}, ${actorId})`;
}

/**
 * تنفيذ انتقال حالة مع قفل الصف ومنع الانتقالات غير المسموحة.
 * الموافقة تتطلب: سجل تجاري متحقق منه (واثق أو مراجعة وثيقة) + ملف مكتمل.
 */
export async function transitionCompany(q, companyId, action, { actorId, reason = null }) {
  const rule = COMPANY_TRANSITIONS[action];
  if (!rule) throw new HttpError(400, 'invalid_action');
  const c = await one(q`SELECT * FROM companies WHERE id = ${companyId} FOR UPDATE`);
  if (!c) throw new HttpError(404, 'not_found');
  if (!rule.from.includes(c.status)) throw new HttpError(409, 'invalid_transition', { status: c.status });
  if (rule.needsReason && !reason) throw new HttpError(422, 'validation_failed', { fields: { reason: 'required' } });

  if (rule.to === 'verified') {
    const completeness = await companyCompleteness(c, q);
    const checks = { crVerified: !!c.cr_verified_at, profileComplete: completeness.ready };
    if (!checks.crVerified || !checks.profileComplete) {
      throw new HttpError(409, 'verification_incomplete', { checks: { ...checks, missingProfile: completeness.missing } });
    }
  }
  if (rule.to === 'submitted') {
    const completeness = await companyCompleteness(c, q);
    if (!completeness.ready) throw new HttpError(422, 'profile_incomplete', { missing: completeness.missing });
  }

  await q`
    UPDATE companies SET
      status = ${rule.to},
      status_reason = ${rule.to === 'rejected' || rule.to === 'suspended' ? reason : null},
      submitted_at = CASE WHEN ${rule.to} = 'submitted' THEN now() ELSE submitted_at END,
      review_started_at = CASE WHEN ${rule.to} = 'under_review' THEN now() ELSE review_started_at END,
      verified_at = CASE WHEN ${rule.to} = 'verified' THEN COALESCE(verified_at, now()) ELSE verified_at END,
      updated_at = now()
    WHERE id = ${c.id}`;
  await logVerification(q, c.id, {
    action,
    from: c.status,
    to: rule.to,
    method: rule.actor === 'owner' ? 'owner' : 'manual',
    note: reason,
    actorId,
  });
  return { company: c, rule };
}
