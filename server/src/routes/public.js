import { aiStatus } from '../integrations/claude.js';
import { emailStatus } from '../integrations/email.js';
import { sendPrivateVideo } from '../services/media.js';
import { Router } from 'express';
import { homeProof } from '../services/homeProof.js';
import { sql, one } from '../db/index.js';
import { HttpError, notFound } from '../lib/errors.js';
import { validate, parseOrThrow, z, zText, zEmail, zPhone, optional, zPage, zBool, zOptText } from '../lib/validation.js';
import { hmac } from '../lib/crypto.js';
import { ipKeyGenerator } from 'express-rate-limit';
import { riyadhNow, isOpenAt } from '../lib/time.js';
import { getCatalog, getPublicCatalog, findService, findCity, findArea } from '../services/catalog.js';
import { config } from '../config.js';
import { priceGuide, cityOverview, bestList, areasWithPrices } from '../services/discovery.js';
import { serviceFaq } from '../services/serviceFaq.js';
import { searchCompanies, SORTS } from '../services/search.js';
import { maskName, reviewPhotos, fastReply, vacationUntil, isPro } from '../services/companies.js';
import { listArticles, findArticle, articleFull, relatedArticles } from '../services/articles.js';
import { effectivePlan, listPlans, planView, bankSettings, bankReady } from '../services/billing.js';
import { allSiteSettings, features } from '../services/settings.js';
import { notifyAdmins } from '../services/notifications.js';
import { emailConfigured } from '../integrations/email.js';
import { moyasarStatus } from '../integrations/moyasar.js';
import { googleStatus } from '../integrations/google.js';
import { turnstileStatus, requireHuman } from '../integrations/turnstile.js';
import { publicUrl, thumbUrl } from '../integrations/storage.js';
import { limits } from '../middleware/security.js';
import { audit } from '../lib/audit.js';
import { vapidKeys } from '../services/push.js';
import { recordError } from '../services/errorLog.js';
import { instantSlots, earliestSlots } from '../services/instant.js';
import { assistantReply, assistantPhotoReply, assistantVoiceReply, assistantAbilities, helpTopics, searchHelp, recordFeedback } from '../services/assistant.js';
import { imageUpload, voiceUpload } from '../middleware/upload.js';
import { recordVitals, VITALS } from '../services/performance.js';
import { countStep } from '../services/funnel.js';
import { serviceCommission } from '../services/requestPayments.js';
import { bestOffers, companyOffers, featuredOffers, offerView } from '../services/offers.js';
import { publicHistory } from '../services/history.js';
import { activeSpecialHours } from '../services/companies.js';
import { feedIcs } from '../services/calendar.js';
import { summaryView } from '../services/reviewSummary.js';
import { campaignPayload, livePage } from '../services/campaignPages.js';

const r = Router();

r.get('/catalog', async (_req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=60');
  res.json(await getPublicCatalog());
});

// أحياء مدينة واحدة (بالرقم أو الرابط)
r.get('/cities/:slug/areas', validate({ params: z.object({ slug: z.string().max(60) }) }), async (req, res) => {
  const city = await findCity(req.v.params.slug);
  if (!city) throw notFound();
  res.setHeader('Cache-Control', 'public, max-age=60');
  res.json({ areas: city.areas });
});

// إعدادات الموقع العامة (الألوان، النصوص، الأقسام، المزايا) — بدون أي أسرار
/** إعدادات الموقع العامة — نفسها للمسار وللصفحة (تنكتب داخلها أول فتح) */
export async function publicSettings() {
  const site = await allSiteSettings();
  const gateway = moyasarStatus();
  return {
    ...site,
    registration: {
      customers: site.features.customerRegistration,
      companies: site.features.companyRegistration,
      emailReady: emailConfigured(),
    },
    // طرق دفع الاشتراكات المتاحة الآن (بدون أي تفاصيل حساب — تظهر لصاحب الشركة فقط في صفحة الاشتراك)
    payments: { enabled: gateway.configured && site.features.subscriptions, testMode: !!gateway.testMode, bank: bankReady(await bankSettings()) && site.features.subscriptions },
    // turnstileSiteKey: المفتاح العام فقط (يظهر في المتصفح عادي)؛ فاضي = الحماية مطفية
    auth: { google: googleStatus().configured, emailSignup: config.google.trialEmailSignup, turnstileSiteKey: turnstileStatus().siteKey },
  };
}
r.get('/settings', async (_req, res) => {
  res.setHeader('Cache-Control', 'no-cache');
  res.json(await publicSettings());
});

// المفتاح العام لإشعارات الجوال (يحتاجه المتصفح عشان يشترك)
r.get('/push/key', (_req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.json({ publicKey: vapidKeys().publicKey });
});

