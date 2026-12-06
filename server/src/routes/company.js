import { saveVideo } from '../services/media.js';
import { chatUpload } from '../middleware/upload.js';
import { couponView as customerCouponView, customerCouponSchema, createCustomerCoupon } from '../services/customerCoupons.js';
import { isIP } from 'node:net';
import { Router } from 'express';
import { WARRANTY_CHOICES } from '../services/warranty.js';
import { sql, one } from '../db/index.js';
import { config } from '../config.js';
import { HttpError, notFound, badRequest, conflict } from '../lib/errors.js';
import { validate, parseOrThrow, z, zText, zOptText, zPhone, zMobile, zEmail, zUrl, optional, zId, zRef, zPage } from '../lib/validation.js';
import { companyAiWrite } from '../services/companyAi.js';
import { detectContactInfo } from '../lib/contactGuard.js';
import { zPublicName } from '../lib/reservedNames.js';
/** نص يطلع للعميل (اسم، وصف، خدمة، باقة، رد جاهز، تعليق صورة): ممنوع فيه أرقام أو وسائل تواصل */
// اسم الشركة ما ينتحل فزعة ("فزعة للصيانة"، "Fazaa Official") — الكلمات العامة (الدعم، الإدارة) مسموحة لأنها أسماء شركات عادية
const brandFree = (schema) => schema.refine((v) => !/فزعه|فزعة|fazaa|faz3a/i.test(String(v).replace(/[\sً-ْـ._-]+/g, '')), { message: 'reserved_name' });
const clean = (schema) => schema.refine((v) => !v || !detectContactInfo(v).found, { message: 'contact_info' });
import { checkBeforeAfter, screenChatPhoto } from '../services/chatGuard.js';
import { audienceIds, monthlyLimit, notifyFollowers, saveCampaign, deliverCampaign, sentThisMonth } from '../services/campaigns.js';
import { randomDigits, randomSlug, hmac, safeEqual, randomToken, sha256 } from '../lib/crypto.js';
import { hashPassword } from '../lib/password.js';
import { destroyAllSessions } from '../services/sessions.js';
import { sendMail, emails } from '../integrations/email.js';
import { isSaudiMobile, isMobilePhone, toWhatsappNumber } from '../lib/phone.js';
import { riyadhNow, MINUTE, DAY, addMs } from '../lib/time.js';
import { audit } from '../lib/audit.js';
import { escapeLike } from '../lib/text.js';
import { isValidCrNumber, wathqConfigured } from '../integrations/wathq.js';
import { phoneCodeChannel, sendPhoneCode, pendingWhatsappRequest, whatsappRequestHash, whatsappRequestText } from '../services/phoneCode.js';
import { linkedWhatsappNumber } from '../integrations/whatsappLink.js';
import { moyasarStatus } from '../integrations/moyasar.js';
import { storage, publicUrl } from '../integrations/storage.js';
import { saveImage, saveCompanyDocument, sendPrivateFile, saveLogo } from '../services/media.js';
import { notifyAdmins, notify } from '../services/notifications.js';
import { matchCommercialRegistration, saveCrResult, autoPublish } from '../services/crAuto.js';
import { findCity, findArea, findService } from '../services/catalog.js';
import { isPro, refreshCompanySearch, companyCompleteness, transitionCompany, logVerification, reviewPhotos } from '../services/companies.js';
import {
  effectivePlan, PRO_FEATURES, limitFor, listPlans, planView, createCheckout, verifyPayment, paymentView, companyPayments, setCancelAtPeriodEnd,
  bankSettings, bankReady, submitBankTransfer, cancelBankTransfer,
} from '../services/billing.js';
import { features, siteSetting } from '../services/settings.js';
import { attachReferral, referralCodeOf, applyCoupon, growthSettings } from '../services/growth.js';
import QRCode from 'qrcode';
import { maskAbuse } from '../services/moderation.js';
import { requireRole, requireVerifiedEmail } from '../middleware/auth.js';
import { imageUpload, documentUpload } from '../middleware/upload.js';
import { limits } from '../middleware/security.js';
import { technicianStats, teamStatement, monthOf } from '../services/technicians.js';
import { PLAN_VISITS } from '../services/schedules.js';
import { offerView, liveWhere, maxActiveFor } from '../services/offers.js';
import { buildWorkbook, sendWorkbook } from '../lib/xlsx.js';

const r = Router();

// طلبات أرسلت لها الشركة سعرها والعميل ما وافق (ولا دفع) للحين
const awaitingFilter = () => sql`AND sr.status IN ('new', 'accepted') AND sr.quoted_at IS NOT NULL AND sr.pay_status = 'none'
  AND (sr.quote_signed_at IS NULL OR sr.quote_signed_amount IS DISTINCT FROM sr.quote_amount)`;
r.use(requireRole('company'));
// الشركة الموقوفة تشوف لوحتها بس: أي تعديل (ردود، كوبونات، عروض، باقات، اشتراك، رموز جوال…) ممنوع من مكان واحد —
// كان الفحص في نص المسارات بس (assertEditable) والباقي ماشي
r.use(async (req, _res, next) => {
  // إلغاء تجديد الاشتراك مسموح دايمًا (ما ندفّع شركة موقوفة تجديد ما تبيه)
  if (req.method === 'GET' || req.method === 'HEAD' || req.path === '/billing/cancel') return next();
  try {
    const c = await one(sql`SELECT status FROM companies WHERE owner_id = ${req.user.id}`);
    if (c?.status === 'suspended') throw new HttpError(403, 'company_suspended');
    next();
  } catch (err) {
    next(err);
  }
});

export const PAYMENT_METHODS = ['cash', 'mada', 'card', 'apple_pay', 'stc_pay', 'bank_transfer', 'tabby', 'tamara'];
const RESERVED_SLUGS = new Set(['admin', 'api', 'company', 'companies', 'search', 'login', 'register', 'account', 'uploads', 'new', 'edit', 'fazaa', 'faq', 'market', 'services']);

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

/**
 * الرقم الذي ترسل له الشركة رسالة التوثيق بصيغة wa.me:
 * رقم واتساب المربوط بالموقع (توثيق تلقائي خلال ثوانٍ)، وإلا رقم واتساب الموقع من إعدادات التواصل (تأكيد يدوي من الإدارة).
 */
async function whatsappTarget() {
  const linked = linkedWhatsappNumber();
  if (linked) return { number: linked, auto: true };
  const site = toWhatsappNumber((await siteSetting('contact'))?.whatsapp);
  return site ? { number: site, auto: false } : null;
}

async function ownView(c) {
  const [hours, areas, documents, history, waRequest] = await Promise.all([
    sql`SELECT day, opens, closes, is_closed FROM company_hours WHERE company_id = ${c.id} ORDER BY day`,
    sql`SELECT city_id, area_id FROM company_service_areas WHERE company_id = ${c.id} ORDER BY city_id, area_id NULLS FIRST`,
    sql`SELECT id, kind, mime, size_bytes, status, review_note, scan_status, created_at FROM commercial_documents WHERE company_id = ${c.id} ORDER BY id DESC`,
    sql`SELECT action, from_status, to_status, method, note, created_at FROM company_verifications WHERE company_id = ${c.id} ORDER BY id DESC LIMIT 30`,
    c.phone_verified_at ? null : pendingWhatsappRequest(c.id),
  ]);
  return {
    id: c.id,
    slug: c.slug,
    name: c.name,
    status: c.status,
    statusReason: c.status_reason,
    kind: c.kind,
    freelanceDoc: c.freelance_doc,
    fazaaScore: c.fazaa_score_at ? c.fazaa_score : null,
    fazaaScoreParts: c.fazaa_score_at ? c.fazaa_score_parts : null,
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
    phoneIsMobile: isMobilePhone(c.phone),
    phoneIsSaudi: isSaudiMobile(c.phone),
    // طلب توثيق عبر واتساب بانتظار وصول الرسالة (لا يُعاد الرمز هنا — يُعرض مرة واحدة عند إنشائه)
    contactRequest:
      waRequest && waRequest.phone === c.phone
        ? { pending: true, requestedAt: waRequest.created_at, expiresAt: waRequest.expires_at, auto: !!linkedWhatsappNumber() }
        : null,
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
    specialHours: c.special_hours || null,
    paymentMethods: c.payment_methods || [],
    acceptsRequests: c.accepts_requests,
    femaleTeam: c.female_team,
    urgentFee: c.urgent_fee != null ? Number(c.urgent_fee) : null,
    nightFee: c.night_fee != null ? Number(c.night_fee) : null,
    faqs: c.faqs || [],
    autoAssign: !!c.auto_assign,
    introVideo: c.intro_video ? `/api/companies/${c.slug}/video` : null,
    introVideoEnabled: config.companyIntroVideo,
    weeklyReport: c.weekly_report,
    instantCapacity: c.instant_capacity,
    instantDepositPercent: c.instant_deposit_percent,
    warrantyDays: c.warranty_days,
    instantBlockedDates: (c.instant_blocked_dates || []).map((d) => (d instanceof Date ? d.toISOString() : String(d)).slice(0, 10)),
    autoReplyId: c.auto_reply_id,
    vacationUntil: c.vacation_until ? String(c.vacation_until instanceof Date ? c.vacation_until.toISOString() : c.vacation_until).slice(0, 10) : null,
    vacationNote: c.vacation_note,
    vatNumber: c.vat_number,
    responseMinutes: c.response_minutes,
    rating: c.rating_avg,
    ratingCount: c.rating_count,
    submittedAt: c.submitted_at,
    // أول نشر للشركة (لشاشة الاحتفال في لوحتها)
    verifiedAt: c.verified_at,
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
    // phoneChannel: whatsapp | sms | console (التطوير فقط: الرمز في نافذة الخادم ولا يصل للجوال) | none
    // whatsappInbound: الشركة توثّق رقمها برسالة واتساب لرقم فزعة
    // whatsappAuto: الرقم مربوط بالموقع فيتم التوثيق تلقائيًا فور وصول الرسالة (بدون تدخل الإدارة)
    integrations: {
      wathq: wathqConfigured(),
      sms: phoneCodeChannel() !== 'none',
      phoneChannel: phoneCodeChannel(),
      whatsappInbound: !!(await whatsappTarget()),
      whatsappAuto: !!linkedWhatsappNumber(),
      payments: gateway.configured,
    },
  });
});

// ——— الخطوة 1: فحص رقم السجل التجاري ———
const crSchema = z.object({ crNumber: z.string().trim().refine(isValidCrNumber, { message: 'invalid_cr' }) });

async function crTakenBy(crNumber, excludeCompanyId = 0, userId = null) {
  const held = await one(sql`SELECT id FROM companies WHERE cr_number = ${crNumber} AND id <> ${excludeCompanyId}`);
  if (held || userId == null) return held;
  // سجل نقلته الإدارة لصاحبه: محجوز له 30 يوم، عشان اللي أخذه قبل ما يرجع ياخذه قبل صاحبه
  return one(sql`
    SELECT 0 AS id FROM cr_disputes WHERE cr_number = ${crNumber} AND status = 'transferred' AND claimant_id <> ${userId}
      AND decided_at > now() - interval '30 days' LIMIT 1`);
}

/** نتيجة مطابقة السجل مع وزارة التجارة → رسالة خطأ على الحقل المناسب (الاسم المسجّل ما يُعرض: كان يكفي لانتحال سجل غيرك) */
function assertCrMatch(match, nameField = 'legalName') {
  const { reason, cr } = match;
  if (reason === 'not_found' || reason === 'needs_unified') {
    throw new HttpError(422, 'validation_failed', { fields: { crNumber: reason === 'needs_unified' ? 'cr_needs_unified' : 'cr_not_found' } });
  }
  if (reason === 'inactive') throw new HttpError(422, 'validation_failed', { fields: { crNumber: 'cr_inactive' } });
  if (reason === 'name_mismatch') {
    throw new HttpError(422, 'validation_failed', { fields: { [nameField]: 'cr_name_mismatch' } });
  }
}

