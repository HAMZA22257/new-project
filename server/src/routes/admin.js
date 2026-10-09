import { Router } from 'express';
import { sql, one } from '../db/index.js';
import { HttpError, notFound, badRequest, conflict, forbidden } from '../lib/errors.js';
import { validate, parseOrThrow, z, zText, zOptText, zId, zPage, zMobile, zEmail, zPhone, zUrl, optional } from '../lib/validation.js';
import { escapeLike } from '../lib/text.js';
import { hashPassword } from '../lib/password.js';
import { randomRef } from '../lib/crypto.js';
import { audit } from '../lib/audit.js';
import { requireAdmin } from '../middleware/auth.js';
import { limits } from '../middleware/security.js';
import { destroyAllSessions } from '../services/sessions.js';
import { notify, NOTIFICATION_TYPES } from '../services/notifications.js';
import { invalidateCatalog, findCity, findArea } from '../services/catalog.js';
import {
  refreshCompanySearch, refreshCompanyRating, companyCompleteness, transitionCompany, logVerification, COMPANY_TRANSITIONS, isPro,
} from '../services/companies.js';
import {
  effectivePlan, paymentView, companyPayments, listPlans, planView, invalidatePlans, grantManually, revokeNow,
} from '../services/billing.js';
import { SITE_SCHEMAS, THEME_PRESETS, HOME_SECTIONS, siteSetting, setSetting, allSiteSettings } from '../services/settings.js';
import { serviceSearchText } from '../db/seed.js';
import { sendPrivateFile, saveImage } from '../services/media.js';
import { imageUpload } from '../middleware/upload.js';
import { storage, publicUrl } from '../integrations/storage.js';
import { lookupCommercialRegistration, isValidCrNumber, wathqStatus } from '../integrations/wathq.js';
import { emailStatus, sendMail, emails, verifySmtp } from '../integrations/email.js';
import { smsStatus, sendSms } from '../integrations/sms.js';
import { moyasarStatus, pingGateway } from '../integrations/moyasar.js';
import { antivirusStatus } from '../integrations/antivirus.js';

const r = Router();
r.use(requireAdmin);
r.use(limits.admin);

const SIZE = 25;
const like = (q) => `%${escapeLike(q)}%`;
const offset = (page) => (page - 1) * SIZE;

// ——— لوحة الإحصائيات (أرقام حقيقية من قاعدة البيانات فقط) ———
async function growth(table) {
  const t = sql(table);
  const [g] = await sql`
    SELECT
      COUNT(*) FILTER (WHERE created_at >= now() - interval '1 day')::int AS today,
      COUNT(*) FILTER (WHERE created_at >= now() - interval '7 days')::int AS week,
      COUNT(*) FILTER (WHERE created_at >= now() - interval '14 days' AND created_at < now() - interval '7 days')::int AS "prevWeek",
      COUNT(*) FILTER (WHERE created_at >= now() - interval '30 days')::int AS month,
      COUNT(*) FILTER (WHERE created_at >= now() - interval '60 days' AND created_at < now() - interval '30 days')::int AS "prevMonth"
    FROM ${t}`;
  return g;
}

async function series(table) {
  const t = sql(table);
  const rows = await sql`
    SELECT to_char(d, 'YYYY-MM-DD') AS day, COALESCE(x.n, 0)::int AS n
    FROM generate_series((now() - interval '29 days')::date, now()::date, interval '1 day') d
    LEFT JOIN (SELECT created_at::date AS day, COUNT(*) AS n FROM ${t} WHERE created_at >= now() - interval '30 days' GROUP BY 1) x ON x.day = d::date
    ORDER BY d`;
  return rows;
}

async function integrationsStatus() {
  const [storageCheck] = await Promise.all([storage.check()]);
  return {
    email: emailStatus(),
    sms: smsStatus(),
    wathq: wathqStatus(),
    payments: moyasarStatus(),
    antivirus: antivirusStatus(),
    storage: { ...storage.status(), ...storageCheck },
    // صلّح Market: تحويل مستحقات البائعين يتم يدويًا بتحويل بنكي تسجله الإدارة. التحويل الآلي غير مفعّل (يحتاج اتفاقية مع البوابة/البنك)
    marketPayouts: { mode: 'manual_bank_transfer', automatic: false },
  };
}

r.get('/stats', async (_req, res) => {
  const [t] = await sql`
    SELECT
      (SELECT COUNT(*) FROM users WHERE status <> 'deleted')::int AS users,
      (SELECT COUNT(*) FROM users WHERE role = 'customer' AND status <> 'deleted')::int AS customers,
      (SELECT COUNT(*) FROM users WHERE role = 'company' AND status <> 'deleted')::int AS "companyAccounts",
      (SELECT COUNT(*) FROM companies)::int AS companies,
      (SELECT COUNT(*) FROM companies WHERE status = 'verified')::int AS "companiesVerified",
      (SELECT COUNT(*) FROM companies WHERE status IN ('submitted', 'under_review'))::int AS "companiesPending",
      (SELECT COUNT(*) FROM companies WHERE status = 'suspended')::int AS "companiesSuspended",
      (SELECT COUNT(*) FROM services WHERE is_active)::int AS services,
      (SELECT COUNT(*) FROM service_requests)::int AS requests,
      (SELECT COUNT(*) FROM service_requests WHERE status = 'completed')::int AS "requestsCompleted",
      (SELECT COUNT(*) FROM reviews)::int AS reviews,
      (SELECT COUNT(*) FROM reports WHERE status IN ('open', 'in_review'))::int AS "reportsOpen",
      (SELECT COUNT(*) FROM contact_messages WHERE status = 'new')::int AS "messagesNew",
      (SELECT COUNT(*) FROM commercial_documents WHERE status = 'pending')::int AS "documentsPending",
      (SELECT COUNT(*) FROM subscriptions WHERE status = 'active')::int AS "activeSubscriptions",
      (SELECT COALESCE(SUM(amount_halalas), 0) FROM payments WHERE status = 'paid' AND NOT test_mode
         AND paid_at >= date_trunc('month', now()))::int AS "revenueMonthHalalas"`;
  res.json({
    totals: { ...t, revenueMonth: t.revenueMonthHalalas / 100 },
    growth: { users: await growth('users'), companies: await growth('companies'), requests: await growth('service_requests') },
    series: { users: await series('users'), companies: await series('companies'), requests: await series('service_requests') },
    integrations: await integrationsStatus(),
  });
});

// ——— التكاملات: الحالة واختبار الاتصال (الأسرار في متغيرات البيئة فقط ولا تُعرض أبدًا) ———
r.get('/integrations', async (_req, res) => {
  res.json({ integrations: await integrationsStatus() });
});

r.post('/integrations/email/test', validate({ body: z.object({ to: optional(zEmail) }) }), async (req, res) => {
  const smtp = emailStatus().mode === 'smtp' ? await verifySmtp() : { ok: true };
  if (!smtp.ok) throw new HttpError(502, 'smtp_failed', { smtpError: smtp.error });
  const to = req.v.body.to || req.user.email;
  const result = await sendMail({ to, ...emails.test(req.user.name) });
  await audit(req, 'admin.integration_email_test', { meta: { delivered: result.delivered } });
  if (!result.delivered) throw new HttpError(502, result.error || 'email_send_failed');
  res.json({ ok: true, to, mode: emailStatus().mode });
});

r.post('/integrations/sms/test', validate({ body: z.object({ phone: zMobile }) }), async (req, res) => {
  const result = await sendSms(req.v.body.phone, 'رسالة تجريبية من صلّح ✓');
  await audit(req, 'admin.integration_sms_test', { meta: { delivered: result.delivered } });
  if (!result.delivered) throw new HttpError(result.error === 'sms_not_configured' ? 503 : 502, result.error || 'sms_send_failed');
  res.json({ ok: true, mode: smsStatus().mode });
});

r.post(
  '/integrations/wathq/test',
  validate({ body: z.object({ crNumber: z.string().trim().refine(isValidCrNumber, { message: 'invalid_cr' }) }) }),
  async (req, res) => {
    const result = await lookupCommercialRegistration(req.v.body.crNumber);
    await audit(req, 'admin.integration_wathq_test', { meta: { mode: result.mode, found: result.found ?? null } });
    res.json({ result });
  }
);

r.post('/integrations/payments/test', async (req, res) => {
  const result = await pingGateway();
  await audit(req, 'admin.integration_payments_test', { meta: result });
  res.json({ result });
});

// ——— الشركات ———
const COMPANY_STATUSES = ['draft', 'submitted', 'under_review', 'verified', 'rejected', 'suspended'];

