import { Router } from 'express';
import { sql, one } from '../db/index.js';
import { config } from '../config.js';
import { HttpError, notFound, badRequest, conflict } from '../lib/errors.js';
import { validate, parseOrThrow, z, zText, zOptText, zPhone, zMobile, zEmail, zUrl, optional, zId, zPage } from '../lib/validation.js';
import { randomDigits, randomSlug, hmac, safeEqual } from '../lib/crypto.js';
import { isSaudiMobile } from '../lib/phone.js';
import { riyadhNow, MINUTE, DAY, addMs } from '../lib/time.js';
import { audit } from '../lib/audit.js';
import { lookupCommercialRegistration, isValidCrNumber, wathqConfigured } from '../integrations/wathq.js';
import { sendSms, smsConfigured } from '../integrations/sms.js';
import { moyasarStatus } from '../integrations/moyasar.js';
import { storage, publicUrl } from '../integrations/storage.js';
import { saveImage, saveCompanyDocument, sendPrivateFile } from '../services/media.js';
import { notifyAdmins, notify } from '../services/notifications.js';
import { findCity, findArea, findService } from '../services/catalog.js';
import { refreshCompanySearch, companyCompleteness, transitionCompany, logVerification } from '../services/companies.js';
import {
  effectivePlan, limitFor, listPlans, planView, createCheckout, verifyPayment, paymentView, companyPayments, setCancelAtPeriodEnd,
} from '../services/billing.js';
import { features } from '../services/settings.js';
import { requireRole, requireVerifiedEmail } from '../middleware/auth.js';
import { imageUpload, documentUpload } from '../middleware/upload.js';
import { limits } from '../middleware/security.js';

const r = Router();
r.use(requireRole('company'));

export const PAYMENT_METHODS = ['cash', 'mada', 'card', 'apple_pay', 'stc_pay', 'bank_transfer', 'tabby', 'tamara'];
const RESERVED_SLUGS = new Set(['admin', 'api', 'company', 'companies', 'search', 'login', 'register', 'account', 'uploads', 'new', 'edit', 'sallah', 'salah']);

/** شركة المستخدم الحالي فقط — كل عمليات هذا الملف مقيدة بها (لا يُقبل معرّف شركة من الواجهة) */
async function getOwnCompany(req, { required = true, q = sql, lock = false } = {}) {
  const company = await one(q`SELECT * FROM companies WHERE owner_id = ${req.user.id} ${lock ? q`FOR UPDATE` : q``}`);
  if (!company && required) throw new HttpError(404, 'company_not_created');
  return company;
}

function assertEditable(c) {
  if (c.status === 'suspended') throw new HttpError(403, 'company_suspended');
}

async function billingSummary(c) {
  const plan = await effectivePlan(c);
  const [{ photos, services }] = await sql`
    SELECT (SELECT COUNT(*) FROM portfolio_images WHERE company_id = ${c.id})::int AS photos,
           (SELECT COUNT(*) FROM company_services WHERE company_id = ${c.id})::int AS services`;
  return { ...plan, usage: { photos, services } };
}

async function ownView(c) {
  const [hours, areas, documents, history] = await Promise.all([
    sql`SELECT day, opens, closes, is_closed FROM company_hours WHERE company_id = ${c.id} ORDER BY day`,
    sql`SELECT city_id, area_id FROM company_service_areas WHERE company_id = ${c.id} ORDER BY city_id, area_id NULLS FIRST`,
    sql`SELECT id, kind, mime, size_bytes, status, review_note, scan_status, created_at FROM commercial_documents WHERE company_id = ${c.id} ORDER BY id DESC`,
    sql`SELECT action, from_status, to_status, method, note, created_at FROM company_verifications WHERE company_id = ${c.id} ORDER BY id DESC LIMIT 30`,
  ]);
  return {
    id: c.id,
    slug: c.slug,
    name: c.name,
    status: c.status,
    statusReason: c.status_reason,
    crNumber: c.cr_number,
    crLegalName: c.cr_legal_name,
    crStatus: c.cr_status,
    crExpiry: c.cr_expiry,
    crActivities: c.cr_activities || [],
    crVerified: !!c.cr_verified_at,
    crVerifiedAt: c.cr_verified_at,
    crVerifyMethod: c.cr_verify_method,
    description: c.description,
    logo: publicUrl(c.logo),
    phone: c.phone,
    phoneVerified: !!c.phone_verified_at,
    contactVerified: !!c.phone_verified_at,
    phoneIsMobile: isSaudiMobile(c.phone),
    whatsapp: c.whatsapp,
    email: c.email,
    website: c.website,
    socials: c.socials || {},
    cityId: c.city_id,
    areaId: c.area_id,
    address: c.address,
    lat: c.lat,
    lng: c.lng,
    foundedYear: c.founded_year,
    paymentMethods: c.payment_methods || [],
    acceptsRequests: c.accepts_requests,
    rating: c.rating_avg,
    ratingCount: c.rating_count,
    submittedAt: c.submitted_at,
    reviewStartedAt: c.review_started_at,
    verifiedAt: c.verified_at,
    hours: hours.map((h) => ({ day: h.day, opens: h.opens, closes: h.closes, isClosed: h.is_closed })),
    serviceAreas: areas.map((a) => ({ cityId: a.city_id, areaId: a.area_id })),
    documents: documents.map((d) => ({
      id: d.id,
      kind: d.kind,
      mime: d.mime,
      size: d.size_bytes,
      status: d.status,
      note: d.review_note,
      scanStatus: d.scan_status,
      createdAt: d.created_at,
    })),
    verificationHistory: history.map((h) => ({ action: h.action, from: h.from_status, to: h.to_status, method: h.method, note: h.note, createdAt: h.created_at })),
    billing: await billingSummary(c),
    createdAt: c.created_at,
  };
}

async function fullResponse(req) {
  const c = await getOwnCompany(req);
  return { company: await ownView(c), completeness: await companyCompleteness(c) };
}