// الخطوة 1: رقم السجل + اسم المنشأة كما في السجل — يُطابقان مع بيانات وزارة التجارة مباشرة
r.post('/cr-lookup', limits.otp, validate({ body: crSchema.extend({ legalName: zText(2, 150) }) }), async (req, res) => {
  const { crNumber, legalName } = req.v.body;
  if (await crTakenBy(crNumber, 0, req.user.id)) throw conflict('cr_taken', { fields: { crNumber: 'cr_taken' } });
  const match = await matchCommercialRegistration(crNumber, [legalName]);
  await audit(req, 'company.cr_lookup', { meta: { mode: match.cr.mode, found: match.cr.found ?? null, verified: match.verified } });
  assertCrMatch(match);
  res.json({ result: { ...match.cr, verified: match.verified } });
});

// «هذا السجل لي»: السجل مسجّل باسم شركة ثانية — صاحبه الحقيقي يرفع مستند السجل والإدارة تقرر.
// (رقم السجل والاسم معلومات عامة، فأول من يسجّل ممكن ما يكون صاحبه — هذا طريق صاحبه يسترجعه)
r.post(
  '/cr-dispute',
  limits.upload,
  documentUpload({ field: 'file', maxSizeMb: 10 }),
  async (req, res) => {
    const b = parseOrThrow(crSchema.extend({ note: zOptText(500) }), req.body || {});
    if (!req.file) throw new HttpError(422, 'validation_failed', { fields: { file: 'required' } });
    const holder = await crTakenBy(b.crNumber);
    const own = await one(sql`SELECT id FROM companies WHERE owner_id = ${req.user.id}`);
    if (!holder || holder.id === own?.id) throw new HttpError(409, 'cr_not_taken');
    if (await one(sql`SELECT 1 FROM cr_disputes WHERE cr_number = ${b.crNumber} AND claimant_id = ${req.user.id} AND status = 'open'`)) {
      throw new HttpError(409, 'cr_dispute_exists');
    }
    const saved = await saveCompanyDocument(req.file.buffer, { folder: 'documents' });
    try {
      await sql`INSERT INTO cr_disputes (cr_number, claimant_id, storage_key, mime, note) VALUES (${b.crNumber}, ${req.user.id}, ${saved.key}, ${saved.mime}, ${b.note ?? null})`;
    } catch (err) {
      await storage.delete(saved.key);
      throw err;
    }
    await audit(req, 'company.cr_dispute_opened', { meta: { cr: b.crNumber } });
    await notifyAdmins('cr_dispute_new', { cr: b.crNumber }, '/admin').catch(() => {});
    res.status(201).json({ ok: true });
  }
);

