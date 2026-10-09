import { Router } from 'express';
import { sql, one } from '../db/index.js';
import { HttpError, notFound, forbidden, badRequest } from '../lib/errors.js';
import { validate, parseOrThrow, z, zText, zOptText, zMobile, optional, zId, zRef, zPage } from '../lib/validation.js';
import { randomRef } from '../lib/crypto.js';
import { DAY } from '../lib/time.js';
import { saveImage, sendPrivateFile } from '../services/media.js';
import { storage, publicUrl } from '../integrations/storage.js';
import { notify } from '../services/notifications.js';
import { refreshCompanyRating } from '../services/companies.js';
import { findCity, findArea } from '../services/catalog.js';
import { features } from '../services/settings.js';
import { audit } from '../lib/audit.js';
import { requireAuth, requireRole, requireVerifiedEmail, requireFeature } from '../middleware/auth.js';
import { imageUpload } from '../middleware/upload.js';
import { limits } from '../middleware/security.js';

const r = Router();

// الحالات: جديد ← مقبول ← قيد التنفيذ ← مكتمل ← تقييم  (أو مرفوض / ملغي)
const TRANSITIONS = {
  company: {
    new: ['accepted', 'rejected'],
    accepted: ['in_progress', 'completed', 'cancelled'],
    in_progress: ['completed'],
  },
  customer: {
    new: ['cancelled'],
    accepted: ['cancelled'],
  },
};

const NOTIFY_CUSTOMER = {
  accepted: 'request_accepted',
  rejected: 'request_rejected',
  in_progress: 'request_in_progress',
  completed: 'request_completed',
  cancelled: 'request_cancelled_by_company',
};

const REVIEW_WINDOW_DAYS = 60;

/** تحميل الطلب مع التحقق أن المستخدم طرف فيه (العميل أو الشركة) — لا نكشف وجود الطلب لغيرهم */
async function loadRequestFor(req, ref, q = sql, { lock = false } = {}) {
  const row = await one(q`
    SELECT sr.*, c.name AS company_name, c.slug AS company_slug, c.owner_id AS company_owner, c.phone AS company_phone,
           c.whatsapp AS company_whatsapp, c.logo AS company_logo,
           u.name AS customer_name,
           s.slug AS service_slug, s.name_ar AS service_ar, s.name_en AS service_en,
           t.name_ar AS type_ar, t.name_en AS type_en
    FROM service_requests sr
    JOIN companies c ON c.id = sr.company_id
    JOIN users u ON u.id = sr.customer_id
    JOIN services s ON s.id = sr.service_id
    LEFT JOIN service_types t ON t.id = sr.service_type_id
    WHERE sr.ref = ${ref}
    ${lock ? q`FOR UPDATE OF sr` : q``}`);
  if (!row) throw notFound();
  const side =
    row.customer_id === req.user.id ? 'customer' : row.company_owner === req.user.id ? 'company' : req.user.role === 'admin' ? 'admin' : null;
  if (!side) throw notFound();
  return { row, side };
}