r.get(
  '/companies',
  validate({
    query: z.object({
      status: z.enum([...COMPANY_STATUSES, 'pending', 'all']).default('all'),
      q: z.string().trim().max(100).optional(),
      page: zPage,
    }),
  }),
  async (req, res) => {
    const { status, q, page } = req.v.query;
    const conds = [];
    if (status === 'pending') conds.push(sql`c.status IN ('submitted', 'under_review')`);
    else if (status !== 'all') conds.push(sql`c.status = ${status}`);
    if (q) conds.push(sql`(c.name ILIKE ${like(q)} OR c.cr_number LIKE ${like(q)} OR u.email ILIKE ${like(q)})`);
    const where = () => (conds.length ? conds.reduce((a, b) => sql`${a} AND ${b}`) : sql`TRUE`);
    const [{ n: total }] = await sql`SELECT COUNT(*)::int AS n FROM companies c JOIN users u ON u.id = c.owner_id WHERE ${where()}`;
    const rows = await sql`
      SELECT c.id, c.slug, c.name, c.status, c.cr_number, c.cr_verified_at, c.phone_verified_at, c.city_id, c.rating_avg, c.rating_count,
             c.created_at, c.submitted_at, c.plan, c.plan_expires_at, u.email AS owner_email,
             (SELECT COUNT(*) FROM commercial_documents d WHERE d.company_id = c.id AND d.status = 'pending')::int AS docs_pending,
             (SELECT COUNT(*) FROM reports rp WHERE rp.company_id = c.id AND rp.status IN ('open', 'in_review'))::int AS open_reports
      FROM companies c JOIN users u ON u.id = c.owner_id WHERE ${where()}
      ORDER BY CASE c.status WHEN 'submitted' THEN 0 WHEN 'under_review' THEN 1 ELSE 2 END, c.created_at DESC
      LIMIT ${SIZE} OFFSET ${offset(page)}`;
    res.json({
      total,
      page,
      pageSize: SIZE,
      companies: rows.map((c) => ({
        id: c.id,
        slug: c.slug,
        name: c.name,
        status: c.status,
        crNumber: c.cr_number,
        crVerified: !!c.cr_verified_at,
        contactVerified: !!c.phone_verified_at,
        cityId: c.city_id,
        rating: c.rating_avg,
        ratingCount: c.rating_count,
        ownerEmail: c.owner_email,
        docsPending: c.docs_pending,
        plan: isPro(c) ? 'pro' : 'free',
        openReports: c.open_reports,
        createdAt: c.created_at,
        submittedAt: c.submitted_at,
      })),
    });
  }
);

async function loadCompany(id, q = sql) {
  const c = await one(q`SELECT * FROM companies WHERE id = ${id}`);
  if (!c) throw notFound();
  return c;
}

async function approvalChecks(c) {
  const completeness = await companyCompleteness(c);
  const checks = { crVerified: !!c.cr_verified_at, contactVerified: !!c.phone_verified_at, profileComplete: completeness.ready };
  // التحقق من التواصل شارة إضافية وليس شرطًا للموافقة
  return { ...checks, ready: checks.crVerified && checks.profileComplete, missingProfile: completeness.missing };
}

r.get('/companies/:id', validate({ params: z.object({ id: zId }) }), async (req, res) => {
  const c = await loadCompany(req.v.params.id);
  const [owner, offerings, prices, documents, gallery, reports, verifications, history, areas, subscription] = await Promise.all([
    one(sql`SELECT id, name, email, phone, status, email_verified_at, created_at, last_login_at FROM users WHERE id = ${c.owner_id}`),
    sql`
      SELECT cs.id, cs.title, s.name_ar AS service_ar FROM company_services cs
      JOIN services s ON s.id = cs.service_id WHERE cs.company_id = ${c.id} ORDER BY cs.sort_order, cs.id`,
    sql`SELECT p.* FROM prices p JOIN company_services cs ON cs.id = p.company_service_id WHERE cs.company_id = ${c.id} ORDER BY p.sort_order`,
    sql`
      SELECT d.*, u.name AS reviewer FROM commercial_documents d LEFT JOIN users u ON u.id = d.reviewed_by
      WHERE d.company_id = ${c.id} ORDER BY d.id DESC`,
    sql`SELECT id, storage_key, caption, kind FROM portfolio_images WHERE company_id = ${c.id} ORDER BY sort_order, id`,
    sql`
      SELECT rp.id, rp.reason, rp.details, rp.status, rp.target_type, rp.created_at, u.name AS reporter FROM reports rp
      JOIN users u ON u.id = rp.reporter_id WHERE rp.company_id = ${c.id} ORDER BY rp.created_at DESC LIMIT 50`,
    sql`
      SELECT v.*, u.name AS actor FROM company_verifications v LEFT JOIN users u ON u.id = v.actor_id
      WHERE v.company_id = ${c.id} ORDER BY v.id DESC LIMIT 100`,
    sql`
      SELECT a.action, a.meta, a.created_at, u.name AS actor FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_id
      WHERE a.target_type = 'company' AND a.target_id = ${c.id} ORDER BY a.id DESC LIMIT 50`,
    sql`SELECT city_id, area_id FROM company_service_areas WHERE company_id = ${c.id}`,
    one(sql`SELECT s.*, p.code FROM subscriptions s JOIN plans p ON p.id = s.plan_id WHERE s.company_id = ${c.id} AND s.status = 'active'`),
  ]);
  const plan = await effectivePlan(c);

  res.json({
    company: {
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
      crCheckedAt: c.cr_checked_at,
      crVerified: !!c.cr_verified_at,
      crVerifiedAt: c.cr_verified_at,
      crVerifyMethod: c.cr_verify_method,
      phone: c.phone,
      contactVerified: !!c.phone_verified_at,
      whatsapp: c.whatsapp,
      email: c.email,
      website: c.website,
      socials: c.socials || {},
      description: c.description,
      logo: publicUrl(c.logo),
      cityId: c.city_id,
      areaId: c.area_id,
      serviceAreas: areas.map((a) => ({ cityId: a.city_id, areaId: a.area_id })),
      address: c.address,
      foundedYear: c.founded_year,
      paymentMethods: c.payment_methods || [],
      acceptsRequests: c.accepts_requests,
      rating: c.rating_avg,
      ratingCount: c.rating_count,
      createdAt: c.created_at,
      submittedAt: c.submitted_at,
      reviewStartedAt: c.review_started_at,
      verifiedAt: c.verified_at,
      plan: plan.plan,
      planExpiresAt: plan.expiresAt,
      subscription: subscription && {
        planCode: subscription.code,
        periodEnd: subscription.current_period_end,
        cancelAtPeriodEnd: subscription.cancel_at_period_end,
      },
    },
    allowedActions: Object.entries(COMPANY_TRANSITIONS)
      .filter(([, rule]) => rule.actor === 'admin' && rule.from.includes(c.status))
      .map(([action]) => action),
    documents: documents.map((d) => ({
      id: d.id,
      kind: d.kind,
      mime: d.mime,
      size: d.size_bytes,
      sha256: d.sha256,
      scanStatus: d.scan_status,
      originalName: d.original_name,
      status: d.status,
      note: d.review_note,
      reviewer: d.reviewer,
      reviewedAt: d.reviewed_at,
      createdAt: d.created_at,
    })),
    payments: (await companyPayments(c.id, 30)).map(paymentView),
    approvalChecks: await approvalChecks(c),
    owner: owner && {
      id: owner.id,
      name: owner.name,
      email: owner.email,
      phone: owner.phone,
      status: owner.status,
      emailVerified: !!owner.email_verified_at,
      createdAt: owner.created_at,
      lastLoginAt: owner.last_login_at,
    },
    offerings: offerings.map((o) => ({
      id: o.id,
      title: o.title,
      service: o.service_ar,
      prices: prices
        .filter((p) => p.company_service_id === o.id)
        .map((p) => ({ label: p.label, priceType: p.price_type, min: p.amount_min, max: p.amount_max, unit: p.unit })),
    })),
    gallery: gallery.map((g) => ({ id: g.id, url: publicUrl(g.storage_key), caption: g.caption, kind: g.kind })),
    reports: reports.map((x) => ({ id: x.id, reason: x.reason, details: x.details, status: x.status, targetType: x.target_type, createdAt: x.created_at, reporter: x.reporter })),
    verifications: verifications.map((v) => ({
      action: v.action,
      from: v.from_status,
      to: v.to_status,
      method: v.method,
      note: v.note,
      evidence: v.evidence,
      actor: v.actor,
      createdAt: v.created_at,
    })),
    history: history.map((h) => ({ action: h.action, meta: h.meta, createdAt: h.created_at, actor: h.actor })),
  });
});

// مسار التحقق: بدء المراجعة / موافقة / رفض / تعليق / إعادة تفعيل
r.post(
  '/companies/:id/status',
  validate({
    params: z.object({ id: zId }),
    body: z.object({ action: z.enum(['start_review', 'approve', 'reject', 'suspend', 'reinstate']), reason: zOptText(500) }),
  }),
  async (req, res) => {
    const { action, reason } = req.v.body;
    const result = await sql.begin(async (tx) => {
      const { company, rule } = await transitionCompany(tx, req.v.params.id, action, { actorId: req.user.id, reason });
      await notify(company.owner_id, rule.notice, { company: company.name, reason }, '/company', { email: true }, tx);
      await audit(req, `admin.company_${action}`, { targetType: 'company', targetId: company.id, meta: { from: company.status, reason } }, tx);
      return rule.to;
    });
    res.json({ ok: true, status: result });
  }
);