// ——— الخطوة 2: إنشاء ملف الشركة (مسودة — لا تظهر للعامة حتى تتحقق الإدارة) ———
r.post(
  '/',
  requireVerifiedEmail,
  limits.write,
  validate({
    body: z.object({
      // business = منشأة بسجل تجاري، individual = فني مستقل (بدون سجل — يتوثق برقم جواله)
      kind: z.enum(['business', 'individual']).default('business'),
      crNumber: z.string().trim().max(20).optional(),
      freelanceDoc: optional(z.string().trim().regex(/^[A-Za-z0-9-]{4,30}$/)),
      name: brandFree(clean(zText(2, 100))),
      legalName: zOptText(150),
      cityId: zId,
      phone: zPhone,
      referralCode: optional(z.string().trim().max(20)),
    }),
  }),
  async (req, res) => {
    const b = req.v.body;
    const individual = b.kind === 'individual';
    if (!(await features()).companyRegistration) throw new HttpError(403, 'registration_closed');
    if (await getOwnCompany(req, { required: false })) throw conflict('company_exists');
    if (!(await findCity(b.cityId))) throw new HttpError(422, 'validation_failed', { fields: { cityId: 'invalid' } });
    let cr = {};
    let verified = false;
    if (!individual) {
      b.crNumber = parseOrThrow(crSchema, { crNumber: b.crNumber || '' }).crNumber;
      if (await crTakenBy(b.crNumber, 0, req.user.id)) throw conflict('cr_taken', { fields: { crNumber: 'cr_taken' } });
      // التحقق يتم في الخادم دائمًا ولا نعتمد على نتيجة أرسلتها الواجهة: الرقم موجود ونشط والاسم مطابق
      const match = await matchCommercialRegistration(b.crNumber, [b.legalName || b.name]);
      assertCrMatch(match, b.legalName ? 'legalName' : 'name');
      ({ cr, verified } = match);
    }

    let slug;
    do slug = randomSlug(8);
    while (await one(sql`SELECT 1 FROM companies WHERE slug = ${slug}`));

    try {
      await sql.begin(async (tx) => {
        const [c] = await tx`
          INSERT INTO companies (owner_id, slug, name, kind, freelance_doc, cr_number, cr_legal_name, cr_status, cr_expiry, cr_activities, cr_checked_at,
            cr_verified_at, cr_verify_method, phone, city_id, email)
          VALUES (${req.user.id}, ${slug}, ${b.name}, ${b.kind}, ${individual ? b.freelanceDoc : null}, ${individual ? null : b.crNumber},
            ${individual ? null : cr.legalName ?? b.legalName ?? b.name}, ${cr.status ?? null}, ${cr.expiryDate ?? null},
            ${tx.json(cr.activities || [])}, ${cr.mode === 'wathq' ? new Date() : null}, ${verified ? new Date() : null},
            ${verified ? 'wathq' : null}, ${b.phone}, ${b.cityId}, NULL)
          RETURNING id`;
        await tx`INSERT INTO company_service_areas (company_id, city_id) VALUES (${c.id}, ${b.cityId})`;
        // دعوة من شركة ثانية (الاثنين ياخذون شهر Pro بعد التوثيق)
        await attachReferral(c.id, b.referralCode, tx);
        // ساعات عمل افتراضية: السبت–الخميس 8 صباحًا–10 مساءً، الجمعة مغلق (تعدلها الشركة)
        for (let day = 0; day < 7; day++) {
          await tx`
            INSERT INTO company_hours (company_id, day, opens, closes, is_closed)
            VALUES (${c.id}, ${day}, ${day === 5 ? null : '08:00'}, ${day === 5 ? null : '22:00'}, ${day === 5})`;
        }
        await logVerification(tx, c.id, { action: 'created', to: 'draft', method: 'owner', actorId: req.user.id });
        if (!individual && cr.mode === 'wathq') {
          await logVerification(tx, c.id, {
            action: verified ? 'cr_verified' : 'cr_check_failed',
            method: 'wathq',
            evidence: { status: cr.status, legalName: cr.legalName, expiryDate: cr.expiryDate },
          });
        }
        await refreshCompanySearch(c.id, tx);
        await audit(req, 'company.created', { targetType: 'company', targetId: c.id, meta: { kind: b.kind, crVerified: verified, mode: cr.mode ?? null } }, tx);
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
    name: brandFree(clean(zText(2, 100))),
    slug: z.string().trim().toLowerCase().regex(/^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/, { message: 'invalid_slug' }),
    description: clean(zText(0, 3000)),
    phone: zPhone,
    whatsapp: optional(zMobile),
    email: optional(zEmail),
    website: optional(zUrl),
    socials: socialsSchema,
    cityId: zId,
    areaId: optional(zId),
    address: clean(zOptText(300)),
    lat: z.coerce.number().min(15).max(33).nullable(),
    lng: z.coerce.number().min(34).max(57).nullable(),
    foundedYear: z.coerce.number().int().min(1900).max(year).nullable(),
    paymentMethods: z.array(z.enum(PAYMENT_METHODS)).max(PAYMENT_METHODS.length),
    acceptsRequests: z.boolean(),
    femaleTeam: z.boolean(),
    weeklyReport: z.boolean(),
    // كم حجز فوري في نفس الفترة
    instantCapacity: z.coerce.number().int().min(1).max(20),
    instantDepositPercent: z.coerce.number().int().refine((v) => [0, 10, 20, 30, 50].includes(v)),
    // ضمان فزعة على الشغل (بالأيام، 0 = بدون)
    warrantyDays: z.coerce.number().int().refine((v) => WARRANTY_CHOICES.includes(v), { message: 'invalid_warranty' }),
    // أيام بدون حجز فوري (لين 60 يوم)
    instantBlockedDates: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).max(60),
    // وضع الإجازة: الطلبات توقف لين هذا التاريخ (null = رجعنا)
    vacationUntil: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
    vacationNote: clean(zOptText(200)),
    // الرقم الضريبي (15 رقم يبدأ وينتهي بـ 3) — يطلع في عرض السعر
    vatNumber: z.string().trim().regex(/^3\d{13}3$/).nullable(),
    // رسوم الطوارئ والشغل بالليل (تطلع للعميل قبل ما يطلب)، وأسئلة شائعة خاصة بالشركة، والتوزيع التلقائي على الفنيين
    urgentFee: z.coerce.number().min(0).max(2000).nullable(),
    nightFee: z.coerce.number().min(0).max(2000).nullable(),
    faqs: z.array(z.object({ q: zText(3, 150), a: zText(2, 600) })).max(10),
    autoAssign: z.boolean(),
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
  if (b.weeklyReport !== undefined) fields.weekly_report = b.weeklyReport;
  if (b.instantCapacity !== undefined) fields.instant_capacity = b.instantCapacity;
  if (b.instantDepositPercent !== undefined) fields.instant_deposit_percent = b.instantDepositPercent;
  if (b.warrantyDays !== undefined) fields.warranty_days = b.warrantyDays;
  if (b.urgentFee !== undefined) fields.urgent_fee = b.urgentFee || null;
  if (b.nightFee !== undefined) fields.night_fee = b.nightFee || null;
  if (b.autoAssign !== undefined) fields.auto_assign = b.autoAssign;
  if (b.faqs !== undefined) {
    for (const [i, x] of b.faqs.entries()) if (detectContactInfo(`${x.q} ${x.a}`).found) throw new HttpError(422, 'contact_info_blocked', { fields: { [`faqs.${i}`]: 'contact_info' } });
    fields.faqs = sql.json(b.faqs);
  }
  if (b.instantBlockedDates !== undefined) {
    const today = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);
    fields.instant_blocked_dates = [...new Set(b.instantBlockedDates)].filter((d) => d >= today).sort();
  }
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
  if (b.femaleTeam !== undefined) fields.female_team = b.femaleTeam;
  if (b.vacationUntil !== undefined) {
    if (b.vacationUntil) {
      const today = riyadhNow().date;
      const max = new Date(Date.parse(today) + 180 * DAY).toISOString().slice(0, 10);
      if (b.vacationUntil < today || b.vacationUntil > max) throw new HttpError(422, 'validation_failed', { fields: { vacationUntil: 'invalid_date' } });
    }
    fields.vacation_until = b.vacationUntil;
  }
  if (b.vacationNote !== undefined) fields.vacation_note = b.vacationNote;
  if (b.vatNumber !== undefined) fields.vat_number = b.vatNumber;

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
  await screenChatPhoto(req.file.buffer, { user: req.user.id });
  const img = await saveLogo(req.file.buffer);
  await sql`UPDATE companies SET logo = ${img.key}, logo_fitted = true, updated_at = now() WHERE id = ${c.id}`;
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
    label: clean(zOptText(60)),
    priceType: z.enum(['fixed', 'from', 'range', 'quote']),
    min: z.coerce.number().min(0).max(1_000_000).nullable().optional(),
    max: z.coerce.number().min(0).max(1_000_000).nullable().optional(),
    unit: clean(zOptText(30)),
    // وش تشمل الباقة (مثلًا: تنظيف الفلاتر وفحص الفريون)
    includes: clean(zOptText(200)),
    // الحجز الفوري: للسعر الثابت بس — العميل يحجز وقت فاضي ويتأكد على طول
    instant: z.boolean().optional(),
  })
  .superRefine((p, ctx) => {
    if (p.priceType !== 'quote' && p.min == null) ctx.addIssue({ code: 'custom', path: ['min'], message: 'required' });
    if (p.priceType === 'range' && (p.max == null || p.max < (p.min ?? 0))) ctx.addIssue({ code: 'custom', path: ['max'], message: 'invalid_range' });
  });

const offeringSchema = z.object({
  serviceId: zId,
  serviceTypeId: optional(zId),
  title: clean(zText(2, 100)),
  description: clean(zOptText(600)),
  duration: clean(zOptText(60)),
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
      INSERT INTO prices (company_service_id, label, price_type, amount_min, amount_max, unit, includes, instant, sort_order)
      VALUES (${offeringId}, ${p.label}, ${p.priceType}, ${min}, ${max}, ${p.unit}, ${p.includes ?? null}, ${p.priceType === 'fixed' && !!p.instant}, ${i})`;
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
      .map((p) => ({ id: p.id, label: p.label, priceType: p.price_type, min: p.amount_min, max: p.amount_max, unit: p.unit, includes: p.includes, instant: p.instant })),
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

// ——— عروض الشركة: خصم محدود المدة (العادي عرض واحد شغّال، و Pro لين 3) ———
const offerSchema = z.object({
  serviceId: zId,
  title: zText(3, 80),
  details: zOptText(300),
  discountPercent: optional(z.coerce.number().int().min(5).max(70)),
  offerPrice: optional(z.coerce.number().positive().max(100000)),
  endsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  maxUses: optional(z.coerce.number().int().min(1).max(10000)),
});
async function liveOffersCount(companyId) {
  const [{ n }] = await sql`SELECT COUNT(*)::int AS n FROM company_offers o WHERE o.company_id = ${companyId} AND ${liveWhere()}`;
  return n;
}
r.get('/offers', async (req, res) => {
  const c = await getOwnCompany(req);
  const rows = await sql`SELECT o.*, (${liveWhere()}) AS live FROM company_offers o WHERE o.company_id = ${c.id} ORDER BY o.created_at DESC LIMIT 30`;
  res.json({ offers: rows.map((o) => ({ ...offerView(o), live: o.live })), live: await liveOffersCount(c.id), max: maxActiveFor(c) });
});
r.post('/offers', limits.write, validate({ body: offerSchema }), async (req, res) => {
  const c = await getOwnCompany(req);
  const b = req.v.body;
  assertEditable(c);
  for (const [field, text] of [['title', b.title], ['details', b.details]]) {
    if (text && detectContactInfo(text).found) throw new HttpError(422, 'contact_info_blocked', { fields: { [field]: 'contact_info' } });
  }
  if ((b.discountPercent == null) === (b.offerPrice == null)) throw new HttpError(422, 'validation_failed', { fields: { discountPercent: 'one_required' } });
  if (!(await one(sql`SELECT 1 FROM company_services WHERE company_id = ${c.id} AND service_id = ${b.serviceId}`))) throw new HttpError(422, 'validation_failed', { fields: { serviceId: 'invalid' } });
  // رفض مبكر بنفس ترتيب الأخطاء القديم؛ الفحص الحاسم تحت القفل تحت
  if ((await liveOffersCount(c.id)) >= maxActiveFor(c)) throw new HttpError(409, 'too_many_offers_live');
  const today = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);
  const max = new Date(Date.now() + 3 * 3600_000 + 31 * 86_400_000).toISOString().slice(0, 10);
  if (b.endsOn < today || b.endsOn > max) throw new HttpError(422, 'validation_failed', { fields: { endsOn: 'invalid_date' } });
  const o = await sql.begin(async (tx) => {
    // قفل صف الشركة: طلبات بنفس اللحظة ما تتجاوز حد العروض الشغّالة (كل الاستعلامات على اتصال المعاملة نفسه)
    await tx`SELECT 1 FROM companies WHERE id = ${c.id} FOR NO KEY UPDATE`;
    const [{ n }] = await tx`SELECT COUNT(*)::int AS n FROM company_offers o WHERE o.company_id = ${c.id} AND ${liveWhere()}`;
    if (n >= maxActiveFor(c)) throw new HttpError(409, 'too_many_offers_live');
    const [row] = await tx`
      INSERT INTO company_offers (company_id, service_id, title, details, discount_percent, offer_price, ends_on, max_uses)
      VALUES (${c.id}, ${b.serviceId}, ${b.title}, ${b.details ?? null}, ${b.discountPercent}, ${b.offerPrice}, ${b.endsOn}, ${b.maxUses})
      RETURNING *`;
    return row;
  });
  await audit(req, 'company.offer_created', { targetType: 'company', targetId: c.id });
  // المتابعين ينبَّهون مرة باليوم بالكثير — حتى ما يصير إنشاء العروض قناة إزعاج
  const recent = await one(sql`SELECT 1 FROM company_offers WHERE company_id = ${c.id} AND id <> ${o.id} AND created_at > now() - interval '1 day'`);
  if (!recent) notifyFollowers(c, { title: maskAbuse(o.title).text, link: `/companies/${c.slug}` }).catch(() => {});
  res.status(201).json({ offer: offerView(o) });
});
r.patch('/offers/:id', limits.write, validate({ params: z.object({ id: zId }), body: z.object({ active: z.boolean() }) }), async (req, res) => {
  const c = await getOwnCompany(req);
  const o = await sql.begin(async (tx) => {
    // نفس قفل الإنشاء: عرضان موقوفان ما يتفعّلان مع بعض فوق الحد
    await tx`SELECT 1 FROM companies WHERE id = ${c.id} FOR NO KEY UPDATE`;
    if (req.v.body.active) {
      const [{ n }] = await tx`SELECT COUNT(*)::int AS n FROM company_offers o WHERE o.company_id = ${c.id} AND ${liveWhere()}`;
      if (n >= maxActiveFor(c)) throw new HttpError(409, 'too_many_offers_live');
    }
    const [row] = await tx`UPDATE company_offers SET is_active = ${req.v.body.active} WHERE id = ${req.v.params.id} AND company_id = ${c.id} RETURNING *`;
    return row;
  });
  if (!o) throw notFound();
  res.json({ offer: offerView(o) });
});
r.delete('/offers/:id', validate({ params: z.object({ id: zId }) }), async (req, res) => {
  const c = await getOwnCompany(req);
  const del = await sql`DELETE FROM company_offers WHERE id = ${req.v.params.id} AND company_id = ${c.id} RETURNING id`;
  if (!del.count) throw notFound();
  res.status(204).end();
});

// ——— باقات الصيانة السنوية: زيارات دورية بسعر واحد (العميل يشترك من صفحة الشركة) ———
const planSchema = z.object({
  serviceId: zId,
  title: clean(zText(3, 120)),
  visits: z.coerce.number().int().refine((v) => PLAN_VISITS.includes(v)),
  price: z.coerce.number().positive().max(100000),
  notes: clean(zOptText(500)),
  active: z.boolean().optional(),
});
const maintenancePlanView = (p) => ({ id: p.id, serviceId: p.service_id, title: p.title, visits: p.visits, price: Number(p.price), notes: p.notes, active: p.is_active, subscribers: p.subscribers ?? 0 });
async function assertOffersService(companyId, serviceId) {
  if (!(await one(sql`SELECT 1 FROM company_services WHERE company_id = ${companyId} AND service_id = ${serviceId}`))) {
    throw new HttpError(422, 'validation_failed', { fields: { serviceId: 'invalid' } });
  }
}
r.get('/plans', async (req, res) => {
  const c = await getOwnCompany(req);
  const rows = await sql`
    SELECT p.*, (SELECT COUNT(*)::int FROM request_schedules s WHERE s.plan_id = p.id AND s.status <> 'ended') AS subscribers
    FROM maintenance_plans p WHERE p.company_id = ${c.id} ORDER BY p.id`;
  res.json({ plans: rows.map(maintenancePlanView) });
});
r.post('/plans', limits.write, validate({ body: planSchema }), async (req, res) => {
  const c = await getOwnCompany(req);
  const b = req.v.body;
  await assertOffersService(c.id, b.serviceId);
  const [{ n }] = await sql`SELECT COUNT(*)::int AS n FROM maintenance_plans WHERE company_id = ${c.id}`;
  if (n >= 10) throw new HttpError(409, 'too_many_plans');
  const [p] = await sql`
    INSERT INTO maintenance_plans (company_id, service_id, title, visits, price, notes, is_active)
    VALUES (${c.id}, ${b.serviceId}, ${b.title}, ${b.visits}, ${b.price}, ${b.notes ?? null}, ${b.active ?? true}) RETURNING *`;
  await audit(req, 'company.plan_created', { targetType: 'company', targetId: c.id });
  res.status(201).json({ plan: maintenancePlanView(p) });
});
r.patch('/plans/:id', limits.write, validate({ params: z.object({ id: zId }), body: planSchema.partial() }), async (req, res) => {
  const c = await getOwnCompany(req);
  const cur = await one(sql`SELECT * FROM maintenance_plans WHERE id = ${req.v.params.id} AND company_id = ${c.id}`);
  if (!cur) throw notFound();
  const b = req.v.body;
  if (b.serviceId) await assertOffersService(c.id, b.serviceId);
  const [p] = await sql`
    UPDATE maintenance_plans SET service_id = ${b.serviceId ?? cur.service_id}, title = ${b.title ?? cur.title}, visits = ${b.visits ?? cur.visits},
      price = ${b.price ?? cur.price}, notes = ${'notes' in b ? (b.notes ?? null) : cur.notes}, is_active = ${b.active ?? cur.is_active}
    WHERE id = ${cur.id} RETURNING *`;
  await audit(req, 'company.plan_updated', { targetType: 'company', targetId: c.id });
  res.json({ plan: maintenancePlanView(p) });
});
// الحذف ما يأثر على المشتركين الحاليين (زياراتهم تكمّل لين تخلص)
r.delete('/plans/:id', validate({ params: z.object({ id: zId }) }), async (req, res) => {
  const c = await getOwnCompany(req);
  const del = await sql`DELETE FROM maintenance_plans WHERE id = ${req.v.params.id} AND company_id = ${c.id} RETURNING id`;
  if (!del.count) throw notFound();
  await audit(req, 'company.plan_deleted', { targetType: 'company', targetId: c.id });
  res.status(204).end();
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
  const rows = await sql`SELECT id, storage_key, caption, kind, width, height, pair_of FROM portfolio_images WHERE company_id = ${companyId} ORDER BY sort_order, id`;
  return rows.map((g) => ({ id: g.id, url: publicUrl(g.storage_key), caption: g.caption, kind: g.kind, width: g.width, height: g.height, pairOf: g.pair_of }));
}

r.get('/gallery', async (req, res) => {
  const c = await getOwnCompany(req);
  const plan = await effectivePlan(c);
  res.json({ gallery: await listGallery(c.id), limit: limitFor(plan, 'photos'), plan: plan.plan });
});

r.post('/gallery', limits.upload, imageUpload({ field: 'photos', maxFiles: 6, maxSizeMb: 6 }), async (req, res) => {
  const meta = parseOrThrow(z.object({ caption: clean(zOptText(120)), kind: z.enum(['work', 'before', 'after']).default('work') }), req.body);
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
    for (const f of files) await screenChatPhoto(f.buffer, { user: req.user.id });
    for (const f of files) saved.push(await saveImage(f.buffer, 'portfolio', { maxSize: 1600, thumb: true }));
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

// "قبل وبعد": صورتين مع بعض (الأولى قبل والثانية بعد) — العميل يقارن بينها بسحبة صباع
r.post('/gallery/pair', limits.upload, imageUpload({ field: 'photos', maxFiles: 2, maxSizeMb: 6 }), async (req, res) => {
  const meta = parseOrThrow(z.object({ caption: clean(zOptText(120)) }), req.body);
  const files = req.files || [];
  if (files.length !== 2) throw badRequest('two_photos_required');
  const c0 = await getOwnCompany(req);
  assertEditable(c0);
  const saved = [];
  let pair = null;
  try {
    for (const f of files) await screenChatPhoto(f.buffer, { user: req.user.id });
    for (const f of files) saved.push(await saveImage(f.buffer, 'portfolio', { maxSize: 1600, thumb: true }));
    await sql.begin(async (tx) => {
      const c = await getOwnCompany(req, { q: tx, lock: true });
      const plan = await effectivePlan(c, tx);
      const [{ n }] = await tx`SELECT COUNT(*)::int AS n FROM portfolio_images WHERE company_id = ${c.id}`;
      const max = limitFor(plan, 'photos');
      if (n + 2 > max) throw conflict('plan_limit_photos', { max, plan: plan.plan });
      const [before] = await tx`
        INSERT INTO portfolio_images (company_id, storage_key, width, height, caption, kind, sort_order)
        VALUES (${c.id}, ${saved[0].key}, ${saved[0].width}, ${saved[0].height}, ${meta.caption}, 'before', ${n}) RETURNING id`;
      pair = { companyId: c.id, ownerId: c.owner_id, beforeId: before.id };
      [pair.afterId] = (await tx`
        INSERT INTO portfolio_images (company_id, storage_key, width, height, caption, kind, sort_order, pair_of)
        VALUES (${c.id}, ${saved[1].key}, ${saved[1].width}, ${saved[1].height}, ${meta.caption}, 'after', ${n + 1}, ${before.id}) RETURNING id`).map((x) => x.id);
    });
  } catch (err) {
    for (const img of saved) await storage.delete(img.key);
    throw err;
  }
  if (pair) checkBeforeAfter({ ...pair, before: files[0].buffer, after: files[1].buffer }).catch(() => {});
  res.status(201).json({ added: 2, gallery: await listGallery(c0.id) });
});

r.patch(
  '/gallery/:id',
  limits.write,
  validate({ params: z.object({ id: zId }), body: z.object({ caption: clean(zOptText(120)), kind: z.enum(['work', 'before', 'after']) }) }),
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
  if (!isMobilePhone(c.phone)) throw badRequest('phone_not_mobile');
  if (phoneCodeChannel() === 'none') throw new HttpError(503, 'sms_not_configured');
  // مزودو الرسائل النصية المدعومون (تقنيات/يونيفونك) للأرقام السعودية؛ غيرها يتوثق برسالة واتساب
  if (phoneCodeChannel() === 'sms' && !isSaudiMobile(c.phone)) throw badRequest('sms_saudi_only');
  const last = await one(sql`SELECT created_at FROM phone_otps WHERE company_id = ${c.id} AND channel = 'outbound' ORDER BY id DESC LIMIT 1`);
  if (last && Date.now() - last.created_at.getTime() < 60_000) throw new HttpError(429, 'otp_cooldown', { retryAfter: 60 });
  // كل رسالة لها تكلفة: حد للموقع كله يوميًا غير حد كل شركة، عشان حسابات كثيرة ما تستهلك الرصيد
  const [{ sentToday }] = await sql`SELECT count(*)::int AS "sentToday" FROM audit_logs WHERE created_at > now() - interval '1 day' AND action = 'company.phone_code_sent'`;
  if (sentToday >= config.phoneCodesDailyLimit) throw new HttpError(429, 'otp_daily_limit');
  // نفس الرقم ما يوصله أكثر من 3 رموز باليوم من كل الشركات: شركة تكتب رقم غيرها وتضغط "أرسل" ما تقدر تزعجه برسائل
  const phoneKey = hmac(`otp-phone:${c.phone}`).slice(0, 16);
  const [{ toNumber }] = await sql`SELECT count(*)::int AS "toNumber" FROM audit_logs WHERE created_at > now() - interval '1 day' AND action = 'company.phone_code_sent' AND meta->>'phoneKey' = ${phoneKey}`;
  if (toNumber >= config.phoneCodesPerNumber) throw new HttpError(429, 'otp_number_limit');
  // نفس الحساب أو نفس العنوان: 5 رسائل باليوم بالكثير — حسابات قليلة رخيصة ما تقدر تستهلك حد الموقع كله
  const [{ mine }] = await sql`SELECT count(*)::int AS mine FROM audit_logs WHERE created_at > now() - interval '1 day' AND action = 'company.phone_code_sent' AND (actor_id = ${req.user.id} OR ip = ${req.ip ?? null})`;
  if (mine >= config.phoneCodesPerNumber + 2) throw new HttpError(429, 'otp_number_limit');

  const code = randomDigits(6);
  await sql`DELETE FROM phone_otps WHERE company_id = ${c.id} AND channel = 'outbound'`;
  await sql`
    INSERT INTO phone_otps (company_id, phone, code_hash, expires_at, channel)
    VALUES (${c.id}, ${c.phone}, ${hmac(`otp:${c.id}:${c.phone}:${code}`)}, ${addMs(10 * MINUTE)}, 'outbound')`;
  const sent = await sendPhoneCode(c.phone, code);
  if (!sent.delivered) {
    await sql`DELETE FROM phone_otps WHERE company_id = ${c.id} AND channel = 'outbound'`;
    throw new HttpError(502, sent.channel === 'whatsapp' ? 'whatsapp_send_failed' : 'sms_send_failed');
  }
  await audit(req, 'company.phone_code_sent', { targetType: 'company', targetId: c.id, meta: { delivery: sent.channel, phoneKey } });
  // delivery: whatsapp / sms = خرج فعلًا، console = طُبع في نافذة الخادم فقط (لا نقول للمستخدم إنه وصل جواله)
  res.json({ sent: true, delivery: sent.channel, ...(config.isTest ? { devCode: code } : {}) });
});

r.post('/phone/verify', limits.otp, validate({ body: z.object({ code: z.string().trim().regex(/^\d{6}$/) }) }), async (req, res) => {
  const c = await getOwnCompany(req);
  // فقط الرموز التي أرسلناها نحن للشركة — رمز "التوثيق عبر واتساب" تؤكده الإدارة وليس الشركة نفسها
  const otp = await one(sql`
    SELECT * FROM phone_otps WHERE company_id = ${c.id} AND channel = 'outbound' AND consumed_at IS NULL AND expires_at > now() ORDER BY id DESC LIMIT 1`);
  if (!otp || otp.attempts >= 5 || otp.phone !== c.phone) throw badRequest('otp_expired');
  if (!safeEqual(otp.code_hash, hmac(`otp:${c.id}:${c.phone}:${req.v.body.code}`))) {
    await sql`UPDATE phone_otps SET attempts = attempts + 1 WHERE id = ${otp.id}`;
    throw new HttpError(422, 'validation_failed', { fields: { code: 'invalid_code' } });
  }
  await sql.begin(async (tx) => {
    const used = await tx`UPDATE phone_otps SET consumed_at = now() WHERE id = ${otp.id} AND consumed_at IS NULL RETURNING id`;
    if (!used.count) throw badRequest('otp_expired');
    // الرقم لازم يكون نفسه اللي وصله الرمز: تغيير الرقم بنفس اللحظة كان يوثّق رقم ما وصله أي رمز
    const [ok] = await tx`UPDATE companies SET phone_verified_at = now(), updated_at = now() WHERE id = ${c.id} AND phone = ${otp.phone} RETURNING id`;
    if (!ok) throw badRequest('otp_expired');
    await logVerification(tx, c.id, { action: 'contact_verified', method: 'system', note: 'sms_otp', actorId: req.user.id });
    await audit(req, 'company.phone_verified', { targetType: 'company', targetId: c.id }, tx);
    if (c.kind === 'individual') await autoPublish(tx, c.id);
  });
  res.json({ ok: true });
});

// ——— توثيق الرقم عبر واتساب (بدون أي مزود): الشركة ترسل رسالة فيها رمز من رقمها إلى رقم واتساب فزعة ———
// وصول الرسالة من رقم الشركة هو الإثبات أنها تملك الرقم (واتساب نفسه يحدد رقم المرسل)، والرمز يربط الرسالة بهذا الطلب.
// إن كان رقم فزعة مربوطًا بالموقع يتم التوثيق تلقائيًا (services/phoneCode.js ← handleIncomingWhatsapp)،
// وإلا تصل الرسالة لتطبيق واتساب عند المالك فيتأكد من رقم المرسل ويُدخل الرمز في لوحة الإدارة.
const WA_REQUEST_TTL = 3 * DAY;

r.post('/phone/whatsapp-request', limits.otp, async (req, res) => {
  const c = await getOwnCompany(req);
  if (c.phone_verified_at) throw badRequest('phone_already_verified');
  if (!isMobilePhone(c.phone)) throw badRequest('phone_not_mobile');
  const target = await whatsappTarget();
  if (!target) throw new HttpError(503, 'whatsapp_unavailable');
  const last = await one(sql`SELECT created_at FROM phone_otps WHERE company_id = ${c.id} AND channel = 'whatsapp_inbound' ORDER BY id DESC LIMIT 1`);
  if (last && Date.now() - last.created_at.getTime() < 60_000) throw new HttpError(429, 'otp_cooldown', { retryAfter: 60 });

  const code = randomDigits(6);
  const expiresAt = addMs(WA_REQUEST_TTL);
  await sql.begin(async (tx) => {
    await tx`DELETE FROM phone_otps WHERE company_id = ${c.id} AND channel = 'whatsapp_inbound'`;
    await tx`
      INSERT INTO phone_otps (company_id, phone, code_hash, expires_at, channel)
      VALUES (${c.id}, ${c.phone}, ${whatsappRequestHash(c.id, c.phone, code)}, ${expiresAt}, 'whatsapp_inbound')`;
    await audit(req, 'company.whatsapp_verification_requested', { targetType: 'company', targetId: c.id, meta: { auto: target.auto } }, tx);
  });
  // التوثيق التلقائي لا يحتاج أحدًا من الإدارة — ننبههم فقط عندما يلزم تأكيد يدوي
  if (!target.auto) await notifyAdmins('contact_whatsapp_request', { company: c.name }, `/admin/companies/${c.id}`);
  const text = whatsappRequestText(c.name, code);
  res.json({ code, whatsappUrl: `https://wa.me/${target.number}?text=${encodeURIComponent(text)}`, phone: c.phone, expiresAt, auto: target.auto });
});

// إعادة فحص السجل التجاري عبر واثق
r.post('/recheck-cr', limits.otp, async (req, res) => {
  const c = await getOwnCompany(req);
  const match = await matchCommercialRegistration(c.cr_number, [c.cr_legal_name, c.name]);
  const { cr, verified } = match;
  if (cr.mode !== 'wathq') return res.json({ result: cr });
  const published = await sql.begin(async (tx) => {
    await saveCrResult(tx, c, match);
    return autoPublish(tx, c.id);
  });
  await audit(req, 'company.cr_rechecked', { targetType: 'company', targetId: c.id, meta: { verified, reason: match.reason ?? null } });
  res.json({ result: { ...cr, verified, reason: match.reason ?? null }, published });
});

// ——— إرسال الملف للمراجعة ———
// السجل متحقق منه (واثق) + الملف مكتمل = تظهر الشركة للعملاء فورًا؛ وإلا تنتظر التحقق التلقائي (services/crAuto.js).
// طلب المالك: لا مراجعة يدوية ولا رسائل للإدارة.
r.post('/submit', limits.write, async (req, res) => {
  const c = await getOwnCompany(req);
  const published = await sql.begin(async (tx) => {
    await transitionCompany(tx, c.id, 'submit', { actorId: req.user.id });
    await audit(req, 'company.submitted', { targetType: 'company', targetId: c.id }, tx);
    return autoPublish(tx, c.id);
  });
  res.json({ ...(await fullResponse(req)), published });
});

// ——— تعديل رقم السجل التجاري والاسم الرسمي (قبل الإرسال للمراجعة فقط) ———
r.put('/cr', limits.write, validate({ body: crSchema.extend({ legalName: zText(2, 150) }) }), async (req, res) => {
  const c = await getOwnCompany(req);
  if (!['draft', 'rejected'].includes(c.status)) throw new HttpError(403, 'cr_locked');
  const b = req.v.body;
  if (await crTakenBy(b.crNumber, c.id, req.user.id)) throw conflict('cr_taken', { fields: { crNumber: 'cr_taken' } });
  const match = await matchCommercialRegistration(b.crNumber, [b.legalName]);
  assertCrMatch(match);
  const { cr, verified } = match;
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
  const bank = await bankSettings();
  const open = c.status === 'verified' && f.subscriptions;
  res.json({
    billing: await billingSummary(c),
    plans: (await listPlans()).map(planView),
    gateway: { enabled: gateway.configured, testMode: !!gateway.testMode },
    // بيانات حساب فزعة للتحويل (تظهر لصاحب الشركة فقط عند تفعيلها من الإدارة)
    bank: bankReady(bank) ? { bankName: bank.bankName, beneficiary: bank.beneficiary, iban: bank.iban } : null,
    subscriptionsEnabled: f.subscriptions,
    canPay: open && gateway.configured,
    canTransfer: open && bankReady(bank),
    payments: (await companyPayments(c.id)).map(paymentView),
  });
});

r.post(
  '/billing/checkout',
  limits.checkout,
  validate({ body: z.object({ planCode: z.string().trim().regex(/^[a-z0-9_]{2,40}$/), couponCode: optional(z.string().trim().max(30)) }) }),
  async (req, res) => {
    const c = await getOwnCompany(req);
    const result = await createCheckout({ company: c, userId: req.user.id, planCode: req.v.body.planCode, couponCode: req.v.body.couponCode });
    await audit(req, 'billing.checkout_created', { targetType: 'company', targetId: c.id, meta: { ref: result.ref, plan: req.v.body.planCode, reused: result.reused, coupon: req.v.body.couponCode || undefined } });
    res.json({ ref: result.ref, url: result.url ?? null, activated: !!result.activated });
  }
);

// كود الخصم: معاينة السعر بعد الخصم قبل الدفع
r.post(
  '/billing/coupon',
  limits.redeem,
  validate({ body: z.object({ planCode: z.string().trim().regex(/^[a-z0-9_]{2,40}$/), code: z.string().trim().min(3).max(30) }) }),
  async (req, res) => {
    const c = await getOwnCompany(req);
    const plan = (await listPlans()).find((p) => p.code === req.v.body.planCode && p.tier === 'pro');
    if (!plan) throw new HttpError(422, 'validation_failed', { fields: { planCode: 'invalid' } });
    const deal = await applyCoupon(req.v.body.code, plan, c.id);
    res.json({ code: deal.coupon.code, price: plan.price_halalas / 100, discount: deal.discount / 100, final: deal.final / 100 });
  }
);

const zPayRef = z.string().regex(/^PAY-[23456789A-HJKMNP-Z]{10}$/);

// التحويل البنكي: الشركة تبلغنا بالتحويل، والإدارة تؤكد وصوله فيتفعّل الاشتراك
r.post(
  '/billing/bank-transfer',
  limits.checkout,
  validate({
    body: z.object({
      planCode: z.string().trim().regex(/^[a-z0-9_]{2,40}$/),
      payerName: zText(2, 120),
      payerReference: zOptText(60),
      couponCode: optional(z.string().trim().max(30)),
    }),
  }),
  async (req, res) => {
    const c = await getOwnCompany(req);
    const { planCode, payerName, payerReference, couponCode } = req.v.body;
    const ref = await submitBankTransfer({ company: c, userId: req.user.id, planCode, payerName, payerReference, couponCode });
    await audit(req, 'billing.bank_transfer_submitted', { targetType: 'company', targetId: c.id, meta: { ref, plan: planCode } });
    res.status(201).json({ ref });
  }
);

r.post('/billing/bank-transfer/:ref/cancel', limits.write, validate({ params: z.object({ ref: zPayRef }) }), async (req, res) => {
  const c = await getOwnCompany(req);
  await cancelBankTransfer(c.id, req.v.params.ref);
  await audit(req, 'billing.bank_transfer_cancelled', { targetType: 'company', targetId: c.id, meta: { ref: req.v.params.ref } });
  res.json({ ok: true });
});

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
  const empty = () => ({ view: 0, call: 0, whatsapp: 0, website: 0, email: 0, save: 0, qr: 0, widget: 0 });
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

// ——— الردود الجاهزة: قوالب تحفظها الشركة وترد بيها على الطلبات وعروض الأسعار بضغطة ———
const replySchema = z.object({ title: clean(zText(2, 60)), body: clean(zText(2, 1000)) });
r.get('/replies', async (req, res) => {
  const c = await getOwnCompany(req);
  const rows = await sql`SELECT id, title, body FROM company_reply_templates WHERE company_id = ${c.id} ORDER BY created_at`;
  res.json({ replies: rows, autoReplyId: c.auto_reply_id });
});
r.post('/replies', limits.write, validate({ body: replySchema }), async (req, res) => {
  const c = await getOwnCompany(req);
  const [{ n }] = await sql`SELECT COUNT(*)::int AS n FROM company_reply_templates WHERE company_id = ${c.id}`;
  if (n >= 20) throw conflict('replies_limit');
  const [row] = await sql`
    INSERT INTO company_reply_templates (company_id, title, body) VALUES (${c.id}, ${req.v.body.title}, ${req.v.body.body})
    RETURNING id, title, body`;
  res.status(201).json({ reply: row });
});
// رد تلقائي فوري على كل طلب جديد (واحد من الردود الجاهزة، أو null لإيقافه)
r.put('/auto-reply', limits.write, validate({ body: z.object({ replyId: zId.nullable() }) }), async (req, res) => {
  const c = await getOwnCompany(req);
  const { replyId } = req.v.body;
  if (replyId) await requireProFeature(c, 'autoReply');
  if (replyId && !(await one(sql`SELECT 1 FROM company_reply_templates WHERE id = ${replyId} AND company_id = ${c.id}`))) throw notFound();
  await sql`UPDATE companies SET auto_reply_id = ${replyId}, updated_at = now() WHERE id = ${c.id}`;
  res.json({ autoReplyId: replyId });
});

// ——— أداء الشركة (آخر 90 يوم) مقارنة بمتوسط الشركات اللي تقدم نفس الخدمات ———
async function performanceOf(companyIds) {
  const [row] = await sql`
    WITH reqs AS (
      SELECT sr.status, sr.accepted_at,
             extract(epoch FROM (LEAST(
               (SELECT min(e.created_at) FROM request_events e WHERE e.request_id = sr.id AND e.status IN ('accepted', 'rejected')),
               sr.quoted_at,
               (SELECT min(m.created_at) FROM request_messages m WHERE m.request_id = sr.id AND m.sender_side = 'company' AND NOT m.is_auto)
             ) - sr.created_at)) / 60 AS response_min
      FROM service_requests sr
      WHERE sr.company_id IN ${sql(companyIds)} AND sr.created_at > now() - interval '90 days'
    )
    SELECT COUNT(*)::int AS total,
           COUNT(*) FILTER (WHERE accepted_at IS NOT NULL)::int AS accepted,
           COUNT(*) FILTER (WHERE status = 'rejected')::int AS rejected,
           COUNT(*) FILTER (WHERE status = 'completed')::int AS completed,
           COUNT(*) FILTER (WHERE status = 'cancelled')::int AS cancelled,
           COUNT(*) FILTER (WHERE response_min IS NOT NULL)::int AS responded,
           percentile_cont(0.5) WITHIN GROUP (ORDER BY response_min) FILTER (WHERE response_min IS NOT NULL) AS median_response_min
    FROM reqs`;
  const [rating] = await sql`
    SELECT avg(rating_avg) FILTER (WHERE rating_count > 0) AS rating FROM companies WHERE id IN ${sql(companyIds)}`;
  const decided = row.accepted + row.rejected;
  return {
    total: row.total,
    accepted: row.accepted,
    completed: row.completed,
    cancelled: row.cancelled,
    responseRate: row.total ? row.responded / row.total : null,
    medianResponseMinutes: row.median_response_min == null ? null : Math.round(Number(row.median_response_min)),
    acceptanceRate: decided ? row.accepted / decided : null,
    completionRate: row.accepted ? row.completed / row.accepted : null,
    rating: rating.rating == null ? null : Math.round(Number(rating.rating) * 10) / 10,
  };
}

// مقارنة الأداء استعلام ثقيل على كل الشركات المشابهة: نحفظ النتيجة 10 دقايق لكل شركة
// shortcut: في ذاكرة الخادم (لكل نسخة لحالها) — يكفي لين يصير فيه أكثر من نسخة
const perfCache = new Map();
r.get('/performance', async (req, res) => {
  const c = await getOwnCompany(req);
  const hit = perfCache.get(c.id);
  if (hit && Date.now() - hit.at < 10 * 60_000) return res.json(hit.body);
  const peers = (
    await sql`
      SELECT DISTINCT cs2.company_id AS id FROM company_services cs1
      JOIN company_services cs2 ON cs2.service_id = cs1.service_id AND cs2.company_id <> cs1.company_id
      JOIN companies co ON co.id = cs2.company_id AND co.status = 'verified'
      WHERE cs1.company_id = ${c.id}`
  ).map((x) => x.id);
  const body = {
    periodDays: 90,
    mine: await performanceOf([c.id]),
    peers: peers.length ? await performanceOf(peers) : null,
    peersCount: peers.length,
    rating: c.rating_count ? Math.round(c.rating_avg * 10) / 10 : null,
    ratingCount: c.rating_count,
  };
  if (perfCache.size > 5000) perfCache.clear();
  perfCache.set(c.id, { at: Date.now(), body });
  res.json(body);
});

r.delete('/replies/:id', limits.write, validate({ params: z.object({ id: zId }) }), async (req, res) => {
  const c = await getOwnCompany(req);
  await sql`DELETE FROM company_reply_templates WHERE id = ${req.v.params.id} AND company_id = ${c.id}`;
  res.json({ ok: true });
});

// ——— الطلبات الواردة ———
r.get(
  '/requests',
  validate({
    query: z.object({
      status: z.enum(['new', 'active', 'awaiting', 'upcoming', 'completed', 'closed', 'all']).default('all'),
      // الترتيب: الأحدث، الأقدم (اللي ينتظر من زمان)، أو أقرب موعد يبيه العميل
      sort: z.enum(['newest', 'oldest', 'soonest']).default('newest'),
      q: zOptText(60),
      page: zPage,
      // التقويم يطلب أكثر من صفحة وحدة
      size: z.coerce.number().int().min(1).max(100).default(20),
    }),
  }),
  async (req, res) => {
    const c = await getOwnCompany(req);
    const { status, sort, q, page, size } = req.v.query;
    const filter = {
      new: sql`AND sr.status = 'new'`,
      active: sql`AND sr.status IN ('accepted', 'in_progress')`,
      // أرسلت سعرك والعميل ما وافق للحين
      awaiting: awaitingFilter(),
      upcoming: sql`AND sr.status IN ('new', 'accepted', 'in_progress')`,
      completed: sql`AND sr.status = 'completed'`,
      closed: sql`AND sr.status IN ('rejected', 'cancelled')`,
      all: sql``,
    }[status];
    // بحث برقم الطلب أو اسم العميل أو الخدمة
    const term = q ? `%${escapeLike(q)}%` : null;
    const search = term
      ? sql`AND (sr.ref ILIKE ${term} OR EXISTS (SELECT 1 FROM users cu WHERE cu.id = sr.customer_id AND cu.name ILIKE ${term})
          OR EXISTS (SELECT 1 FROM services sv WHERE sv.id = sr.service_id AND (sv.name_ar ILIKE ${term} OR sv.name_en ILIKE ${term})))`
      : sql``;
    const order = {
      newest: sql`sr.created_at DESC`,
      oldest: sql`sr.created_at ASC`,
      soonest: sql`sr.preferred_date ASC NULLS LAST, sr.created_at DESC`,
    }[sort];
    const [{ n: total }] = await sql`SELECT COUNT(*)::int AS n FROM service_requests sr WHERE sr.company_id = ${c.id} ${filter} ${search}`;
    const counts = await sql`SELECT status, COUNT(*)::int AS n FROM service_requests WHERE company_id = ${c.id} GROUP BY status`;
    const [{ n: awaiting }] = await sql`SELECT COUNT(*)::int AS n FROM service_requests sr WHERE sr.company_id = ${c.id} ${awaitingFilter()}`;
    const rows = await sql`
      SELECT sr.*, u.name AS customer_name, s.name_ar AS service_ar, s.name_en AS service_en, s.icon AS service_icon, rv.id AS review_id, rv.rating AS review_rating,
             tech.name AS assignee_name
      FROM service_requests sr JOIN users u ON u.id = sr.customer_id JOIN services s ON s.id = sr.service_id
      LEFT JOIN reviews rv ON rv.request_id = sr.id
      LEFT JOIN users tech ON tech.id = sr.assigned_to
      WHERE sr.company_id = ${c.id} ${filter} ${search}
      ORDER BY ${order} LIMIT ${size} OFFSET ${(page - 1) * size}`;
    res.json({
      total,
      page,
      pageSize: size,
      counts: { ...Object.fromEntries(counts.map((x) => [x.status, x.n])), awaiting },
      requests: rows.map((row) => ({
        ref: row.ref,
        status: row.status,
        createdAt: row.created_at,
        serviceAr: row.service_ar,
        serviceEn: row.service_en,
        serviceIcon: row.service_icon ?? null,
        // أول سطر من وصف العميل (يكفي للفرز السريع بدون فتح الطلب)
        excerpt: String(row.details || '').replace(/\s+/g, ' ').slice(0, 140),
        customerName: row.customer_name,
        cityId: row.city_id,
        areaId: row.area_id,
        district: row.district,
        budget: row.budget,
        preferredDate: row.preferred_date,
        preferredTime: row.preferred_time,
        hasReview: !!row.review_id,
        reviewRating: row.review_rating ?? null,
        urgent: row.urgent,
        appointmentDate: row.appointment_date,
        appointmentTime: row.appointment_time,
        // طلب عرض سعر (العميل يقارن بين عدة شركات) وهل أرسلت الشركة سعرها
        isQuoteRequest: !!row.quote_group,
        quoted: !!row.quoted_at,
        // العميل وافق على عرض السعر الحالي (ضغطة أو توقيع) — يسقط لو تغيّر السعر
        quoteApproved: !!row.quote_signed_at && row.quote_amount != null && Number(row.quote_signed_amount) === Number(row.quote_amount),
        assigneeName: row.assignee_name ?? null,
        packageLabel: row.package_label ?? null,
      })),
    });
  }
);

// ——— "انشر شركتك": كود الدعوة وQR ورابط الويدجت ———
r.get('/growth', async (req, res) => {
  const c = await getOwnCompany(req);
  const code = await referralCodeOf(c.id);
  const s = await growthSettings();
  const [{ invited, rewarded }] = await sql`
    SELECT COUNT(*)::int AS invited, COUNT(*) FILTER (WHERE referral_rewarded_at IS NOT NULL)::int AS rewarded FROM companies WHERE referred_by = ${c.id}`;
  const [{ qr }] = await sql`SELECT COUNT(*)::int AS qr FROM company_events WHERE company_id = ${c.id} AND type = 'qr'`;
  const [{ widget }] = await sql`SELECT COUNT(*)::int AS widget FROM company_events WHERE company_id = ${c.id} AND type = 'widget'`;
  res.json({
    slug: c.slug,
    verified: c.status === 'verified',
    pageUrl: `${config.appUrl}/companies/${c.slug}`,
    qrUrl: `${config.appUrl}/companies/${c.slug}?src=qr`,
    embedUrl: `${config.appUrl}/embed/company/${c.slug}`,
    // موقعك الخاص: /s/اسم-الشركة، والرابط الفرعي لما يكون الدومين حقيقي (مو localhost)
    miniUrl: `${config.appUrl}/s/${c.slug}`,
    // "جيب عملاءك": اللي يسجّل من هالرابط ياخذ نقاط ترحيب ويتابع الشركة
    customerInviteUrl: `${config.appUrl}/companies/${c.slug}?invite=1`,
    invitedCustomers: (await one(sql`SELECT COUNT(*)::int AS n FROM users WHERE invited_by_company = ${c.id}`)).n,
    // رابط فرعي بس على دومين حقيقي (مو رقم IP مثل 127.0.0.1 — يطلع رابط مكسور)
    subdomainUrl: config.siteRootDomain && config.siteRootDomain.includes('.') && !isIP(config.siteRootDomain) ? `https://${c.slug}.${config.siteRootDomain}` : null,
    referral: { code, link: `${config.appUrl}/business?ref=${code}`, days: s.referralDays, invited, rewarded },
    stats: { qr, widget },
  });
});

// الـ QR (SVG) لصفحة الشركة — للبوستر والستيكر المطبوع
r.get('/qr.svg', async (req, res) => {
  const c = await getOwnCompany(req);
  const svg = await QRCode.toString(`${config.appUrl}/companies/${c.slug}?src=qr`, { type: 'svg', errorCorrectionLevel: 'H', margin: 1, color: { dark: '#1f2a24', light: '#ffffff' } });
  res.setHeader('Cache-Control', 'private, max-age=300');
  res.type('image/svg+xml').send(svg);
});

// ——— الفريق: حسابات للفنيين — كل فني يشوف الطلبات اللي انوزعت عليه بس ———
// عدد الفنيين حسب الباقة (المجانية فني واحد، Pro لين 15) — وحد أعلى ثابت للأمان
const HARD_MAX_TEAM = 50;
const teamMax = (plan) => Math.min(Number(plan.features.teamMembers ?? 1), HARD_MAX_TEAM);
// مزايا Pro: لو الباقة ما فيها الميزة ← رمز pro_required (الواجهة تعرض "رقّي لـ Pro")
async function requireProFeature(c, feature) {
  const plan = await effectivePlan(c);
  if (!plan.features[feature]) throw new HttpError(403, 'pro_required', { feature });
  return plan;
}
const INVITE_TTL = 7 * DAY;
const memberView = (m) => ({
  userId: m.user_id,
  name: m.name,
  email: m.email,
  phone: m.phone,
  title: m.title,
  active: m.status === 'active',
  joined: !!m.password_changed_at,
  lastLoginAt: m.last_login_at,
  openJobs: m.open_jobs ?? 0,
  createdAt: m.created_at,
});
async function teamOf(companyId) {
  const rows = await sql`
    SELECT m.user_id, m.title, m.created_at, u.name, u.email, u.phone, u.status, u.last_login_at, u.password_changed_at,
           (SELECT COUNT(*)::int FROM service_requests sr WHERE sr.assigned_to = m.user_id AND sr.status IN ('accepted', 'in_progress')) AS open_jobs
    FROM company_members m JOIN users u ON u.id = m.user_id WHERE m.company_id = ${companyId} ORDER BY m.created_at`;
  const stats = await technicianStats(rows.map((r) => r.user_id));
  return rows.map((r) => ({ ...memberView(r), ...(stats.get(r.user_id) || { rating: null, ratingCount: 0, completedJobs: 0 }) }));
}
/** رابط دعوة الفني (يحط كلمة مروره بنفسه) — صالح 7 أيام */
async function inviteLink(userId, q = sql) {
  await q`DELETE FROM auth_tokens WHERE user_id = ${userId} AND purpose = 'reset_password'`;
  const token = randomToken(32);
  await q`INSERT INTO auth_tokens (user_id, purpose, token_hash, expires_at) VALUES (${userId}, 'reset_password', ${sha256(token)}, ${addMs(INVITE_TTL)})`;
  return `${config.appUrl}/reset-password?token=${encodeURIComponent(token)}&invite=1`;
}
// "دوام رمضان والعيد": دوام خاص لفترة (لين 60 يوم)
r.put('/special-hours', limits.write, validate({ body: z.object({ label: z.enum(['ramadan', 'eid', 'national', 'other']), from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), text: zText(3, 100) }) }), async (req, res) => {
  const c = await getOwnCompany(req);
  const b = req.v.body;
  const days = (new Date(b.to) - new Date(b.from)) / 86_400_000;
  if (days < 0 || days > 60) throw new HttpError(422, 'validation_failed', { fields: { to: 'invalid_date' } });
  if (detectContactInfo(b.text).found) throw new HttpError(422, 'contact_info_blocked', { fields: { text: 'contact_info' } });
  const value = { label: b.label, from: b.from, to: b.to, text: b.text };
  await sql`UPDATE companies SET special_hours = ${sql.json(value)}, updated_at = now() WHERE id = ${c.id}`;
  res.json({ specialHours: value });
});
r.delete('/special-hours', async (req, res) => {
  const c = await getOwnCompany(req);
  await sql`UPDATE companies SET special_hours = NULL, updated_at = now() WHERE id = ${c.id}`;
  res.json({ specialHours: null });
});