r.get('/', async (req, res) => {
  const c = await getOwnCompany(req, { required: false });
  const gateway = moyasarStatus();
  res.json({
    company: c ? await ownView(c) : null,
    completeness: c ? await companyCompleteness(c) : null,
    integrations: { wathq: wathqConfigured(), sms: smsConfigured(), payments: gateway.configured },
  });
});

// ——— الخطوة 1: فحص رقم السجل التجاري ———
const crSchema = z.object({ crNumber: z.string().trim().refine(isValidCrNumber, { message: 'invalid_cr' }) });

async function crTakenBy(crNumber, excludeCompanyId = 0) {
  return one(sql`SELECT id FROM companies WHERE cr_number = ${crNumber} AND id <> ${excludeCompanyId}`);
}

function assertWathqResult(cr) {
  if (cr.mode === 'wathq' && !cr.found) {
    throw new HttpError(422, 'validation_failed', { fields: { crNumber: cr.reason === 'needs_unified_number' ? 'cr_needs_unified' : 'cr_not_found' } });
  }
  if (cr.mode === 'wathq' && cr.found && !cr.active) throw new HttpError(422, 'validation_failed', { fields: { crNumber: 'cr_inactive' } });
}

r.post('/cr-lookup', limits.otp, validate({ body: crSchema }), async (req, res) => {
  const { crNumber } = req.v.body;
  if (await crTakenBy(crNumber)) throw conflict('cr_taken', { fields: { crNumber: 'cr_taken' } });
  const result = await lookupCommercialRegistration(crNumber);
  await audit(req, 'company.cr_lookup', { meta: { mode: result.mode, found: result.found ?? null } });
  res.json({ result });
});

// ——— الخطوة 2: إنشاء ملف الشركة (مسودة — لا تظهر للعامة حتى تتحقق الإدارة) ———
r.post(
  '/',
  requireVerifiedEmail,
  limits.write,
  validate({ body: crSchema.extend({ name: zText(2, 100), cityId: zId, phone: zPhone }) }),
  async (req, res) => {
    const b = req.v.body;
    if (!(await features()).companyRegistration) throw new HttpError(403, 'registration_closed');
    if (await getOwnCompany(req, { required: false })) throw conflict('company_exists');
    if (!(await findCity(b.cityId))) throw new HttpError(422, 'validation_failed', { fields: { cityId: 'invalid' } });
    if (await crTakenBy(b.crNumber)) throw conflict('cr_taken', { fields: { crNumber: 'cr_taken' } });

    // التحقق يتم في الخادم دائمًا ولا نعتمد على نتيجة أرسلتها الواجهة
    const cr = await lookupCommercialRegistration(b.crNumber);
    assertWathqResult(cr);
    const verified = cr.mode === 'wathq' && cr.found && cr.active;

    let slug;
    do slug = randomSlug(8);
    while (await one(sql`SELECT 1 FROM companies WHERE slug = ${slug}`));

    try {
      await sql.begin(async (tx) => {
        const [c] = await tx`
          INSERT INTO companies (owner_id, slug, name, cr_number, cr_legal_name, cr_status, cr_expiry, cr_activities, cr_checked_at,
            cr_verified_at, cr_verify_method, phone, city_id, email)
          VALUES (${req.user.id}, ${slug}, ${b.name}, ${b.crNumber}, ${cr.legalName ?? b.name}, ${cr.status ?? null}, ${cr.expiryDate ?? null},
            ${tx.json(cr.activities || [])}, ${cr.mode === 'wathq' ? new Date() : null}, ${verified ? new Date() : null},
            ${verified ? 'wathq' : null}, ${b.phone}, ${b.cityId}, ${req.user.email})
          RETURNING id`;
        await tx`INSERT INTO company_service_areas (company_id, city_id) VALUES (${c.id}, ${b.cityId})`;
        // ساعات عمل افتراضية: السبت–الخميس 8 صباحًا–10 مساءً، الجمعة مغلق (تعدلها الشركة)
        for (let day = 0; day < 7; day++) {
          await tx`
            INSERT INTO company_hours (company_id, day, opens, closes, is_closed)
            VALUES (${c.id}, ${day}, ${day === 5 ? null : '08:00'}, ${day === 5 ? null : '22:00'}, ${day === 5})`;
        }
        await logVerification(tx, c.id, { action: 'created', to: 'draft', method: 'owner', actorId: req.user.id });
        if (cr.mode === 'wathq') {
          await logVerification(tx, c.id, {
            action: verified ? 'cr_verified' : 'cr_check_failed',
            method: 'wathq',
            evidence: { status: cr.status, legalName: cr.legalName, expiryDate: cr.expiryDate },
          });
        }
        await refreshCompanySearch(c.id, tx);
        await audit(req, 'company.created', { targetType: 'company', targetId: c.id, meta: { crVerified: verified, mode: cr.mode } }, tx);
      });
    } catch (err) {
      if (err.code === '23505') throw conflict('cr_taken', { fields: { crNumber: 'cr_taken' } });
      throw err;
    }
    res.status(201).json(await fullResponse(req));
  }
);

// ——— تعديل بيانات الشركة ———
const socialsSchema = z
  .object({ x: optional(zUrl), instagram: optional(zUrl), snapchat: optional(zUrl), tiktok: optional(zUrl), linkedin: optional(zUrl) })
  .partial();

const year = new Date().getUTCFullYear();
const patchSchema = z
  .object({
    name: zText(2, 100),
    slug: z.string().trim().toLowerCase().regex(/^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/, { message: 'invalid_slug' }),
    description: zText(0, 3000),
    phone: zPhone,
    whatsapp: optional(zMobile),
    email: optional(zEmail),
    website: optional(zUrl),
    socials: socialsSchema,
    cityId: zId,
    areaId: optional(zId),
    address: zOptText(300),
    lat: z.coerce.number().min(15).max(33).nullable(),
    lng: z.coerce.number().min(34).max(57).nullable(),
    foundedYear: z.coerce.number().int().min(1900).max(year).nullable(),
    paymentMethods: z.array(z.enum(PAYMENT_METHODS)).max(PAYMENT_METHODS.length),
    acceptsRequests: z.boolean(),
  })
  .partial();