// شارات التحقق (يدويًا بعد مراجعة الإدارة)
r.post(
  '/companies/:id/verification',
  validate({ params: z.object({ id: zId }), body: z.object({ field: z.enum(['cr', 'contact']), verified: z.boolean(), note: zOptText(300) }) }),
  async (req, res) => {
    const { field, verified, note } = req.v.body;
    await sql.begin(async (tx) => {
      const c = await one(tx`SELECT * FROM companies WHERE id = ${req.v.params.id} FOR UPDATE`);
      if (!c) throw notFound();
      if (field === 'cr') {
        // التحقق اليدوي من السجل لا يتم إلا بعد وجود وثيقة السجل التجاري
        if (verified) {
          const [{ n }] = await tx`SELECT COUNT(*)::int AS n FROM commercial_documents WHERE company_id = ${c.id} AND status <> 'rejected'`;
          if (!n) throw conflict('no_document');
          await tx`
            UPDATE commercial_documents SET status = 'accepted', reviewed_by = ${req.user.id}, reviewed_at = now()
            WHERE company_id = ${c.id} AND status = 'pending'`;
        }
        await tx`
          UPDATE companies SET cr_verified_at = ${verified ? new Date() : null}, cr_verify_method = ${verified ? 'manual' : null}, updated_at = now()
          WHERE id = ${c.id}`;
        if (verified) await notify(c.owner_id, 'cr_verified', {}, '/company/verification', { email: true }, tx);
      } else {
        await tx`UPDATE companies SET phone_verified_at = ${verified ? new Date() : null}, updated_at = now() WHERE id = ${c.id}`;
      }
      await logVerification(tx, c.id, {
        action: `${field}_${verified ? 'verified' : 'unverified'}`,
        method: 'manual',
        note,
        actorId: req.user.id,
      });
      await audit(req, 'admin.company_verification', { targetType: 'company', targetId: c.id, meta: { field, verified, note } }, tx);
    });
    res.json({ ok: true });
  }
);

r.post('/companies/:id/recheck-cr', validate({ params: z.object({ id: zId }) }), async (req, res) => {
  const c = await loadCompany(req.v.params.id);
  const cr = await lookupCommercialRegistration(c.cr_number);
  if (cr.mode === 'wathq') {
    const ok = !!(cr.found && cr.active);
    await sql.begin(async (tx) => {
      await tx`
        UPDATE companies SET cr_legal_name = COALESCE(${cr.legalName ?? null}, cr_legal_name), cr_status = ${cr.status ?? null},
          cr_expiry = ${cr.expiryDate ?? null}, cr_activities = ${tx.json(cr.activities || [])}, cr_checked_at = now(),
          cr_verified_at = CASE WHEN ${ok} THEN COALESCE(cr_verified_at, now()) WHEN cr_verify_method = 'wathq' THEN NULL ELSE cr_verified_at END,
          cr_verify_method = CASE WHEN ${ok} THEN 'wathq' WHEN cr_verify_method = 'wathq' THEN NULL ELSE cr_verify_method END
        WHERE id = ${c.id}`;
      await logVerification(tx, c.id, {
        action: ok ? 'cr_verified' : 'cr_check_failed',
        method: 'wathq',
        evidence: { status: cr.status, found: cr.found, reason: cr.reason, legalName: cr.legalName },
        actorId: req.user.id,
      });
    });
  }
  await audit(req, 'admin.company_cr_recheck', { targetType: 'company', targetId: c.id, meta: { mode: cr.mode, found: cr.found ?? null } });
  res.json({ result: cr });
});

// تعديل بيانات الشركة من الإدارة
const adminCompanySchema = z
  .object({
    name: zText(2, 100),
    legalName: zText(2, 150),
    crNumber: z.string().trim().refine(isValidCrNumber, { message: 'invalid_cr' }),
    description: zText(0, 3000),
    phone: zPhone,
    whatsapp: optional(zMobile),
    email: optional(zEmail),
    website: optional(zUrl),
    cityId: zId,
    address: zOptText(300),
    foundedYear: z.coerce.number().int().min(1900).max(new Date().getUTCFullYear()).nullable(),
    acceptsRequests: z.boolean(),
  })
  .partial();

r.patch('/companies/:id', validate({ params: z.object({ id: zId }), body: adminCompanySchema }), async (req, res) => {
  const c = await loadCompany(req.v.params.id);
  const b = req.v.body;
  const map = {
    name: 'name',
    legalName: 'cr_legal_name',
    crNumber: 'cr_number',
    description: 'description',
    phone: 'phone',
    whatsapp: 'whatsapp',
    email: 'email',
    website: 'website',
    cityId: 'city_id',
    address: 'address',
    foundedYear: 'founded_year',
    acceptsRequests: 'accepts_requests',
  };
  const fields = {};
  for (const [key, column] of Object.entries(map)) if (b[key] !== undefined) fields[column] = b[key];
  if (fields.city_id && !(await findCity(fields.city_id))) throw new HttpError(422, 'validation_failed', { fields: { cityId: 'invalid' } });
  if (fields.cr_number && fields.cr_number !== c.cr_number) {
    if (await one(sql`SELECT 1 FROM companies WHERE cr_number = ${fields.cr_number} AND id <> ${c.id}`)) {
      throw new HttpError(422, 'validation_failed', { fields: { crNumber: 'cr_taken' } });
    }
    fields.cr_verified_at = null; // سجل جديد = تحقق جديد
    fields.cr_verify_method = null;
  }
  if (fields.phone && fields.phone !== c.phone) fields.phone_verified_at = null;
  const keys = Object.keys(fields);
  if (keys.length) {
    await sql.begin(async (tx) => {
      await tx`UPDATE companies SET ${tx(fields, ...keys)}, updated_at = now() WHERE id = ${c.id}`;
      await refreshCompanySearch(c.id, tx);
      if (fields.cr_number) await logVerification(tx, c.id, { action: 'cr_changed', method: 'manual', actorId: req.user.id });
      await audit(req, 'admin.company_edited', { targetType: 'company', targetId: c.id, meta: { fields: keys } }, tx);
    });
  }
  res.json({ ok: true });
});

// حذف نهائي للشركة (يتطلب كتابة اسم الشركة للتأكيد)
r.delete('/companies/:id', validate({ params: z.object({ id: zId }), body: z.object({ confirm: z.string().max(120) }) }), async (req, res) => {
  const c = await loadCompany(req.v.params.id);
  if (req.v.body.confirm.trim() !== c.name.trim()) throw new HttpError(422, 'validation_failed', { fields: { confirm: 'confirm_mismatch' } });
  const keys = [
    c.logo,
    ...(await sql`SELECT storage_key FROM portfolio_images WHERE company_id = ${c.id}`).map((x) => x.storage_key),
    ...(await sql`SELECT storage_key FROM commercial_documents WHERE company_id = ${c.id}`).map((x) => x.storage_key),
    ...(await sql`
      SELECT a.storage_key FROM request_attachments a JOIN service_requests sr ON sr.id = a.request_id WHERE sr.company_id = ${c.id}`).map((x) => x.storage_key),
  ].filter(Boolean);
  await sql.begin(async (tx) => {
    await tx`DELETE FROM reviews WHERE company_id = ${c.id}`;
    await tx`DELETE FROM service_requests WHERE company_id = ${c.id}`;
    await tx`DELETE FROM companies WHERE id = ${c.id}`;
    await audit(req, 'admin.company_deleted', { targetType: 'company', targetId: c.id, meta: { name: c.name, cr: c.cr_number } }, tx);
  });
  for (const key of keys) await storage.delete(key);
  res.json({ ok: true });
});

// مراجعة وثائق السجل التجاري (عرض الملف الخاص + قبول/رفض)
r.get('/companies/:id/documents/:docId', validate({ params: z.object({ id: zId, docId: zId }) }), async (req, res) => {
  const doc = await one(sql`SELECT * FROM commercial_documents WHERE id = ${req.v.params.docId} AND company_id = ${req.v.params.id}`);
  if (!doc) throw notFound();
  await audit(req, 'admin.document_viewed', { targetType: 'company', targetId: req.v.params.id, meta: { documentId: doc.id } });
  await sendPrivateFile(res, doc.storage_key, { mime: doc.mime, downloadName: `cr-${req.v.params.id}-${doc.id}` });
});

r.post(
  '/companies/:id/documents/:docId',
  validate({ params: z.object({ id: zId, docId: zId }), body: z.object({ action: z.enum(['accept', 'reject']), note: zOptText(500) }) }),
  async (req, res) => {
    const { action, note } = req.v.body;
    if (action === 'reject' && !note) throw new HttpError(422, 'validation_failed', { fields: { note: 'required' } });
    const c = await sql.begin(async (tx) => {
      const company = await one(tx`SELECT * FROM companies WHERE id = ${req.v.params.id} FOR UPDATE`);
      if (!company) throw notFound();
      const doc = await one(tx`SELECT * FROM commercial_documents WHERE id = ${req.v.params.docId} AND company_id = ${company.id}`);
      if (!doc) throw notFound();
      await tx`
        UPDATE commercial_documents SET status = ${action === 'accept' ? 'accepted' : 'rejected'}, review_note = ${note},
          reviewed_by = ${req.user.id}, reviewed_at = now()
        WHERE id = ${doc.id}`;
      // قبول الوثيقة بعد مراجعتها = تحقق يدوي من السجل التجاري
      if (action === 'accept' && !company.cr_verified_at) {
        await tx`UPDATE companies SET cr_verified_at = now(), cr_verify_method = 'manual', updated_at = now() WHERE id = ${company.id}`;
      }
      await logVerification(tx, company.id, {
        action: `document_${action}ed`,
        method: 'manual',
        note,
        actorId: req.user.id,
        evidence: { documentId: doc.id, sha256: doc.sha256 },
      });
      if (action === 'accept') await notify(company.owner_id, 'cr_verified', {}, '/company/verification', { email: true }, tx);
      else await notify(company.owner_id, 'document_rejected', { note }, '/company/verification', { email: true }, tx);
      await audit(req, `admin.document_${action}`, { targetType: 'company', targetId: company.id, meta: { documentId: doc.id, note } }, tx);
      return company;
    });
    res.json({ ok: true, companyId: c.id });
  }
);