// كشف الفنيين الشهري (لصاحب الشركة)
r.get('/team/statement', validate({ query: z.object({ month: z.string().max(7).optional() }) }), async (req, res) => {
  const c = await getOwnCompany(req);
  res.json(await teamStatement(c.id, monthOf(req.v.query.month)));
});
r.patch('/team/:userId/pay', limits.write, validate({ params: z.object({ userId: zId }), body: z.object({ payPercent: z.coerce.number().int().min(0).max(100), payFixed: z.coerce.number().min(0).max(10000) }) }), async (req, res) => {
  const c = await getOwnCompany(req);
  const [m] = await sql`UPDATE company_members SET pay_percent = ${req.v.body.payPercent}, pay_fixed = ${req.v.body.payFixed} WHERE company_id = ${c.id} AND user_id = ${req.v.params.userId} RETURNING user_id`;
  if (!m) throw notFound();
  res.json({ ok: true });
});
r.get('/team', async (req, res) => {
  const c = await getOwnCompany(req);
  res.json({ team: await teamOf(c.id), max: teamMax(await effectivePlan(c)) });
});
r.post(
  '/team',
  limits.write,
  validate({ body: z.object({ name: zPublicName(2, 80), email: zEmail, phone: optional(zMobile), title: clean(zOptText(60)) }) }),
  async (req, res) => {
    const c = await getOwnCompany(req);
    assertEditable(c);
    const b = req.v.body;
    if (await one(sql`SELECT 1 FROM users WHERE email = ${b.email}`)) throw new HttpError(422, 'validation_failed', { fields: { email: 'email_taken' } });
    const placeholder = await hashPassword(randomToken(32));
    const link = await sql.begin(async (tx) => {
      // قفل صف الشركة: إضافتان بنفس اللحظة ما تتجاوزان حد الفريق
      await tx`SELECT 1 FROM companies WHERE id = ${c.id} FOR NO KEY UPDATE`;
      const [{ n }] = await tx`SELECT COUNT(*)::int AS n FROM company_members WHERE company_id = ${c.id}`;
      const max = teamMax(await effectivePlan(c));
      if (n >= max) throw conflict('team_limit', { max, pro: max < PRO_FEATURES.teamMembers });
      const [u] = await tx`
        INSERT INTO users (name, email, phone, password_hash, role, locale) VALUES (${b.name}, ${b.email}, ${b.phone ?? null}, ${placeholder}, 'staff', 'ar')
        RETURNING id`;
      await tx`INSERT INTO company_members (company_id, user_id, title) VALUES (${c.id}, ${u.id}, ${b.title})`;
      await audit(req, 'company.team_added', { targetType: 'user', targetId: u.id }, tx);
      return inviteLink(u.id, tx);
    });
    sendMail({ to: b.email, ...emails.teamInvite(b.name, c.name, link) }).catch(() => {});
    res.status(201).json({ team: await teamOf(c.id), inviteLink: link });
  }
);
r.post('/team/:userId/invite', limits.write, validate({ params: z.object({ userId: zId }) }), async (req, res) => {
  const c = await getOwnCompany(req);
  const m = await one(sql`SELECT u.id, u.name, u.email, u.google_sub, u.email_verified_at FROM company_members m JOIN users u ON u.id = m.user_id WHERE m.company_id = ${c.id} AND m.user_id = ${req.v.params.userId} AND u.status = 'active'`);
  if (!m) throw notFound();
  // الرابط يوصل صاحب الشركة: حساب أثبته الفني بجوجل ما ينفتح بكلمة مرور منه
  if (m.google_sub) throw conflict('member_uses_google');
  const link = await inviteLink(m.id);
  sendMail({ to: m.email, ...emails.teamInvite(m.name, c.name, link) }).catch(() => {});
  // الفني فعّل حسابه: الرابط يروح لبريده بس — لو رجع لصاحب الشركة يقدر يغيّر كلمة مروره ويدخل باسمه
  res.json(m.email_verified_at ? { emailed: true } : { inviteLink: link });
});
r.delete('/team/:userId', limits.write, validate({ params: z.object({ userId: zId }) }), async (req, res) => {
  const c = await getOwnCompany(req);
  await sql.begin(async (tx) => {
    const [m] = await tx`DELETE FROM company_members WHERE company_id = ${c.id} AND user_id = ${req.v.params.userId} RETURNING user_id, pay_percent, pay_fixed`;
    if (!m) throw notFound();
    // مستحقاته عن الشغل اللي خلّصه تبقى في كشف الشهر
    await tx`
      INSERT INTO company_ex_members (company_id, user_id, pay_percent, pay_fixed) VALUES (${c.id}, ${m.user_id}, ${m.pay_percent}, ${m.pay_fixed})
      ON CONFLICT (company_id, user_id) DO UPDATE SET pay_percent = EXCLUDED.pay_percent, pay_fixed = EXCLUDED.pay_fixed, removed_at = now()`;
    // حساب الفني يتوقف، وطلباته المفتوحة ترجع لصاحب الشركة
    await tx`UPDATE users SET status = 'suspended', status_reason = 'removed_from_team', updated_at = now() WHERE id = ${m.user_id} AND role = 'staff'`;
    await tx`UPDATE service_requests SET assigned_to = NULL WHERE assigned_to = ${m.user_id} AND company_id = ${c.id} AND status IN ('new', 'accepted', 'in_progress')`;
    await destroyAllSessions(m.user_id, {}, tx);
    await audit(req, 'company.team_removed', { targetType: 'user', targetId: m.user_id }, tx);
  });
  res.json({ team: await teamOf(c.id) });
});