r.get('/plans', async (_req, res) => {
  // عمولة فزعة على الخدمات المدفوعة عن طريق فزعة (تظهر في صفحة الأعمال بشفافية)
  res.json({ plans: (await listPlans()).map(planView), serviceCommission: await serviceCommission() });
});

// ——— البحث ———
const searchQuery = z.object({
  q: z.string().trim().max(120).optional(),
  service: z.string().max(60).optional(),
  category: z.string().max(60).optional(),
  type: z.coerce.number().int().positive().optional(),
  city: z.string().max(60).optional(),
  area: z.string().max(60).optional(),
  priceMin: z.coerce.number().min(0).max(1_000_000).optional(),
  priceMax: z.coerce.number().min(0).max(1_000_000).optional(),
  rating: z.coerce.number().min(1).max(5).optional(),
  verified: zBool.optional(),
  kind: optional(z.enum(['business', 'individual'])),
  instant: zBool.optional(),
  warranty: zBool.optional(),
  femaleTeam: zBool.optional(),
  contactVerified: zBool.optional(),
  accepting: zBool.optional(),
  openNow: zBool.optional(),
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
  distance: z.coerce.number().min(1).max(500).optional(),
  sort: z.enum(SORTS).default('best'),
  page: zPage,
});

// رابط متابعة الطلب (يشاركه العميل): الحالة والموعد واسم الفني الأول بس — بدون أي بيانات شخصية
r.get('/track/:token', limits.search, validate({ params: z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{20,40}$/) }) }), async (req, res) => {
  const row = await one(sql`
    SELECT sr.id, sr.ref, sr.status, sr.appointment_date, sr.appointment_time, sr.created_at, sr.on_the_way_at, sr.eta_minutes,
           c.name AS company_name, c.slug AS company_slug, c.logo AS company_logo,
           s.name_ar AS service_ar, s.name_en AS service_en, split_part(tech.name, ' ', 1) AS tech_first
    FROM service_requests sr
    JOIN companies c ON c.id = sr.company_id
    JOIN services s ON s.id = sr.service_id
    LEFT JOIN users tech ON tech.id = sr.assigned_to
    WHERE sr.share_token = ${req.v.params.token}`);
  if (!row) throw notFound();
  const events = await sql`SELECT status, created_at FROM request_events WHERE request_id = ${row.id} ORDER BY id`;
  res.setHeader('X-Robots-Tag', 'noindex');
  res.json({
    track: {
      ref: row.ref,
      status: row.status,
      service: { nameAr: row.service_ar, nameEn: row.service_en },
      company: { name: row.company_name, slug: row.company_slug, logo: publicUrl(row.company_logo) },
      appointment: row.appointment_date ? { date: row.appointment_date, time: row.appointment_time || 'any' } : null,
      technician: row.tech_first || null,
      onTheWay: row.on_the_way_at && ['accepted', 'in_progress'].includes(row.status) && Date.now() - row.on_the_way_at.getTime() < 12 * 3600_000 ? { at: row.on_the_way_at, eta: row.eta_minutes } : null,
      events: events.map((e) => ({ status: e.status, createdAt: e.created_at })),
    },
  });
});

// "فين الناس بتقف": خطوة من المتصفح (مرة بالجلسة) — رقم بس
// تجربة نسختين (A/B): التجارب المسموحة بس (عشان ما ينملي الجدول بأسماء عشوائية)
export const EXPERIMENTS = ['post_job_cta'];
r.post('/ab', limits.events, validate({ body: z.object({ experiment: z.enum(EXPERIMENTS), variant: z.enum(['a', 'b']), event: z.enum(['view', 'convert']) }) }), async (req, res) => {
  const { experiment, variant, event } = req.v.body;
  const views = event === 'view' ? 1 : 0;
  await sql`
    INSERT INTO ab_daily (experiment, variant, views, converts) VALUES (${experiment}, ${variant}, ${views}, ${1 - views})
    ON CONFLICT (experiment, variant, day) DO UPDATE SET views = ab_daily.views + ${views}, converts = ab_daily.converts + ${1 - views}`;
  res.status(204).end();
});

r.post('/funnel', limits.events, validate({ body: z.object({ step: z.enum(['visit', 'search', 'company_view', 'request_form']) }) }), async (req, res) => {
  await countStep(req.v.body.step);
  res.status(204).end();
});

// سرعة الموقع عند الزوار الحقيقيين (lib/vitals.js في الواجهة) — بدون أي بيانات شخصية
const vitalsBody = z.object({
  metrics: z.array(z.object({ name: z.enum(VITALS), value: z.number().min(0).max(120000) })).min(1).max(10),
  page: z.string().trim().regex(/^[a-z0-9/:_-]{1,60}$/),
  mobile: z.boolean(),
  net: optional(z.enum(['slow-2g', '2g', '3g', '4g'])),
});
r.post('/vitals', limits.vitals, validate({ body: vitalsBody }), async (req, res) => {
  await recordVitals(req.v.body);
  res.status(204).end();
});