// منح أو إلغاء اشتراك Pro يدويًا (مثل الدفع بالتحويل البنكي)
r.post(
  '/companies/:id/plan',
  validate({
    params: z.object({ id: zId }),
    body: z.object({
      action: z.enum(['grant', 'revoke']),
      planCode: z.string().trim().regex(/^[a-z0-9_]{2,40}$/).optional(),
      amount: z.coerce.number().min(0).max(1_000_000).optional(),
      note: zOptText(300),
    }),
  }),
  async (req, res) => {
    const c = await loadCompany(req.v.params.id);
    const { action, planCode, amount, note } = req.v.body;
    if (action === 'grant') {
      if (!planCode) throw new HttpError(422, 'validation_failed', { fields: { planCode: 'required' } });
      await grantManually({ companyId: c.id, adminId: req.user.id, planCode, amountSar: amount ?? 0, note });
    } else {
      await revokeNow(c.id);
    }
    await audit(req, `admin.plan_${action}`, { targetType: 'company', targetId: c.id, meta: { planCode, amount, note } });
    res.json({ ok: true });
  }
);

// حذف خدمة أو صورة من أي شركة (مخالفة أو بلاغ)
r.delete('/offerings/:id', validate({ params: z.object({ id: zId }) }), async (req, res) => {
  const [row] = await sql`DELETE FROM company_services WHERE id = ${req.v.params.id} RETURNING company_id, title`;
  if (!row) throw notFound();
  await refreshCompanySearch(row.company_id);
  await audit(req, 'admin.offering_deleted', { targetType: 'company', targetId: row.company_id, meta: { title: row.title } });
  res.json({ ok: true });
});

r.delete('/gallery/:id', validate({ params: z.object({ id: zId }) }), async (req, res) => {
  const [row] = await sql`DELETE FROM portfolio_images WHERE id = ${req.v.params.id} RETURNING company_id, storage_key`;
  if (!row) throw notFound();
  await storage.delete(row.storage_key);
  await audit(req, 'admin.photo_deleted', { targetType: 'company', targetId: row.company_id });
  res.json({ ok: true });
});

// ——— الباقات ———
r.get('/plans', async (_req, res) => {
  const plans = await listPlans({ includeInactive: true });
  const counts = await sql`SELECT plan_id, COUNT(*)::int AS n FROM subscriptions WHERE status = 'active' GROUP BY plan_id`;
  res.json({ plans: plans.map((p) => ({ ...planView(p), activeSubscriptions: counts.find((x) => x.plan_id === p.id)?.n || 0 })) });
});

const planSchema = z.object({
  nameAr: zText(2, 60),
  nameEn: zText(2, 60),
  descriptionAr: zOptText(400),
  descriptionEn: zOptText(400),
  price: z.coerce.number().min(0).max(100_000),
  durationDays: z.coerce.number().int().min(1).max(3660).nullable().optional(),
  maxPhotos: z.coerce.number().int().min(0).max(200).nullable(),
  maxServices: z.coerce.number().int().min(1).max(100).nullable(),
  features: z.object({ websiteLink: z.boolean(), featured: z.boolean(), analyticsDays: z.coerce.number().int().min(7).max(365) }),
  isActive: z.boolean(),
  sortOrder: z.coerce.number().int().min(0).max(999).default(0),
});

r.patch('/plans/:id', validate({ params: z.object({ id: zId }), body: planSchema }), async (req, res) => {
  const p = await one(sql`SELECT * FROM plans WHERE id = ${req.v.params.id}`);
  if (!p) throw notFound();
  const b = req.v.body;
  if (p.tier === 'free' && b.price !== 0) throw new HttpError(422, 'validation_failed', { fields: { price: 'free_plan_price' } });
  if (p.tier === 'pro' && (b.price <= 0 || !b.durationDays)) throw new HttpError(422, 'validation_failed', { fields: { price: 'invalid' } });
  if (p.tier === 'free' && !b.isActive) throw new HttpError(422, 'validation_failed', { fields: { isActive: 'free_plan_required' } });
  await sql`
    UPDATE plans SET name_ar = ${b.nameAr}, name_en = ${b.nameEn}, description_ar = ${b.descriptionAr}, description_en = ${b.descriptionEn},
      price_halalas = ${Math.round(b.price * 100)}, duration_days = ${p.tier === 'free' ? null : b.durationDays},
      max_photos = ${b.maxPhotos}, max_services = ${b.maxServices}, features = ${sql.json(b.features)},
      is_active = ${b.isActive}, sort_order = ${b.sortOrder}, updated_at = now()
    WHERE id = ${p.id}`;
  invalidatePlans();
  await audit(req, 'admin.plan_updated', { targetType: 'plan', targetId: p.id, meta: { code: p.code, price: b.price, isActive: b.isActive } });
  res.json({ ok: true });
});

r.post(
  '/plans',
  validate({ body: planSchema.extend({ code: z.string().trim().regex(/^[a-z0-9_]{2,40}$/), billingPeriod: z.enum(['monthly', 'yearly']) }) }),
  async (req, res) => {
    const b = req.v.body;
    if (b.price <= 0 || !b.durationDays) throw new HttpError(422, 'validation_failed', { fields: { price: 'invalid' } });
    if (await one(sql`SELECT 1 FROM plans WHERE code = ${b.code}`)) throw new HttpError(422, 'validation_failed', { fields: { code: 'taken' } });
    const [p] = await sql`
      INSERT INTO plans (code, tier, billing_period, name_ar, name_en, description_ar, description_en, price_halalas, duration_days,
                         max_photos, max_services, features, is_active, sort_order)
      VALUES (${b.code}, 'pro', ${b.billingPeriod}, ${b.nameAr}, ${b.nameEn}, ${b.descriptionAr}, ${b.descriptionEn}, ${Math.round(b.price * 100)},
              ${b.durationDays}, ${b.maxPhotos}, ${b.maxServices}, ${sql.json(b.features)}, ${b.isActive}, ${b.sortOrder})
      RETURNING id`;
    invalidatePlans();
    await audit(req, 'admin.plan_created', { targetType: 'plan', targetId: p.id, meta: { code: b.code } });
    res.status(201).json({ ok: true, id: p.id });
  }
);

// ——— الاشتراكات والمدفوعات ———
r.get(
  '/subscriptions',
  validate({ query: z.object({ status: z.enum(['active', 'expired', 'cancelled', 'all']).default('active'), page: zPage }) }),
  async (req, res) => {
    const { status, page } = req.v.query;
    const w = () => (status === 'all' ? sql`TRUE` : sql`s.status = ${status}`);
    const [{ n: total }] = await sql`SELECT COUNT(*)::int AS n FROM subscriptions s WHERE ${w()}`;
    const rows = await sql`
      SELECT s.*, c.name AS company_name, c.id AS cid, p.code, p.name_ar, p.name_en FROM subscriptions s
      JOIN companies c ON c.id = s.company_id JOIN plans p ON p.id = s.plan_id
      WHERE ${w()} ORDER BY s.current_period_end DESC LIMIT ${SIZE} OFFSET ${offset(page)}`;
    res.json({
      total,
      page,
      pageSize: SIZE,
      subscriptions: rows.map((s) => ({
        id: s.id,
        companyId: s.cid,
        companyName: s.company_name,
        planCode: s.code,
        planNameAr: s.name_ar,
        planNameEn: s.name_en,
        status: s.status,
        periodStart: s.current_period_start,
        periodEnd: s.current_period_end,
        cancelAtPeriodEnd: s.cancel_at_period_end,
        createdAt: s.created_at,
      })),
    });
  }
);

r.get(
  '/payments',
  validate({ query: z.object({ status: z.enum(['pending', 'paid', 'failed', 'expired', 'cancelled', 'refunded', 'all']).default('all'), page: zPage }) }),
  async (req, res) => {
    const { status, page } = req.v.query;
    const w = () => (status === 'all' ? sql`TRUE` : sql`p.status = ${status}`);
    const [{ n: total }] = await sql`SELECT COUNT(*)::int AS n FROM payments p WHERE ${w()}`;
    const rows = await sql`
      SELECT p.*, c.name AS company_name, c.id AS cid, pl.code AS plan_code, pl.name_ar AS plan_name_ar, pl.name_en AS plan_name_en
      FROM payments p JOIN companies c ON c.id = p.company_id JOIN plans pl ON pl.id = p.plan_id
      WHERE ${w()} ORDER BY p.id DESC LIMIT ${SIZE} OFFSET ${offset(page)}`;
    const [revenue] = await sql`
      SELECT
        COALESCE(SUM(amount_halalas) FILTER (WHERE paid_at >= date_trunc('month', now())), 0)::int AS month,
        COALESCE(SUM(amount_halalas), 0)::int AS total
      FROM payments WHERE status = 'paid' AND NOT test_mode`;
    const [{ n: activePro }] = await sql`SELECT COUNT(*)::int AS n FROM subscriptions WHERE status = 'active'`;
    res.json({
      total,
      page,
      pageSize: SIZE,
      revenue: { month: revenue.month / 100, total: revenue.total / 100, activePro },
      payments: rows.map((p) => ({ ...paymentView(p), companyId: p.cid, companyName: p.company_name, note: p.note })),
    });
  }
);

// ——— إعدادات الموقع (CMS): المظهر، الهوية، المحتوى، الرئيسية، التواصل، الإعلان، المزايا، SEO ———
r.get('/site', async (_req, res) => {
  res.json({ ...(await allSiteSettings()), presets: THEME_PRESETS, homeSections: HOME_SECTIONS });
});

