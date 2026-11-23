import crypto from 'node:crypto';
import { sql, one } from '../db/index.js';
import { HttpError, notFound } from '../lib/errors.js';
import { publicUrl } from '../integrations/storage.js';

/*
  "سجل الصيانة": كل الخدمات اللي خلصت للعميل (التاريخ، الخدمة، الشركة، الضمان، والتقييم).
  يقدر يطبعه أو يشاركه برابط عام (يختار خدمات معيّنة، مثلًا السيارة بس) — الرابط ما فيه اسمه ولا جواله ولا عنوانه ولا الأسعار.
*/
const MAX_SHARES = 10;

export async function historyItems(userId, serviceIds = null) {
  const rows = await sql`
    SELECT sr.ref, sr.completed_at, sr.warranty_days, s.id AS service_id, s.name_ar, s.name_en, s.icon,
           st.name_ar AS type_ar, st.name_en AS type_en, c.name AS company, c.slug, c.logo,
           COALESCE(sr.quote_amount, sr.package_amount)::float8 AS amount, rv.rating::float8 AS rating
    FROM service_requests sr JOIN services s ON s.id = sr.service_id JOIN companies c ON c.id = sr.company_id
    LEFT JOIN service_types st ON st.id = sr.service_type_id
    LEFT JOIN reviews rv ON rv.request_id = sr.id AND rv.status = 'published'
    WHERE sr.customer_id = ${userId} AND sr.status = 'completed'
      ${serviceIds?.length ? sql`AND sr.service_id IN ${sql(serviceIds)}` : sql``}
    ORDER BY sr.completed_at DESC LIMIT 300`;
  return rows.map((r) => ({
    ref: r.ref,
    completedAt: r.completed_at,
    warrantyDays: r.warranty_days || 0,
    service: { id: r.service_id, nameAr: r.name_ar, nameEn: r.name_en, icon: r.icon },
    type: r.type_ar ? { nameAr: r.type_ar, nameEn: r.type_en } : null,
    company: { name: r.company, slug: r.slug, logo: publicUrl(r.logo) },
    amount: r.amount,
    rating: r.rating,
  }));
}

export const shareView = (s, appUrl) => ({ id: s.id, title: s.title, serviceIds: s.service_ids || [], views: s.views, url: `${appUrl}/history/${s.token}`, createdAt: s.created_at });

export async function createShare(userId, { title, serviceIds }) {
  const [{ n }] = await sql`SELECT COUNT(*)::int AS n FROM history_shares WHERE user_id = ${userId} AND revoked_at IS NULL`;
  if (n >= MAX_SHARES) throw new HttpError(409, 'too_many_shares');
  const [s] = await sql`
    INSERT INTO history_shares (token, user_id, title, service_ids) VALUES (${crypto.randomBytes(16).toString('hex')}, ${userId}, ${title}, ${serviceIds?.length ? serviceIds : null})
    RETURNING *`;
  return s;
}

/** الرابط العام: بدون رقم الطلب ولا المبالغ */
export async function publicHistory(token) {
  if (!/^[a-f0-9]{32}$/.test(token)) throw notFound();
  // صاحب السجل لازم يكون حسابه شغّال: الموقوف أو المحذوف رابطه يموت حتى لو ما انلغى
  const s = await one(sql`
    UPDATE history_shares hs SET views = views + 1 FROM users u
    WHERE hs.token = ${token} AND hs.revoked_at IS NULL AND u.id = hs.user_id AND u.status = 'active' RETURNING hs.*`);
  if (!s) throw notFound();
  const items = (await historyItems(s.user_id, s.service_ids)).map(({ ref: _ref, amount: _amount, ...rest }) => rest);
  return { title: s.title, createdAt: s.created_at, items };
}