// "مساعد فزعة" — services/assistant.js (يشتغل للزوار بدون حساب)
const assistantBody = z.object({
  message: z.string().trim().max(500),
  context: z.object({ service: z.string().max(60).nullish(), city: z.string().max(60).nullish(), problem: z.string().max(500).nullish(), book: z.boolean().nullish(), quotes: z.boolean().nullish(), lang: z.enum(['ar', 'en', 'ur']).nullish(), page: z.string().max(120).nullish() }).optional(),
  history: z.array(z.object({ role: z.enum(['user', 'assistant']), text: z.string().max(1000) })).max(20).optional(),
});
// الصورة والبصمة تجي كـ FormData: السياق وآخر المحادثة نص JSON
const formJson = (schema) =>
  z.preprocess((v) => {
    if (typeof v !== 'string') return v;
    try {
      return JSON.parse(v);
    } catch {
      return null;
    }
  }, schema);
const assistantForm = z.object({
  message: z.string().trim().max(300).optional(),
  lang: z.enum(['ar', 'en', 'ur']).default('ar'),
  city: z.string().max(60).optional(),
  context: formJson(assistantBody.shape.context),
  history: formJson(assistantBody.shape.history),
});
// وش يقدر المساعد يسوي (يطلّع زر الكاميرا/البصمة بس لما تشتغل)
r.get('/assistant/abilities', (_req, res) => {
  res.setHeader('Cache-Control', 'private, max-age=60');
  res.json(assistantAbilities());
});
// صورة: المساعد يفهمها (حد مستقل لأن تحليل الصور أغلى)
r.post('/assistant/photo', limits.assistant, limits.assistantPhoto, imageUpload({ field: 'photo', maxFiles: 1, maxSizeMb: 8 }), async (req, res) => {
  if (!req.file) throw new HttpError(422, 'validation_failed', { fields: { photo: 'required' } });
  const b = parseOrThrow(assistantForm, req.body || {});
  res.json({ reply: await assistantPhotoReply({ buffer: req.file.buffer, message: b.message, lang: b.lang, city: b.city, history: b.history || [], user: req.user || null }) });
});
// بصمة: تنفرّغ لنص والمساعد يرد عليها كأنها رسالة مكتوبة
r.post('/assistant/voice', limits.assistant, limits.assistantVoice, voiceUpload({ maxSizeMb: 4 }), async (req, res) => {
  if (!req.file) throw new HttpError(422, 'validation_failed', { fields: { voice: 'required' } });
  const b = parseOrThrow(assistantForm, req.body || {});
  res.json(await assistantVoiceReply({ buffer: req.file.buffer, lang: b.lang, context: b.context || {}, history: b.history || [], user: req.user || null }));
});

// مركز المساعدة: كل المواضيع بالأقسام، والبحث فيها
r.get('/assistant/topics', validate({ query: z.object({ lang: z.enum(['ar', 'en', 'ur']).default('ar') }) }), async (req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.json({ categories: await helpTopics(req.v.query.lang === 'en' ? 'en' : 'ar') });
});
r.get('/assistant/search', limits.search, validate({ query: z.object({ q: z.string().trim().min(2).max(200), lang: z.enum(['ar', 'en', 'ur']).default('ar') }) }), async (req, res) => {
  res.json({ results: await searchHelp(req.v.query.q, req.v.query.lang === 'en' ? 'en' : 'ar', req.user?.role || null) });
});
// "أفادك؟" تحت جواب المساعد
r.post('/assistant/feedback', limits.assistant, validate({ body: z.object({ topic: z.string().regex(/^[a-z_]{2,40}$/), helpful: z.boolean() }) }), async (req, res) => {
  await recordFeedback(req.v.body.topic, req.v.body.helpful);
  res.json({ ok: true });
});

