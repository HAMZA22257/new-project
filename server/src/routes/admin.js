import { emailsFor } from '../integrations/email.js';
import { Router } from 'express';
import QRCode from 'qrcode';
import { aiUsageToday, topMisses } from '../services/assistant.js';
import { aiStatus } from '../integrations/claude.js';
import { sql, one } from '../db/index.js';
import { config } from '../config.js';
import { HttpError, notFound, badRequest, conflict, forbidden } from '../lib/errors.js';
import { validate, parseOrThrow, z, zText, zOptText, zId, zPage, zMobile, zEmail, zPhone, zUrl, optional } from '../lib/validation.js';
import { escapeLike } from '../lib/text.js';
import { hashPassword } from '../lib/password.js';
import { deleteAccount, deletionBlocker } from '../services/accounts.js';
import { randomDigits, randomSlug, safeEqual, randomToken, sha256 } from '../lib/crypto.js';
import { listArticles, findArticle, articleFull } from '../services/articles.js';
import { pendingWhatsappRequest, whatsappRequestHash, completeWhatsappRequest } from '../services/phoneCode.js';
import { whatsappLinkStatus, startWhatsappLinking, unlinkWhatsapp, sendWhatsappLinkTest } from '../integrations/whatsappLink.js';
import { audit } from '../lib/audit.js';
import { growthSettings, saveGrowthSettings, couponView } from '../services/growth.js';
import { listErrors } from '../services/errorLog.js';
import { weeklyInsights, exportWorkbook, EXPORT_KINDS } from '../services/adminReports.js';
import { sendWorkbook } from '../lib/xlsx.js';
import { createBackup, listBackups, restoreBackup, verifyBackup, mirrorSettings, saveMirrorDir, offsiteSettings } from '../services/backup.js';
import { retentionSettings, saveRetention, RETENTION_CHOICES } from '../services/retention.js';
import { requireAdmin, requireRecentMfa } from '../middleware/auth.js';
import { limits } from '../middleware/security.js';
import { destroyAllSessions } from '../services/sessions.js';
import { notify, NOTIFICATION_TYPES } from '../services/notifications.js';
import { invalidateCatalog, findCity, findArea } from '../services/catalog.js';
import {
  refreshCompanySearch, refreshCompanyRating, companyCompleteness, transitionCompany, logVerification, COMPANY_TRANSITIONS, isPro,
  reviewPhotos, reviewPhotoKeys,
} from '../services/companies.js';
import {
  effectivePlan, paymentView, companyPayments, listPlans, planView, invalidatePlans, grantManually, revokeNow,
  bankSettings, saveBankSettings, reviewBankTransfer,
} from '../services/billing.js';
import { SITE_SCHEMAS, THEME_PRESETS, FONTS, LATIN_FONTS, HOME_SECTIONS, siteSetting, setSetting, allSiteSettings } from '../services/settings.js';
import { serviceSearchText } from '../db/seed.js';
import { sendPrivateFile, saveImage } from '../services/media.js';
import { imageUpload } from '../middleware/upload.js';
import { storage, publicUrl } from '../integrations/storage.js';
import { lookupCommercialRegistration, isValidCrNumber, wathqStatus, crNameMatches } from '../integrations/wathq.js';
import { emailStatus, sendMail, emails, verifySmtp } from '../integrations/email.js';
import { smsStatus, sendSms } from '../integrations/sms.js';
import { whatsappStatus, sendWhatsappCode } from '../integrations/whatsapp.js';
import { moyasarStatus, pingGateway } from '../integrations/moyasar.js';
import { antivirusStatus } from '../integrations/antivirus.js';
import { googleStatus, googleRedirectUri } from '../integrations/google.js';
import { performanceReport } from '../services/performance.js';
import { serviceCommission, saveServiceCommission } from '../services/requestPayments.js';
import { funnelReport } from '../services/funnel.js';
import { decideIdentity } from '../services/identity.js';
import { plusSettings, savePlusSettings } from '../services/plus.js';
import { adminReply, thread } from '../services/support.js';
import { couponView as customerCouponView, customerCouponSchema, createCustomerCoupon } from '../services/customerCoupons.js';
import { pageView as campaignPageView } from '../services/campaignPages.js';
import { ADMIN_SCOPES, adminCan, isOwner, requireAdminScope, requireOwner } from '../middleware/adminScopes.js';
import { listChatFlags, offPlatformSuspects } from '../services/chatGuard.js';

const r = Router();
r.use(requireAdmin);
r.use(limits.admin);
r.use(requireAdminScope);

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
    whatsapp: whatsappStatus(),
    whatsappLink: whatsappLinkStatus(),
    // الرابط الذي يُضاف في Google Cloud (ليس سرًا) — المفاتيح نفسها لا تُعرض
    google: { ...googleStatus(), redirectUri: googleRedirectUri() },
    wathq: { ...wathqStatus(), usedToday: (await one(sql`SELECT paid FROM wathq_usage WHERE day = CURRENT_DATE`))?.paid ?? 0, dailyLimit: config.wathq.dailyLimit, costSar: config.wathq.costSar },
    payments: moyasarStatus(),
    antivirus: antivirusStatus(),
    storage: { ...storage.status(), ...storageCheck },
    // فزعة ماركت: تحويل مستحقات البائعين يتم يدويًا بتحويل بنكي تسجله الإدارة. التحويل الآلي غير مفعّل (يحتاج اتفاقية مع البوابة/البنك)
    marketPayouts: { mode: 'manual_bank_transfer', automatic: false },
  };
}