// ——— سجل العملاء: مين طلب من الشركة قبل، وكم مرة، وملاحظاتها عن كل عميل ———
// ——— قوالب عروض الأسعار الجاهزة ———
const templateItems = z.object({
  items: z.array(z.object({ label: zText(1, 120), qty: z.coerce.number().min(0.01).max(9999), price: z.coerce.number().min(0).max(1_000_000) })).min(1).max(20),
  vat: z.enum(['none', 'added', 'included']).default('none'),
  validDays: z.coerce.number().int().min(1).max(90).nullable().optional(),
});
const listTemplates = async (companyId) =>
  (await sql`SELECT id, name, items FROM quote_templates WHERE company_id = ${companyId} ORDER BY name LIMIT 50`).map((t) => ({ id: t.id, name: t.name, ...t.items }));
r.get('/quote-templates', async (req, res) => {
  const c = await getOwnCompany(req);
  res.json({ templates: await listTemplates(c.id) });
});
r.post('/quote-templates', limits.write, validate({ body: templateItems.extend({ name: zText(2, 80) }) }), async (req, res) => {
  const c = await getOwnCompany(req);
  const { name, ...items } = req.v.body;
  const [{ n }] = await sql`SELECT COUNT(*)::int AS n FROM quote_templates WHERE company_id = ${c.id}`;
  if (n >= 50) throw new HttpError(409, 'too_many_templates');
  await sql`INSERT INTO quote_templates (company_id, name, items) VALUES (${c.id}, ${name}, ${sql.json(items)})`;
  res.status(201).json({ templates: await listTemplates(c.id) });
});
r.delete('/quote-templates/:id', validate({ params: z.object({ id: zId }) }), async (req, res) => {
  const c = await getOwnCompany(req);
  await sql`DELETE FROM quote_templates WHERE id = ${req.v.params.id} AND company_id = ${c.id}`;
  res.json({ templates: await listTemplates(c.id) });
});