r.post('/assistant', limits.assistant, validate({ body: assistantBody }), async (req, res) => {
  const { message, context, history } = req.v.body;
  const input = { message, context: context || {}, history: history || [], user: req.user || null };
  if (!req.get('accept')?.includes('text/event-stream')) return res.json({ reply: await assistantReply(input) });
  // الرد يطلع حرف حرف (Server-Sent Events): delta = النص لين الحين، done = الرد الكامل مع الشركات
  res.status(200).set({ 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no' });
  res.flushHeaders();
  const event = (name, data) => {
    res.write(`event: ${name}\ndata: ${JSON.stringify(data)}\n\n`);
    res.flush?.();
  };
  try {
    event('done', { reply: await assistantReply({ ...input, onText: (text) => event('delta', { text }) }) });
  } catch (err) {
    recordError({ source: 'server', message: `assistant stream: ${err.message}`, stack: err.stack, path: req.originalUrl, method: req.method }).catch(() => {});
    event('error', { code: 'server_error' });
  }
  res.end();
});

r.get('/search', limits.search, validate({ query: searchQuery }), async (req, res) => {
  const out = await searchCompanies(req.v.query, { userId: req.user?.id ?? null });
  // علامة "عرض" على البطاقات (نسخة جديدة — نتيجة البحث ممكن تكون من الكاش)
  const offers = await bestOffers(out.results.map((x) => x.id));
  // "أقرب موعد" للشركات اللي تقبل حجز فوري
  const earliest = await earliestSlots(out.results.filter((x) => x.instant).map((x) => x.id));
  res.json({ ...out, results: out.results.map((x) => ({ ...x, offer: offers.get(x.id) || null, earliest: earliest.get(x.id) || null })) });
});

// تقويم الشركة أو الفني (الرابط السري) — تطبيقات التقويم تسحبه كل شوي
r.get('/calendar/:file', limits.search, async (req, res) => {
  const token = String(req.params.file).replace(/\.ics$/, '');
  const ics = await feedIcs(token);
  if (!ics) return res.status(404).type('text/plain').send('not found');
  res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
  res.setHeader('Cache-Control', 'private, max-age=900');
  res.send(ics);
});

// صفحة حملة موسمية (/c/اسم-الحملة)
r.get('/campaigns/:slug', limits.search, async (req, res) => {
  const p = await livePage(String(req.params.slug).toLowerCase());
  if (!p) throw notFound();
  res.setHeader('Cache-Control', 'public, max-age=120');
  res.json(await campaignPayload(p));
});

// "سجل الصيانة": الرابط العام (بدون بيانات العميل)
r.get('/history/:token', limits.search, async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  res.json(await publicHistory(String(req.params.token)));
});

// عروض الأسبوع (الصفحة الرئيسية)
r.get('/offers', limits.search, validate({ query: z.object({ city: z.string().max(60).optional() }) }), async (req, res) => {
  const city = req.v.query.city ? await findCity(req.v.query.city) : null;
  const rows = await featuredOffers({ cityId: city?.id ?? null });
  res.setHeader('Cache-Control', 'public, max-age=120');
  res.json({ offers: rows.map((o) => ({ ...offerView(o), company: { name: o.company_name, slug: o.company_slug, logo: publicUrl(o.company_logo) } })) });
});

// ——— دليل الأسعار وصفحات المدن و"أفضل الشركات" (services/discovery.js) ———
// أسئلة وأجوبة صفحة الخدمة (نفس النص اللي يروح لجوجل) — services/serviceFaq.js
r.get('/service-faq', validate({ query: z.object({ service: z.string().max(60), city: z.string().max(60).optional() }) }), async (req, res) => {
  const service = await findService(req.v.query.service);
  if (!service) throw notFound();
  const city = req.v.query.city ? await findCity(req.v.query.city) : null;
  res.setHeader('Cache-Control', 'public, max-age=600');
  res.json({ items: await serviceFaq(service, city) });
});

r.get('/price-guide', validate({ query: z.object({ service: z.string().max(60), city: z.string().max(60).optional(), area: z.string().max(60).optional() }) }), async (req, res) => {
  const service = await findService(req.v.query.service);
  if (!service) throw notFound();
  const city = req.v.query.city ? await findCity(req.v.query.city) : null;
  const area = city && req.v.query.area ? await findArea(city.id, req.v.query.area) : null;
  // الحي ← المدينة ← السعودية (كل مستوى لو بياناته ما تكفي ننزل للي بعده)
  let guide = area ? await priceGuide(service.id, city.id, area.id) : null;
  let scope = 'area';
  if (!guide) {
    guide = await priceGuide(service.id, city?.id ?? null);
    scope = city ? 'city' : 'national';
  }
  // المدينة ما فيها بيانات كفاية: نعرض متوسط السعودية ونوضح ذلك
  if (!guide && city) {
    guide = await priceGuide(service.id, null);
    scope = 'national';
  }
  res.setHeader('Cache-Control', 'public, max-age=600');
  res.json({ guide: guide ? { ...guide, scope } : null });
});

// الأحياء اللي لها أسعار خاصة (روابط "الأسعار حسب الحي")
r.get('/price-guide/areas', validate({ query: z.object({ service: z.string().max(60), city: z.string().max(60) }) }), async (req, res) => {
  const service = await findService(req.v.query.service);
  const city = await findCity(req.v.query.city);
  if (!service || !city) throw notFound();
  const withData = await areasWithPrices(service.id, city.id);
  res.setHeader('Cache-Control', 'public, max-age=600');
  res.json({ areas: city.areas.filter((a) => withData.has(a.id)).map((a) => ({ slug: a.slug, nameAr: a.nameAr, nameEn: a.nameEn, quotes: withData.get(a.id) })) });
});

r.get('/cities/:slug', validate({ params: z.object({ slug: z.string().max(60) }) }), async (req, res) => {
  const city = await findCity(req.v.params.slug);
  if (!city) throw notFound();
  res.setHeader('Cache-Control', 'public, max-age=120');
  res.json({ city: { id: city.id, slug: city.slug, nameAr: city.nameAr, nameEn: city.nameEn, regionAr: city.regionAr, regionEn: city.regionEn }, ...(await cityOverview(city)) });
});

r.get('/best/:service/:city', validate({ params: z.object({ service: z.string().max(60), city: z.string().max(60) }) }), async (req, res) => {
  const service = await findService(req.v.params.service);
  const city = await findCity(req.v.params.city);
  if (!service || !city) throw notFound();
  const list = await bestList(service.id, city.id);
  if (!list) throw notFound('not_enough_companies');
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.json({
    service: { id: service.id, slug: service.slug, nameAr: service.nameAr, nameEn: service.nameEn, icon: service.icon },
    city: { id: city.id, slug: city.slug, nameAr: city.nameAr, nameEn: city.nameEn },
    ...list,
    guide: await priceGuide(service.id, city.id),
  });
});

// ——— صفحة الشركة العامة ———
async function loadPublicCompany(req, slug) {
  const company = await one(sql`SELECT * FROM companies WHERE slug = ${slug}`);
  if (!company) throw notFound();
  const isOwner = !!req.user && req.user.id === company.owner_id;
  const isAdmin = req.user?.role === 'admin';
  // الشركة لا تظهر للعامة إلا بعد التحقق والموافقة، وبشرط أن تقدم خدمة واحدة على الأقل
  // (المالك والإدارة يرون معاينة)
  if (!isOwner && !isAdmin) {
    if (company.status !== 'verified') throw notFound();
    if (!(await one(sql`SELECT 1 FROM company_services WHERE company_id = ${company.id} LIMIT 1`))) throw notFound();
  }
  return { company, isOwner, isAdmin };
}

const slugParams = z.object({ slug: z.string().max(60) });

// الحجز الفوري: الأيام والفترات الفاضية (الأيام العشرة الجاية)
r.get('/companies/:slug/instant-slots', validate({ params: slugParams }), async (req, res) => {
  const c = await one(sql`SELECT * FROM companies WHERE slug = ${req.v.params.slug} AND status = 'verified'`);
  if (!c) throw notFound();
  res.setHeader('Cache-Control', 'no-store');
  res.json({ days: await instantSlots(c) });
});

r.get('/companies/:slug/video', limits.search, validate({ params: slugParams }), async (req, res) => {
  const c = await one(sql`SELECT intro_video, intro_video_mime FROM companies WHERE slug = ${req.v.params.slug} AND status = 'verified'`);
  // الميزة موقوفة (الفيديو ما ينفحص آليًا): اللي انرفع قبل الإيقاف ما ينعرض كمان
  if (!config.companyIntroVideo || !c?.intro_video) throw notFound();
  await sendPrivateVideo(req, res, c.intro_video, c.intro_video_mime);
});

// حالة الخدمة (صفحة /status): شغال ولا لا بس — بدون أي تفاصيل أو مفاتيح
r.get('/status', async (_req, res) => {
  const db = await sql`SELECT 1`.then(() => true).catch(() => false);
  res.setHeader('Cache-Control', 'no-store');
  res.json({ checkedAt: new Date(), services: { site: true, database: db, payments: moyasarStatus().configured, email: emailStatus().configured, assistant: aiStatus().configured } });
});

r.get('/companies/:slug/busy', validate({ params: slugParams, query: z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }) }), async (req, res) => {
  const { company: c } = await loadPublicCompany(req, req.v.params.slug);
  const rows = await sql`
    SELECT COALESCE(appointment_time, preferred_time) AS slot, COUNT(*)::int AS n FROM service_requests
    WHERE company_id = ${c.id} AND status IN ('new', 'accepted', 'in_progress') AND COALESCE(appointment_date, preferred_date) = ${req.v.query.date}::date
    GROUP BY 1`;
  const busy = { morning: 0, afternoon: 0, evening: 0 };
  for (const r of rows) if (r.slot in busy) busy[r.slot] = r.n;
  const best = Object.entries(busy).sort((a, b) => a[1] - b[1])[0][0];
  res.set('Cache-Control', 'private, max-age=60').json({ busy, best });
});