async function requestView(row, side) {
  // بيانات العميل الحساسة (العنوان والجوال) تظهر للشركة فقط بعد قبول الطلب
  const revealContact = side !== 'company' || ['accepted', 'in_progress', 'completed'].includes(row.status);
  const [events, attachments, review] = await Promise.all([
    sql`SELECT status, note, created_at FROM request_events WHERE request_id = ${row.id} ORDER BY id`,
    sql`SELECT id FROM request_attachments WHERE request_id = ${row.id} ORDER BY id`,
    one(sql`SELECT * FROM reviews WHERE request_id = ${row.id}`),
  ]);
  const f = await features();
  const completedAt = row.completed_at || row.updated_at;
  return {
    ref: row.ref,
    status: row.status,
    side,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    acceptedAt: row.accepted_at,
    completedAt: row.completed_at,
    service: { slug: row.service_slug, nameAr: row.service_ar, nameEn: row.service_en },
    serviceType: row.service_type_id ? { id: row.service_type_id, nameAr: row.type_ar, nameEn: row.type_en } : null,
    details: row.details,
    cityId: row.city_id,
    areaId: row.area_id,
    district: row.district,
    budget: row.budget,
    address: revealContact ? row.address : null,
    preferredDate: row.preferred_date,
    preferredTime: row.preferred_time,
    contactPhone: revealContact ? row.contact_phone : null,
    contactHidden: !revealContact,
    company: {
      name: row.company_name,
      slug: row.company_slug,
      logo: publicUrl(row.company_logo),
      phone: side === 'customer' ? row.company_phone : undefined,
      whatsapp: side === 'customer' ? row.company_whatsapp : undefined,
    },
    customer: side !== 'customer' ? { name: row.customer_name } : undefined,
    attachments: attachments.map((a) => `/api/requests/${row.ref}/attachments/${a.id}`),
    events: events.map((e) => ({ status: e.status, note: e.note, createdAt: e.created_at })),
    review: review
      ? {
          id: review.id,
          rating: review.rating,
          quality: review.quality,
          punctuality: review.punctuality,
          conduct: review.conduct,
          value: review.value,
          comment: review.comment,
          reply: review.reply,
          status: review.status,
          createdAt: review.created_at,
        }
      : null,
    canReview:
      f.reviews && side === 'customer' && row.status === 'completed' && !review && Date.now() - completedAt.getTime() < REVIEW_WINDOW_DAYS * DAY,
    allowedActions: side === 'admin' ? [] : TRANSITIONS[side]?.[row.status] || [],
  };
}

function listItem(row) {
  return {
    ref: row.ref,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    serviceAr: row.service_ar,
    serviceEn: row.service_en,
    companyName: row.company_name,
    companySlug: row.company_slug,
    customerName: row.customer_name,
    cityId: row.city_id,
    preferredDate: row.preferred_date,
    hasReview: !!row.review_id,
  };
}

// ——— إنشاء طلب خدمة (عميل بحساب مؤكد) ———
const createSchema = z.object({
  companyId: zId,
  serviceId: zId,
  serviceTypeId: optional(zId),
  details: zText(10, 2000),
  cityId: zId,
  areaId: optional(zId),
  district: zOptText(80),
  address: zOptText(300),
  budget: optional(z.coerce.number().min(0).max(1_000_000)),
  preferredDate: optional(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)),
  preferredTime: z.enum(['morning', 'afternoon', 'evening', 'any']).default('any'),
  contactPhone: zMobile,
});