// ——— مخزون قطع الغيار ———
const partView = (p) => ({ id: p.id, name: p.name, qty: p.qty, price: Number(p.price), lowAt: p.low_at, low: p.qty <= p.low_at });
const listParts = async (companyId) => (await sql`SELECT * FROM company_parts WHERE company_id = ${companyId} ORDER BY name`).map(partView);
const partBody = z.object({ name: zText(2, 120), qty: z.coerce.number().int().min(-100000).max(1_000_000), price: z.coerce.number().min(0).max(1_000_000), lowAt: z.coerce.number().int().min(0).max(100000).default(2) });
r.get('/parts', async (req, res) => {
  const c = await getOwnCompany(req);
  res.json({ parts: await listParts(c.id) });
});
r.post('/parts', limits.write, validate({ body: partBody }), async (req, res) => {
  const c = await getOwnCompany(req);
  const b = req.v.body;
  const [{ n }] = await sql`SELECT COUNT(*)::int AS n FROM company_parts WHERE company_id = ${c.id}`;
  if (n >= 500) throw new HttpError(409, 'too_many_parts');
  await sql`
    INSERT INTO company_parts (company_id, name, qty, price, low_at) VALUES (${c.id}, ${b.name}, ${b.qty}, ${b.price}, ${b.lowAt})
    ON CONFLICT (company_id, name) DO UPDATE SET qty = EXCLUDED.qty, price = EXCLUDED.price, low_at = EXCLUDED.low_at, updated_at = now()`;
  res.status(201).json({ parts: await listParts(c.id) });
});
r.patch('/parts/:id', limits.write, validate({ params: z.object({ id: zId }), body: partBody }), async (req, res) => {
  const c = await getOwnCompany(req);
  const b = req.v.body;
  const rows = await sql`UPDATE company_parts SET name = ${b.name}, qty = ${b.qty}, price = ${b.price}, low_at = ${b.lowAt}, updated_at = now() WHERE id = ${req.v.params.id} AND company_id = ${c.id} RETURNING id`;
  if (!rows.count) throw notFound();
  res.json({ parts: await listParts(c.id) });
});
r.delete('/parts/:id', validate({ params: z.object({ id: zId }) }), async (req, res) => {
  const c = await getOwnCompany(req);
  await sql`DELETE FROM company_parts WHERE id = ${req.v.params.id} AND company_id = ${c.id}`;
  res.json({ parts: await listParts(c.id) });
});