r.get('/companies/:slug', validate({ params: slugParams }), async (req, res) => {
  const { company: c, isOwner, isAdmin } = await loadPublicCompany(req, req.v.params.slug);

  const [offerings, prices, gallery, hours, areas, breakdownRows, distribution, fav] = await Promise.all([
    sql`
      SELECT cs.*, s.slug AS service_slug, s.name_ar AS service_ar, s.name_en AS service_en, t.name_ar AS type_ar, t.name_en AS type_en
      FROM company_services cs JOIN services s ON s.id = cs.service_id LEFT JOIN service_types t ON t.id = cs.service_type_id
      WHERE cs.company_id = ${c.id} ORDER BY cs.sort_order, cs.id`,
    sql`
      SELECT p.* FROM prices p JOIN company_services cs ON cs.id = p.company_service_id
      WHERE cs.company_id = ${c.id} ORDER BY p.sort_order, p.id`,
    sql`SELECT id, storage_key, caption, kind, width, height, pair_of FROM portfolio_images WHERE company_id = ${c.id} ORDER BY sort_order, id`,
    sql`SELECT * FROM company_hours WHERE company_id = ${c.id} ORDER BY day`,
    sql`SELECT city_id, area_id FROM company_service_areas WHERE company_id = ${c.id}`,
    sql`
      SELECT AVG(quality)::float8 AS quality, AVG(punctuality)::float8 AS punctuality, AVG(conduct)::float8 AS conduct, AVG(value)::float8 AS value
      FROM reviews WHERE company_id = ${c.id} AND status = 'published'`,
    sql`SELECT ROUND(rating)::int AS stars, COUNT(*)::int AS n FROM reviews WHERE company_id = ${c.id} AND status = 'published' GROUP BY 1`,
    req.user ? sql`SELECT 1 FROM favorites WHERE user_id = ${req.user.id} AND company_id = ${c.id}` : Promise.resolve([]),
  ]);

  const round1 = (v) => (v == null ? null : Math.round(v * 10) / 10);
  const year = new Date().getUTCFullYear();
  const breakdown = breakdownRows[0] || {};

  // حدود الباقة تُطبق على ما يُعرض للعامة (إذا انتهى الاشتراك تبقى البيانات محفوظة لكن تُعرض حسب الباقة)
  const plan = await effectivePlan(c);
  const shownGallery = plan.limits.photos == null ? gallery : gallery.slice(0, plan.limits.photos);
  const shownOfferings = plan.limits.services == null ? offerings : offerings.slice(0, plan.limits.services);
  const ownerIdentity = c.kind === 'individual' ? await one(sql`SELECT 1 FROM identity_checks WHERE user_id = ${c.owner_id} AND status = 'verified' AND (expires_on IS NULL OR expires_on >= current_date)`) : null;
  const maintenancePlans = await sql`
    SELECT p.id, p.service_id, p.title, p.visits, p.price, p.notes FROM maintenance_plans p
    WHERE p.company_id = ${c.id} AND p.is_active AND EXISTS (SELECT 1 FROM company_services cs WHERE cs.company_id = p.company_id AND cs.service_id = p.service_id)
    ORDER BY p.price`;
  const showLinks = !!plan.features.websiteLink;
  const contactsOk = isOwner || isAdmin || !!(await features()).publicContacts;

  const pricesBy = new Map();
  for (const p of prices) {
    if (!pricesBy.has(p.company_service_id)) pricesBy.set(p.company_service_id, []);
    pricesBy.get(p.company_service_id).push({
      id: p.id,
      label: p.label,
      priceType: p.price_type,
      min: p.amount_min,
      max: p.amount_max,
      unit: p.unit,
      currency: p.currency,
      includes: p.includes,
      instant: p.instant,
    });
  }

  res.json({
    company: {
      id: c.id,
      slug: c.slug,
      name: c.name,
      legalName: c.cr_verified_at ? c.cr_legal_name : null,
      kind: c.kind,
      // عربون الحجز الفوري (لو الدفع عن طريق فزعة شغّال)
      instantDepositPercent: moyasarStatus().configured ? c.instant_deposit_percent : 0,
      // الفني المستقل وثّق هويته
      identityVerified: !!ownerIdentity,
      freelanceDoc: c.freelance_doc,
      crNumber: c.cr_number,
      crVerified: !!c.cr_verified_at,
      crVerifiedAt: c.cr_verified_at,
      crVerifyMethod: c.cr_verify_method,
      contactVerified: !!c.phone_verified_at,
      verifiedReviews: c.rating_count > 0,
      description: c.description,
      // ترجمة تلقائية (لو موجودة)
      descriptionEn: c.description_en || null,
      descriptionUr: c.description_ur || null,
      logo: publicUrl(c.logo),
      cityId: c.city_id,
      areaId: c.area_id,
      areas: areas.map((a) => ({ cityId: a.city_id, areaId: a.area_id })),
      address: c.address,
      hasLocation: c.lat != null && c.lng != null,
      lat: c.lat,
      lng: c.lng,
      foundedYear: c.founded_year,
      yearsExperience: c.founded_year ? Math.max(0, year - c.founded_year) : null,
      paymentMethods: c.payment_methods || [],
      acceptsRequests: c.accepts_requests,
      vacationUntil: vacationUntil(c),
      vacationNote: vacationUntil(c) ? c.vacation_note : null,
      fastReply: fastReply(c),
      pro: isPro(c),
      fazaaScore: c.fazaa_score_at ? c.fazaa_score : null,
      warrantyDays: c.warranty_days || 0,
      urgentFee: c.urgent_fee != null ? Number(c.urgent_fee) : null,
      nightFee: c.night_fee != null ? Number(c.night_fee) : null,
      faqs: c.faqs || [],
      introVideo: config.companyIntroVideo && c.intro_video ? `/api/companies/${c.slug}/video` : null,
      fazaaScoreParts: c.fazaa_score_at ? c.fazaa_score_parts : null,
      responseMinutes: c.response_sample >= 3 ? c.response_minutes : null,
      rating: round1(c.rating_avg),
      ratingCount: c.rating_count,
      completedCount: c.completed_count,
      ratingBreakdown: {
        quality: round1(breakdown.quality),
        punctuality: round1(breakdown.punctuality),
        conduct: round1(breakdown.conduct),
        value: round1(breakdown.value),
      },
      ratingDistribution: Object.fromEntries(distribution.map((d) => [d.stars, d.n])),
      joinedAt: c.verified_at || c.created_at,
      status: isOwner || isAdmin ? c.status : undefined,
      plan: plan.plan,
      // الجوال والواتساب والإيميل: لصاحب الشركة والإدارة دايمًا، وللعامة بس لو المالك فتحها من الإعدادات
      ...(contactsOk ? { phone: c.phone, whatsapp: c.whatsapp, email: c.email } : { phone: null, whatsapp: null, email: null }),
      // رابط الموقع والحسابات: ميزة مدفوعة في باقة Pro — تبقى حسب الباقة
      website: showLinks ? c.website : null,
      socials: showLinks ? c.socials || {} : {},
    },
    offerings: shownOfferings.map((o) => ({
      id: o.id,
      serviceId: o.service_id,
      serviceSlug: o.service_slug,
      serviceAr: o.service_ar,
      serviceEn: o.service_en,
      serviceTypeId: o.service_type_id,
      typeAr: o.type_ar,
      typeEn: o.type_en,
      title: o.title,
      description: o.description,
      duration: o.duration,
      prices: pricesBy.get(o.id) || [],
    })),
    // تنبيه دائم: الأسعار المعروضة تقديرية وقد يختلف السعر النهائي حسب العمل
    pricesNote: 'final_price_may_vary',
    // عروض الشركة الشغّالة
    offers: await companyOffers(c.id),
    // "وش يقول العملاء" (ملخص بالذكاء الاصطناعي)
    reviewsSummary: summaryView(c.reviews_summary),
    // باقات الصيانة السنوية
    plans: maintenancePlans.map((p) => ({ id: p.id, serviceId: p.service_id, title: p.title, visits: p.visits, price: Number(p.price), notes: p.notes })),
    gallery: shownGallery.map((g) => ({ id: g.id, url: publicUrl(g.storage_key), thumb: thumbUrl(g.storage_key), caption: g.caption, kind: g.kind, width: g.width, height: g.height, pairOf: g.pair_of })),
    hours: hours.map((h) => ({ day: h.day, opens: h.opens, closes: h.closes, isClosed: h.is_closed })),
    openNow: !vacationUntil(c) && isOpenAt(hours, riyadhNow()),
    specialHours: activeSpecialHours(c.special_hours),
    isFavorite: fav.length > 0,
    isOwner,
    // معاينة للمالك/الإدارة فقط: غير موثقة بعد، أو مخفية عن العامة لأنها لا تقدم أي خدمة
    preview: c.status !== 'verified' || offerings.length === 0,
    hiddenNoServices: c.status === 'verified' && offerings.length === 0,
  });
});