r.patch('/', limits.write, validate({ body: patchSchema }), async (req, res) => {
  const c = await getOwnCompany(req);
  assertEditable(c);
  const b = req.v.body;
  const fields = {};

  if (b.name !== undefined && b.name !== c.name) {
    // بعد الإرسال للمراجعة لا يتغير الاسم إلا عبر الإدارة (حماية من انتحال الهوية)
    if (['submitted', 'under_review', 'verified'].includes(c.status)) throw new HttpError(422, 'validation_failed', { fields: { name: 'name_locked' } });
    fields.name = b.name;
  }
  if (b.slug !== undefined && b.slug !== c.slug) {
    if (RESERVED_SLUGS.has(b.slug) || (await one(sql`SELECT 1 FROM companies WHERE slug = ${b.slug} AND id <> ${c.id}`))) {
      throw new HttpError(422, 'validation_failed', { fields: { slug: 'slug_taken' } });
    }
    fields.slug = b.slug;
  }
  if (b.description !== undefined) fields.description = b.description;
  if (b.phone !== undefined && b.phone !== c.phone) {
    fields.phone = b.phone;
    fields.phone_verified_at = null; // رقم جديد يحتاج تحققًا جديدًا
  }
  if (b.whatsapp !== undefined) fields.whatsapp = b.whatsapp;
  if (b.email !== undefined) fields.email = b.email;
  if (b.website !== undefined) fields.website = b.website;
  if (b.socials !== undefined) fields.socials = sql.json(Object.fromEntries(Object.entries(b.socials).filter(([, v]) => v)));
  const cityId = b.cityId ?? c.city_id;
  if (b.cityId !== undefined) {
    if (!(await findCity(b.cityId))) throw new HttpError(422, 'validation_failed', { fields: { cityId: 'invalid' } });
    fields.city_id = b.cityId;
    if (b.cityId !== c.city_id && b.areaId === undefined) fields.area_id = null;
  }
  if (b.areaId !== undefined) {
    if (b.areaId && !(await findArea(cityId, b.areaId))) throw new HttpError(422, 'validation_failed', { fields: { areaId: 'invalid' } });
    fields.area_id = b.areaId;
  }
  if (b.address !== undefined) fields.address = b.address;
  if (b.lat !== undefined || b.lng !== undefined) {
    const lat = b.lat ?? null;
    const lng = b.lng ?? null;
    if ((lat == null) !== (lng == null)) throw new HttpError(422, 'validation_failed', { fields: { lat: 'invalid' } });
    fields.lat = lat;
    fields.lng = lng;
  }
  if (b.foundedYear !== undefined) fields.founded_year = b.foundedYear;
  if (b.paymentMethods !== undefined) fields.payment_methods = sql.json([...new Set(b.paymentMethods)]);
  if (b.acceptsRequests !== undefined) fields.accepts_requests = b.acceptsRequests;

  const keys = Object.keys(fields);
  if (keys.length) {
    await sql.begin(async (tx) => {
      await tx`UPDATE companies SET ${tx(fields, ...keys)}, updated_at = now(), last_active_at = now() WHERE id = ${c.id}`;
      if (fields.city_id) {
        await tx`
          INSERT INTO company_service_areas (company_id, city_id) SELECT ${c.id}, ${fields.city_id}
          WHERE NOT EXISTS (SELECT 1 FROM company_service_areas WHERE company_id = ${c.id} AND city_id = ${fields.city_id})`;
      }
      await refreshCompanySearch(c.id, tx);
      await audit(req, 'company.updated', { targetType: 'company', targetId: c.id, meta: { fields: keys } }, tx);
    });
  }
  res.json(await fullResponse(req));
});

// ساعات العمل
const timeRe = /^([01]\d|2[0-3]):[0-5]\d$/;
r.put(
  '/hours',
  limits.write,
  validate({
    body: z.object({
      hours: z
        .array(
          z.object({
            day: z.number().int().min(0).max(6),
            isClosed: z.boolean(),
            opens: z.string().regex(timeRe).nullable().optional(),
            closes: z.string().regex(/^(([01]\d|2[0-3]):[0-5]\d|24:00)$/).nullable().optional(),
          })
        )
        .length(7),
    }),
  }),
  async (req, res) => {
    const c = await getOwnCompany(req);
    assertEditable(c);
    if (new Set(req.v.body.hours.map((h) => h.day)).size !== 7) throw badRequest('invalid_hours');
    for (const h of req.v.body.hours) {
      if (!h.isClosed && (!h.opens || !h.closes || h.opens === h.closes)) {
        throw new HttpError(422, 'validation_failed', { fields: { [`hours.${h.day}`]: 'invalid_hours' } });
      }
    }
    await sql.begin(async (tx) => {
      await tx`DELETE FROM company_hours WHERE company_id = ${c.id}`;
      for (const h of req.v.body.hours) {
        await tx`
          INSERT INTO company_hours (company_id, day, opens, closes, is_closed)
          VALUES (${c.id}, ${h.day}, ${h.isClosed ? null : h.opens}, ${h.isClosed ? null : h.closes}, ${h.isClosed})`;
      }
    });
    res.json(await fullResponse(req));
  }
);