// ——— فيديو تعريفي قصير في صفحة الشركة (لين 25 ميجا) ———
r.post('/intro-video', limits.upload, chatUpload({ maxSizeMb: 25 }), async (req, res) => {
  const c = await getOwnCompany(req);
  assertEditable(c);
  const file = req.files?.video?.[0];
  if (!file) throw new HttpError(422, 'validation_failed', { fields: { video: 'required' } });
  // الفيديو ما ينفحص آليًا قبل النشر (رقم مكتوب أو منطوق فيه يطلع للزوار) — موقوف لين يتفعّل COMPANY_INTRO_VIDEO
  if (!config.companyIntroVideo) throw new HttpError(403, 'intro_video_paused');
  const video = await saveVideo(file.buffer, 'company-video');
  await sql`UPDATE companies SET intro_video = ${video.key}, intro_video_mime = ${video.mime}, updated_at = now() WHERE id = ${c.id}`;
  if (c.intro_video) await storage.delete(c.intro_video).catch(() => {});
  await audit(req, 'company.intro_video', { targetType: 'company', targetId: c.id });
  res.json({ introVideo: `/api/companies/${c.slug}/video` });
});
r.delete('/intro-video', async (req, res) => {
  const c = await getOwnCompany(req);
  if (c.intro_video) await storage.delete(c.intro_video).catch(() => {});
  await sql`UPDATE companies SET intro_video = NULL, intro_video_mime = NULL, updated_at = now() WHERE id = ${c.id}`;
  res.json({ introVideo: null });
});

// ——— خريطة الطلب في مدينتك (من مزايا Pro): الأحياء اللي فيها طلب أكثر على خدماتك آخر 60 يوم ———
r.get('/demand', async (req, res) => {
  const c = await getOwnCompany(req);
  if (!isPro(c)) throw new HttpError(403, 'pro_required', { feature: 'demand' });
  const rows = await sql`
    SELECT a.id, a.name_ar, a.name_en, COUNT(*)::int AS n FROM (
      SELECT area_id FROM service_requests WHERE city_id = ${c.city_id} AND area_id IS NOT NULL AND created_at > now() - interval '60 days'
        AND service_id IN (SELECT service_id FROM company_services WHERE company_id = ${c.id})
      UNION ALL
      SELECT area_id FROM open_jobs WHERE city_id = ${c.city_id} AND area_id IS NOT NULL AND created_at > now() - interval '60 days'
        AND service_id IN (SELECT service_id FROM company_services WHERE company_id = ${c.id})
    ) d JOIN areas a ON a.id = d.area_id
    GROUP BY a.id HAVING COUNT(*) >= 2 ORDER BY n DESC LIMIT 15`;
  res.json({ areas: rows.map((x) => ({ id: x.id, nameAr: x.name_ar, nameEn: x.name_en, count: x.n })) });
});

// ——— أكواد خصم الشركة لعملائها (من مزايا Pro): العميل يكتبه وهو يدفع عن طريق فزعة، والخصم من مبلغ الشركة ———
const MAX_ACTIVE_COUPONS = 20;
const ownCoupons = async (companyId) => (await sql`SELECT * FROM customer_coupons WHERE company_id = ${companyId} ORDER BY created_at DESC LIMIT 100`).map(customerCouponView);
async function proCompany(req) {
  const c = await getOwnCompany(req);
  if (!isPro(c)) throw new HttpError(403, 'pro_required', { feature: 'coupons' });
  return c;
}
r.get('/coupons', async (req, res) => {
  const c = await proCompany(req);
  res.json({ coupons: await ownCoupons(c.id) });
});
r.post('/coupons', limits.write, validate({ body: customerCouponSchema }), async (req, res) => {
  const c = await proCompany(req);
  await sql.begin(async (tx) => {
    await tx`SELECT 1 FROM companies WHERE id = ${c.id} FOR NO KEY UPDATE`;
    const [{ n }] = await tx`SELECT COUNT(*)::int AS n FROM customer_coupons WHERE company_id = ${c.id} AND is_active`;
    if (n >= MAX_ACTIVE_COUPONS) throw new HttpError(409, 'too_many_coupons', { max: MAX_ACTIVE_COUPONS });
    // على نفس اتصال المعاملة: لو أخذ اتصال ثاني والباقي ينتظرون القفل، تخلص اتصالات القاعدة كلها ويوقف الموقع
    await createCustomerCoupon(req.v.body, { userId: req.user.id, companyId: c.id, q: tx });
  });
  await audit(req, 'company.coupon_created', { targetType: 'company', targetId: c.id, meta: { code: req.v.body.code } });
  res.status(201).json({ coupons: await ownCoupons(c.id) });
});
// إيقاف/تشغيل: مسموح حتى بعد ما ينتهي Pro (عشان يوقف كود)
r.patch('/coupons/:id', validate({ params: z.object({ id: zId }), body: z.object({ isActive: z.boolean() }) }), async (req, res) => {
  const c = await getOwnCompany(req);
  if (req.v.body.isActive && !isPro(c)) throw new HttpError(403, 'pro_required', { feature: 'coupons' });
  const rows = await sql`UPDATE customer_coupons SET is_active = ${req.v.body.isActive} WHERE id = ${req.v.params.id} AND company_id = ${c.id} RETURNING id`;
  if (!rows.count) throw notFound();
  res.json({ coupons: await ownCoupons(c.id) });
});