r.put('/site/:section', validate({ params: z.object({ section: z.enum(Object.keys(SITE_SCHEMAS)) }) }), async (req, res) => {
  const { section } = req.v.params;
  const value = parseOrThrow(SITE_SCHEMAS[section], req.body);
  await sql.begin(async (tx) => {
    await setSetting(`site.${section}`, value, req.user.id, tx);
    await audit(req, 'admin.site_updated', { meta: { section } }, tx);
  });
  res.json({ ok: true, [section]: await siteSetting(section) });
});

// شعار المنصة: صورة يرفعها المالك (PNG/JPG/WebP) — يُعاد ترميزها WebP مع الحفاظ على الشفافية
r.post('/site/logo', limits.upload, imageUpload({ field: 'logo', maxFiles: 1, maxSizeMb: 4 }), async (req, res) => {
  if (!req.file) throw badRequest('file_required');
  const img = await saveImage(req.file.buffer, 'branding', { maxSize: 512, quality: 90 });
  const current = await siteSetting('branding');
  try {
    await sql.begin(async (tx) => {
      await setSetting('site.branding', { ...current, logo: publicUrl(img.key) }, req.user.id, tx);
      await audit(req, 'admin.site_logo_uploaded', { meta: { width: img.width, height: img.height } }, tx);
    });
  } catch (err) {
    await storage.delete(img.key);
    throw err;
  }
  if (current.logo) await storage.delete(`public${current.logo.slice('/uploads'.length)}`);
  res.json({ ok: true, branding: await siteSetting('branding') });
});

r.delete('/site/logo', async (req, res) => {
  const current = await siteSetting('branding');
  await setSetting('site.branding', { ...current, logo: '' }, req.user.id);
  if (current.logo) await storage.delete(`public${current.logo.slice('/uploads'.length)}`);
  await audit(req, 'admin.site_logo_removed');
  res.json({ ok: true, branding: await siteSetting('branding') });
});

// ——— المستخدمون ———
r.get(
  '/users',
  validate({
    query: z.object({
      role: z.enum(['customer', 'company', 'admin', 'all']).default('all'),
      status: z.enum(['active', 'suspended', 'deleted', 'all']).default('all'),
      q: z.string().trim().max(100).optional(),
      page: zPage,
    }),
  }),
  async (req, res) => {
    const { role, status, q, page } = req.v.query;
    const conds = [];
    if (role !== 'all') conds.push(sql`role = ${role}`);
    if (status !== 'all') conds.push(sql`status = ${status}`);
    if (q) conds.push(sql`(name ILIKE ${like(q)} OR email ILIKE ${like(q)} OR phone LIKE ${like(q)})`);
    const w = () => (conds.length ? conds.reduce((a, b) => sql`${a} AND ${b}`) : sql`TRUE`);
    const [{ n: total }] = await sql`SELECT COUNT(*)::int AS n FROM users WHERE ${w()}`;
    const rows = await sql`
      SELECT id, name, email, phone, role, status, email_verified_at, totp_enabled, failed_logins, locked_until, created_at, last_login_at
      FROM users WHERE ${w()} ORDER BY created_at DESC LIMIT ${SIZE} OFFSET ${offset(page)}`;
    res.json({
      total,
      page,
      pageSize: SIZE,
      users: rows.map((u) => ({
        id: u.id,
        name: u.name,
        email: u.email,
        phone: u.phone,
        role: u.role,
        status: u.status,
        emailVerified: !!u.email_verified_at,
        totpEnabled: u.totp_enabled,
        failedLogins: u.failed_logins,
        locked: !!u.locked_until && u.locked_until.getTime() > Date.now(),
        createdAt: u.created_at,
        lastLoginAt: u.last_login_at,
      })),
    });
  }
);

r.get('/users/:id', validate({ params: z.object({ id: zId }) }), async (req, res) => {
  const u = await one(sql`SELECT * FROM users WHERE id = ${req.v.params.id}`);
  if (!u) throw notFound();
  const company = await one(sql`SELECT id, name, slug, status FROM companies WHERE owner_id = ${u.id}`);
  const [counts] = await sql`
    SELECT (SELECT COUNT(*) FROM service_requests WHERE customer_id = ${u.id})::int AS requests,
           (SELECT COUNT(*) FROM reviews WHERE customer_id = ${u.id})::int AS reviews,
           (SELECT COUNT(*) FROM reports WHERE reporter_id = ${u.id})::int AS reports,
           (SELECT COUNT(*) FROM sessions WHERE user_id = ${u.id} AND expires_at > now())::int AS "activeSessions"`;
  const activity = await sql`SELECT action, ip, meta, created_at FROM audit_logs WHERE actor_id = ${u.id} ORDER BY id DESC LIMIT 40`;
  res.json({
    user: {
      id: u.id,
      name: u.name,
      email: u.email,
      phone: u.phone,
      role: u.role,
      status: u.status,
      statusReason: u.status_reason,
      emailVerified: !!u.email_verified_at,
      totpEnabled: u.totp_enabled,
      failedLogins: u.failed_logins,
      lockedUntil: u.locked_until,
      createdAt: u.created_at,
      lastLoginAt: u.last_login_at,
    },
    company: company || null,
    counts,
    activity: activity.map((a) => ({ action: a.action, ip: a.ip, meta: a.meta, createdAt: a.created_at })),
  });
});

r.post(
  '/users/:id/status',
  validate({
    params: z.object({ id: zId }),
    body: z.object({ action: z.enum(['suspend', 'activate', 'unlock', 'verify_email', 'logout_all']), reason: zOptText(500) }),
  }),
  async (req, res) => {
    const { action, reason } = req.v.body;
    await sql.begin(async (tx) => {
      const u = await one(tx`SELECT * FROM users WHERE id = ${req.v.params.id} FOR UPDATE`);
      if (!u || u.status === 'deleted') throw notFound();
      if (u.id === req.user.id) throw forbidden('cannot_modify_self');
      if (u.role === 'admin' && ['suspend'].includes(action)) throw forbidden('cannot_modify_admin');
      if (action === 'suspend') {
        if (!reason) throw new HttpError(422, 'validation_failed', { fields: { reason: 'required' } });
        await tx`UPDATE users SET status = 'suspended', status_reason = ${reason}, updated_at = now() WHERE id = ${u.id}`;
        await destroyAllSessions(u.id, {}, tx);
      } else if (action === 'activate') {
        await tx`UPDATE users SET status = 'active', status_reason = NULL, updated_at = now() WHERE id = ${u.id}`;
      } else if (action === 'verify_email') {
        await tx`UPDATE users SET email_verified_at = COALESCE(email_verified_at, now()), updated_at = now() WHERE id = ${u.id}`;
      } else if (action === 'logout_all') {
        await destroyAllSessions(u.id, {}, tx);
      } else {
        await tx`UPDATE users SET failed_logins = 0, locked_until = NULL WHERE id = ${u.id}`;
      }
      await audit(req, `admin.user_${action}`, { targetType: 'user', targetId: u.id, meta: { reason } }, tx);
    });
    res.json({ ok: true });
  }
);

r.patch(
  '/users/:id',
  validate({ params: z.object({ id: zId }), body: z.object({ name: zText(2, 80).optional(), phone: optional(zMobile) }) }),
  async (req, res) => {
    const u = await one(sql`SELECT * FROM users WHERE id = ${req.v.params.id} AND status <> 'deleted'`);
    if (!u) throw notFound();
    await sql`
      UPDATE users SET name = ${req.v.body.name ?? u.name}, phone = ${'phone' in req.body ? req.v.body.phone : u.phone}, updated_at = now()
      WHERE id = ${u.id}`;
    await audit(req, 'admin.user_edited', { targetType: 'user', targetId: u.id });
    res.json({ ok: true });
  }
);

// حذف حساب (إخفاء البيانات الشخصية نهائيًا مع إبقاء السجلات اللازمة بدون هوية)
r.delete('/users/:id', validate({ params: z.object({ id: zId }) }), async (req, res) => {
  const u = await one(sql`SELECT * FROM users WHERE id = ${req.v.params.id} AND status <> 'deleted'`);
  if (!u) throw notFound();
  if (u.id === req.user.id || u.role === 'admin') throw forbidden('cannot_modify_self');
  if (await one(sql`SELECT 1 FROM companies WHERE owner_id = ${u.id}`)) throw conflict('user_owns_company');
  const placeholder = await hashPassword(randomRef(32));
  await sql.begin(async (tx) => {
    await tx`
      UPDATE users SET name = 'مستخدم محذوف', email = ${`deleted-${u.id}-${Date.now()}@deleted.invalid`}, phone = NULL,
        password_hash = ${placeholder}, status = 'deleted', totp_enabled = false, totp_secret_enc = NULL, recovery_codes = NULL, updated_at = now()
      WHERE id = ${u.id}`;
    await tx`DELETE FROM favorites WHERE user_id = ${u.id}`;
    await tx`DELETE FROM market_favorites WHERE user_id = ${u.id}`;
    await tx`DELETE FROM notifications WHERE user_id = ${u.id}`;
    await tx`DELETE FROM email_codes WHERE user_id = ${u.id}`;
    await tx`UPDATE service_requests SET contact_phone = NULL, address = NULL WHERE customer_id = ${u.id}`;
    await tx`UPDATE market_orders SET delivery_address = NULL WHERE buyer_id = ${u.id}`;
    await destroyAllSessions(u.id, {}, tx);
    await audit(req, 'admin.user_deleted', { targetType: 'user', targetId: u.id }, tx);
  });
  res.json({ ok: true });
});