// المناطق التي تخدمها الشركة: مدينة كاملة أو أحياء محددة داخلها
r.put(
  '/areas',
  limits.write,
  validate({
    body: z.object({
      areas: z.array(z.object({ cityId: zId, areaIds: z.array(zId).max(60).default([]) })).min(1).max(30),
    }),
  }),
  async (req, res) => {
    const c = await getOwnCompany(req);
    assertEditable(c);
    const rows = [];
    const seen = new Set();
    for (const entry of req.v.body.areas) {
      if (seen.has(entry.cityId)) continue;
      seen.add(entry.cityId);
      const city = await findCity(entry.cityId);
      if (!city) throw new HttpError(422, 'validation_failed', { fields: { areas: 'invalid' } });
      const areaIds = [...new Set(entry.areaIds)];
      if (!areaIds.length) rows.push({ cityId: city.id, areaId: null });
      for (const areaId of areaIds) {
        if (!city.areas.some((a) => a.id === areaId)) throw new HttpError(422, 'validation_failed', { fields: { areas: 'invalid' } });
        rows.push({ cityId: city.id, areaId });
      }
    }
    if (rows.length > 200) throw new HttpError(422, 'validation_failed', { fields: { areas: 'too_many' } });
    await sql.begin(async (tx) => {
      await tx`DELETE FROM company_service_areas WHERE company_id = ${c.id}`;
      for (const row of rows) await tx`INSERT INTO company_service_areas (company_id, city_id, area_id) VALUES (${c.id}, ${row.cityId}, ${row.areaId})`;
      await refreshCompanySearch(c.id, tx);
    });
    res.json(await fullResponse(req));
  }
);

// الشعار
r.post('/logo', limits.upload, imageUpload({ field: 'logo', maxFiles: 1, maxSizeMb: 4 }), async (req, res) => {
  const c = await getOwnCompany(req);
  assertEditable(c);
  if (!req.file) throw badRequest('file_required');
  const img = await saveImage(req.file.buffer, 'logos', { maxSize: 400, quality: 85 });
  await sql`UPDATE companies SET logo = ${img.key}, updated_at = now() WHERE id = ${c.id}`;
  await storage.delete(c.logo);
  res.json({ logo: publicUrl(img.key) });
});

r.delete('/logo', async (req, res) => {
  const c = await getOwnCompany(req);
  await sql`UPDATE companies SET logo = NULL, updated_at = now() WHERE id = ${c.id}`;
  await storage.delete(c.logo);
  res.status(204).end();
});

// ——— الخدمات والأسعار ———
const priceSchema = z
  .object({
    label: zOptText(60),
    priceType: z.enum(['fixed', 'from', 'range', 'quote']),
    min: z.coerce.number().min(0).max(1_000_000).nullable().optional(),
    max: z.coerce.number().min(0).max(1_000_000).nullable().optional(),
    unit: zOptText(30),
  })
  .superRefine((p, ctx) => {
    if (p.priceType !== 'quote' && p.min == null) ctx.addIssue({ code: 'custom', path: ['min'], message: 'required' });
    if (p.priceType === 'range' && (p.max == null || p.max < (p.min ?? 0))) ctx.addIssue({ code: 'custom', path: ['max'], message: 'invalid_range' });
  });

const offeringSchema = z.object({
  serviceId: zId,
  serviceTypeId: optional(zId),
  title: zText(2, 100),
  description: zOptText(600),
  duration: zOptText(60),
  prices: z.array(priceSchema).min(1).max(10),
});

function normalizedPrice(p) {
  if (p.priceType === 'quote') return [null, null];
  if (p.priceType === 'range') return [p.min, p.max];
  return [p.min, null];
}

async function checkOfferingRefs(o) {
  const svc = await findService(o.serviceId);
  if (!svc) throw new HttpError(422, 'validation_failed', { fields: { serviceId: 'invalid' } });
  if (o.serviceTypeId && !svc.types.some((t) => t.id === o.serviceTypeId)) {
    throw new HttpError(422, 'validation_failed', { fields: { serviceTypeId: 'invalid' } });
  }
}

async function writePrices(tx, offeringId, prices) {
  await tx`DELETE FROM prices WHERE company_service_id = ${offeringId}`;
  for (const [i, p] of prices.entries()) {
    const [min, max] = normalizedPrice(p);
    await tx`
      INSERT INTO prices (company_service_id, label, price_type, amount_min, amount_max, unit, sort_order)
      VALUES (${offeringId}, ${p.label}, ${p.priceType}, ${min}, ${max}, ${p.unit}, ${i})`;
  }
}

async function listOfferings(companyId) {
  const [rows, prices] = await Promise.all([
    sql`SELECT * FROM company_services WHERE company_id = ${companyId} ORDER BY sort_order, id`,
    sql`SELECT p.* FROM prices p JOIN company_services cs ON cs.id = p.company_service_id WHERE cs.company_id = ${companyId} ORDER BY p.sort_order, p.id`,
  ]);
  return rows.map((o) => ({
    id: o.id,
    serviceId: o.service_id,
    serviceTypeId: o.service_type_id,
    title: o.title,
    description: o.description,
    duration: o.duration,
    prices: prices
      .filter((p) => p.company_service_id === o.id)
      .map((p) => ({ id: p.id, label: p.label, priceType: p.price_type, min: p.amount_min, max: p.amount_max, unit: p.unit })),
  }));
}

r.get('/offerings', async (req, res) => {
  const c = await getOwnCompany(req);
  res.json({ offerings: await listOfferings(c.id) });
});

r.post('/offerings', limits.write, validate({ body: offeringSchema }), async (req, res) => {
  const o = req.v.body;
  await checkOfferingRefs(o);
  await sql.begin(async (tx) => {
    // قفل صف الشركة: يمنع تجاوز حد الباقة بطلبات متزامنة
    const c = await getOwnCompany(req, { q: tx, lock: true });
    assertEditable(c);
    const [{ n }] = await tx`SELECT COUNT(*)::int AS n FROM company_services WHERE company_id = ${c.id}`;
    const plan = await effectivePlan(c, tx);
    const max = limitFor(plan, 'services');
    if (n >= max) throw conflict('plan_limit_services', { max, plan: plan.plan });
    const [row] = await tx`
      INSERT INTO company_services (company_id, service_id, service_type_id, title, description, duration, sort_order)
      VALUES (${c.id}, ${o.serviceId}, ${o.serviceTypeId}, ${o.title}, ${o.description ?? ''}, ${o.duration}, ${n})
      RETURNING id`;
    await writePrices(tx, row.id, o.prices);
    await refreshCompanySearch(c.id, tx);
  });
  const c = await getOwnCompany(req);
  res.status(201).json({ offerings: await listOfferings(c.id) });
});