r.get('/stats', async (req, res) => {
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
         AND paid_at >= (date_trunc('month', now() AT TIME ZONE 'Asia/Riyadh') AT TIME ZONE 'Asia/Riyadh'))::int AS "revenueMonthHalalas"`;
  // «اليوم» بتوقيت السعودية (من 12 الليل)، مو آخر 24 ساعة
  const dayStart = sql`(date_trunc('day', now() AT TIME ZONE 'Asia/Riyadh') AT TIME ZONE 'Asia/Riyadh')`;
  // أعداد فقط (بدون مبالغ) لقائمة «يحتاج تدخلك» والعدّادات جنب أقسام القائمة
  const [queue] = await sql`
    SELECT
      (SELECT COUNT(*) FROM chat_flags WHERE reviewed_at IS NULL)::int AS "chatFlags",
      (SELECT COUNT(*) FROM identity_checks WHERE status = 'pending')::int AS identity,
      (SELECT COUNT(*) FROM cr_disputes WHERE status = 'open')::int AS "crDisputes",
      (SELECT COUNT(*) FROM error_logs WHERE resolved_at IS NULL)::int AS errors,
      (SELECT COUNT(*) FROM market_listings WHERE status = 'pending_review')::int AS "marketListings",
      (SELECT COUNT(*) FROM market_flags WHERE reviewed_at IS NULL)::int AS "marketFlags",
      (SELECT COUNT(*) FROM market_disputes WHERE status IN ('open', 'under_review', 'awaiting_evidence'))::int AS "marketDisputes",
      (SELECT COUNT(*) FROM market_reports WHERE status IN ('open', 'in_review'))::int AS "marketReports",
      (SELECT COUNT(*) FROM market_payouts WHERE status = 'pending')::int AS "marketPayouts"`;
  const [today] = await sql`
    SELECT
      (SELECT COUNT(*) FROM users WHERE created_at >= ${dayStart})::int AS users,
      (SELECT COUNT(*) FROM companies WHERE created_at >= ${dayStart})::int AS companies,
      (SELECT COUNT(*) FROM service_requests WHERE created_at >= ${dayStart})::int AS requests,
      (SELECT COUNT(*) FROM service_requests WHERE status = 'completed' AND completed_at >= ${dayStart})::int AS completed,
      (SELECT COUNT(*) FROM reviews WHERE created_at >= ${dayStart})::int AS reviews,
      (SELECT COUNT(*) FROM market_orders WHERE created_at >= ${dayStart})::int AS "marketOrders",
      (SELECT COUNT(*) FROM market_listings WHERE created_at >= ${dayStart})::int AS "marketListings",
      (SELECT COALESCE(SUM(amount_halalas), 0) FROM payments WHERE status = 'paid' AND NOT test_mode AND paid_at >= ${dayStart})::int AS "revenueHalalas"`;
  const { revenueHalalas, ...todayCounts } = today;
  const { revenueMonthHalalas, ...counts } = t;
  const [backup] = isOwner(req.user) ? await sql`SELECT last_run_at, last_result FROM job_runs WHERE name = 'backup'` : [];
  res.json({
    // دخل الشهر مثل دخل اليوم: لصاحب صلاحية المالية فقط
    totals: { ...counts, ...(adminCan(req.user, 'finance') ? { revenueMonth: revenueMonthHalalas / 100 } : {}) },
    queue,
    // مبلغ اليوم لصاحب صلاحية المالية فقط
    today: { ...todayCounts, ...(adminCan(req.user, 'finance') ? { revenue: revenueHalalas / 100 } : {}) },
    ...(isOwner(req.user) ? { backup: { at: backup?.last_run_at ?? null, failed: String(backup?.last_result || '').startsWith('error') } } : {}),
    growth: { users: await growth('users'), companies: await growth('companies'), requests: await growth('service_requests') },
    series: { users: await series('users'), companies: await series('companies'), requests: await series('service_requests') },
    // لوحة الأرقام مفتوحة لكل مساعد، لكن حالة التكاملات (ومنها QR ربط الواتساب) للمالك فقط كما في /integrations
    ...(isOwner(req.user) ? { integrations: await integrationsStatus() } : {}),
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
  const result = await sendSms(req.v.body.phone, 'رسالة تجريبية من فزعة');
  await audit(req, 'admin.integration_sms_test', { meta: { delivered: result.delivered } });
  if (!result.delivered) throw new HttpError(result.error === 'sms_not_configured' ? 503 : 502, result.error || 'sms_send_failed');
  res.json({ ok: true, mode: smsStatus().mode });
});

// تجربة رموز واتساب: يرسل رمزًا تجريبيًا (ليس رمز دخول حقيقيًا) إلى رقم يحدده المالك (أي دولة، بصيغة دولية)
r.post(
  '/integrations/whatsapp/test',
  validate({ body: z.object({ phone: z.string().trim().regex(/^\+?\d{8,15}$/, { message: 'invalid_phone' }) }) }),
  async (req, res) => {
    const to = `+${req.v.body.phone.replace(/^\+/, '')}`;
    const result = await sendWhatsappCode(to, randomDigits(6));
    await audit(req, 'admin.integration_whatsapp_test', { meta: { delivered: result.delivered } });
    if (!result.delivered) throw new HttpError(result.error === 'whatsapp_not_configured' ? 503 : 502, result.error, { detail: result.detail });
    res.json({ ok: true });
  }
);

// ——— ربط رقم واتساب المالك بالموقع (QR أو رمز ربط) لتوثيق أرقام الشركات تلقائيًا ———
const linkError = (err) => {
  if (!err?.code) throw err;
  const status = { whatsapp_link_disabled: 503, already_linked: 409, invalid_phone: 422, whatsapp_not_linked: 409 }[err.code] || 400;
  throw new HttpError(status, err.code);
};

// حالة خفيفة للمتابعة كل ثانيتين أثناء الربط (صورة QR تتجدد تلقائيًا)
r.get('/integrations/whatsapp-link', (_req, res) => {
  res.json({ link: whatsappLinkStatus() });
});

r.post(
  '/integrations/whatsapp-link',
  requireRecentMfa,
  validate({ body: z.object({ phone: optional(z.string().trim().regex(/^\+?[\d\s-]{9,18}$/, { message: 'invalid_phone' })) }) }),
  async (req, res) => {
    const link = await startWhatsappLinking({ phone: req.v.body.phone || null }).catch(linkError);
    await audit(req, 'admin.whatsapp_link_started', { meta: { method: req.v.body.phone ? 'pairing_code' : 'qr' } });
    res.json({ link });
  }
);

r.delete('/integrations/whatsapp-link', requireRecentMfa, async (req, res) => {
  const link = await unlinkWhatsapp();
  await audit(req, 'admin.whatsapp_link_removed');
  res.json({ link });
});

r.post('/integrations/whatsapp-link/test', async (req, res) => {
  await sendWhatsappLinkTest().catch(linkError);
  await audit(req, 'admin.whatsapp_link_test');
  res.json({ ok: true });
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
      // شركة بسجل تجاري أو فني مستقل
      kind: z.enum(['business', 'individual']).optional(),
      // متابعة الجودة: الأقل درجة فزعة، أو اللي درجتها نزلت 5+ هالأسبوع
      view: z.enum(['low_score', 'dropping']).optional(),
      q: z.string().trim().max(100).optional(),
      page: zPage,
    }),
  }),
  async (req, res) => {
    const { status, q, page, kind, view } = req.v.query;
    const conds = [];
    const drop = sql`((c.fazaa_score_baseline->>'score')::int - c.fazaa_score)`;
    if (view === 'low_score') conds.push(sql`c.fazaa_score IS NOT NULL`);
    if (view === 'dropping') conds.push(sql`c.fazaa_score IS NOT NULL AND ${drop} >= 5`);
    if (kind) conds.push(sql`c.kind = ${kind}`);
    if (status === 'pending') conds.push(sql`c.status IN ('submitted', 'under_review')`);
    else if (status !== 'all') conds.push(sql`c.status = ${status}`);
    if (q) conds.push(sql`(c.name ILIKE ${like(q)} OR c.cr_number LIKE ${like(q)} OR u.email ILIKE ${like(q)})`);
    const where = () => (conds.length ? conds.reduce((a, b) => sql`${a} AND ${b}`) : sql`TRUE`);
    const [{ n: total }] = await sql`SELECT COUNT(*)::int AS n FROM companies c JOIN users u ON u.id = c.owner_id WHERE ${where()}`;
    const rows = await sql`
      SELECT c.id, c.slug, c.name, c.status, c.kind, c.fazaa_score, c.fazaa_score_baseline, c.cr_number, c.cr_verified_at, c.phone_verified_at, c.city_id, c.rating_avg, c.rating_count,
             c.created_at, c.submitted_at, c.plan, c.plan_expires_at, u.email AS owner_email,
             (SELECT COUNT(*) FROM commercial_documents d WHERE d.company_id = c.id AND d.status = 'pending')::int AS docs_pending,
             (SELECT COUNT(*) FROM reports rp WHERE rp.company_id = c.id AND rp.status IN ('open', 'in_review'))::int AS open_reports
      FROM companies c JOIN users u ON u.id = c.owner_id WHERE ${where()}
      ORDER BY ${view === 'low_score' ? sql`c.fazaa_score ASC,` : view === 'dropping' ? sql`${drop} DESC,` : sql``}
        CASE c.status WHEN 'submitted' THEN 0 WHEN 'under_review' THEN 1 ELSE 2 END, c.created_at DESC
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
        kind: c.kind,
        fazaaScore: c.fazaa_score,
        scoreDrop: c.fazaa_score != null && c.fazaa_score_baseline?.score != null ? c.fazaa_score_baseline.score - c.fazaa_score : null,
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

// تأكيد رسالة التوثيق عبر واتساب: المالك رأى الرسالة في واتساب فزعة من رقم الشركة نفسه، ويُدخل الرمز الذي فيها
r.post(
  '/companies/:id/contact-whatsapp',
  validate({ params: z.object({ id: zId }), body: z.object({ code: z.string().trim().regex(/^\d{6}$/, { message: 'invalid_code' }) }) }),
  async (req, res) => {
    let wrongCodeFor = null;
    await sql.begin(async (tx) => {
      const c = await one(tx`SELECT * FROM companies WHERE id = ${req.v.params.id} FOR UPDATE`);
      if (!c) throw notFound();
      if (c.phone_verified_at) throw badRequest('phone_already_verified');
      const request = await pendingWhatsappRequest(c.id, tx);
      if (!request || request.phone !== c.phone || request.attempts >= 5) throw badRequest('otp_expired');
      if (!safeEqual(request.code_hash, whatsappRequestHash(c.id, c.phone, req.v.body.code))) {
        wrongCodeFor = request.id; // تُحسب المحاولة خارج المعاملة (رمي الخطأ هنا كان يلغي العدّ)
        return;
      }
      const done = await completeWhatsappRequest(tx, {
        company: c, requestId: request.id, method: 'manual', note: 'whatsapp_message', req, actorId: req.user.id,
        auditAction: 'admin.company_contact_whatsapp_verified',
      });
      if (!done) throw badRequest('otp_expired');
    });
    if (wrongCodeFor) {
      await sql`UPDATE phone_otps SET attempts = attempts + 1 WHERE id = ${wrongCodeFor}`;
      throw new HttpError(422, 'validation_failed', { fields: { code: 'invalid_code' } });
    }
    res.json({ ok: true });
  }
);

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
  const waRequest = c.phone_verified_at ? null : await pendingWhatsappRequest(c.id);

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
      // طلب توثيق عبر واتساب: الشركة أرسلت (أو ستُرسل) رسالة برمز لرقم واتساب فزعة
      contactRequest: waRequest && waRequest.phone === c.phone ? { requestedAt: waRequest.created_at, expiresAt: waRequest.expires_at } : null,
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
    const result = await sql.begin((tx) => changeCompanyStatus(tx, req, req.v.params.id, action, reason));
    res.json({ ok: true, status: result });
  }
);

async function changeCompanyStatus(tx, req, id, action, reason) {
  const { company, rule } = await transitionCompany(tx, id, action, { actorId: req.user.id, reason });
  await notify(company.owner_id, rule.notice, { company: company.name, reason }, '/company', { email: true }, tx);
  await audit(req, `admin.company_${action}`, { targetType: 'company', targetId: company.id, meta: { from: company.status, reason } }, tx);
  return rule.to;
}

