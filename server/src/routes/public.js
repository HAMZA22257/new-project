import { Router } from 'express';
import { sql, one } from '../db/index.js';
import { notFound } from '../lib/errors.js';
import { validate, z, zText, zEmail, zPhone, optional, zPage, zBool, zOptText } from '../lib/validation.js';
import { hmac } from '../lib/crypto.js';
import { riyadhNow, isOpenAt } from '../lib/time.js';
import { getCatalog } from '../services/catalog.js';
import { searchCompanies, SORTS } from '../services/search.js';
import { maskName } from '../services/companies.js';
import { effectivePlan, listPlans, planView } from '../services/billing.js';
import { allSiteSettings, features } from '../services/settings.js';
import { notifyAdmins } from '../services/notifications.js';
import { emailConfigured } from '../integrations/email.js';
import { moyasarStatus } from '../integrations/moyasar.js';
import { publicUrl } from '../integrations/storage.js';
import { limits } from '../middleware/security.js';
import { audit } from '../lib/audit.js';

const r = Router();

r.get('/catalog', async (_req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=60');
  res.json(await getCatalog());
});

// إعدادات الموقع العامة (الألوان، النصوص، الأقسام، المزايا) — بدون أي أسرار
r.get('/settings', async (_req, res) => {
  res.setHeader('Cache-Control', 'no-cache');
  const site = await allSiteSettings();
  const gateway = moyasarStatus();
  res.json({
    ...site,
    registration: {
      customers: site.features.customerRegistration,
      companies: site.features.companyRegistration,
      emailReady: emailConfigured(),
    },
    payments: { enabled: gateway.configured && site.features.subscriptions, testMode: !!gateway.testMode },
  });
});

r.get('/plans', async (_req, res) => {
  res.json({ plans: (await listPlans()).map(planView) });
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
  contactVerified: zBool.optional(),
  accepting: zBool.optional(),
  openNow: zBool.optional(),
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
  distance: z.coerce.number().min(1).max(500).optional(),
  sort: z.enum(SORTS).default('best'),
  page: zPage,
});

r.get('/search', limits.search, validate({ query: searchQuery }), async (req, res) => {
  res.json(await searchCompanies(req.v.query, { userId: req.user?.id ?? null }));
});

// ——— صفحة الشركة العامة ———
async function loadPublicCompany(req, slug) {
  const company = await one(sql`SELECT * FROM companies WHERE slug = ${slug}`);
  if (!company) throw notFound();
  const isOwner = !!req.user && req.user.id === company.owner_id;
  const isAdmin = req.user?.role === 'admin';
  // الشركة لا تظهر للعامة إلا بعد التحقق والموافقة (المالك والإدارة يرون معاينة)
  if (company.status !== 'verified' && !isOwner && !isAdmin) throw notFound();
  return { company, isOwner, isAdmin };
}

const slugParams = z.object({ slug: z.string().max(60) });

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
    sql`SELECT id, storage_key, caption, kind, width, height FROM portfolio_images WHERE company_id = ${c.id} ORDER BY sort_order, id`,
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
  const showLinks = !!plan.features.websiteLink;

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
    });
  }

  res.json({
    company: {
      id: c.id,
      slug: c.slug,
      name: c.name,
      legalName: c.cr_verified_at ? c.cr_legal_name : null,
      crNumber: c.cr_number,
      crVerified: !!c.cr_verified_at,
      crVerifiedAt: c.cr_verified_at,
      crVerifyMethod: c.cr_verify_method,
      contactVerified: !!c.phone_verified_at,
      verifiedReviews: c.rating_count > 0,
      description: c.description,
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
      phone: c.phone,
      whatsapp: c.whatsapp,
      email: c.email,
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
    gallery: shownGallery.map((g) => ({ id: g.id, url: publicUrl(g.storage_key), caption: g.caption, kind: g.kind, width: g.width, height: g.height })),
    hours: hours.map((h) => ({ day: h.day, opens: h.opens, closes: h.closes, isClosed: h.is_closed })),
    openNow: isOpenAt(hours, riyadhNow()),
    isFavorite: fav.length > 0,
    isOwner,
    preview: c.status !== 'verified',
  });
});

r.get('/companies/:slug/reviews', validate({ params: slugParams, query: z.object({ page: zPage }) }), async (req, res) => {
  const { company } = await loadPublicCompany(req, req.v.params.slug);
  const page = req.v.query.page;
  const size = 10;
  const [{ n: total }] = await sql`SELECT COUNT(*)::int AS n FROM reviews WHERE company_id = ${company.id} AND status = 'published'`;
  const rows = await sql`
    SELECT rv.*, u.name AS customer_name, s.name_ar AS service_ar, s.name_en AS service_en
    FROM reviews rv JOIN users u ON u.id = rv.customer_id
    JOIN service_requests sr ON sr.id = rv.request_id JOIN services s ON s.id = sr.service_id
    WHERE rv.company_id = ${company.id} AND rv.status = 'published'
    ORDER BY rv.created_at DESC LIMIT ${size} OFFSET ${(page - 1) * size}`;
  res.json({
    total,
    page,
    pageSize: size,
    reviews: rows.map((x) => ({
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
    })),
  });
});

// تسجيل التفاعل (زيارة، اتصال، واتساب، الموقع، البريد) — زائر فريد يوميًا وبدون تخزين IP
r.post(
  '/companies/:slug/events',
  limits.events,
  validate({ params: slugParams, body: z.object({ type: z.enum(['view', 'call', 'whatsapp', 'website', 'email']) }) }),
  async (req, res) => {
    const company = await one(sql`SELECT id, owner_id FROM companies WHERE slug = ${req.v.params.slug} AND status = 'verified'`);
    if (!company) throw notFound();
    if (req.user?.id !== company.owner_id) {
      const day = riyadhNow().date;
      const visitor = hmac(`${day}|${req.user ? `u${req.user.id}` : req.ip}|${req.get('user-agent') || ''}`).slice(0, 32);
      await sql`
        INSERT INTO company_events (company_id, day, type, visitor) VALUES (${company.id}, ${day}, ${req.v.body.type}, ${visitor})
        ON CONFLICT DO NOTHING`;
    }
    res.status(204).end();
  }
);

// ——— تواصل معنا ———
r.post(
  '/contact',
  limits.contact,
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
r.get('/features', async (_req, res) => {
  res.json({ features: await features() });
});

export default r;