r.patch('/offerings/:id', limits.write, validate({ params: z.object({ id: zId }), body: offeringSchema }), async (req, res) => {
  const o = req.v.body;
  await checkOfferingRefs(o);
  const c = await getOwnCompany(req);
  assertEditable(c);
  await sql.begin(async (tx) => {
    const updated = await tx`
      UPDATE company_services SET service_id = ${o.serviceId}, service_type_id = ${o.serviceTypeId}, title = ${o.title},
        description = ${o.description ?? ''}, duration = ${o.duration}, updated_at = now()
      WHERE id = ${req.v.params.id} AND company_id = ${c.id} RETURNING id`;
    if (!updated.count) throw notFound();
    await writePrices(tx, req.v.params.id, o.prices);
    await refreshCompanySearch(c.id, tx);
  });
  res.json({ offerings: await listOfferings(c.id) });
});

r.delete('/offerings/:id', validate({ params: z.object({ id: zId }) }), async (req, res) => {
  const c = await getOwnCompany(req);
  await sql.begin(async (tx) => {
    const del = await tx`DELETE FROM company_services WHERE id = ${req.v.params.id} AND company_id = ${c.id} RETURNING id`;
    if (!del.count) throw notFound();
    await refreshCompanySearch(c.id, tx);
  });
  res.status(204).end();
});

// ——— معرض الأعمال (حد الصور يُفرض في الخادم حسب الباقة) ———
async function listGallery(companyId) {
  const rows = await sql`SELECT id, storage_key, caption, kind, width, height FROM portfolio_images WHERE company_id = ${companyId} ORDER BY sort_order, id`;
  return rows.map((g) => ({ id: g.id, url: publicUrl(g.storage_key), caption: g.caption, kind: g.kind, width: g.width, height: g.height }));
}

r.get('/gallery', async (req, res) => {
  const c = await getOwnCompany(req);
  const plan = await effectivePlan(c);
  res.json({ gallery: await listGallery(c.id), limit: limitFor(plan, 'photos'), plan: plan.plan });
});

r.post('/gallery', limits.upload, imageUpload({ field: 'photos', maxFiles: 6, maxSizeMb: 6 }), async (req, res) => {
  const meta = parseOrThrow(z.object({ caption: zOptText(120), kind: z.enum(['work', 'before', 'after']).default('work') }), req.body);
  const files = req.files || [];
  if (!files.length) throw badRequest('file_required');

  // فحص مبدئي قبل معالجة الصور، ثم فحص نهائي داخل معاملة مع قفل الصف
  const c0 = await getOwnCompany(req);
  assertEditable(c0);
  const plan0 = await effectivePlan(c0);
  const [{ n: count0 }] = await sql`SELECT COUNT(*)::int AS n FROM portfolio_images WHERE company_id = ${c0.id}`;
  const max0 = limitFor(plan0, 'photos');
  if (count0 + files.length > max0) throw conflict('plan_limit_photos', { max: max0, plan: plan0.plan });

  const saved = [];
  try {
    for (const f of files) saved.push(await saveImage(f.buffer, 'portfolio', { maxSize: 1600 }));
    await sql.begin(async (tx) => {
      const c = await getOwnCompany(req, { q: tx, lock: true });
      const plan = await effectivePlan(c, tx);
      const [{ n }] = await tx`SELECT COUNT(*)::int AS n FROM portfolio_images WHERE company_id = ${c.id}`;
      const max = limitFor(plan, 'photos');
      if (n + saved.length > max) throw conflict('plan_limit_photos', { max, plan: plan.plan });
      for (const [i, img] of saved.entries()) {
        await tx`
          INSERT INTO portfolio_images (company_id, storage_key, width, height, caption, kind, sort_order)
          VALUES (${c.id}, ${img.key}, ${img.width}, ${img.height}, ${meta.caption}, ${meta.kind}, ${n + i})`;
      }
    });
  } catch (err) {
    for (const img of saved) await storage.delete(img.key);
    throw err;
  }
  res.status(201).json({ added: saved.length, gallery: await listGallery(c0.id) });
});

r.patch(
  '/gallery/:id',
  limits.write,
  validate({ params: z.object({ id: zId }), body: z.object({ caption: zOptText(120), kind: z.enum(['work', 'before', 'after']) }) }),
  async (req, res) => {
    const c = await getOwnCompany(req);
    const updated = await sql`
      UPDATE portfolio_images SET caption = ${req.v.body.caption}, kind = ${req.v.body.kind}
      WHERE id = ${req.v.params.id} AND company_id = ${c.id} RETURNING id`;
    if (!updated.count) throw notFound();
    res.status(204).end();
  }
);

r.put('/gallery/order', limits.write, validate({ body: z.object({ ids: z.array(zId).min(1).max(200) }) }), async (req, res) => {
  const c = await getOwnCompany(req);
  await sql.begin(async (tx) => {
    for (const [i, id] of req.v.body.ids.entries()) {
      await tx`UPDATE portfolio_images SET sort_order = ${i} WHERE id = ${id} AND company_id = ${c.id}`;
    }
  });
  res.json({ gallery: await listGallery(c.id) });
});

r.delete('/gallery/:id', validate({ params: z.object({ id: zId }) }), async (req, res) => {
  const c = await getOwnCompany(req);
  const [row] = await sql`DELETE FROM portfolio_images WHERE id = ${req.v.params.id} AND company_id = ${c.id} RETURNING storage_key`;
  if (!row) throw notFound();
  await storage.delete(row.storage_key);
  res.status(204).end();
});