r.post(
  '/',
  requireRole('customer'),
  requireVerifiedEmail,
  requireFeature('serviceRequests'),
  limits.write,
  imageUpload({ field: 'photos', maxFiles: 4, maxSizeMb: 6 }),
  async (req, res) => {
    const b = parseOrThrow(createSchema, req.body);

    const company = await one(sql`SELECT * FROM companies WHERE id = ${b.companyId} AND status = 'verified'`);
    if (!company) throw notFound();
    if (!company.accepts_requests) throw badRequest('company_not_accepting');

    const offers = await one(sql`SELECT 1 FROM company_services WHERE company_id = ${company.id} AND service_id = ${b.serviceId}`);
    if (!offers) throw new HttpError(422, 'validation_failed', { fields: { serviceId: 'service_not_offered' } });
    if (b.serviceTypeId && !(await one(sql`SELECT 1 FROM service_types WHERE id = ${b.serviceTypeId} AND service_id = ${b.serviceId}`))) {
      throw new HttpError(422, 'validation_failed', { fields: { serviceTypeId: 'invalid' } });
    }
    if (!(await findCity(b.cityId))) throw new HttpError(422, 'validation_failed', { fields: { cityId: 'invalid' } });
    if (b.areaId && !(await findArea(b.cityId, b.areaId))) throw new HttpError(422, 'validation_failed', { fields: { areaId: 'invalid' } });
    if (b.preferredDate) {
      const today = new Date().toISOString().slice(0, 10);
      const max = new Date(Date.now() + 120 * DAY).toISOString().slice(0, 10);
      if (b.preferredDate < today || b.preferredDate > max) throw new HttpError(422, 'validation_failed', { fields: { preferredDate: 'invalid_date' } });
    }

    // منع الإغراق: حد أقصى للطلبات المفتوحة
    const [{ same, fresh }] = await sql`
      SELECT COUNT(*) FILTER (WHERE company_id = ${company.id} AND status IN ('new', 'accepted', 'in_progress'))::int AS same,
             COUNT(*) FILTER (WHERE status = 'new')::int AS fresh
      FROM service_requests WHERE customer_id = ${req.user.id}`;
    if (same >= 3 || fresh >= 10) throw new HttpError(409, 'too_many_open_requests');

    const keys = [];
    try {
      for (const f of req.files || []) keys.push((await saveImage(f.buffer, 'requests', { visibility: 'private', maxSize: 1600 })).key);
      const ref = `SL-${randomRef(8)}`;
      const id = await sql.begin(async (tx) => {
        const [row] = await tx`
          INSERT INTO service_requests (ref, customer_id, company_id, service_id, service_type_id, details, city_id, area_id, district,
            address, budget, preferred_date, preferred_time, contact_phone)
          VALUES (${ref}, ${req.user.id}, ${company.id}, ${b.serviceId}, ${b.serviceTypeId}, ${b.details}, ${b.cityId}, ${b.areaId},
            ${b.district}, ${b.address}, ${b.budget}, ${b.preferredDate}, ${b.preferredTime}, ${b.contactPhone})
          RETURNING id`;
        await tx`INSERT INTO request_events (request_id, actor_id, status) VALUES (${row.id}, ${req.user.id}, 'new')`;
        for (const key of keys) await tx`INSERT INTO request_attachments (request_id, storage_key) VALUES (${row.id}, ${key})`;
        await notify(company.owner_id, 'request_new', { ref, company: company.name }, `/company/requests/${ref}`, { email: true }, tx);
        await audit(req, 'request.created', { targetType: 'request', targetId: row.id }, tx);
        return row.id;
      });
      res.status(201).json({ ref, id });
    } catch (err) {
      for (const key of keys) await storage.delete(key);
      throw err;
    }
  }
);

// ——— طلباتي (عميل) ———
r.get(
  '/mine',
  requireAuth,
  validate({ query: z.object({ status: z.enum(['open', 'completed', 'closed', 'all']).default('all'), page: zPage }) }),
  async (req, res) => {
    const { status, page } = req.v.query;
    const filter = {
      open: sql`AND sr.status IN ('new', 'accepted', 'in_progress')`,
      completed: sql`AND sr.status = 'completed'`,
      closed: sql`AND sr.status IN ('rejected', 'cancelled')`,
      all: sql``,
    };
    const size = 20;
    const [{ n: total }] = await sql`SELECT COUNT(*)::int AS n FROM service_requests sr WHERE sr.customer_id = ${req.user.id} ${filter[status]}`;
    const rows = await sql`
      SELECT sr.*, c.name AS company_name, c.slug AS company_slug, s.name_ar AS service_ar, s.name_en AS service_en, rv.id AS review_id
      FROM service_requests sr JOIN companies c ON c.id = sr.company_id JOIN services s ON s.id = sr.service_id
      LEFT JOIN reviews rv ON rv.request_id = sr.id
      WHERE sr.customer_id = ${req.user.id} ${filter[status]}
      ORDER BY sr.created_at DESC LIMIT ${size} OFFSET ${(page - 1) * size}`;
    res.json({ total, page, pageSize: size, requests: rows.map(listItem) });
  }
);

r.get('/:ref', requireAuth, validate({ params: z.object({ ref: zRef }) }), async (req, res) => {
  const { row, side } = await loadRequestFor(req, req.v.params.ref);
  res.json({ request: await requestView(row, side) });
});