r.get('/companies/:slug/reviews', validate({ params: slugParams, query: z.object({ page: zPage }) }), async (req, res) => {
  const { company } = await loadPublicCompany(req, req.v.params.slug);
  const page = req.v.query.page;
  const size = 10;
  const [{ n: total }] = await sql`SELECT COUNT(*)::int AS n FROM reviews WHERE company_id = ${company.id} AND status = 'published'`;
  const rows = await sql`
    SELECT rv.*, u.name AS customer_name, s.name_ar AS service_ar, s.name_en AS service_en,
      (SELECT w.status FROM warranty_claims w WHERE w.request_id = rv.request_id) AS warranty_status
    FROM reviews rv JOIN users u ON u.id = rv.customer_id
    JOIN service_requests sr ON sr.id = rv.request_id JOIN services s ON s.id = sr.service_id
    WHERE rv.company_id = ${company.id} AND rv.status = 'published'
    ORDER BY rv.created_at DESC LIMIT ${size} OFFSET ${(page - 1) * size}`;
  const photos = await reviewPhotos(rows.map((x) => x.id));
  res.json({
    total,
    page,
    pageSize: size,
    reviews: rows.map((x) => ({
      photos: photos.get(x.id) || [],
      id: x.id,
      rating: x.rating,
      quality: x.quality,
      punctuality: x.punctuality,
      conduct: x.conduct,
      value: x.value,
      comment: x.comment,
      reply: x.reply,
      repliedAt: x.replied_at,
      createdAt: x.created_at,
      customerName: maskName(x.customer_name),
      serviceAr: x.service_ar,
      serviceEn: x.service_en,
      // كل تقييم مرتبط بطلب مكتمل عبر المنصة
      verified: true,
      // الشغل رجع فيه عطل والشركة صلحته مجانًا ضمن الضمان
      warrantyHonored: x.warranty_status === 'resolved',
    })),
  });
});