// ——— التحقق من رقم الجوال برمز SMS (شارة "تم التحقق من التواصل") ———
r.post('/phone/send-code', limits.otp, async (req, res) => {
  const c = await getOwnCompany(req);
  if (c.phone_verified_at) throw badRequest('phone_already_verified');
  if (!isSaudiMobile(c.phone)) throw badRequest('phone_not_mobile');
  if (!smsConfigured()) throw new HttpError(503, 'sms_not_configured');
  const last = await one(sql`SELECT created_at FROM phone_otps WHERE company_id = ${c.id} ORDER BY id DESC LIMIT 1`);
  if (last && Date.now() - last.created_at.getTime() < 60_000) throw new HttpError(429, 'otp_cooldown', { retryAfter: 60 });

  const code = randomDigits(6);
  await sql`DELETE FROM phone_otps WHERE company_id = ${c.id}`;
  await sql`
    INSERT INTO phone_otps (company_id, phone, code_hash, expires_at)
    VALUES (${c.id}, ${c.phone}, ${hmac(`otp:${c.id}:${c.phone}:${code}`)}, ${addMs(10 * MINUTE)})`;
  const sent = await sendSms(c.phone, `رمز التحقق في صلّح: ${code}\nلا تشارك هذا الرمز مع أي أحد.`);
  if (!sent.delivered) {
    await sql`DELETE FROM phone_otps WHERE company_id = ${c.id}`;
    throw new HttpError(502, 'sms_send_failed');
  }
  await audit(req, 'company.phone_code_sent', { targetType: 'company', targetId: c.id });
  res.json({ sent: true, ...(config.isTest ? { devCode: code } : {}) });
});

r.post('/phone/verify', limits.otp, validate({ body: z.object({ code: z.string().trim().regex(/^\d{6}$/) }) }), async (req, res) => {
  const c = await getOwnCompany(req);
  const otp = await one(sql`
    SELECT * FROM phone_otps WHERE company_id = ${c.id} AND consumed_at IS NULL AND expires_at > now() ORDER BY id DESC LIMIT 1`);
  if (!otp || otp.attempts >= 5 || otp.phone !== c.phone) throw badRequest('otp_expired');
  if (!safeEqual(otp.code_hash, hmac(`otp:${c.id}:${c.phone}:${req.v.body.code}`))) {
    await sql`UPDATE phone_otps SET attempts = attempts + 1 WHERE id = ${otp.id}`;
    throw new HttpError(422, 'validation_failed', { fields: { code: 'invalid_code' } });
  }
  await sql.begin(async (tx) => {
    const used = await tx`UPDATE phone_otps SET consumed_at = now() WHERE id = ${otp.id} AND consumed_at IS NULL RETURNING id`;
    if (!used.count) throw badRequest('otp_expired');
    await tx`UPDATE companies SET phone_verified_at = now(), updated_at = now() WHERE id = ${c.id}`;
    await logVerification(tx, c.id, { action: 'contact_verified', method: 'system', note: 'sms_otp', actorId: req.user.id });
    await audit(req, 'company.phone_verified', { targetType: 'company', targetId: c.id }, tx);
  });
  res.json({ ok: true });
});

// إعادة فحص السجل التجاري عبر واثق
r.post('/recheck-cr', limits.otp, async (req, res) => {
  const c = await getOwnCompany(req);
  const cr = await lookupCommercialRegistration(c.cr_number);
  if (cr.mode !== 'wathq') return res.json({ result: cr });
  const verified = !!(cr.found && cr.active);
  await sql.begin(async (tx) => {
    await tx`
      UPDATE companies SET cr_legal_name = COALESCE(${cr.legalName ?? null}, cr_legal_name), cr_status = ${cr.status ?? null},
        cr_expiry = ${cr.expiryDate ?? null}, cr_activities = ${tx.json(cr.activities || [])}, cr_checked_at = now(),
        cr_verified_at = CASE WHEN ${verified} THEN COALESCE(cr_verified_at, now()) WHEN cr_verify_method = 'wathq' THEN NULL ELSE cr_verified_at END,
        cr_verify_method = CASE WHEN ${verified} THEN 'wathq' WHEN cr_verify_method = 'wathq' THEN NULL ELSE cr_verify_method END,
        updated_at = now()
      WHERE id = ${c.id}`;
    await logVerification(tx, c.id, {
      action: verified ? 'cr_verified' : 'cr_check_failed',
      method: 'wathq',
      evidence: { status: cr.status, found: cr.found, reason: cr.reason },
      actorId: req.user.id,
    });
  });
  await audit(req, 'company.cr_rechecked', { targetType: 'company', targetId: c.id, meta: { verified } });
  res.json({ result: cr });
});

// ——— إرسال الملف للمراجعة ———
r.post('/submit', limits.write, async (req, res) => {
  const c = await getOwnCompany(req);
  await sql.begin(async (tx) => {
    await transitionCompany(tx, c.id, 'submit', { actorId: req.user.id });
    await audit(req, 'company.submitted', { targetType: 'company', targetId: c.id }, tx);
  });
  await notifyAdmins('company_submitted', { company: c.name }, `/admin/companies/${c.id}`);
  res.json(await fullResponse(req));
});

// ——— تعديل رقم السجل التجاري والاسم الرسمي (قبل الإرسال للمراجعة فقط) ———
r.put('/cr', limits.write, validate({ body: crSchema.extend({ legalName: zText(2, 150) }) }), async (req, res) => {
  const c = await getOwnCompany(req);
  if (!['draft', 'rejected'].includes(c.status)) throw new HttpError(403, 'cr_locked');
  const b = req.v.body;
  if (await crTakenBy(b.crNumber, c.id)) throw conflict('cr_taken', { fields: { crNumber: 'cr_taken' } });
  const cr = await lookupCommercialRegistration(b.crNumber);
  assertWathqResult(cr);
  const verified = cr.mode === 'wathq' && cr.found && cr.active;
  await sql.begin(async (tx) => {
    await tx`
      UPDATE companies SET cr_number = ${b.crNumber}, cr_legal_name = ${cr.legalName ?? b.legalName}, cr_status = ${cr.status ?? null},
        cr_expiry = ${cr.expiryDate ?? null}, cr_activities = ${tx.json(cr.activities || [])},
        cr_checked_at = ${cr.mode === 'wathq' ? new Date() : null}, cr_verified_at = ${verified ? new Date() : null},
        cr_verify_method = ${verified ? 'wathq' : null}, updated_at = now()
      WHERE id = ${c.id}`;
    // رقم سجل جديد = الوثائق السابقة لم تعد صالحة
    await tx`UPDATE commercial_documents SET status = 'rejected', review_note = 'cr_number_changed' WHERE company_id = ${c.id} AND status = 'pending'`;
    await logVerification(tx, c.id, { action: 'cr_changed', method: 'owner', actorId: req.user.id, evidence: { crVerified: verified } });
    await audit(req, 'company.cr_updated', { targetType: 'company', targetId: c.id, meta: { verified } }, tx);
  });
  res.json(await fullResponse(req));
});