r.get('/customers', validate({ query: z.object({ q: zOptText(60), page: zPage }) }), async (req, res) => {
  const c = await getOwnCompany(req);
  await requireProFeature(c, 'crm');
  const { q, page } = req.v.query;
  const size = 20;
  const term = q ? `%${escapeLike(q)}%` : null;
  const search = term ? sql`AND u.name ILIKE ${term}` : sql``;
  const [{ n: total }] = await sql`
    SELECT COUNT(DISTINCT sr.customer_id)::int AS n FROM service_requests sr JOIN users u ON u.id = sr.customer_id
    WHERE sr.company_id = ${c.id} ${search}`;
  const rows = await sql`
    SELECT u.id, u.name, COUNT(*)::int AS requests,
           COUNT(*) FILTER (WHERE sr.status = 'completed')::int AS completed,
           MAX(sr.created_at) AS last_at,
           SUM(COALESCE(sr.quote_amount, sr.package_amount, 0)) FILTER (WHERE sr.status = 'completed')::float8 AS spent,
           bool_or(sr.status IN ('accepted', 'in_progress', 'completed')) AS revealed,
           (SELECT rv.rating FROM reviews rv WHERE rv.company_id = ${c.id} AND rv.customer_id = u.id ORDER BY rv.created_at DESC LIMIT 1)::float8 AS last_rating,
           (SELECT note FROM company_customer_notes n WHERE n.company_id = ${c.id} AND n.customer_id = u.id) AS note
    FROM service_requests sr JOIN users u ON u.id = sr.customer_id
    WHERE sr.company_id = ${c.id} ${search}
    GROUP BY u.id ORDER BY last_at DESC LIMIT ${size} OFFSET ${(page - 1) * size}`;
  res.json({
    total,
    page,
    pageSize: size,
    customers: rows.map((x) => ({
      id: x.id,
      name: x.name,
      requests: x.requests,
      completed: x.completed,
      lastAt: x.last_at,
      spent: x.spent || 0,
      lastRating: x.last_rating,
      note: x.note,
      repeat: x.requests > 1,
    })),
  });
});
r.get('/customers/:id', validate({ params: z.object({ id: zId }) }), async (req, res) => {
  const c = await getOwnCompany(req);
  await requireProFeature(c, 'crm');
  const rows = await sql`
    SELECT sr.ref, sr.status, sr.created_at, sr.quote_amount, sr.package_amount, sr.contact_phone, sr.pay_status, sr.city_id, s.name_ar AS service_ar, s.name_en AS service_en, s.icon AS service_icon,
           u.name AS customer_name
    FROM service_requests sr JOIN services s ON s.id = sr.service_id JOIN users u ON u.id = sr.customer_id
    WHERE sr.company_id = ${c.id} AND sr.customer_id = ${req.v.params.id} ORDER BY sr.created_at DESC LIMIT 100`;
  if (!rows.length) throw notFound();
  // الجوال يطلع بس من طلب قبلته الشركة واندفع داخل فزعة (نفس قاعدة صفحة الطلب) — قبل الدفع الرقم طريق للخروج برا المنصة
  const phone = rows.find((x) => ['accepted', 'in_progress', 'completed'].includes(x.status) && ['held', 'released'].includes(x.pay_status) && x.contact_phone)?.contact_phone || null;
  const note = await one(sql`SELECT note, updated_at FROM company_customer_notes WHERE company_id = ${c.id} AND customer_id = ${req.v.params.id}`);
  res.json({
    customer: { id: req.v.params.id, name: rows[0].customer_name, phone },
    note: note?.note || '',
    noteUpdatedAt: note?.updated_at || null,
    requests: rows.map((x) => ({
      ref: x.ref,
      status: x.status,
      createdAt: x.created_at,
      amount: x.quote_amount ?? x.package_amount ?? null,
      cityId: x.city_id,
      serviceAr: x.service_ar,
      serviceEn: x.service_en,
      serviceIcon: x.service_icon,
    })),
  });
});
r.put('/customers/:id/note', limits.write, validate({ params: z.object({ id: zId }), body: z.object({ note: zText(0, 2000) }) }), async (req, res) => {
  const c = await getOwnCompany(req);
  await requireProFeature(c, 'crm');
  if (!(await one(sql`SELECT 1 FROM service_requests WHERE company_id = ${c.id} AND customer_id = ${req.v.params.id} LIMIT 1`))) throw notFound();
  if (!req.v.body.note) await sql`DELETE FROM company_customer_notes WHERE company_id = ${c.id} AND customer_id = ${req.v.params.id}`;
  else {
    await sql`
      INSERT INTO company_customer_notes (company_id, customer_id, note) VALUES (${c.id}, ${req.v.params.id}, ${req.v.body.note})
      ON CONFLICT (company_id, customer_id) DO UPDATE SET note = EXCLUDED.note, updated_at = now()`;
  }
  res.json({ ok: true });
});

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
  const photos = await reviewPhotos(rows.map((x) => x.id));
  res.json({
    total,
    page,
    pageSize: size,
    reviews: rows.map((x) => ({
      id: x.id,
      ref: x.ref,
      photos: photos.get(x.id) || [],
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
  if (detectContactInfo(req.v.body.reply).found) throw new HttpError(422, 'contact_info_blocked', { fields: { reply: 'contact_info' } });
  const c = await getOwnCompany(req);
  const [review] = await sql`
    UPDATE reviews SET reply = ${maskAbuse(req.v.body.reply).text}, replied_at = now(), updated_at = now()
    WHERE id = ${req.v.params.id} AND company_id = ${c.id} RETURNING id, customer_id`;
  if (!review) throw notFound();
  await notify(review.customer_id, 'review_reply', { company: c.name }, `/companies/${c.slug}`);
  await audit(req, 'review.replied', { targetType: 'review', targetId: review.id });
  res.status(204).end();
});


// ——— مساعد الكتابة بالذكاء الاصطناعي (وصف الشركة، رد على العميل، بنود عرض السعر) ———
// طلب واحد شغّال لكل شركة: الحد اليومي ينحسب من سجل الاستخدام بعد ما يخلص الطلب، فطلبات متوازية كانت تعدّي الحد كلها
const aiBusy = new Set();
r.post('/ai/write', limits.write, validate({ body: z.object({ kind: z.enum(['description', 'reply', 'quote', 'summary']), ref: optional(zRef), hint: zOptText(500) }) }), async (req, res) => {
  const c = await getOwnCompany(req);
  assertEditable(c);
  if (aiBusy.has(c.id)) throw new HttpError(429, 'ai_busy');
  aiBusy.add(c.id);
  try {
    const out = await companyAiWrite(c, req.v.body);
    await audit(req, 'company.ai_write', { targetType: 'company', targetId: c.id, meta: { kind: req.v.body.kind } });
    res.json(out);
  } finally {
    aiBusy.delete(c.id);
  }
});


// ——— "تصدير للمحاسب": طلبات الشهر (المكتملة) بالقيمة والضريبة وطريقة الدفع — ملف Excel ———
const STATUS_AR = { completed: 'مكتمل', in_progress: 'قيد التنفيذ', accepted: 'مقبول', cancelled: 'ملغي', rejected: 'مرفوض', new: 'جديد' };
const PAY_AR = { none: 'دفع للشركة مباشرة', held: 'محفوظ عند فزعة', released: 'تحوّل لك', refunded: 'رجع للعميل' };
r.get('/export/month', validate({ query: z.object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/) }) }), async (req, res) => {
  const c = await getOwnCompany(req);
  if (!isPro(c)) throw new HttpError(403, 'pro_required', { feature: 'accountantExport' });
  const { month } = req.v.query;
  const rows = await sql`
    SELECT sr.ref, sr.completed_at, sr.status, s.name_ar, u.name AS customer, sr.quote_amount, sr.package_amount, sr.quote_items, sr.pay_status, sr.tip_halalas,
           p.commission_halalas, t.name AS tech
    FROM service_requests sr JOIN services s ON s.id = sr.service_id JOIN users u ON u.id = sr.customer_id
    LEFT JOIN users t ON t.id = sr.assigned_to
    LEFT JOIN request_payouts p ON p.request_id = sr.id
    WHERE sr.company_id = ${c.id} AND sr.status = 'completed'
      AND to_char(sr.completed_at AT TIME ZONE 'Asia/Riyadh', 'YYYY-MM') = ${month}
    ORDER BY sr.completed_at LIMIT 5000`;
  const num = (v) => (v == null ? null : Math.round(Number(v) * 100) / 100);
  const data = rows.map((x) => {
    const total = num(x.quote_amount ?? x.package_amount);
    const vat = x.quote_items?.vatAmount != null ? num(x.quote_items.vatAmount) : null;
    return [x.ref, x.completed_at, x.name_ar, x.customer, x.tech || '', total, vat, PAY_AR[x.pay_status] || x.pay_status, x.commission_halalas != null ? num(x.commission_halalas / 100) : null, x.tip_halalas ? num(x.tip_halalas / 100) : null, STATUS_AR[x.status] || x.status];
  });
  const sum = (i) => Math.round(data.reduce((a, r) => a + (Number(r[i]) || 0), 0) * 100) / 100;
  const buffer = buildWorkbook({
    title: `${c.name} — ${month}`,
    sheets: [{
      name: 'الطلبات',
      title: `${c.name} — طلبات ${month}`,
      subtitle: `${data.length} طلب مكتمل · المجموع ${sum(5)} ريال · الضريبة ${sum(6)} ريال · عمولة فزعة ${sum(8)} ريال · الإكراميات ${sum(9)} ريال`,
      columns: [
        { header: 'رقم الطلب', width: 14 }, { header: 'تاريخ الإنجاز', width: 14, type: 'date' }, { header: 'الخدمة', width: 22 }, { header: 'العميل', width: 20 },
        { header: 'الفني', width: 18 }, { header: 'القيمة (ريال)', width: 13, type: 'number' }, { header: 'منها ضريبة', width: 12, type: 'number' },
        { header: 'الدفع', width: 18 }, { header: 'عمولة فزعة', width: 12, type: 'number' }, { header: 'إكرامية', width: 10, type: 'number' }, { header: 'الحالة', width: 10 },
      ],
      rows: data,
      zebra: true,
      filter: true,
    }],
  });
  await audit(req, 'company.exported', { targetType: 'company', targetId: c.id, meta: { month, count: data.length } });
  sendWorkbook(res, `فزعة-${month}.xlsx`, buffer);
});

// ——— "فرص لشركتك": خدمات عليها طلب عالي في مدينتك وشركاتها قليلة (آخر 30 يوم) ———
r.get('/opportunities', async (req, res) => {
  const c = await getOwnCompany(req);
  const rows = await sql`
    WITH demand AS (
      SELECT service_id, COUNT(*)::int AS n FROM (
        SELECT service_id FROM service_requests WHERE city_id = ${c.city_id} AND created_at > now() - interval '30 days'
        UNION ALL SELECT service_id FROM open_jobs WHERE city_id = ${c.city_id} AND created_at > now() - interval '30 days'
      ) x GROUP BY service_id
    ), supply AS (
      SELECT cs.service_id, COUNT(DISTINCT co.id)::int AS n FROM company_services cs JOIN companies co ON co.id = cs.company_id AND co.status = 'verified'
      WHERE co.city_id = ${c.city_id} OR EXISTS (SELECT 1 FROM company_service_areas sa WHERE sa.company_id = co.id AND sa.city_id = ${c.city_id})
      GROUP BY cs.service_id
    )
    SELECT d.service_id, d.n AS requests, COALESCE(s.n, 0) AS companies,
           EXISTS (SELECT 1 FROM company_services m WHERE m.company_id = ${c.id} AND m.service_id = d.service_id) AS mine
    FROM demand d LEFT JOIN supply s ON s.service_id = d.service_id
    WHERE d.n >= 2
    ORDER BY d.n::float / GREATEST(COALESCE(s.n, 0), 1) DESC, d.n DESC
    LIMIT 10`;
  res.json({ cityId: c.city_id, items: rows.map((x) => ({ serviceId: x.service_id, requests: x.requests, companies: x.companies, mine: x.mine })) });
});

// ——— "ذكّر عملاءك": رسالة لعملاء الشركة السابقين ———
const campaignQuery = z.object({ audience: z.enum(['all', 'inactive']).default('all'), serviceId: optional(zId) });
r.get('/campaigns', validate({ query: campaignQuery }), async (req, res) => {
  const c = await getOwnCompany(req);
  const rows = await sql`SELECT * FROM company_campaigns WHERE company_id = ${c.id} ORDER BY created_at DESC LIMIT 20`;
  res.json({
    campaigns: rows.map((x) => ({ id: x.id, title: x.title, body: x.body, audience: x.audience, serviceId: x.service_id, recipients: x.recipients, createdAt: x.created_at })),
    audience: (await audienceIds(c, req.v.query)).length,
    used: await sentThisMonth(c.id),
    limit: monthlyLimit(c),
  });
});
r.post('/campaigns', limits.write, validate({ body: z.object({ title: zText(3, 80), body: zText(10, 500), audience: z.enum(['all', 'inactive']).default('all'), serviceId: optional(zId) }) }), async (req, res) => {
  const c = await getOwnCompany(req);
  assertEditable(c);
  if (c.status !== 'verified') throw new HttpError(403, 'jobs_company_unverified');
  const b = req.v.body;
  for (const [field, text] of [['title', b.title], ['body', b.body]]) {
    if (detectContactInfo(text).found) throw new HttpError(422, 'contact_info_blocked', { fields: { [field]: 'contact_info' } });
  }
  // قفل صف الشركة: حملتان بنفس اللحظة ما تتجاوزان الحد الشهري (الإرسال بعد المعاملة)
  const sent = await sql.begin(async (tx) => {
    await tx`SELECT 1 FROM companies WHERE id = ${c.id} FOR NO KEY UPDATE`;
    if ((await sentThisMonth(c.id, tx)) >= monthlyLimit(c)) throw new HttpError(409, 'campaign_limit');
    return saveCampaign(c, { title: maskAbuse(b.title).text, body: maskAbuse(b.body).text, audience: b.audience, serviceId: b.serviceId }, tx);
  });
  if (!sent.recipients) throw new HttpError(409, 'campaign_no_audience');
  // الإرسال بعد ما تنقفل المعاملة: ما نمسك قفل الشركة واتصال القاعدة طول ألفين إشعار
  await deliverCampaign(c, sent);
  await audit(req, 'company.campaign_sent', { targetType: 'company', targetId: c.id, meta: { recipients: sent.recipients } });
  res.status(201).json({ recipients: sent.recipients });
});

export default r;