// ——— نصائح فزعة (مقالات قصيرة) ———
r.get('/articles', validate({ query: z.object({ page: zPage, service: z.string().max(80).optional() }) }), async (req, res) => {
  const { page, service: slug } = req.v.query;
  let serviceId = null;
  if (slug) {
    const { categories } = await getCatalog();
    serviceId = categories.flatMap((c) => c.services).find((s) => s.slug === slug)?.id ?? -1;
  }
  res.setHeader('Cache-Control', 'public, max-age=60');
  res.json(await listArticles({ page, serviceId }));
});

r.get('/articles/:slug', validate({ params: z.object({ slug: z.string().max(80) }) }), async (req, res) => {
  const a = await findArticle({ slug: req.v.params.slug });
  if (!a) throw notFound();
  res.setHeader('Cache-Control', 'public, max-age=60');
  res.json({ article: articleFull(a), related: await relatedArticles(a) });
});

// تسجيل التفاعل (زيارة، اتصال، واتساب، الموقع، البريد) — زائر فريد يوميًا وبدون تخزين IP
r.post(
  '/companies/:slug/events',
  limits.events,
  validate({ params: slugParams, body: z.object({ type: z.enum(['view', 'call', 'whatsapp', 'website', 'email', 'qr', 'widget']) }) }),
  async (req, res) => {
    const company = await one(sql`SELECT id, owner_id FROM companies WHERE slug = ${req.v.params.slug} AND status = 'verified'`);
    if (!company) throw notFound();
    if (req.user?.id !== company.owner_id) {
      const day = riyadhNow().date;
      // بدون User-Agent في المفتاح: سكربت يغيّره كل مرة كان يضيف سجل جديد في كل طلب ويضخّم ترتيب "الأشهر"
      // IPv6: نفس وحدة حد الطلبات (شبكة /56) — عنوان جديد من نفس الشبكة كل طلب كان يصير «زائر جديد»
      const visitor = hmac(`${day}|${req.user ? `u${req.user.id}` : ipKeyGenerator(req.ip || '0.0.0.0')}`).slice(0, 32);
      await sql`
        INSERT INTO company_events (company_id, day, type, visitor) VALUES (${company.id}, ${day}, ${req.v.body.type}, ${visitor})
        ON CONFLICT DO NOTHING`;
    }
    res.status(204).end();
  }
);