// ——— وثائق السجل التجاري (ملفات خاصة) ———
r.post('/documents', limits.upload, documentUpload({ field: 'file', maxSizeMb: 10 }), async (req, res) => {
  const c = await getOwnCompany(req);
  assertEditable(c);
  if (!req.file) throw badRequest('file_required');
  const [{ n }] = await sql`SELECT COUNT(*)::int AS n FROM commercial_documents WHERE company_id = ${c.id}`;
  if (n >= 6) throw conflict('documents_limit');
  const saved = await saveCompanyDocument(req.file.buffer);
  try {
    await sql.begin(async (tx) => {
      const [doc] = await tx`
        INSERT INTO commercial_documents (company_id, kind, storage_key, mime, original_name, size_bytes, sha256, scan_status)
        VALUES (${c.id}, 'cr', ${saved.key}, ${saved.mime}, ${String(req.file.originalname || '').slice(0, 120)}, ${saved.size}, ${saved.sha256}, ${saved.scanStatus})
        RETURNING id`;
      await logVerification(tx, c.id, { action: 'document_uploaded', method: 'owner', actorId: req.user.id, evidence: { documentId: doc.id } });
      await audit(req, 'company.document_uploaded', { targetType: 'company', targetId: c.id, meta: { documentId: doc.id, mime: saved.mime } }, tx);
    });
  } catch (err) {
    await storage.delete(saved.key);
    throw err;
  }
  res.status(201).json(await fullResponse(req));
});

r.get('/documents/:id', validate({ params: z.object({ id: zId }) }), async (req, res) => {
  const c = await getOwnCompany(req);
  const doc = await one(sql`SELECT * FROM commercial_documents WHERE id = ${req.v.params.id} AND company_id = ${c.id}`);
  if (!doc) throw notFound();
  await sendPrivateFile(res, doc.storage_key, { mime: doc.mime, downloadName: `cr-document-${doc.id}` });
});

r.delete('/documents/:id', validate({ params: z.object({ id: zId }) }), async (req, res) => {
  const c = await getOwnCompany(req);
  const doc = await one(sql`SELECT * FROM commercial_documents WHERE id = ${req.v.params.id} AND company_id = ${c.id}`);
  if (!doc) throw notFound();
  if (doc.status === 'accepted') throw new HttpError(403, 'document_locked');
  await sql`DELETE FROM commercial_documents WHERE id = ${doc.id}`;
  await storage.delete(doc.storage_key);
  await audit(req, 'company.document_deleted', { targetType: 'company', targetId: c.id });
  res.status(204).end();
});

// ——— الاشتراك والدفع ———
r.get('/billing', async (req, res) => {
  const c = await getOwnCompany(req);
  const gateway = moyasarStatus();
  const f = await features();
  res.json({
    billing: await billingSummary(c),
    plans: (await listPlans()).map(planView),
    gateway: { enabled: gateway.configured, testMode: !!gateway.testMode },
    subscriptionsEnabled: f.subscriptions,
    canPay: c.status === 'verified' && gateway.configured && f.subscriptions,
    payments: (await companyPayments(c.id)).map(paymentView),
  });
});

r.post(
  '/billing/checkout',
  limits.checkout,
  validate({ body: z.object({ planCode: z.string().trim().regex(/^[a-z0-9_]{2,40}$/) }) }),
  async (req, res) => {
    const c = await getOwnCompany(req);
    const result = await createCheckout({ company: c, userId: req.user.id, planCode: req.v.body.planCode });
    await audit(req, 'billing.checkout_created', { targetType: 'company', targetId: c.id, meta: { ref: result.ref, plan: req.v.body.planCode, reused: result.reused } });
    res.json({ ref: result.ref, url: result.url });
  }
);

r.post(
  '/billing/payments/:ref/verify',
  limits.write,
  validate({ params: z.object({ ref: z.string().regex(/^PAY-[23456789A-HJKMNP-Z]{10}$/) }) }),
  async (req, res) => {
    const c = await getOwnCompany(req);
    const payment = await one(sql`SELECT * FROM payments WHERE ref = ${req.v.params.ref} AND company_id = ${c.id}`);
    if (!payment) throw notFound();
    const result = await verifyPayment(payment);
    await audit(req, 'billing.payment_verified', { targetType: 'company', targetId: c.id, meta: { ref: payment.ref, status: result.status } });
    const fresh = await one(sql`
      SELECT pay.*, pl.code AS plan_code, pl.name_ar AS plan_name_ar, pl.name_en AS plan_name_en
      FROM payments pay JOIN plans pl ON pl.id = pay.plan_id WHERE pay.id = ${payment.id}`);
    res.json({ payment: paymentView(fresh), billing: await billingSummary(await getOwnCompany(req)), error: result.error || null });
  }
);

r.post('/billing/cancel', limits.write, async (req, res) => {
  const c = await getOwnCompany(req);
  await setCancelAtPeriodEnd(c.id, true);
  await audit(req, 'billing.subscription_cancelled', { targetType: 'company', targetId: c.id });
  res.json({ billing: await billingSummary(c) });
});

r.post('/billing/resume', limits.write, async (req, res) => {
  const c = await getOwnCompany(req);
  await setCancelAtPeriodEnd(c.id, false);
  await audit(req, 'billing.subscription_resumed', { targetType: 'company', targetId: c.id });
  res.json({ billing: await billingSummary(c) });
});