// تحديث حالة الطلب (كل طرف له انتقالات محددة فقط)
r.post(
  '/:ref/status',
  requireAuth,
  limits.write,
  validate({
    params: z.object({ ref: zRef }),
    body: z.object({ status: z.enum(['accepted', 'rejected', 'in_progress', 'completed', 'cancelled']), note: zOptText(500) }),
  }),
  async (req, res) => {
    const next = req.v.body.status;
    const result = await sql.begin(async (tx) => {
      const { row, side } = await loadRequestFor(req, req.v.params.ref, tx, { lock: true });
      if (side === 'admin') throw forbidden();
      if (side === 'company') {
        const c = await one(tx`SELECT status FROM companies WHERE id = ${row.company_id}`);
        if (c.status === 'suspended') throw new HttpError(403, 'company_suspended');
      }
      const allowed = TRANSITIONS[side]?.[row.status] || [];
      if (!allowed.includes(next)) throw new HttpError(409, 'invalid_transition');

      await tx`
        UPDATE service_requests SET status = ${next}, updated_at = now(),
          accepted_at = CASE WHEN ${next} = 'accepted' THEN now() ELSE accepted_at END,
          completed_at = CASE WHEN ${next} = 'completed' THEN now() ELSE completed_at END
        WHERE id = ${row.id}`;
      await tx`INSERT INTO request_events (request_id, actor_id, status, note) VALUES (${row.id}, ${req.user.id}, ${next}, ${req.v.body.note})`;
      if (side === 'company') {
        await tx`
          UPDATE companies SET last_active_at = now(),
            completed_count = completed_count + ${next === 'completed' ? 1 : 0}
          WHERE id = ${row.company_id}`;
        await notify(row.customer_id, NOTIFY_CUSTOMER[next], { ref: row.ref, company: row.company_name }, `/account/requests/${row.ref}`, { email: true }, tx);
      } else {
        await notify(row.company_owner, 'request_cancelled', { ref: row.ref }, `/company/requests/${row.ref}`, { email: true }, tx);
      }
      await audit(req, 'request.status', { targetType: 'request', targetId: row.id, meta: { from: row.status, to: next } }, tx);
      return row.ref;
    });
    const fresh = await loadRequestFor(req, result);
    res.json({ request: await requestView(fresh.row, fresh.side) });
  }
);

// مرفقات الطلب: خاصة، لا تُعرض إلا لأطراف الطلب
r.get('/:ref/attachments/:id', requireAuth, validate({ params: z.object({ ref: zRef, id: zId }) }), async (req, res) => {
  const { row } = await loadRequestFor(req, req.v.params.ref);
  const att = await one(sql`SELECT storage_key FROM request_attachments WHERE id = ${req.v.params.id} AND request_id = ${row.id}`);
  if (!att) throw notFound();
  await sendPrivateFile(res, att.storage_key, { mime: 'image/webp' });
});

// ——— التقييم الموثّق (بعد إكمال الطلب فقط، مرة واحدة) ———
const star = z.coerce.number().int().min(1).max(5);
r.post(
  '/:ref/review',
  requireAuth,
  requireVerifiedEmail,
  requireFeature('reviews'),
  limits.write,
  validate({
    params: z.object({ ref: zRef }),
    body: z.object({ quality: star, punctuality: star, conduct: star, value: star, comment: zOptText(1500) }),
  }),
  async (req, res) => {
    const b = req.v.body;
    const rating = Math.round(((b.quality + b.punctuality + b.conduct + b.value) / 4) * 100) / 100;
    await sql.begin(async (tx) => {
      const { row, side } = await loadRequestFor(req, req.v.params.ref, tx, { lock: true });
      if (side !== 'customer') throw forbidden();
      const completedAt = row.completed_at || row.updated_at;
      if (row.status !== 'completed' || Date.now() - completedAt.getTime() >= REVIEW_WINDOW_DAYS * DAY) throw new HttpError(409, 'cannot_review');
      try {
        await tx`
          INSERT INTO reviews (request_id, company_id, customer_id, quality, punctuality, conduct, value, rating, comment)
          VALUES (${row.id}, ${row.company_id}, ${req.user.id}, ${b.quality}, ${b.punctuality}, ${b.conduct}, ${b.value}, ${rating}, ${b.comment})`;
      } catch (err) {
        if (err.code === '23505') throw new HttpError(409, 'cannot_review'); // تقييم موجود مسبقًا لنفس الطلب
        throw err;
      }
      await refreshCompanyRating(row.company_id, tx);
      await notify(row.company_owner, 'review_new', { ref: row.ref, rating }, '/company/reviews', {}, tx);
      await audit(req, 'review.created', { targetType: 'request', targetId: row.id, meta: { rating } }, tx);
    });
    res.status(201).json({ ok: true });
  }
);

export default r;