// ——— أخطاء الواجهة: المتصفح يبلّغ عن الأخطاء غير المتوقعة (تظهر في سجل الأخطاء) ———
r.post(
  '/client-errors',
  limits.clientErrors,
  validate({ body: z.object({ message: z.string().max(500), stack: z.string().max(4000).optional(), path: z.string().max(300).optional() }) }),
  async (req, res) => {
    await recordError({ source: 'client', message: req.v.body.message, stack: req.v.body.stack, path: req.v.body.path, userId: req.user?.id ?? null });
    res.status(204).end();
  }
);

// ——— تواصل معنا ———
r.post(
  '/contact',
  limits.contact,
  requireHuman,
  validate({
    body: z.object({
      name: zText(2, 80),
      email: zEmail,
      phone: optional(zPhone),
      subject: zText(3, 120),
      message: zText(10, 3000),
      website: zOptText(200), // حقل مخفي لاصطياد البرامج الآلية
    }),
  }),
  async (req, res) => {
    const b = req.v.body;
    if (b.website) return res.status(201).json({ ok: true }); // برنامج آلي — نتجاهل بصمت
    await sql`
      INSERT INTO contact_messages (user_id, name, email, phone, subject, message)
      VALUES (${req.user?.id ?? null}, ${b.name}, ${b.email}, ${b.phone}, ${b.subject}, ${b.message})`;
    await notifyAdmins('contact_new', { subject: b.subject.slice(0, 80), name: b.name }, '/admin/messages');
    await audit(req, 'contact.submitted');
    res.status(201).json({ ok: true });
  }
);

// حالة المزايا العامة للواجهة (مختصر)
// أرقام وآراء حقيقية للرئيسية (تظهر بس لما تكون كافية)
r.get('/home-proof', limits.search, async (_req, res) => {
  res.json(await homeProof());
});

r.get('/features', async (_req, res) => {
  res.json({ features: await features() });
});

export default r;