// ——— الإحصائيات (مدة السجل حسب الباقة) ———
r.get('/stats', validate({ query: z.object({ days: z.coerce.number().int().min(7).max(365).default(30) }) }), async (req, res) => {
  const c = await getOwnCompany(req);
  const plan = await effectivePlan(c);
  const allowedDays = plan.features.analyticsDays || 30;
  const days = Math.min(req.v.query.days, allowedDays);
  const today = riyadhNow().date;
  const since = new Date(Date.parse(today) - (days - 1) * DAY).toISOString().slice(0, 10);
  const rows = await sql`
    SELECT to_char(day, 'YYYY-MM-DD') AS day, type, COUNT(*)::int AS n FROM company_events
    WHERE company_id = ${c.id} AND day >= ${since}::date GROUP BY day, type`;
  const empty = () => ({ view: 0, call: 0, whatsapp: 0, website: 0, email: 0, save: 0 });
  const totals = empty();
  const byDay = new Map();
  for (const row of rows) {
    totals[row.type] += row.n;
    if (!byDay.has(row.day)) byDay.set(row.day, empty());
    byDay.get(row.day)[row.type] = row.n;
  }
  const series = [];
  for (let i = 0; i < days; i++) {
    const day = new Date(Date.parse(since) + i * DAY).toISOString().slice(0, 10);
    series.push({ day, ...(byDay.get(day) || empty()) });
  }
  const requests = await sql`
    SELECT status, COUNT(*)::int AS n FROM service_requests WHERE company_id = ${c.id} AND created_at >= ${since}::date GROUP BY status`;
  const [{ n: favorites }] = await sql`SELECT COUNT(*)::int AS n FROM favorites WHERE company_id = ${c.id}`;
  res.json({
    days,
    allowedDays,
    plan: plan.plan,
    totals,
    series,
    requests: Object.fromEntries(requests.map((x) => [x.status, x.n])),
    favorites,
    rating: c.rating_avg,
    ratingCount: c.rating_count,
  });
});

// ——— الطلبات الواردة ———
r.get(
  '/requests',
  validate({ query: z.object({ status: z.enum(['new', 'active', 'completed', 'closed', 'all']).default('all'), page: zPage }) }),
  async (req, res) => {
    const c = await getOwnCompany(req);
    const { status, page } = req.v.query;
    const filter = {
      new: sql`AND sr.status = 'new'`,
      active: sql`AND sr.status IN ('accepted', 'in_progress')`,
      completed: sql`AND sr.status = 'completed'`,
      closed: sql`AND sr.status IN ('rejected', 'cancelled')`,
      all: sql``,
    }[status];
    const size = 20;
    const [{ n: total }] = await sql`SELECT COUNT(*)::int AS n FROM service_requests sr WHERE sr.company_id = ${c.id} ${filter}`;
    const counts = await sql`SELECT status, COUNT(*)::int AS n FROM service_requests WHERE company_id = ${c.id} GROUP BY status`;
    const rows = await sql`
      SELECT sr.*, u.name AS customer_name, s.name_ar AS service_ar, s.name_en AS service_en, rv.id AS review_id
      FROM service_requests sr JOIN users u ON u.id = sr.customer_id JOIN services s ON s.id = sr.service_id
      LEFT JOIN reviews rv ON rv.request_id = sr.id
      WHERE sr.company_id = ${c.id} ${filter}
      ORDER BY sr.created_at DESC LIMIT ${size} OFFSET ${(page - 1) * size}`;
    res.json({
      total,
      page,
      pageSize: size,
      counts: Object.fromEntries(counts.map((x) => [x.status, x.n])),
      requests: rows.map((row) => ({
        ref: row.ref,
        status: row.status,
        createdAt: row.created_at,
        serviceAr: row.service_ar,
        serviceEn: row.service_en,
        customerName: row.customer_name,
        cityId: row.city_id,
        areaId: row.area_id,
        district: row.district,
        budget: row.budget,
        preferredDate: row.preferred_date,
        preferredTime: row.preferred_time,
        hasReview: !!row.review_id,
      })),
    });
  }
);

// ——— التقييمات والرد عليها ———
r.get('/reviews', validate({ query: z.object({ page: zPage }) }), async (req, res) => {
  const c = await getOwnCompany(req);
  const size = 20;
  const page = req.v.query.page;
  const [{ n: total }] = await sql`SELECT COUNT(*)::int AS n FROM reviews WHERE company_id = ${c.id}`;
  const rows = await sql`
    SELECT rv.*, u.name AS customer_name, sr.ref FROM reviews rv JOIN users u ON u.id = rv.customer_id
    JOIN service_requests sr ON sr.id = rv.request_id WHERE rv.company_id = ${c.id}
    ORDER BY rv.created_at DESC LIMIT ${size} OFFSET ${(page - 1) * size}`;
  res.json({
    total,
    page,
    pageSize: size,
    reviews: rows.map((x) => ({
      id: x.id,
      ref: x.ref,
      rating: x.rating,
      quality: x.quality,
      punctuality: x.punctuality,
      conduct: x.conduct,
      value: x.value,
      comment: x.comment,
      reply: x.reply,
      status: x.status,
      customerName: x.customer_name,
      createdAt: x.created_at,
    })),
  });
});

r.post('/reviews/:id/reply', limits.write, validate({ params: z.object({ id: zId }), body: z.object({ reply: zText(2, 1000) }) }), async (req, res) => {
  const c = await getOwnCompany(req);
  const [review] = await sql`
    UPDATE reviews SET reply = ${req.v.body.reply}, replied_at = now(), updated_at = now()
    WHERE id = ${req.v.params.id} AND company_id = ${c.id} RETURNING id, customer_id`;
  if (!review) throw notFound();
  await notify(review.customer_id, 'review_reply', { company: c.name }, `/companies/${c.slug}`);
  await audit(req, 'review.replied', { targetType: 'review', targetId: review.id });
  res.status(204).end();
});

export default r;