// إجراء جماعي على الشركات: كل شركة لحالها (اللي ما تنفع ترجع بسببها والباقي يكمل)
r.post(
  '/companies/bulk',
  validate({
    body: z.object({ ids: z.array(zId).min(1).max(100), action: z.enum(['start_review', 'approve', 'reject', 'suspend', 'reinstate']), reason: zOptText(500) }),
  }),
  async (req, res) => {
    const { ids, action, reason } = req.v.body;
    const done = [];
    const failed = [];
    for (const id of [...new Set(ids)]) {
      try {
        await sql.begin((tx) => changeCompanyStatus(tx, req, id, action, reason));
        done.push(id);
      } catch (err) {
        failed.push({ id, code: err.code || 'failed' });
      }
    }
    res.json({ done: done.length, failed });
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
        // الفني المستقل: توثيق الجوال هو توثيقه
        if (verified && c.kind === 'individual') await (await import('../services/crAuto.js')).autoPublish(tx, c.id);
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
    // نفس شرط التوثيق التلقائي (الاسم يطابق السجل): بدونه زر «إعادة الفحص» يوثّق شركة سجّلت برقم سجل غيرها ويكتب اسم صاحب السجل عليها
    const nameOk = !cr.legalName || [c.cr_legal_name, c.name].some((n) => n && crNameMatches(n, cr.legalName));
    const ok = !!(cr.found && cr.active && nameOk);
    if (cr.found && cr.active && !nameOk) cr.reason = 'name_mismatch';
    await sql.begin(async (tx) => {
      await tx`
        UPDATE companies SET cr_legal_name = CASE WHEN ${ok} THEN COALESCE(${cr.legalName ?? null}, cr_legal_name) ELSE cr_legal_name END, cr_status = ${cr.status ?? null},
          cr_expiry = ${cr.expiryDate ?? null}, cr_activities = ${tx.json(cr.activities || [])}, cr_checked_at = now(),
          cr_verified_at = CASE WHEN ${ok} THEN COALESCE(cr_verified_at, now()) WHEN cr_verify_method = 'wathq' THEN NULL ELSE cr_verified_at END,
          cr_verify_method = CASE WHEN ${ok} THEN 'wathq' WHEN cr_verify_method = 'wathq' THEN NULL ELSE cr_verify_method END
        WHERE id = ${c.id} AND cr_number IS NOT DISTINCT FROM ${c.cr_number}`;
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
r.delete('/companies/:id', requireRecentMfa, validate({ params: z.object({ id: zId }), body: z.object({ confirm: z.string().max(120) }) }), async (req, res) => {
  const c = await loadCompany(req.v.params.id);
  if (req.v.body.confirm.trim() !== c.name.trim()) throw new HttpError(422, 'validation_failed', { fields: { confirm: 'confirm_mismatch' } });
  const keys = [
    c.logo,
    c.intro_video,
    ...(await sql`SELECT storage_key FROM portfolio_images WHERE company_id = ${c.id}`).map((x) => x.storage_key),
    ...(await sql`SELECT storage_key FROM commercial_documents WHERE company_id = ${c.id}`).map((x) => x.storage_key),
    ...(await sql`
      SELECT a.storage_key FROM request_attachments a JOIN service_requests sr ON sr.id = a.request_id WHERE sr.company_id = ${c.id}`).map((x) => x.storage_key),
    ...(await reviewPhotoKeys(sql`rv.company_id = ${c.id}`)),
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
r.get('/companies/:id/documents/:docId', requireRecentMfa, validate({ params: z.object({ id: zId, docId: zId }) }), async (req, res) => {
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
  // المسار تحت «الشركات» لكنه يسجّل دفعة ويفعّل اشتراكًا، فيحتاج صلاحية المالية
  (req, _res, next) => (adminCan(req.user, 'finance') ? next() : next(new HttpError(403, 'admin_scope'))),
  requireRecentMfa,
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

r.patch('/plans/:id', requireRecentMfa, validate({ params: z.object({ id: zId }), body: planSchema }), async (req, res) => {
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
  requireRecentMfa,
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
  validate({
    query: z.object({
      status: z.enum(['pending', 'paid', 'failed', 'expired', 'cancelled', 'refunded', 'all']).default('all'),
      provider: z.enum(['all', 'moyasar', 'manual', 'bank_transfer']).default('all'),
      page: zPage,
    }),
  }),
  async (req, res) => {
    const { status, provider, page } = req.v.query;
    const w = () => sql`${status === 'all' ? sql`TRUE` : sql`p.status = ${status}`} AND ${provider === 'all' ? sql`TRUE` : sql`p.provider = ${provider}`}`;
    const [{ n: total }] = await sql`SELECT COUNT(*)::int AS n FROM payments p WHERE ${w()}`;
    const rows = await sql`
      SELECT p.*, c.name AS company_name, c.id AS cid, pl.code AS plan_code, pl.name_ar AS plan_name_ar, pl.name_en AS plan_name_en
      FROM payments p JOIN companies c ON c.id = p.company_id JOIN plans pl ON pl.id = p.plan_id
      WHERE ${w()} ORDER BY p.id DESC LIMIT ${SIZE} OFFSET ${offset(page)}`;
    const [revenue] = await sql`
      SELECT
        COALESCE(SUM(amount_halalas) FILTER (WHERE paid_at >= (date_trunc('month', now() AT TIME ZONE 'Asia/Riyadh') AT TIME ZONE 'Asia/Riyadh')), 0)::int AS month,
        COALESCE(SUM(amount_halalas), 0)::int AS total
      FROM payments WHERE status = 'paid' AND NOT test_mode`;
    const [{ n: activePro }] = await sql`SELECT COUNT(*)::int AS n FROM subscriptions WHERE status = 'active'`;
    res.json({
      total,
      page,
      pageSize: SIZE,
      revenue: { month: revenue.month / 100, total: revenue.total / 100, activePro },
      payments: rows.map((p) => ({ ...paymentView(p), companyId: p.cid, companyName: p.company_name, note: p.note })),
      pendingTransfers: (await sql`SELECT COUNT(*)::int AS n FROM payments WHERE provider = 'bank_transfer' AND status = 'pending'`)[0].n,
    });
  }
);

// ——— حساب فزعة البنكي لاستقبال اشتراكات الشركات بالتحويل ———
r.get('/billing/bank', async (_req, res) => {
  res.json({ bank: await bankSettings() });
});

r.put(
  '/billing/bank',
  requireRecentMfa,
  validate({
    body: z.object({
      enabled: z.boolean(),
      bankName: zOptText(80),
      beneficiary: zOptText(150),
      iban: z.string().trim().max(40).optional().default(''),
    }),
  }),
  async (req, res) => {
    const bank = await saveBankSettings(req.v.body, req.user.id);
    await audit(req, 'admin.billing_bank_updated', { meta: { enabled: bank.enabled, ibanLast4: bank.iban.slice(-4) || null } });
    res.json({ ok: true, bank });
  }
);

// ——— «هذا السجل لي»: نزاعات ملكية السجل التجاري ———
r.get('/cr-disputes', async (_req, res) => {
  const rows = await sql`
    SELECT d.id, d.cr_number, d.note, d.created_at, d.mime, u.name AS claimant_name, u.email AS claimant_email,
           c.id AS holder_id, c.name AS holder_name, c.slug AS holder_slug, c.status AS holder_status, c.cr_legal_name AS holder_legal_name
    FROM cr_disputes d JOIN users u ON u.id = d.claimant_id
    LEFT JOIN companies c ON c.cr_number = d.cr_number
    WHERE d.status = 'open' ORDER BY d.created_at LIMIT 50`;
  res.json({
    disputes: rows.map((d) => ({
      id: d.id, crNumber: d.cr_number, note: d.note, createdAt: d.created_at, claimant: { name: d.claimant_name, email: d.claimant_email },
      holder: d.holder_id ? { id: d.holder_id, name: d.holder_name, slug: d.holder_slug, status: d.holder_status, legalName: d.holder_legal_name } : null,
    })),
  });
});
r.get('/cr-disputes/:id/file', requireRecentMfa, validate({ params: z.object({ id: zId }) }), async (req, res) => {
  const d = await one(sql`SELECT id, storage_key, mime FROM cr_disputes WHERE id = ${req.v.params.id}`);
  if (!d?.storage_key) throw notFound();
  await audit(req, 'admin.cr_dispute_file_viewed', { targetType: 'cr_dispute', targetId: d.id });
  await sendPrivateFile(res, d.storage_key, { mime: d.mime, downloadName: `cr-dispute-${d.id}` });
});
r.post(
  '/cr-disputes/:id',
  requireRecentMfa,
  validate({ params: z.object({ id: zId }), body: z.object({ action: z.enum(['transfer', 'dismiss']) }) }),
  async (req, res) => {
    const out = await sql.begin(async (tx) => {
      const [d] = await tx`SELECT * FROM cr_disputes WHERE id = ${req.v.params.id} AND status = 'open' FOR UPDATE`;
      if (!d) throw notFound();
      let holder = null;
      if (req.v.body.action === 'transfer') {
        // السجل ينسحب من الشركة اللي سجّلته: صفحتها تنخفي (مرفوضة) لين تضيف سجلها الصحيح، والسجل يصير متاح لصاحبه
        [holder] = await tx`
          UPDATE companies SET cr_number = NULL, cr_legal_name = NULL, cr_verified_at = NULL,
            status = CASE WHEN status = 'deleted' THEN status ELSE 'rejected' END, status_reason = 'cr_disputed', updated_at = now()
          WHERE cr_number = ${d.cr_number} RETURNING id, owner_id`;
      }
      await tx`UPDATE cr_disputes SET status = ${req.v.body.action === 'transfer' ? 'transferred' : 'dismissed'}, decided_at = now(), decided_by = ${req.user.id} WHERE id = ${d.id}`;
      await audit(req, `admin.cr_dispute_${req.v.body.action}`, { targetType: 'cr_dispute', targetId: d.id, meta: { cr: d.cr_number, holder: holder?.id ?? null } }, tx);
      return { d, holder };
    });
    const { d, holder } = out;
    await notify(d.claimant_id, req.v.body.action === 'transfer' ? 'cr_dispute_transferred' : 'cr_dispute_dismissed', { cr: d.cr_number }, '/company/onboarding', { email: true }).catch(() => {});
    if (holder) await notify(holder.owner_id, 'cr_released', { cr: d.cr_number }, '/company', { email: true }).catch(() => {});
    // المستند ينحذف بعد القرار (ما نحتفظ بمستندات الناس بدون داعي)
    if (d.storage_key) {
      await storage.delete(d.storage_key).catch(() => {});
      await sql`UPDATE cr_disputes SET storage_key = NULL WHERE id = ${d.id}`;
    }
    res.json({ ok: true });
  }
);

// ——— النمو الأسبوعي (رسوم لوحة الإدارة) ———
// ——— توثيق الهوية: اللي ما قدر الفحص التلقائي يتأكد منه ———
r.get('/identity', async (_req, res) => {
  const rows = await sql`
    SELECT ic.*, u.name, u.email, u.role,
      COALESCE((SELECT c.name FROM companies c WHERE c.owner_id = u.id LIMIT 1), (SELECT c.name FROM company_members m JOIN companies c ON c.id = m.company_id WHERE m.user_id = u.id LIMIT 1)) AS company
    FROM identity_checks ic JOIN users u ON u.id = ic.user_id
    WHERE ic.status = 'pending' ORDER BY ic.created_at LIMIT 100`;
  res.json({ pending: rows.map((x) => ({ userId: x.user_id, name: x.name, email: x.email, role: x.role, company: x.company, reason: x.reason, idLast4: x.id_last4, expiresOn: x.expires_on, createdAt: x.created_at, hasPhoto: !!x.storage_key })) });
});
r.get('/identity/:userId/photo', requireRecentMfa, validate({ params: z.object({ userId: zId }) }), async (req, res) => {
  const x = await one(sql`SELECT storage_key FROM identity_checks WHERE user_id = ${req.v.params.userId} AND status = 'pending'`);
  if (!x?.storage_key) throw notFound();
  await audit(req, 'admin.identity_photo_viewed', { targetType: 'user', targetId: req.v.params.userId });
  await sendPrivateFile(res, x.storage_key, { mime: 'image/webp' });
});
r.post(
  '/identity/:userId',
  requireRecentMfa,
  validate({ params: z.object({ userId: zId }), body: z.object({ action: z.enum(['verify', 'reject']), reason: zOptText(300), idLast4: optional(z.string().regex(/^[0-9]{4}$/)) }) }),
  async (req, res) => {
    const b = req.v.body;
    const done = await decideIdentity(req.v.params.userId, { status: b.action === 'verify' ? 'verified' : 'rejected', method: 'admin', reason: b.reason ?? null, idLast4: b.idLast4 ?? null, by: req.user.id });
    if (!done) throw notFound();
    await audit(req, `admin.identity_${b.action}`, { targetType: 'user', targetId: req.v.params.userId });
    res.json({ ok: true });
  }
);

// "فين الناس بتقف"
r.get('/funnel', validate({ query: z.object({ days: z.coerce.number().int().min(1).max(90).default(30) }) }), async (req, res) => {
  res.json({ days: req.v.query.days, steps: await funnelReport(req.v.query.days) });
});

r.get('/insights', validate({ query: z.object({ weeks: z.coerce.number().int().min(4).max(52).default(12) }) }), async (req, res) => {
  res.json({ weeks: await weeklyInsights(req.v.query.weeks) });
});

// ——— تصدير Excel (بهوية فزعة) ———
// بيانات كثيرة فيها جوالات وإيميلات ← تأكيد الهوية (نفس العمليات الحساسة)
r.get('/export/:kind', requireRecentMfa, validate({ params: z.object({ kind: z.enum(EXPORT_KINDS) }) }), async (req, res) => {
  const { buffer, filename, count } = await exportWorkbook(req.v.params.kind);
  await audit(req, 'admin.exported', { meta: { kind: req.v.params.kind, count } });
  sendWorkbook(res, filename, buffer);
});

// ——— سجل الأخطاء ———
r.get('/errors', validate({ query: z.object({ status: z.enum(['open', 'resolved', 'all']).default('open') }) }), async (req, res) => {
  const [{ open }] = await sql`SELECT COUNT(*)::int AS open FROM error_logs WHERE resolved_at IS NULL`;
  res.json({ errors: await listErrors({ status: req.v.query.status }), open });
});
r.post('/errors/:id/resolve', validate({ params: z.object({ id: zId }) }), async (req, res) => {
  await sql`UPDATE error_logs SET resolved_at = now() WHERE id = ${req.v.params.id}`;
  res.json({ ok: true });
});
r.post('/errors/resolve-all', async (req, res) => {
  const rows = await sql`UPDATE error_logs SET resolved_at = now() WHERE resolved_at IS NULL RETURNING id`;
  await audit(req, 'admin.errors_resolved', { meta: { count: rows.length } });
  res.json({ resolved: rows.length });
});

// ——— النسخ الاحتياطي: نسخة تلقائية كل يوم، ونسخة الحين، واسترجاع (مع نسخة أمان قبله) ———
r.get('/backups', async (_req, res) => {
  const [job] = await sql`SELECT last_run_at, last_result FROM job_runs WHERE name = 'backup'`;
  const [check] = await sql`SELECT last_run_at, last_result FROM job_runs WHERE name = 'backup-check'`;
  res.json({
    backups: listBackups(),
    lastRun: job?.last_run_at ?? null,
    lastResult: job?.last_result ?? null,
    check: check ? { at: check.last_run_at, ok: !String(check.last_result || '').startsWith('error'), result: check.last_result } : null,
    mirror: await mirrorSettings(),
    offsite: await offsiteSettings(),
  });
});
// فحص نسخة يدويًا (نفس الفحص الأسبوعي التلقائي)
r.post(
  '/backups/:name/verify',
  validate({ params: z.object({ name: z.string().regex(/^fazaa-\d{4}-\d{2}-\d{2}-\d{2}-\d{2}-\d{2}$/) }) }),
  async (req, res) => {
    if (!listBackups().some((b) => b.name === req.v.params.name)) throw notFound();
    res.json({ check: await verifyBackup(req.v.params.name) });
  }
);
// تنظيف صور المحادثات القديمة (بعد كم شهر من انتهاء الطلب) — 0 = لا تحذف أبدًا
r.get('/storage/retention', async (_req, res) => {
  res.json({ retention: await retentionSettings(), choices: RETENTION_CHOICES });
});
r.put('/storage/retention', validate({ body: z.object({ chatPhotoMonths: z.coerce.number().int() }) }), async (req, res) => {
  if (!RETENTION_CHOICES.includes(req.v.body.chatPhotoMonths)) throw new HttpError(422, 'validation_failed', { fields: { chatPhotoMonths: 'invalid' } });
  const retention = await saveRetention(req.v.body, req.user.id);
  await audit(req, 'admin.retention_set', { meta: retention });
  res.json({ retention, choices: RETENTION_CHOICES });
});

// المجلد الثاني للنسخ (هارد خارجي / مجلد مزامنة) — فاضي = إيقاف
r.put('/backups/mirror', requireRecentMfa, validate({ body: z.object({ dir: z.string().trim().max(400) }) }), async (req, res) => {
  try {
    const mirror = await saveMirrorDir(req.v.body.dir, req.user.id);
    await audit(req, 'admin.backup_mirror_set', { meta: { dir: mirror.dir || null } });
    res.json({ mirror });
  } catch (err) {
    if (err.code && ['not_absolute', 'same_as_main', 'not_writable'].includes(err.code)) throw new HttpError(422, 'validation_failed', { fields: { dir: err.code } });
    throw err;
  }
});
// نسخة وحدة بنفس الوقت (كل نسخة تقرأ القاعدة كاملة)
let backupRunning = false;
r.post('/backups', requireRecentMfa, limits.backup, async (req, res) => {
  if (backupRunning) throw new HttpError(409, 'backup_running');
  backupRunning = true;
  let b;
  try {
    b = await createBackup();
  } finally {
    backupRunning = false;
  }
  await audit(req, 'admin.backup_created', { meta: { name: b.name, rows: b.rows } });
  res.status(201).json({ backup: b, backups: listBackups() });
});
r.post(
  '/backups/:name/restore',
  requireRecentMfa,
  validate({ params: z.object({ name: z.string().regex(/^fazaa-\d{4}-\d{2}-\d{2}-\d{2}-\d{2}-\d{2}$/) }), body: z.object({ confirm: z.literal('استرجاع') }) }),
  async (req, res) => {
    // نسجل العملية قبل (الاسترجاع يستبدل سجل العمليات بنسخة النسخة الاحتياطية)
    await audit(req, 'admin.backup_restore_started', { meta: { name: req.v.params.name } });
    const result = await restoreBackup(req.v.params.name);
    res.json({ ...result, relogin: true });
  }
);

// ——— النمو: مدة التجربة المجانية ومكافأة الدعوة ———
r.get('/billing/growth', async (_req, res) => {
  res.json({ growth: await growthSettings() });
});
r.put(
  '/billing/growth',
  requireRecentMfa,
  validate({ body: z.object({ trialDays: z.coerce.number().int().min(0).max(90), referralDays: z.coerce.number().int().min(0).max(90), referralMaxPerYear: z.coerce.number().int().min(0).max(50) }) }),
  async (req, res) => {
    const growth = await saveGrowthSettings(req.v.body, req.user.id);
    await audit(req, 'admin.billing_growth_updated', { meta: growth });
    res.json({ growth });
  }
);

// ——— "فزعة بلس" للعملاء ———
r.get('/billing/plus', async (_req, res) => {
  const [{ n }] = await sql`SELECT COUNT(*)::int AS n FROM users WHERE plus_until > now()`;
  res.json({ plus: await plusSettings(), subscribers: n });
});
r.put('/billing/plus', requireRecentMfa, validate({ body: z.object({ enabled: z.boolean(), monthly: z.coerce.number().min(1).max(1000), yearly: z.coerce.number().min(1).max(10000), pointsMultiplier: z.coerce.number().int().min(1).max(5), payDiscountPercent: z.coerce.number().int().min(0).max(20), payDiscountMaxSar: z.coerce.number().int().min(0).max(1000).optional() }) }), async (req, res) => {
  const plus = await savePlusSettings(req.v.body, req.user.id);
  await audit(req, 'admin.plus_updated', { meta: plus });
  res.json({ plus });
});

// ——— عمولة فزعة على الخدمات المدفوعة عن طريق فزعة ———
r.get('/billing/service-commission', async (_req, res) => {
  res.json({ commission: await serviceCommission() });
});
r.put(
  '/billing/service-commission',
  requireRecentMfa,
  validate({ body: z.object({ regularPercent: z.coerce.number().min(0).max(20), proPercent: z.coerce.number().min(0).max(20) }) }),
  async (req, res) => {
    const commission = await saveServiceCommission(req.v.body, req.user.id);
    await audit(req, 'admin.service_commission_updated', { meta: commission });
    res.json({ commission });
  }
);

// ——— مساعدين الإدارة (للصاحب بس): يضيفهم بصلاحيات محدودة ويرسل لهم رابط تفعيل ———
r.get('/assistants', requireOwner, async (_req, res) => {
  const rows = await sql`SELECT id, name, email, status, admin_scopes, last_login_at, totp_enabled FROM users WHERE role = 'admin' AND admin_scopes IS NOT NULL ORDER BY created_at`;
  res.json({ assistants: rows.map((u) => ({ id: u.id, name: u.name, email: u.email, status: u.status, scopes: u.admin_scopes, lastLoginAt: u.last_login_at, mfa: u.totp_enabled })) });
});
r.post('/assistants', requireOwner, requireRecentMfa, validate({ body: z.object({ name: zText(2, 80), email: z.string().trim().toLowerCase().email().max(120), scopes: z.array(z.enum(ADMIN_SCOPES)).min(1) }) }), async (req, res) => {
  const b = req.v.body;
  if (await one(sql`SELECT 1 FROM users WHERE email = ${b.email}`)) throw new HttpError(422, 'validation_failed', { fields: { email: 'email_taken' } });
  const placeholder = await hashPassword(randomToken(32));
  const token = randomToken(32);
  await sql.begin(async (tx) => {
    const [u] = await tx`
      INSERT INTO users (name, email, password_hash, role, locale, admin_scopes, email_verified_at) VALUES (${b.name}, ${b.email}, ${placeholder}, 'admin', 'ar', ${b.scopes}, now())
      RETURNING id`;
    await tx`INSERT INTO auth_tokens (user_id, purpose, token_hash, expires_at) VALUES (${u.id}, 'reset_password', ${sha256(token)}, now() + interval '7 days')`;
    await audit(req, 'admin.assistant_added', { targetType: 'user', targetId: u.id, meta: { scopes: b.scopes } }, tx);
  });
  const link = `${config.appUrl}/reset-password?token=${encodeURIComponent(token)}&invite=1`;
  sendMail({ to: b.email, ...emails.teamInvite(b.name, 'إدارة فزعة', link) }).catch(() => {});
  res.status(201).json({ inviteLink: link });
});
r.patch('/assistants/:id', requireOwner, requireRecentMfa, validate({ params: z.object({ id: zId }), body: z.object({ scopes: z.array(z.enum(ADMIN_SCOPES)).min(1).optional(), active: z.boolean().optional() }) }), async (req, res) => {
  const { scopes, active } = req.v.body;
  const [u] = await sql`
    UPDATE users SET admin_scopes = COALESCE(${scopes ?? null}::text[], admin_scopes),
      status = CASE WHEN ${active ?? null}::boolean IS NULL THEN status WHEN ${active ?? null}::boolean THEN 'active' ELSE 'suspended' END
    WHERE id = ${req.v.params.id} AND role = 'admin' AND admin_scopes IS NOT NULL RETURNING id, status`;
  if (!u) throw notFound();
  if (u.status !== 'active') await sql`DELETE FROM sessions WHERE user_id = ${u.id}`;
  await audit(req, 'admin.assistant_updated', { targetType: 'user', targetId: u.id, meta: { scopes, active } });
  res.json({ ok: true });
});

// ——— صفحات الحملات الموسمية ———
const campaignSchema = z.object({
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9](?:[a-z0-9-]{1,48}[a-z0-9])$/),
  title: zText(3, 80),
  subtitle: zOptText(200),
  body: zOptText(2000),
  emoji: zOptText(8),
  serviceIds: z.array(zId).max(12).default([]),
  cityId: optional(zId),
  couponCode: optional(z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{3,30}$/)),
  startsOn: optional(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)),
  endsOn: optional(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)),
});
const listCampaignPages = async () => (await sql`SELECT * FROM campaign_pages ORDER BY created_at DESC LIMIT 100`).map(campaignPageView);
r.get('/campaign-pages', async (_req, res) => {
  res.json({ pages: await listCampaignPages() });
});
r.post('/campaign-pages', validate({ body: campaignSchema }), async (req, res) => {
  const b = req.v.body;
  try {
    await sql`
      INSERT INTO campaign_pages (slug, title, subtitle, body, emoji, service_ids, city_id, coupon_code, starts_on, ends_on)
      VALUES (${b.slug}, ${b.title}, ${b.subtitle}, ${b.body}, ${b.emoji}, ${b.serviceIds}, ${b.cityId ?? null}, ${b.couponCode ?? null}, ${b.startsOn ?? null}, ${b.endsOn ?? null})`;
  } catch (err) {
    if (err.code === '23505') throw new HttpError(422, 'validation_failed', { fields: { slug: 'taken' } });
    throw err;
  }
  await audit(req, 'admin.campaign_page_created', { meta: { slug: b.slug } });
  res.status(201).json({ pages: await listCampaignPages() });
});
r.patch('/campaign-pages/:id', validate({ params: z.object({ id: zId }), body: z.object({ isActive: z.boolean() }) }), async (req, res) => {
  const rows = await sql`UPDATE campaign_pages SET is_active = ${req.v.body.isActive} WHERE id = ${req.v.params.id} RETURNING id`;
  if (!rows.count) throw notFound();
  res.json({ pages: await listCampaignPages() });
});

// ——— "تغطية الخدمات": وين الطلب أكثر من الشركات (آخر 30 يوم) — لتعرف أي شركات تجيب وفين ———
r.get('/coverage', async (_req, res) => {
  const rows = await sql`
    WITH demand AS (
      SELECT city_id, service_id, COUNT(*)::int AS n FROM (
        SELECT city_id, service_id FROM service_requests WHERE created_at > now() - interval '30 days'
        UNION ALL SELECT city_id, service_id FROM open_jobs WHERE created_at > now() - interval '30 days'
        UNION ALL SELECT NULL::int, service_id FROM questions WHERE created_at > now() - interval '30 days' AND service_id IS NOT NULL
      ) x WHERE city_id IS NOT NULL GROUP BY city_id, service_id
    )
    SELECT d.city_id, d.service_id, d.n AS demand,
      (SELECT COUNT(DISTINCT c.id)::int FROM companies c JOIN company_services cs ON cs.company_id = c.id AND cs.service_id = d.service_id
        WHERE c.status = 'verified' AND (c.city_id = d.city_id OR EXISTS (SELECT 1 FROM company_service_areas sa WHERE sa.company_id = c.id AND sa.city_id = d.city_id))) AS companies,
      (SELECT COUNT(*)::int FROM service_requests sr WHERE sr.city_id = d.city_id AND sr.service_id = d.service_id AND sr.created_at > now() - interval '30 days' AND sr.status IN ('rejected', 'cancelled')) AS lost
    FROM demand d
    ORDER BY d.n::float / GREATEST((SELECT COUNT(DISTINCT c.id) FROM companies c JOIN company_services cs ON cs.company_id = c.id AND cs.service_id = d.service_id
        WHERE c.status = 'verified' AND (c.city_id = d.city_id OR EXISTS (SELECT 1 FROM company_service_areas sa WHERE sa.company_id = c.id AND sa.city_id = d.city_id))), 1) DESC, d.n DESC
    LIMIT 25`;
  res.json({ items: rows.map((x) => ({ cityId: x.city_id, serviceId: x.service_id, demand: x.demand, companies: x.companies, lost: x.lost })) });
});

// ——— أكواد خصم العملاء (على الدفع عن طريق فزعة) ———
// ——— تنبيه احتيال: حسابات كثيرة بنفس الجوال أو نفس الجهاز، وكود «أول طلب» انستخدم من نفس الجوال أكثر من مرة ———
r.get('/fraud', async (_req, res) => {
  const person = sql`json_build_object('id', u.id, 'name', u.name, 'email', u.email, 'role', u.role, 'createdAt', u.created_at)`;
  const [phones, devices, coupons] = await Promise.all([
    sql`SELECT u.phone AS key, json_agg(${person} ORDER BY u.id) AS users FROM users u WHERE u.phone IS NOT NULL AND u.role IN ('customer', 'company')
        GROUP BY u.phone HAVING COUNT(*) >= 2 ORDER BY COUNT(*) DESC LIMIT 50`,
    sql`SELECT left(d.device, 8) AS key, json_agg(DISTINCT ${person}::jsonb) AS users FROM user_devices d JOIN users u ON u.id = d.user_id
        GROUP BY d.device HAVING COUNT(DISTINCT u.id) >= 3 ORDER BY COUNT(DISTINCT u.id) DESC LIMIT 50`,
    sql`SELECT c.code || ' · ' || u.phone AS key, json_agg(DISTINCT ${person}::jsonb) AS users FROM customer_coupon_uses cu
        JOIN customer_coupons c ON c.id = cu.coupon_id AND c.first_order_only JOIN users u ON u.id = cu.user_id
        WHERE u.phone IS NOT NULL GROUP BY c.code, u.phone HAVING COUNT(DISTINCT cu.user_id) >= 2 LIMIT 50`,
  ]);
  res.json({ phones, devices, coupons });
});

// ——— نبض المنصة (آخر 90 يوم) ———
r.get('/pulse', async (_req, res) => {
  const [nps] = await sql`
    SELECT COUNT(*)::int AS n, COUNT(*) FILTER (WHERE score >= 9)::int AS promoters, COUNT(*) FILTER (WHERE score <= 6)::int AS detractors
    FROM nps_responses WHERE created_at > now() - interval '90 days'`;
  // العمولة الضايعة المتوقعة: طلبات فيها عرض سعر و5 رسايل أو أكثر وانلغت بدون دفع داخل فزعة
  const [lost] = await sql`
    SELECT COUNT(*)::int AS requests, COALESCE(SUM(sr.quote_amount), 0)::float8 AS amount FROM service_requests sr
    WHERE sr.status = 'cancelled' AND sr.pay_status = 'none' AND sr.quote_amount IS NOT NULL AND sr.updated_at > now() - interval '90 days'
      AND (SELECT COUNT(*) FROM request_messages m WHERE m.request_id = sr.id AND NOT m.is_bot) >= 5`;
  const hours = await sql`
    SELECT EXTRACT(isodow FROM created_at AT TIME ZONE 'Asia/Riyadh')::int AS d, EXTRACT(hour FROM created_at AT TIME ZONE 'Asia/Riyadh')::int AS h, COUNT(*)::int AS n
    FROM service_requests WHERE created_at > now() - interval '90 days' GROUP BY 1, 2`;
  const percent = (await serviceCommission().catch(() => null))?.regularPercent ?? 10;
  const ab = await sql`
    SELECT experiment, variant, SUM(views)::int AS views, SUM(converts)::int AS converts FROM ab_daily
    WHERE day > CURRENT_DATE - 90 GROUP BY 1, 2 ORDER BY 1, 2`;
  res.json({
    nps: { count: nps.n, score: nps.n ? Math.round(((nps.promoters - nps.detractors) / nps.n) * 100) : null },
    lost: { requests: lost.requests, amount: Math.round(lost.amount), commission: Math.round((lost.amount * percent) / 100) },
    hours,
    ab,
  });
});

r.post('/assistant/misses/link', validate({ body: z.object({ phrase: zText(2, 200), serviceId: zId }) }), async (req, res) => {
  const s = await one(sql`SELECT id, name_ar, name_en, keywords FROM services WHERE id = ${req.v.body.serviceId}`);
  if (!s) throw notFound();
  const keywords = [s.keywords, req.v.body.phrase].filter(Boolean).join(' ').slice(0, 2000);
  await sql`UPDATE services SET keywords = ${keywords}, search_text = ${serviceSearchText({ name_ar: s.name_ar, name_en: s.name_en, keywords })}, updated_at = now() WHERE id = ${s.id}`;
  await sql`DELETE FROM assistant_misses WHERE phrase = ${req.v.body.phrase}`;
  await changed(req, res, 'admin.assistant_miss_linked', { targetType: 'service', targetId: s.id });
});

// ——— بحث موحد: مستخدم (اسم/إيميل/جوال)، شركة (اسم/رابط/سجل)، طلب (رقمه) — كل نوع حسب صلاحية المساعد ———
r.get('/search', validate({ query: z.object({ q: z.string().trim().min(2).max(80) }) }), async (req, res) => {
  const q = req.v.query.q;
  const pat = like(q);
  const digits = q.replace(/\D/g, '');
  const can = (scope) => adminCan(req.user, scope);
  const [users, companies, requests] = await Promise.all([
    can('support')
      ? sql`SELECT id, name, email, role FROM users WHERE name ILIKE ${pat} OR email ILIKE ${pat} ${digits.length >= 6 ? sql`OR phone LIKE ${'%' + digits.slice(-9) + '%'}` : sql``} ORDER BY id DESC LIMIT 8`
      : [],
    can('companies')
      ? sql`SELECT id, name, slug, status FROM companies WHERE name ILIKE ${pat} OR slug ILIKE ${pat} ${digits.length >= 6 ? sql`OR cr_number LIKE ${digits + '%'}` : sql``} ORDER BY id DESC LIMIT 8`
      : [],
    can('support') ? sql`SELECT ref, status FROM service_requests WHERE ref ILIKE ${pat} ORDER BY id DESC LIMIT 8` : [],
  ]);
  res.json({ users, companies, requests });
});

// ——— مراقبة المحادثات: محاولات تبادل الأرقام/التواصل خارج فزعة، والإساءة والاحتيال (قواعد + ذكاء اصطناعي) ———
r.get('/chat-flags', validate({ query: z.object({ all: z.enum(['0', '1']).default('0') }) }), async (req, res) => {
  const [{ open, muted }] = await sql`
    SELECT (SELECT COUNT(*) FROM chat_flags WHERE reviewed_at IS NULL)::int AS open,
           (SELECT COUNT(*) FROM users WHERE chat_muted_until > now())::int AS muted`;
  res.json({ flags: await listChatFlags({ open: req.v.query.all !== '1' }), suspects: await offPlatformSuspects(), open, muted });
});
r.post('/chat-flags/:id/reviewed', validate({ params: z.object({ id: zId }) }), async (req, res) => {
  const rows = await sql`UPDATE chat_flags SET reviewed_at = now() WHERE id = ${req.v.params.id} AND reviewed_at IS NULL RETURNING id`;
  if (!rows.count) throw notFound();
  res.json({ ok: true });
});
r.post('/chat-flags/users/:id/unmute', validate({ params: z.object({ id: zId }) }), async (req, res) => {
  await sql`UPDATE users SET chat_muted_until = NULL WHERE id = ${req.v.params.id}`;
  await audit(req, 'admin.chat_unmuted', { targetType: 'user', targetId: req.v.params.id });
  res.json({ ok: true });
});

// ——— تقرير الإيرادات الشهري (آخر 12 شهر): الاشتراكات، العمولات، بلس، وخصومات أكواد فزعة ———
r.get('/revenue', async (_req, res) => {
  const rows = await sql`
    WITH m AS (SELECT generate_series(date_trunc('month', now() AT TIME ZONE 'Asia/Riyadh') - interval '11 months', date_trunc('month', now() AT TIME ZONE 'Asia/Riyadh'), interval '1 month') AS month)
    SELECT to_char(m.month, 'YYYY-MM') AS month,
      (SELECT COALESCE(SUM(amount_halalas), 0) FROM payments WHERE status = 'paid' AND NOT test_mode AND date_trunc('month', paid_at AT TIME ZONE 'Asia/Riyadh') = m.month)::bigint AS subscriptions,
      (SELECT COALESCE(SUM(commission_halalas), 0) FROM request_payouts WHERE date_trunc('month', created_at AT TIME ZONE 'Asia/Riyadh') = m.month)::bigint AS services,
      (SELECT COALESCE(SUM(amount_halalas), 0) FROM market_transactions WHERE type = 'commission' AND date_trunc('month', created_at AT TIME ZONE 'Asia/Riyadh') = m.month)::bigint AS market,
      (SELECT COALESCE(SUM(amount_halalas), 0) FROM plus_payments WHERE status = 'paid' AND NOT test_mode AND date_trunc('month', paid_at AT TIME ZONE 'Asia/Riyadh') = m.month)::bigint AS plus,
      -- خصومات على حساب فزعة (أكواد الإدارة + بلس + النقاط) على الطلبات اللي تحولت للشركة: الشركة تاخذ السعر كامل وفزعة تدفع الفرق.
      -- (خصم كود الشركة نفسها عليها هي، والرصيد مدفوع من قبل)
      (SELECT COALESCE(SUM(sr.pay_discount_halalas - COALESCE(sr.pay_own_discount_halalas, 0) - COALESCE(p.wallet_used_halalas, 0)), 0)
        FROM request_payouts po JOIN service_requests sr ON sr.id = po.request_id
        LEFT JOIN request_payments p ON p.request_id = sr.id AND p.kind = 'charge' AND p.applied
        WHERE date_trunc('month', po.created_at AT TIME ZONE 'Asia/Riyadh') = m.month)::bigint AS coupons
    FROM m ORDER BY m.month DESC`;
  const sar = (h) => Number(h) / 100;
  res.json({
    months: rows.map((x) => {
      const income = sar(x.subscriptions) + sar(x.services) + sar(x.market) + sar(x.plus);
      return { month: x.month, subscriptions: sar(x.subscriptions), services: sar(x.services), market: sar(x.market), plus: sar(x.plus), coupons: sar(x.coupons), net: Math.round((income - sar(x.coupons)) * 100) / 100 };
    }),
  });
});

const listCustomerCoupons = async () => (await sql`SELECT * FROM customer_coupons WHERE company_id IS NULL ORDER BY created_at DESC LIMIT 200`).map(customerCouponView);
r.get('/company-coupons', async (_req, res) => {
  const rows = await sql`SELECT cc.*, c.name AS company_name FROM customer_coupons cc JOIN companies c ON c.id = cc.company_id ORDER BY cc.created_at DESC LIMIT 300`;
  res.json({ coupons: rows.map(customerCouponView) });
});
r.get('/customer-coupons', async (_req, res) => {
  res.json({ coupons: await listCustomerCoupons() });
});
r.post('/customer-coupons', requireRecentMfa, validate({ body: customerCouponSchema }), async (req, res) => {
  const b = req.v.body;
  await createCustomerCoupon(b, { userId: req.user.id });
  await audit(req, 'admin.customer_coupon_created', { meta: { code: b.code } });
  res.status(201).json({ coupons: await listCustomerCoupons() });
});
r.patch('/customer-coupons/:id', requireRecentMfa, validate({ params: z.object({ id: zId }), body: z.object({ isActive: z.boolean() }) }), async (req, res) => {
  const rows = await sql`UPDATE customer_coupons SET is_active = ${req.v.body.isActive} WHERE id = ${req.v.params.id} RETURNING code`;
  if (!rows.count) throw notFound();
  res.json({ coupons: await listCustomerCoupons() });
});

// ——— أكواد الخصم على اشتراك Pro ———
const couponSchema = z
  .object({
    code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{3,30}$/),
    percentOff: optional(z.coerce.number().int().min(1).max(100)),
    amountOff: optional(z.coerce.number().min(1).max(100_000)),
    planCodes: z.array(z.string().regex(/^[a-z0-9_]{2,40}$/)).max(10).default([]),
    maxUses: optional(z.coerce.number().int().min(1).max(100_000)),
    expiresAt: optional(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)),
    note: zOptText(200),
  })
  .refine((b) => (b.percentOff == null) !== (b.amountOff == null), { message: 'one_discount', path: ['percentOff'] });
r.get('/coupons', async (_req, res) => {
  const rows = await sql`SELECT * FROM coupons ORDER BY created_at DESC LIMIT 200`;
  res.json({ coupons: rows.map(couponView) });
});
r.post('/coupons', requireRecentMfa, validate({ body: couponSchema }), async (req, res) => {
  const b = req.v.body;
  try {
    await sql`
      INSERT INTO coupons (code, percent_off, amount_off, plan_codes, max_uses, expires_at, note, created_by)
      VALUES (${b.code}, ${b.percentOff ?? null}, ${b.amountOff == null ? null : Math.round(b.amountOff * 100)}, ${b.planCodes.length ? b.planCodes : null},
              ${b.maxUses ?? null}, ${b.expiresAt ? `${b.expiresAt}T23:59:59+03:00` : null}, ${b.note}, ${req.user.id})`;
  } catch (err) {
    if (err.code === '23505') throw new HttpError(422, 'validation_failed', { fields: { code: 'coupon_exists' } });
    throw err;
  }
  await audit(req, 'admin.coupon_created', { meta: { code: b.code } });
  res.status(201).json({ coupons: (await sql`SELECT * FROM coupons ORDER BY created_at DESC LIMIT 200`).map(couponView) });
});
r.patch('/coupons/:id', requireRecentMfa, validate({ params: z.object({ id: zId }), body: z.object({ isActive: z.boolean() }) }), async (req, res) => {
  const rows = await sql`UPDATE coupons SET is_active = ${req.v.body.isActive} WHERE id = ${req.v.params.id} RETURNING code`;
  if (!rows.count) throw notFound();
  await audit(req, 'admin.coupon_toggled', { meta: { code: rows[0].code, active: req.v.body.isActive } });
  res.json({ coupons: (await sql`SELECT * FROM coupons ORDER BY created_at DESC LIMIT 200`).map(couponView) });
});

// تأكيد وصول تحويل بنكي (يفعّل الاشتراك) أو رفضه مع ذكر السبب لصاحب الشركة
r.post(
  '/payments/:ref/review',
  requireRecentMfa,
  validate({
    params: z.object({ ref: z.string().regex(/^PAY-[23456789A-HJKMNP-Z]{10}$/) }),
    body: z.object({ action: z.enum(['approve', 'reject']), reason: zOptText(200) }),
  }),
  async (req, res) => {
    const { ref } = req.v.params;
    const { action, reason } = req.v.body;
    const result = await reviewBankTransfer({ ref, adminId: req.user.id, approve: action === 'approve', reason });
    await audit(req, `admin.bank_transfer_${action}d`, { targetType: 'payment', meta: { ref, reason } });
    res.json({ ok: true, activated: !!result.activated });
  }
);

// ——— إعدادات الموقع (CMS): المظهر، الهوية، المحتوى، الرئيسية، التواصل، الإعلان، المزايا، SEO ———
// روابط الشركات والفنيين (ما تظهر للزوار): الإدارة تنسخها أو ترسل رمز QR
r.get('/site/business-links', async (_req, res) => {
  const links = await Promise.all(
    ['company-register', 'company-login', 'tech-register', 'tech-login'].map(async (key) => {
      const url = `${config.appUrl}/${key}`;
      return { key, url, qr: await QRCode.toDataURL(url, { margin: 1, width: 320 }) };
    })
  );
  res.json({ links });
});

r.get('/site', async (_req, res) => {
  res.json({ ...(await allSiteSettings()), presets: THEME_PRESETS, fonts: FONTS, latinFonts: LATIN_FONTS, homeSections: HOME_SECTIONS });
});

// أقسام حساسة: رقم واتساب/إيميل التواصل (ممكن يستخدمه محتال لو سرق الجلسة)، وتشغيل/إيقاف المزايا (مثل الدفع)
// ووضع الصيانة (يقفل الموقع على الكل)
const SENSITIVE_SITE = new Set(['contact', 'features', 'seo', 'maintenance']);
const stepUpForSensitive = (req, res, next) => (SENSITIVE_SITE.has(req.params.section) ? requireRecentMfa(req, res, next) : next());
r.put('/site/:section', stepUpForSensitive, validate({ params: z.object({ section: z.enum(Object.keys(SITE_SCHEMAS)) }) }), async (req, res) => {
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
    if (q) {
      // الجوال محفوظ بصيغة +9665…: نطابق الأرقام بس، بدون الصفر الأول أو 966 (عشان 055… و+966 55… يلقون نفس الشخص)
      const digits = q.replace(/\D/g, '').replace(/^00/, '').replace(/^966/, '').replace(/^0/, '');
      const byPhone = digits.length >= 5 ? sql`OR regexp_replace(COALESCE(phone, ''), '\\D', '', 'g') LIKE ${`%${digits}%`}` : sql``;
      conds.push(sql`(name ILIKE ${like(q)} OR email ILIKE ${like(q)} OR phone LIKE ${like(q)} ${byPhone})`);
    }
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

// تغيير جوال أو إيميل مستخدم (عن طريق الدعم — المستخدم ما يقدر يغيرها بنفسه عشان أمان حسابه)
r.patch(
  '/users/:id/contact',
  requireRecentMfa,
  validate({ params: z.object({ id: zId }), body: z.object({ email: zEmail.optional(), phone: optional(zMobile), note: zOptText(300) }) }),
  async (req, res) => {
    const { email, phone, note } = req.v.body;
    const u = await one(sql`SELECT id, email, phone, role, status FROM users WHERE id = ${req.v.params.id}`);
    if (!u || u.status === 'deleted') throw notFound();
    if (u.role === 'admin') throw forbidden('cannot_modify_admin');
    const changes = {};
    if (email && email.toLowerCase() !== u.email.toLowerCase()) {
      if (await one(sql`SELECT 1 FROM users WHERE lower(email) = ${email.toLowerCase()} AND id <> ${u.id}`)) {
        throw new HttpError(409, 'email_taken', { fields: { email: 'email_taken' } });
      }
      changes.email = email;
    }
    if ('phone' in req.body && (phone ?? null) !== (u.phone ?? null)) changes.phone = phone ?? null;
    if (!Object.keys(changes).length) return res.json({ ok: true, changed: [] });
    await sql.begin(async (tx) => {
      await tx`
        UPDATE users SET email = ${changes.email ?? u.email}, phone = ${'phone' in changes ? changes.phone : u.phone},
          -- إيميل جديد لازم يتأكد من صاحبه (يوصله رمز أول ما يدخل)
          email_verified_at = CASE WHEN ${!!changes.email} THEN NULL ELSE email_verified_at END, updated_at = now()
        WHERE id = ${u.id}`;
      await notify(u.id, 'contact_changed_by_support', { fields: Object.keys(changes) }, '/account/profile', {}, tx);
      await audit(req, 'admin.user_contact_changed', { targetType: 'user', targetId: u.id, meta: { fields: Object.keys(changes), note: note || null } }, tx);
    });
    res.json({ ok: true, changed: Object.keys(changes) });
  }
);

r.post(
  '/users/:id/status',
  requireRecentMfa,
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
        // إيقاف صاحب الشركة يوقف شركته معه: وإلا تبقى ظاهرة وتستقبل طلبات وفلوس وتنصرف لها مستحقات
        await tx`UPDATE companies SET status = 'suspended', status_reason = 'owner_suspended', updated_at = now() WHERE owner_id = ${u.id} AND status = 'verified'`;
      } else if (action === 'activate') {
        await tx`UPDATE users SET status = 'active', status_reason = NULL, updated_at = now() WHERE id = ${u.id}`;
        // ترجع الشركة بس لو انوقفت بسبب إيقاف صاحبها (مو إيقاف مستقل من الإدارة)
        await tx`UPDATE companies SET status = 'verified', status_reason = NULL, updated_at = now() WHERE owner_id = ${u.id} AND status = 'suspended' AND status_reason = 'owner_suspended'`;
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
  requireRecentMfa,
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
r.delete('/users/:id', requireRecentMfa, validate({ params: z.object({ id: zId }) }), async (req, res) => {
  const u = await one(sql`SELECT * FROM users WHERE id = ${req.v.params.id} AND status <> 'deleted'`);
  if (!u) throw notFound();
  if (u.id === req.user.id || u.role === 'admin') throw forbidden('cannot_modify_self');
  if (await one(sql`SELECT 1 FROM companies WHERE owner_id = ${u.id}`)) throw conflict('user_owns_company');
  // نفس حذف الحساب اللي يسويه المستخدم بنفسه (روابط المشاركة، الملفات، العناوين، الرموز، عروض الحي…) —
  // كان الحذف من الإدارة نسخة ناقصة تترك رابط السجل العام شغّال والطلبات المفتوحة تنتقل لشركات ثانية
  const blocker = await deletionBlocker(u);
  if (blocker) throw conflict(blocker);
  await deleteAccount(u, {
    reason: 'admin_deleted',
    audit: (tx, meta) => audit(req, 'admin.user_deleted', { targetType: 'user', targetId: u.id, meta }, tx),
  });
  res.json({ ok: true });
});

// ——— التقييمات (إشراف) ———
r.get(
  '/reviews',
  validate({ query: z.object({ status: z.enum(['published', 'hidden', 'flagged', 'all']).default('all'), page: zPage }) }),
  async (req, res) => {
    const { status, page } = req.v.query;
    // flagged = أوقفها الإشراف التلقائي (كلام مسيء أو تقييم مشبوه) وتنتظر قرارك
    const w = () => (status === 'all' ? sql`TRUE` : status === 'flagged' ? sql`rv.auto_flag IS NOT NULL AND rv.status = 'hidden' AND rv.moderated_by IS NULL` : sql`rv.status = ${status}`);
    const [{ n: total }] = await sql`SELECT COUNT(*)::int AS n FROM reviews rv WHERE ${w()}`;
    const rows = await sql`
      SELECT rv.*, c.name AS company_name, c.slug AS company_slug, u.name AS customer_name, sr.ref,
             (SELECT COUNT(*) FROM reports rp WHERE rp.review_id = rv.id AND rp.status IN ('open', 'in_review'))::int AS open_reports
      FROM reviews rv JOIN companies c ON c.id = rv.company_id JOIN users u ON u.id = rv.customer_id
      JOIN service_requests sr ON sr.id = rv.request_id
      WHERE ${w()} ORDER BY rv.created_at DESC LIMIT ${SIZE} OFFSET ${offset(page)}`;
    const photos = await reviewPhotos(rows.map((x) => x.id));
    res.json({
      total,
      page,
      pageSize: SIZE,
      reviews: rows.map((x) => ({
        id: x.id,
        ref: x.ref,
        photos: photos.get(x.id) || [],
        companyName: x.company_name,
        companySlug: x.company_slug,
        customerName: x.customer_name,
        rating: x.rating,
        comment: x.comment,
        reply: x.reply,
        status: x.status,
        moderationNote: x.moderation_note,
        autoFlag: x.auto_flag,
        autoSignals: x.auto_signals,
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

// إجراء جماعي على التقييمات (نشر أو إخفاء كذا تقييم مرة وحدة)
r.post(
  '/reviews/bulk',
  validate({ body: z.object({ ids: z.array(zId).min(1).max(200), status: z.enum(['published', 'hidden']) }) }),
  async (req, res) => {
    const { ids, status } = req.v.body;
    const done = await sql.begin(async (tx) => {
      const rows = await tx`
        UPDATE reviews SET status = ${status}, moderated_by = ${req.user.id}, moderated_at = now(), updated_at = now()
        WHERE id IN ${tx([...new Set(ids)])} RETURNING company_id`;
      for (const companyId of new Set(rows.map((r) => r.company_id))) await refreshCompanyRating(companyId, tx);
      await audit(req, 'admin.reviews_bulk', { meta: { status, count: rows.length } }, tx);
      return rows.length;
    });
    res.json({ updated: done });
  }
);

r.delete('/reviews/:id', validate({ params: z.object({ id: zId }) }), async (req, res) => {
  const keys = await reviewPhotoKeys(sql`rv.id = ${req.v.params.id}`);
  await sql.begin(async (tx) => {
    const [review] = await tx`DELETE FROM reviews WHERE id = ${req.v.params.id} RETURNING company_id`;
    if (!review) throw notFound();
    await refreshCompanyRating(review.company_id, tx);
    await audit(req, 'admin.review_deleted', { targetType: 'review', targetId: req.v.params.id }, tx);
  });
  for (const key of keys) await storage.delete(key);
  res.json({ ok: true });
});

// ——— نصائح فزعة (المقالات) ———
const ARTICLE_SLUG = /^[a-z0-9](?:[a-z0-9-]{0,78}[a-z0-9])?$/;
const articleSchema = z.object({
  slug: z.union([z.literal(''), z.string().trim().toLowerCase().regex(ARTICLE_SLUG, { message: 'invalid_slug' })]).optional(),
  titleAr: zText(3, 160),
  titleEn: zOptText(160),
  excerptAr: zOptText(300),
  excerptEn: zOptText(300),
  bodyAr: zText(20, 20000),
  bodyEn: zOptText(20000),
  serviceId: optional(zId),
  status: z.enum(['draft', 'published']),
});

/** رابط المقال من العنوان الإنجليزي، أو رابط عشوائي قصير */
function articleSlug(b) {
  const fromTitle = String(b.titleEn || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70).replace(/-+$/, '');
  return fromTitle.length >= 3 ? fromTitle : `tip-${randomSlug(6)}`;
}

async function saveArticle(req, existing) {
  const b = req.v.body;
  let slug = b.slug || existing?.slug || articleSlug(b);
  const taken = async (s) => !!(await one(sql`SELECT 1 FROM articles WHERE slug = ${s} AND id <> ${existing?.id ?? 0}`));
  if (b.slug && (await taken(slug))) throw new HttpError(422, 'validation_failed', { fields: { slug: 'slug_taken' } });
  if (!b.slug && !existing) while (await taken(slug)) slug = `${slug.slice(0, 70)}-${randomSlug(4)}`;
  if (b.serviceId && !(await one(sql`SELECT 1 FROM services WHERE id = ${b.serviceId}`))) throw badRequest('invalid_service');
  const values = {
    slug,
    title_ar: b.titleAr,
    title_en: b.titleEn ?? '',
    excerpt_ar: b.excerptAr ?? '',
    excerpt_en: b.excerptEn ?? '',
    body_ar: b.bodyAr,
    body_en: b.bodyEn ?? '',
    service_id: b.serviceId,
    status: b.status,
  };
  return sql.begin(async (tx) => {
    const [row] = existing
      ? await tx`
          UPDATE articles SET ${tx(values)}, updated_at = now(),
            published_at = CASE WHEN ${b.status} = 'published' THEN COALESCE(published_at, now()) ELSE published_at END
          WHERE id = ${existing.id} RETURNING id`
      : await tx`
          INSERT INTO articles ${tx({ ...values, published_at: b.status === 'published' ? new Date() : null })} RETURNING id`;
    await audit(req, existing ? 'admin.article_updated' : 'admin.article_created', { targetType: 'article', targetId: row.id, meta: { slug, status: b.status } }, tx);
    return row.id;
  });
}

r.get('/articles', validate({ query: z.object({ page: zPage }) }), async (req, res) => {
  res.json(await listArticles({ page: req.v.query.page, size: SIZE, publishedOnly: false }));
});

r.get('/articles/:id', validate({ params: z.object({ id: zId }) }), async (req, res) => {
  const a = await findArticle({ id: req.v.params.id }, { publishedOnly: false });
  if (!a) throw notFound();
  res.json({ article: articleFull(a) });
});

r.post('/articles', limits.write, validate({ body: articleSchema }), async (req, res) => {
  const id = await saveArticle(req, null);
  res.status(201).json({ article: articleFull(await findArticle({ id }, { publishedOnly: false })) });
});

r.patch('/articles/:id', limits.write, validate({ params: z.object({ id: zId }), body: articleSchema }), async (req, res) => {
  const existing = await one(sql`SELECT id, slug FROM articles WHERE id = ${req.v.params.id}`);
  if (!existing) throw notFound();
  await saveArticle(req, existing);
  res.json({ article: articleFull(await findArticle({ id: existing.id }, { publishedOnly: false })) });
});

// صورة الغلاف (اختيارية)
r.post('/articles/:id/cover', limits.upload, validate({ params: z.object({ id: zId }) }), imageUpload({ field: 'cover', maxFiles: 1, maxSizeMb: 6 }), async (req, res) => {
  if (!req.file) throw badRequest('file_required');
  const existing = await one(sql`SELECT id, cover FROM articles WHERE id = ${req.v.params.id}`);
  if (!existing) throw notFound();
  const img = await saveImage(req.file.buffer, 'articles', { maxSize: 1600 });
  try {
    await sql`UPDATE articles SET cover = ${img.key}, updated_at = now() WHERE id = ${existing.id}`;
  } catch (err) {
    await storage.delete(img.key);
    throw err;
  }
  if (existing.cover) await storage.delete(existing.cover);
  await audit(req, 'admin.article_cover', { targetType: 'article', targetId: existing.id });
  res.json({ cover: publicUrl(img.key) });
});

r.delete('/articles/:id/cover', validate({ params: z.object({ id: zId }) }), async (req, res) => {
  const [old] = await sql`
    UPDATE articles a SET cover = NULL, updated_at = now() FROM (SELECT id, cover FROM articles WHERE id = ${req.v.params.id}) o
    WHERE a.id = o.id RETURNING o.cover`;
  if (!old) throw notFound();
  if (old.cover) await storage.delete(old.cover);
  res.status(204).end();
});

r.delete('/articles/:id', validate({ params: z.object({ id: zId }) }), async (req, res) => {
  const [a] = await sql`DELETE FROM articles WHERE id = ${req.v.params.id} RETURNING id, slug, cover`;
  if (!a) throw notFound();
  if (a.cover) await storage.delete(a.cover);
  await audit(req, 'admin.article_deleted', { targetType: 'article', targetId: a.id, meta: { slug: a.slug } });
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
      SELECT sr.ref, sr.status, sr.created_at, sr.city_id, c.name AS company_name, u.name AS customer_name, s.name_ar AS service_ar, s.name_en AS service_en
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
        serviceEn: x.service_en,
      })),
    });
  }
);

// ——— رسائل تواصل معنا ———
r.get(
  '/messages',
  validate({ query: z.object({ status: z.enum(['new', 'read', 'answered', 'archived', 'all']).default('new'), page: zPage }) }),
  async (req, res) => {
    const { status, page } = req.v.query;
    const w = () => (status === 'all' ? sql`TRUE` : sql`status = ${status}`);
    const [{ n: total }] = await sql`SELECT COUNT(*)::int AS n FROM contact_messages WHERE ${w()}`;
    const rows = await sql`SELECT m.*, (SELECT COUNT(*)::int FROM support_replies r WHERE r.message_id = m.id) AS replies FROM contact_messages m WHERE ${w()} ORDER BY m.updated_at DESC LIMIT ${SIZE} OFFSET ${offset(page)}`;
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
        category: m.category,
        requestRef: m.request_ref,
        hasAccount: !!m.user_id,
        replies: m.replies,
        createdAt: m.created_at,
      })),
    });
  }
);

r.get('/messages/:id/thread', validate({ params: z.object({ id: zId }) }), async (req, res) => {
  res.json({ replies: await thread(req.v.params.id) });
});
r.post('/messages/:id/reply', validate({ params: z.object({ id: zId }), body: z.object({ body: zText(1, 3000) }) }), async (req, res) => {
  await adminReply(req.user.id, req.v.params.id, req.v.body.body);
  await audit(req, 'admin.support_replied', { targetType: 'message', targetId: req.v.params.id });
  res.status(201).json({ ok: true });
});

r.post('/messages/:id', validate({ params: z.object({ id: zId }), body: z.object({ status: z.enum(['new', 'read', 'answered', 'archived']) }) }), async (req, res) => {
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
  requireRecentMfa,
  validate({
    body: z.object({
      audience: z.enum(['all', 'customers', 'companies']),
      titleAr: zText(2, 120),
      titleEn: zText(2, 120),
      bodyAr: zText(0, 600),
      bodyEn: zText(0, 600),
      link: z.string().trim().max(200).regex(/^\/(?!\/)[\w\-./?=&%#]*$/).optional().or(z.literal('')),
      email: z.boolean().default(false),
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
    await audit(req, 'admin.notification_broadcast', { meta: { audience: b.audience, recipients: inserted.count, titleAr: b.titleAr, email: b.email } });
    // الإيميل في الخلفية (ما ينتظر المدير): كل واحد بلغته
    if (b.email) {
      const people = await sql`SELECT name, email, locale FROM users WHERE status = 'active' AND email_verified_at IS NOT NULL ${roleFilter} LIMIT 5000`;
      (async () => {
        for (const u of people) {
          const en = u.locale === 'en';
          const text = [en ? b.titleEn : b.titleAr, en ? b.bodyEn : b.bodyAr].filter(Boolean).join(' — ');
          await sendMail({ to: u.email, ...emailsFor(u.locale).notification(u.name, text, b.link ? `${config.appUrl}${b.link}` : null) }).catch(() => {});
        }
      })();
    }
    res.json({ ok: true, recipients: inserted.count, emailed: b.email });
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
      SELECT s.*, COALESCE(cs.n, 0) AS companies, COALESCE(sr.n, 0) AS requests
      FROM services s
      -- عدّ واحد لكل جدول (كان استعلام لكل خدمة: 94 مسح لجدول الطلبات)
      LEFT JOIN (SELECT service_id, COUNT(DISTINCT company_id)::int AS n FROM company_services GROUP BY 1) cs ON cs.service_id = s.id
      LEFT JOIN (SELECT service_id, COUNT(*)::int AS n FROM service_requests GROUP BY 1) sr ON sr.service_id = s.id
      ORDER BY s.sort_order, s.id`,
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
          isUrgent: s.is_urgent,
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
  // خدمة طوارئ: تظهر في صفحة "فزعة الآن"
  isUrgent: z.boolean().default(false),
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
    INSERT INTO services (category_id, slug, name_ar, name_en, icon, keywords, search_text, sort_order, is_active, is_urgent)
    VALUES (${b.categoryId}, ${b.slug}, ${b.nameAr}, ${b.nameEn}, ${b.icon}, ${b.keywords}, ${st}, ${b.sortOrder}, ${b.isActive}, ${b.isUrgent}) RETURNING id`;
  await changed(req, res, 'admin.service_created', { targetType: 'service', targetId: row.id }, { id: row.id });
});

r.patch('/services/:id', validate({ params: z.object({ id: zId }), body: serviceSchema }), async (req, res) => {
  const b = req.v.body;
  if (!(await one(sql`SELECT 1 FROM categories WHERE id = ${b.categoryId}`))) throw badRequest('invalid_category');
  if (await one(sql`SELECT 1 FROM services WHERE slug = ${b.slug} AND id <> ${req.v.params.id}`)) throw slugTaken();
  const st = serviceSearchText({ name_ar: b.nameAr, name_en: b.nameEn, keywords: b.keywords });
  const updated = await sql`
    UPDATE services SET category_id = ${b.categoryId}, slug = ${b.slug}, name_ar = ${b.nameAr}, name_en = ${b.nameEn}, icon = ${b.icon},
      keywords = ${b.keywords}, search_text = ${st}, sort_order = ${b.sortOrder}, is_active = ${b.isActive}, is_urgent = ${b.isUrgent},
      updated_at = now()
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


// السرعة: أبطأ الطلبات على الخادم + سرعة الصفحات عند الزوار (آخر 7 أيام)
r.get('/performance', async (_req, res) => {
  res.json(await performanceReport());
});

// "مساعد فزعة": هل Claude مفعّل، وأكثر الأسئلة اللي ما فهمها (تساعد تضيف كلمات للخدمات)
r.get('/assistant', async (_req, res) => {
  const { configured, provider, model } = aiStatus();
  const feedback = await sql`SELECT topic, helpful, unhelpful FROM assistant_feedback ORDER BY unhelpful DESC, helpful DESC LIMIT 20`;
  res.json({ ai: configured, provider, model, usage: configured ? await aiUsageToday() : null, misses: (await topMisses(20)).map((m) => ({ phrase: m.phrase, hits: m.hits, lastAt: m.last_at })), feedback });
});

export default r;