// ——— التقييمات (إشراف) ———
r.get(
  '/reviews',
  validate({ query: z.object({ status: z.enum(['published', 'hidden', 'all']).default('all'), page: zPage }) }),
  async (req, res) => {
    const { status, page } = req.v.query;
    const w = () => (status === 'all' ? sql`TRUE` : sql`rv.status = ${status}`);
    const [{ n: total }] = await sql`SELECT COUNT(*)::int AS n FROM reviews rv WHERE ${w()}`;
    const rows = await sql`
      SELECT rv.*, c.name AS company_name, c.slug AS company_slug, u.name AS customer_name, sr.ref,
             (SELECT COUNT(*) FROM reports rp WHERE rp.review_id = rv.id AND rp.status IN ('open', 'in_review'))::int AS open_reports
      FROM reviews rv JOIN companies c ON c.id = rv.company_id JOIN users u ON u.id = rv.customer_id
      JOIN service_requests sr ON sr.id = rv.request_id
      WHERE ${w()} ORDER BY rv.created_at DESC LIMIT ${SIZE} OFFSET ${offset(page)}`;
    res.json({
      total,
      page,
      pageSize: SIZE,
      reviews: rows.map((x) => ({
        id: x.id,
        ref: x.ref,
        companyName: x.company_name,
        companySlug: x.company_slug,
        customerName: x.customer_name,
        rating: x.rating,
        comment: x.comment,
        reply: x.reply,
        status: x.status,
        moderationNote: x.moderation_note,
        openReports: x.open_reports,
        createdAt: x.created_at,
      })),
    });
  }
);

r.post(
  '/reviews/:id/status',
  validate({ params: z.object({ id: zId }), body: z.object({ status: z.enum(['published', 'hidden']), note: zOptText(500) }) }),
  async (req, res) => {
    await sql.begin(async (tx) => {
      const [review] = await tx`
        UPDATE reviews SET status = ${req.v.body.status}, moderation_note = ${req.v.body.note}, moderated_by = ${req.user.id},
          moderated_at = now(), updated_at = now()
        WHERE id = ${req.v.params.id} RETURNING company_id`;
      if (!review) throw notFound();
      await refreshCompanyRating(review.company_id, tx);
      await audit(req, 'admin.review_status', { targetType: 'review', targetId: req.v.params.id, meta: { status: req.v.body.status, note: req.v.body.note } }, tx);
    });
    res.json({ ok: true });
  }
);

r.delete('/reviews/:id', validate({ params: z.object({ id: zId }) }), async (req, res) => {
  await sql.begin(async (tx) => {
    const [review] = await tx`DELETE FROM reviews WHERE id = ${req.v.params.id} RETURNING company_id`;
    if (!review) throw notFound();
    await refreshCompanyRating(review.company_id, tx);
    await audit(req, 'admin.review_deleted', { targetType: 'review', targetId: req.v.params.id }, tx);
  });
  res.json({ ok: true });
});

// ——— البلاغات ———
r.get(
  '/reports',
  validate({ query: z.object({ status: z.enum(['open', 'in_review', 'resolved', 'dismissed', 'all']).default('open'), page: zPage }) }),
  async (req, res) => {
    const { status, page } = req.v.query;
    const w = () => (status === 'all' ? sql`TRUE` : sql`rp.status = ${status}`);
    const [{ n: total }] = await sql`SELECT COUNT(*)::int AS n FROM reports rp WHERE ${w()}`;
    const rows = await sql`
      SELECT rp.*, c.name AS company_name, c.slug AS company_slug, u.name AS reporter_name, u.email AS reporter_email, h.name AS handler_name,
             rv.comment AS review_comment, pi.storage_key AS photo_key
      FROM reports rp JOIN companies c ON c.id = rp.company_id JOIN users u ON u.id = rp.reporter_id
      LEFT JOIN users h ON h.id = rp.handled_by LEFT JOIN reviews rv ON rv.id = rp.review_id
      LEFT JOIN portfolio_images pi ON pi.id = rp.portfolio_image_id
      WHERE ${w()} ORDER BY rp.created_at DESC LIMIT ${SIZE} OFFSET ${offset(page)}`;
    res.json({
      total,
      page,
      pageSize: SIZE,
      reports: rows.map((x) => ({
        id: x.id,
        targetType: x.target_type,
        companyId: x.company_id,
        companyName: x.company_name,
        companySlug: x.company_slug,
        reviewId: x.review_id,
        reviewComment: x.review_comment,
        photoId: x.portfolio_image_id,
        photoUrl: publicUrl(x.photo_key),
        reporterName: x.reporter_name,
        reporterEmail: x.reporter_email,
        reason: x.reason,
        details: x.details,
        status: x.status,
        adminNote: x.admin_note,
        handlerName: x.handler_name,
        handledAt: x.handled_at,
        createdAt: x.created_at,
      })),
    });
  }
);

r.post(
  '/reports/:id',
  validate({ params: z.object({ id: zId }), body: z.object({ status: z.enum(['open', 'in_review', 'resolved', 'dismissed']), note: zOptText(1000) }) }),
  async (req, res) => {
    const updated = await sql`
      UPDATE reports SET status = ${req.v.body.status}, admin_note = ${req.v.body.note}, handled_by = ${req.user.id}, handled_at = now()
      WHERE id = ${req.v.params.id} RETURNING id`;
    if (!updated.count) throw notFound();
    await audit(req, 'admin.report_handled', { targetType: 'report', targetId: req.v.params.id, meta: { status: req.v.body.status } });
    res.json({ ok: true });
  }
);

r.delete('/reports/:id', validate({ params: z.object({ id: zId }) }), async (req, res) => {
  const del = await sql`DELETE FROM reports WHERE id = ${req.v.params.id} RETURNING id`;
  if (!del.count) throw notFound();
  await audit(req, 'admin.report_deleted', { targetType: 'report', targetId: req.v.params.id });
  res.json({ ok: true });
});

// ——— الطلبات ———
r.get(
  '/requests',
  validate({
    query: z.object({
      status: z.enum(['new', 'accepted', 'rejected', 'in_progress', 'completed', 'cancelled', 'all']).default('all'),
      q: z.string().trim().max(40).optional(),
      page: zPage,
    }),
  }),
  async (req, res) => {
    const { status, q, page } = req.v.query;
    const conds = [];
    if (status !== 'all') conds.push(sql`sr.status = ${status}`);
    if (q) conds.push(sql`(sr.ref ILIKE ${like(q)} OR c.name ILIKE ${like(q)})`);
    const w = () => (conds.length ? conds.reduce((a, b) => sql`${a} AND ${b}`) : sql`TRUE`);
    const [{ n: total }] = await sql`SELECT COUNT(*)::int AS n FROM service_requests sr JOIN companies c ON c.id = sr.company_id WHERE ${w()}`;
    const rows = await sql`
      SELECT sr.ref, sr.status, sr.created_at, sr.city_id, c.name AS company_name, u.name AS customer_name, s.name_ar AS service_ar
      FROM service_requests sr JOIN companies c ON c.id = sr.company_id JOIN users u ON u.id = sr.customer_id
      JOIN services s ON s.id = sr.service_id WHERE ${w()} ORDER BY sr.created_at DESC LIMIT ${SIZE} OFFSET ${offset(page)}`;
    res.json({
      total,
      page,
      pageSize: SIZE,
      requests: rows.map((x) => ({
        ref: x.ref,
        status: x.status,
        createdAt: x.created_at,
        cityId: x.city_id,
        companyName: x.company_name,
        customerName: x.customer_name,
        service: x.service_ar,
      })),
    });
  }
);

// ——— رسائل تواصل معنا ———
r.get(
  '/messages',
  validate({ query: z.object({ status: z.enum(['new', 'read', 'archived', 'all']).default('new'), page: zPage }) }),
  async (req, res) => {
    const { status, page } = req.v.query;
    const w = () => (status === 'all' ? sql`TRUE` : sql`status = ${status}`);
    const [{ n: total }] = await sql`SELECT COUNT(*)::int AS n FROM contact_messages WHERE ${w()}`;
    const rows = await sql`SELECT * FROM contact_messages WHERE ${w()} ORDER BY created_at DESC LIMIT ${SIZE} OFFSET ${offset(page)}`;
    res.json({
      total,
      page,
      pageSize: SIZE,
      messages: rows.map((m) => ({
        id: m.id,
        name: m.name,
        email: m.email,
        phone: m.phone,
        subject: m.subject,
        message: m.message,
        status: m.status,
        createdAt: m.created_at,
      })),
    });
  }
);

r.post('/messages/:id', validate({ params: z.object({ id: zId }), body: z.object({ status: z.enum(['new', 'read', 'archived']) }) }), async (req, res) => {
  const updated = await sql`UPDATE contact_messages SET status = ${req.v.body.status} WHERE id = ${req.v.params.id} RETURNING id`;
  if (!updated.count) throw notFound();
  res.json({ ok: true });
});

r.delete('/messages/:id', validate({ params: z.object({ id: zId }) }), async (req, res) => {
  const del = await sql`DELETE FROM contact_messages WHERE id = ${req.v.params.id} RETURNING id`;
  if (!del.count) throw notFound();
  await audit(req, 'admin.message_deleted', { targetType: 'message', targetId: req.v.params.id });
  res.json({ ok: true });
});

// ——— إشعارات جماعية من الإدارة ———
r.post(
  '/notifications/broadcast',
  validate({
    body: z.object({
      audience: z.enum(['all', 'customers', 'companies']),
      titleAr: zText(2, 120),
      titleEn: zText(2, 120),
      bodyAr: zText(0, 600),
      bodyEn: zText(0, 600),
      link: z.string().trim().max(200).regex(/^\/(?!\/)[\w\-./?=&%#]*$/).optional().or(z.literal('')),
    }),
  }),
  async (req, res) => {
    const b = req.v.body;
    const roleFilter = b.audience === 'customers' ? sql`AND role = 'customer'` : b.audience === 'companies' ? sql`AND role = 'company'` : sql``;
    const data = { titleAr: b.titleAr, titleEn: b.titleEn, bodyAr: b.bodyAr, bodyEn: b.bodyEn };
    const inserted = await sql`
      INSERT INTO notifications (user_id, type, data, link)
      SELECT id, 'broadcast', ${sql.json(data)}, ${b.link || null} FROM users WHERE status = 'active' ${roleFilter}
      RETURNING id`;
    await audit(req, 'admin.notification_broadcast', { meta: { audience: b.audience, recipients: inserted.count, titleAr: b.titleAr } });
    res.json({ ok: true, recipients: inserted.count });
  }
);

r.get('/notification-types', (_req, res) => res.json({ types: NOTIFICATION_TYPES }));

// ——— التصنيفات والخدمات والمدن والأحياء ———
const slugSchema = z.string().trim().toLowerCase().regex(/^[a-z0-9](?:[a-z0-9-]{0,48}[a-z0-9])?$/, { message: 'invalid_slug' });
const iconSchema = z.string().trim().regex(/^[a-z0-9-]{1,40}$/).default('wrench');
const sortSchema = z.coerce.number().int().min(0).max(9999).default(0);

async function changed(req, res, action, target, extra = {}) {
  invalidateCatalog();
  await audit(req, action, target);
  res.json({ ok: true, ...extra });
}

function slugTaken() {
  return new HttpError(422, 'validation_failed', { fields: { slug: 'slug_taken' } });
}

r.get('/catalog', async (_req, res) => {
  const [categories, services, types, cities, areas] = await Promise.all([
    sql`SELECT * FROM categories ORDER BY sort_order, id`,
    sql`
      SELECT s.*, (SELECT COUNT(DISTINCT company_id) FROM company_services cs WHERE cs.service_id = s.id)::int AS companies,
             (SELECT COUNT(*) FROM service_requests sr WHERE sr.service_id = s.id)::int AS requests
      FROM services s ORDER BY sort_order, id`,
    sql`SELECT * FROM service_types ORDER BY sort_order, id`,
    sql`SELECT ci.*, (SELECT COUNT(*) FROM companies c WHERE c.city_id = ci.id)::int AS companies FROM cities ci ORDER BY sort_order, id`,
    sql`SELECT * FROM areas ORDER BY sort_order, id`,
  ]);
  res.json({
    categories: categories.map((c) => ({
      id: c.id,
      slug: c.slug,
      nameAr: c.name_ar,
      nameEn: c.name_en,
      descriptionAr: c.description_ar,
      descriptionEn: c.description_en,
      icon: c.icon,
      sortOrder: c.sort_order,
      isActive: c.is_active,
      services: services
        .filter((s) => s.category_id === c.id)
        .map((s) => ({
          id: s.id,
          slug: s.slug,
          nameAr: s.name_ar,
          nameEn: s.name_en,
          icon: s.icon,
          keywords: s.keywords,
          sortOrder: s.sort_order,
          isActive: s.is_active,
          companies: s.companies,
          requests: s.requests,
          types: types
            .filter((t) => t.service_id === s.id)
            .map((t) => ({ id: t.id, nameAr: t.name_ar, nameEn: t.name_en, sortOrder: t.sort_order, isActive: t.is_active })),
        })),
    })),
    cities: cities.map((c) => ({
      id: c.id,
      slug: c.slug,
      nameAr: c.name_ar,
      nameEn: c.name_en,
      regionAr: c.region_ar,
      regionEn: c.region_en,
      lat: c.lat,
      lng: c.lng,
      sortOrder: c.sort_order,
      isActive: c.is_active,
      companies: c.companies,
      areas: areas
        .filter((a) => a.city_id === c.id)
        .map((a) => ({ id: a.id, slug: a.slug, nameAr: a.name_ar, nameEn: a.name_en, lat: a.lat, lng: a.lng, sortOrder: a.sort_order, isActive: a.is_active })),
    })),
  });
});

const categorySchema = z.object({
  slug: slugSchema,
  nameAr: zText(2, 60),
  nameEn: zText(2, 60),
  descriptionAr: zOptText(300),
  descriptionEn: zOptText(300),
  icon: iconSchema,
  sortOrder: sortSchema,
  isActive: z.boolean().default(true),
});

r.post('/categories', validate({ body: categorySchema }), async (req, res) => {
  const b = req.v.body;
  if (await one(sql`SELECT 1 FROM categories WHERE slug = ${b.slug}`)) throw slugTaken();
  const [row] = await sql`
    INSERT INTO categories (slug, name_ar, name_en, description_ar, description_en, icon, sort_order, is_active)
    VALUES (${b.slug}, ${b.nameAr}, ${b.nameEn}, ${b.descriptionAr}, ${b.descriptionEn}, ${b.icon}, ${b.sortOrder}, ${b.isActive}) RETURNING id`;
  await changed(req, res, 'admin.category_created', { targetType: 'category', targetId: row.id }, { id: row.id });
});

r.patch('/categories/:id', validate({ params: z.object({ id: zId }), body: categorySchema }), async (req, res) => {
  const b = req.v.body;
  if (await one(sql`SELECT 1 FROM categories WHERE slug = ${b.slug} AND id <> ${req.v.params.id}`)) throw slugTaken();
  const updated = await sql`
    UPDATE categories SET slug = ${b.slug}, name_ar = ${b.nameAr}, name_en = ${b.nameEn}, description_ar = ${b.descriptionAr},
      description_en = ${b.descriptionEn}, icon = ${b.icon}, sort_order = ${b.sortOrder}, is_active = ${b.isActive}, updated_at = now()
    WHERE id = ${req.v.params.id} RETURNING id`;
  if (!updated.count) throw notFound();
  await changed(req, res, 'admin.category_updated', { targetType: 'category', targetId: req.v.params.id });
});

r.delete('/categories/:id', validate({ params: z.object({ id: zId }) }), async (req, res) => {
  const [{ n }] = await sql`SELECT COUNT(*)::int AS n FROM services WHERE category_id = ${req.v.params.id}`;
  if (n) throw conflict('category_has_services');
  const del = await sql`DELETE FROM categories WHERE id = ${req.v.params.id} RETURNING id`;
  if (!del.count) throw notFound();
  await changed(req, res, 'admin.category_deleted', { targetType: 'category', targetId: req.v.params.id });
});

const serviceSchema = z.object({
  categoryId: zId,
  slug: slugSchema,
  nameAr: zText(2, 60),
  nameEn: zText(2, 60),
  icon: iconSchema,
  keywords: zText(0, 500).default(''),
  sortOrder: sortSchema,
  isActive: z.boolean().default(true),
});

async function refreshCompaniesForService(serviceId) {
  const ids = await sql`SELECT DISTINCT company_id AS id FROM company_services WHERE service_id = ${serviceId}`;
  for (const { id } of ids) await refreshCompanySearch(id);
}

r.post('/services', validate({ body: serviceSchema }), async (req, res) => {
  const b = req.v.body;
  if (!(await one(sql`SELECT 1 FROM categories WHERE id = ${b.categoryId}`))) throw badRequest('invalid_category');
  if (await one(sql`SELECT 1 FROM services WHERE slug = ${b.slug}`)) throw slugTaken();
  const st = serviceSearchText({ name_ar: b.nameAr, name_en: b.nameEn, keywords: b.keywords });
  const [row] = await sql`
    INSERT INTO services (category_id, slug, name_ar, name_en, icon, keywords, search_text, sort_order, is_active)
    VALUES (${b.categoryId}, ${b.slug}, ${b.nameAr}, ${b.nameEn}, ${b.icon}, ${b.keywords}, ${st}, ${b.sortOrder}, ${b.isActive}) RETURNING id`;
  await changed(req, res, 'admin.service_created', { targetType: 'service', targetId: row.id }, { id: row.id });
});

r.patch('/services/:id', validate({ params: z.object({ id: zId }), body: serviceSchema }), async (req, res) => {
  const b = req.v.body;
  if (!(await one(sql`SELECT 1 FROM categories WHERE id = ${b.categoryId}`))) throw badRequest('invalid_category');
  if (await one(sql`SELECT 1 FROM services WHERE slug = ${b.slug} AND id <> ${req.v.params.id}`)) throw slugTaken();
  const st = serviceSearchText({ name_ar: b.nameAr, name_en: b.nameEn, keywords: b.keywords });
  const updated = await sql`
    UPDATE services SET category_id = ${b.categoryId}, slug = ${b.slug}, name_ar = ${b.nameAr}, name_en = ${b.nameEn}, icon = ${b.icon},
      keywords = ${b.keywords}, search_text = ${st}, sort_order = ${b.sortOrder}, is_active = ${b.isActive}, updated_at = now()
    WHERE id = ${req.v.params.id} RETURNING id`;
  if (!updated.count) throw notFound();
  await refreshCompaniesForService(req.v.params.id);
  await changed(req, res, 'admin.service_updated', { targetType: 'service', targetId: req.v.params.id });
});

r.delete('/services/:id', validate({ params: z.object({ id: zId }) }), async (req, res) => {
  const id = req.v.params.id;
  const [{ n }] = await sql`
    SELECT ((SELECT COUNT(*) FROM company_services WHERE service_id = ${id}) + (SELECT COUNT(*) FROM service_requests WHERE service_id = ${id}))::int AS n`;
  if (n) throw conflict('service_in_use'); // استخدم "إيقاف" بدل الحذف
  const del = await sql`DELETE FROM services WHERE id = ${id} RETURNING id`;
  if (!del.count) throw notFound();
  await changed(req, res, 'admin.service_deleted', { targetType: 'service', targetId: id });
});

const typeSchema = z.object({ nameAr: zText(2, 60), nameEn: zText(2, 60), sortOrder: sortSchema, isActive: z.boolean().default(true) });

r.post('/services/:id/types', validate({ params: z.object({ id: zId }), body: typeSchema }), async (req, res) => {
  const b = req.v.body;
  if (!(await one(sql`SELECT 1 FROM services WHERE id = ${req.v.params.id}`))) throw notFound();
  if (await one(sql`SELECT 1 FROM service_types WHERE service_id = ${req.v.params.id} AND name_ar = ${b.nameAr}`)) {
    throw new HttpError(422, 'validation_failed', { fields: { nameAr: 'duplicate' } });
  }
  const [row] = await sql`
    INSERT INTO service_types (service_id, name_ar, name_en, sort_order, is_active)
    VALUES (${req.v.params.id}, ${b.nameAr}, ${b.nameEn}, ${b.sortOrder}, ${b.isActive}) RETURNING id`;
  await changed(req, res, 'admin.service_type_created', { targetType: 'service', targetId: req.v.params.id }, { id: row.id });
});

r.patch('/types/:id', validate({ params: z.object({ id: zId }), body: typeSchema }), async (req, res) => {
  const b = req.v.body;
  const row = await one(sql`SELECT service_id FROM service_types WHERE id = ${req.v.params.id}`);
  if (!row) throw notFound();
  if (await one(sql`SELECT 1 FROM service_types WHERE service_id = ${row.service_id} AND name_ar = ${b.nameAr} AND id <> ${req.v.params.id}`)) {
    throw new HttpError(422, 'validation_failed', { fields: { nameAr: 'duplicate' } });
  }
  await sql`
    UPDATE service_types SET name_ar = ${b.nameAr}, name_en = ${b.nameEn}, sort_order = ${b.sortOrder}, is_active = ${b.isActive}
    WHERE id = ${req.v.params.id}`;
  await refreshCompaniesForService(row.service_id);
  await changed(req, res, 'admin.service_type_updated', { targetType: 'service', targetId: row.service_id });
});

r.delete('/types/:id', validate({ params: z.object({ id: zId }) }), async (req, res) => {
  const [row] = await sql`DELETE FROM service_types WHERE id = ${req.v.params.id} RETURNING service_id`;
  if (!row) throw notFound();
  await refreshCompaniesForService(row.service_id);
  await changed(req, res, 'admin.service_type_deleted', { targetType: 'service', targetId: row.service_id });
});

const latSchema = z.coerce.number().min(15).max(33).nullable().optional();
const lngSchema = z.coerce.number().min(34).max(57).nullable().optional();
const citySchema = z.object({
  slug: slugSchema,
  nameAr: zText(2, 60),
  nameEn: zText(2, 60),
  regionAr: zOptText(60),
  regionEn: zOptText(60),
  lat: latSchema,
  lng: lngSchema,
  sortOrder: sortSchema,
  isActive: z.boolean().default(true),
});

r.post('/cities', validate({ body: citySchema }), async (req, res) => {
  const b = req.v.body;
  if (await one(sql`SELECT 1 FROM cities WHERE slug = ${b.slug}`)) throw slugTaken();
  const [row] = await sql`
    INSERT INTO cities (slug, name_ar, name_en, region_ar, region_en, lat, lng, sort_order, is_active)
    VALUES (${b.slug}, ${b.nameAr}, ${b.nameEn}, ${b.regionAr}, ${b.regionEn}, ${b.lat ?? null}, ${b.lng ?? null}, ${b.sortOrder}, ${b.isActive})
    RETURNING id`;
  await changed(req, res, 'admin.city_created', { targetType: 'city', targetId: row.id }, { id: row.id });
});

r.patch('/cities/:id', validate({ params: z.object({ id: zId }), body: citySchema }), async (req, res) => {
  const b = req.v.body;
  if (await one(sql`SELECT 1 FROM cities WHERE slug = ${b.slug} AND id <> ${req.v.params.id}`)) throw slugTaken();
  const updated = await sql`
    UPDATE cities SET slug = ${b.slug}, name_ar = ${b.nameAr}, name_en = ${b.nameEn}, region_ar = ${b.regionAr}, region_en = ${b.regionEn},
      lat = ${b.lat ?? null}, lng = ${b.lng ?? null}, sort_order = ${b.sortOrder}, is_active = ${b.isActive}
    WHERE id = ${req.v.params.id} RETURNING id`;
  if (!updated.count) throw notFound();
  await changed(req, res, 'admin.city_updated', { targetType: 'city', targetId: req.v.params.id });
});

r.delete('/cities/:id', validate({ params: z.object({ id: zId }) }), async (req, res) => {
  const id = req.v.params.id;
  const [{ n }] = await sql`
    SELECT ((SELECT COUNT(*) FROM companies WHERE city_id = ${id}) + (SELECT COUNT(*) FROM service_requests WHERE city_id = ${id}))::int AS n`;
  if (n) throw conflict('city_in_use');
  const del = await sql`DELETE FROM cities WHERE id = ${id} RETURNING id`;
  if (!del.count) throw notFound();
  await changed(req, res, 'admin.city_deleted', { targetType: 'city', targetId: id });
});

const areaSchema = z.object({
  slug: slugSchema,
  nameAr: zText(2, 60),
  nameEn: zText(2, 60),
  lat: latSchema,
  lng: lngSchema,
  sortOrder: sortSchema,
  isActive: z.boolean().default(true),
});

r.post('/cities/:id/areas', validate({ params: z.object({ id: zId }), body: areaSchema }), async (req, res) => {
  const b = req.v.body;
  if (!(await one(sql`SELECT 1 FROM cities WHERE id = ${req.v.params.id}`))) throw notFound();
  if (await one(sql`SELECT 1 FROM areas WHERE city_id = ${req.v.params.id} AND slug = ${b.slug}`)) throw slugTaken();
  const [row] = await sql`
    INSERT INTO areas (city_id, slug, name_ar, name_en, lat, lng, sort_order, is_active)
    VALUES (${req.v.params.id}, ${b.slug}, ${b.nameAr}, ${b.nameEn}, ${b.lat ?? null}, ${b.lng ?? null}, ${b.sortOrder}, ${b.isActive})
    RETURNING id`;
  await changed(req, res, 'admin.area_created', { targetType: 'area', targetId: row.id }, { id: row.id });
});

r.patch('/areas/:id', validate({ params: z.object({ id: zId }), body: areaSchema }), async (req, res) => {
  const b = req.v.body;
  const area = await one(sql`SELECT city_id FROM areas WHERE id = ${req.v.params.id}`);
  if (!area) throw notFound();
  if (await one(sql`SELECT 1 FROM areas WHERE city_id = ${area.city_id} AND slug = ${b.slug} AND id <> ${req.v.params.id}`)) throw slugTaken();
  await sql`
    UPDATE areas SET slug = ${b.slug}, name_ar = ${b.nameAr}, name_en = ${b.nameEn}, lat = ${b.lat ?? null}, lng = ${b.lng ?? null},
      sort_order = ${b.sortOrder}, is_active = ${b.isActive}
    WHERE id = ${req.v.params.id}`;
  await changed(req, res, 'admin.area_updated', { targetType: 'area', targetId: req.v.params.id });
});

r.delete('/areas/:id', validate({ params: z.object({ id: zId }) }), async (req, res) => {
  const [{ n }] = await sql`SELECT COUNT(*)::int AS n FROM companies WHERE area_id = ${req.v.params.id}`;
  if (n) throw conflict('area_in_use');
  const del = await sql`DELETE FROM areas WHERE id = ${req.v.params.id} RETURNING id`;
  if (!del.count) throw notFound();
  await changed(req, res, 'admin.area_deleted', { targetType: 'area', targetId: req.v.params.id });
});

// ——— سجل العمليات ———
r.get('/audit', validate({ query: z.object({ action: z.string().trim().max(60).optional(), page: zPage }) }), async (req, res) => {
  const { action, page } = req.v.query;
  const w = () => (action ? sql`a.action LIKE ${`${escapeLike(action)}%`}` : sql`TRUE`);
  const [{ n: total }] = await sql`SELECT COUNT(*)::int AS n FROM audit_logs a WHERE ${w()}`;
  const rows = await sql`
    SELECT a.*, u.name AS actor_name, u.email AS actor_email FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_id
    WHERE ${w()} ORDER BY a.id DESC LIMIT ${SIZE} OFFSET ${offset(page)}`;
  res.json({
    total,
    page,
    pageSize: SIZE,
    logs: rows.map((a) => ({
      id: a.id,
      action: a.action,
      actorName: a.actor_name,
      actorEmail: a.actor_email,
      targetType: a.target_type,
      targetId: a.target_id,
      meta: a.meta,
      ip: a.ip,
      createdAt: a.created_at,
    })),
  });
});

export default r;
