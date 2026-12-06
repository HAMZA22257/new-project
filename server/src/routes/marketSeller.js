import { Router } from 'express';
import { escapeLike } from '../lib/text.js';
import { sql, one } from '../db/index.js';
import { HttpError, notFound, badRequest, conflict } from '../lib/errors.js';
import { validate, parseOrThrow, z, zText, zOptText, optional, zId, zPage } from '../lib/validation.js';
import { roundQty, toHalalas, toSar, normalizeSaudiIban } from '../lib/money.js';
import { encrypt, decrypt } from '../lib/crypto.js';
import { audit } from '../lib/audit.js';
import { requireRole } from '../middleware/auth.js';
import { imageUpload, documentUpload } from '../middleware/upload.js';
import { screenChatPhoto } from '../services/chatGuard.js';
import { limits } from '../middleware/security.js';
import { storage, publicUrl } from '../integrations/storage.js';
import { saveImage, saveCompanyDocument } from '../services/media.js';
import { findCity, findArea } from '../services/catalog.js';
import { notifyAdmins } from '../services/notifications.js';
import { marketSettings } from '../services/marketSettings.js';
import { sendWorkbook } from '../lib/xlsx.js';
import { marketTemplateWorkbook } from '../services/marketTemplate.js';
import {
  UNITS, CONDITIONS, sellerEligibility, assertCanSell, checkProhibited, assertNoContactInfo, marketCategories, refreshListingSearch,
  marketLog, raiseFlag, listingCard, listingSelect,
} from '../services/market.js';

// لوحة البائع في فزعة ماركت — نفس حساب الشركة المستخدم في فزعة للخدمات.
// كل العمليات مقيدة بشركة المستخدم الحالي (لا يُقبل معرّف شركة من الواجهة)، والبيع متاح للشركات الموثّقة فقط.
const r = Router();
r.use(requireRole('company'));
r.use(async (_req, _res, next) => {
  if (!(await marketSettings()).enabled) return next(new HttpError(403, 'feature_disabled', { feature: 'market' }));
  next();
});

async function getCompany(req, q = sql) {
  const c = await one(q`SELECT * FROM companies WHERE owner_id = ${req.user.id}`);
  if (!c) throw new HttpError(404, 'company_not_created');
  return c;
}

async function ownListing(req, id, q = sql, { lock = false } = {}) {
  const company = await getCompany(req, q);
  const l = await one(q`SELECT * FROM market_listings WHERE id = ${id} AND company_id = ${company.id} ${lock ? q`FOR UPDATE` : q``}`);
  if (!l) throw notFound();
  return { company, listing: l };
}

const today = () => new Date().toISOString().slice(0, 10);

// ——— قالب Excel لرفع الإعلانات بالجملة (بهوية فزعة، فيه قوائم منسدلة جاهزة وورقة شرح) ———
r.get('/template.xlsx', async (_req, res) => {
  const cats = await sql`
    SELECT c.name_ar FROM market_categories c
    WHERE c.is_active AND NOT EXISTS (SELECT 1 FROM market_categories ch WHERE ch.parent_id = c.id AND ch.is_active)
    ORDER BY c.parent_id NULLS FIRST, c.sort_order, c.id`;
  const cities = await sql`SELECT name_ar FROM cities WHERE is_active ORDER BY sort_order, id`;
  sendWorkbook(res, 'قالب-إعلانات-فزعة-ماركت.xlsx', marketTemplateWorkbook(cats, cities));
});

// ——— نظرة عامة ———
r.get('/overview', async (req, res) => {
  const company = await one(sql`SELECT * FROM companies WHERE owner_id = ${req.user.id}`);
  const eligibility = sellerEligibility(company);
  if (!company) return res.json({ eligibility, company: null });
  const [stats] = await sql`
    SELECT
      (SELECT COUNT(*) FROM market_listings WHERE company_id = ${company.id} AND status = 'published')::int AS "listingsPublished",
      (SELECT COUNT(*) FROM market_listings WHERE company_id = ${company.id} AND status = 'pending_review')::int AS "listingsPending",
      (SELECT COUNT(*) FROM market_listings WHERE company_id = ${company.id} AND status IN ('draft', 'rejected'))::int AS "listingsDraft",
      (SELECT COUNT(*) FROM market_orders WHERE company_id = ${company.id} AND status = 'inquiry')::int AS "newInquiries",
      (SELECT COUNT(*) FROM market_orders WHERE company_id = ${company.id} AND status IN ('paid', 'processing', 'ready'))::int AS "toFulfil",
      (SELECT COUNT(*) FROM market_orders WHERE company_id = ${company.id} AND status = 'disputed')::int AS disputed,
      (SELECT COUNT(*) FROM market_orders WHERE company_id = ${company.id} AND status IN ('completed', 'paid_out'))::int AS completed,
      (SELECT COALESCE(SUM(total_halalas - refunded_halalas), 0) FROM market_orders WHERE company_id = ${company.id} AND status IN ('completed', 'paid_out'))::bigint AS "salesHalalas",
      (SELECT COALESCE(SUM(commission_halalas), 0) FROM market_orders WHERE company_id = ${company.id} AND status IN ('completed', 'paid_out'))::bigint AS "commissionHalalas",
      (SELECT COALESCE(SUM(amount_halalas), 0) FROM market_payouts WHERE company_id = ${company.id} AND status IN ('pending', 'on_hold'))::bigint AS "pendingPayoutHalalas",
      (SELECT COALESCE(SUM(amount_halalas), 0) FROM market_payouts WHERE company_id = ${company.id} AND status = 'paid')::bigint AS "paidOutHalalas"`;
  const acct = await one(sql`SELECT status FROM market_payout_accounts WHERE company_id = ${company.id}`);
  const settings = await marketSettings();
  res.json({
    eligibility,
    company: { id: company.id, name: company.name, slug: company.slug, status: company.status, marketSuspended: !!company.market_suspended_at, marketSuspensionReason: company.market_suspension_reason },
    stats: {
      ...stats,
      sales: toSar(stats.salesHalalas),
      commission: toSar(stats.commissionHalalas),
      pendingPayout: toSar(stats.pendingPayoutHalalas),
      paidOut: toSar(stats.paidOutHalalas),
    },
    payoutAccount: acct ? { status: acct.status } : null,
    commissionPercent: settings.commissionPercent,
    requireListingReview: settings.requireListingReview,
  });
});

// ——— الإعلانات ———
const qty = z.coerce.number().positive().max(1e9).transform(roundQty).pipe(z.number().positive());
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const listingSchema = z
  .object({
    categoryId: zId,
    title: zText(4, 120),
    material: zOptText(80),
    description: zText(0, 5000).default(''),
    condition: z.enum(CONDITIONS),
    grade: zOptText(60),
    specs: z.array(z.object({ label: zText(1, 60), value: zText(1, 200) })).max(30).default([]),
    unit: z.enum(UNITS),
    quantity: z.coerce.number().min(0).max(1e9).transform(roundQty),
    minOrderQty: qty,
    unitPrice: z.coerce.number().positive().max(10_000_000).transform((v) => Math.round(v * 100) / 100),
    priceNegotiable: z.boolean().default(false),
    vatIncluded: z.boolean().default(true),
    cityId: zId,
    areaId: optional(zId),
    pickupAvailable: z.boolean(),
    deliveryAvailable: z.boolean(),
    deliveryNotes: zOptText(500),
    pickupAddress: zOptText(300),
    availableFrom: optional(date),
    availableUntil: optional(date),
    submit: z.boolean().default(false),
  })
  .superRefine((v, ctx) => {
    if (!v.pickupAvailable && !v.deliveryAvailable) ctx.addIssue({ code: 'custom', path: ['pickupAvailable'], message: 'fulfillment_required' });
    if (v.quantity > 0 && v.minOrderQty > v.quantity) ctx.addIssue({ code: 'custom', path: ['minOrderQty'], message: 'moq_above_quantity' });
    if (v.availableFrom && v.availableUntil && v.availableUntil < v.availableFrom) ctx.addIssue({ code: 'custom', path: ['availableUntil'], message: 'invalid_range' });
    if (v.unitPrice < 0.01) ctx.addIssue({ code: 'custom', path: ['unitPrice'], message: 'invalid' });
  });

/** فحوصات الخادم: التصنيف، المدينة، حماية التواصل، والمواد الممنوعة. يعيد كلمات المراجعة إن وُجدت */
async function checkListing(b, { req, companyId, listingId = null }) {
  const cats = await marketCategories();
  const cat = cats.find((c) => c.id === b.categoryId && c.is_active);
  if (!cat) throw new HttpError(422, 'validation_failed', { fields: { categoryId: 'invalid' } });
  if (cat.parent_id == null && cats.some((c) => c.parent_id === cat.id && c.is_active)) {
    throw new HttpError(422, 'validation_failed', { fields: { categoryId: 'subcategory_required' } });
  }
  if (!(await findCity(b.cityId))) throw new HttpError(422, 'validation_failed', { fields: { cityId: 'invalid' } });
  if (b.areaId && !(await findArea(b.cityId, b.areaId))) throw new HttpError(422, 'validation_failed', { fields: { areaId: 'invalid' } });
  if (b.availableUntil && b.availableUntil < today()) throw new HttpError(422, 'validation_failed', { fields: { availableUntil: 'date_in_past' } });

  assertNoContactInfo({
    title: b.title, material: b.material, description: b.description, grade: b.grade, specs: b.specs, deliveryNotes: b.deliveryNotes, pickupAddress: b.pickupAddress,
  });
  // ملاحظات التوصيل تطلع للعامة مثل الوصف: تنفحص بنفس قائمة المواد الممنوعة
  const found = await checkProhibited([b.title, b.material, b.description, b.grade, b.deliveryNotes || '', ...b.specs.map((s) => `${s.label} ${s.value}`)]);
  if (found.blocked.length) {
    await raiseFlag({ userId: req.user.id, companyId, kind: 'prohibited_term', severity: 'medium', listingId, data: { terms: found.blocked.map((t) => t.term) } });
    throw new HttpError(422, 'prohibited_item', { terms: found.blocked });
  }
  return found.review;
}

function ownView(l, images, documents) {
  return {
    ...listingCard({ ...l, cover_key: images[0]?.storage_key }),
    description: l.description,
    specs: l.specs || [],
    deliveryNotes: l.delivery_notes,
    pickupAddress: l.pickup_address,
    statusReason: l.status_reason,
    flaggedTerms: l.flagged_terms || [],
    views: l.views,
    submittedAt: l.submitted_at,
    updatedAt: l.updated_at,
    images: images.map((i) => ({ id: i.id, url: publicUrl(i.storage_key), width: i.width, height: i.height })),
    documents: documents.map((d) => ({ id: d.id, title: d.title, mime: d.mime, size: d.size_bytes, scanStatus: d.scan_status })),
  };
}

async function fullListing(id) {
  const [l, images, documents] = await Promise.all([
    one(sql`SELECT * FROM market_listings WHERE id = ${id}`),
    sql`SELECT * FROM market_listing_images WHERE listing_id = ${id} ORDER BY sort_order, id`,
    sql`SELECT * FROM market_listing_documents WHERE listing_id = ${id} ORDER BY id`,
  ]);
  return ownView(l, images, documents);
}

/** الحالة بعد الإرسال: مراجعة (حسب الإعدادات أو وجود كلمات تحتاج مراجعة) أو نشر مباشر */
async function submissionStatus(tx, listing, review) {
  const settings = await marketSettings();
  const [{ n }] = await tx`SELECT COUNT(*)::int AS n FROM market_listing_images WHERE listing_id = ${listing.id}`;
  if (!n) throw new HttpError(422, 'listing_needs_image');
  // إعلان بكمية صفر ما ينزل السوق كأنه متوفر
  if (Number(listing.quantity_available) <= 0) throw new HttpError(422, 'validation_failed', { fields: { quantity: 'required' } });
  return settings.requireListingReview || review.length ? 'pending_review' : 'published';
}

async function afterStatus(req, listing, status) {
  if (status === 'pending_review') {
    await notifyAdmins('market_listing_review', { title: listing.title }, `/admin/market/listings/${listing.id}`, { email: false });
  }
}

r.get(
  '/listings',
  validate({
    query: z.object({
      status: z.enum(['all', 'draft', 'pending_review', 'published', 'rejected', 'paused', 'sold_out', 'removed']).default('all'),
      // بحث بالعنوان أو المادة، وترتيب: آخر تعديل، الأكثر مشاهدة، الأعلى/الأقل سعرًا، أو اللي عليه طلبات مفتوحة
      q: zOptText(60),
      sort: z.enum(['updated', 'views', 'price_desc', 'price_asc', 'orders']).default('updated'),
      page: zPage,
      // صفحة رفع الصور بالجملة تطلب كل الإعلانات مرة وحدة
      size: z.coerce.number().int().min(1).max(100).default(20),
    }),
  }),
  async (req, res) => {
    const company = await getCompany(req);
    const { status, q, sort, page, size } = req.v.query;
    const term = q ? `%${escapeLike(q.toLowerCase())}%` : null;
    const filter = sql`${status === 'all' ? sql`` : sql`AND l.status = ${status}`} ${term ? sql`AND (lower(l.title) LIKE ${term} OR lower(coalesce(l.material, '')) LIKE ${term})` : sql``}`;
    const order = {
      updated: sql`l.updated_at DESC`,
      views: sql`l.views DESC, l.updated_at DESC`,
      price_desc: sql`l.unit_price_halalas DESC`,
      price_asc: sql`l.unit_price_halalas ASC`,
      orders: sql`open_orders DESC, l.updated_at DESC`,
    }[sort];
    const [{ n: total }] = await sql`SELECT COUNT(*)::int AS n FROM market_listings l WHERE l.company_id = ${company.id} ${filter}`;
    const rows = await sql`
      SELECT ${listingSelect(sql)},
        (SELECT COUNT(*) FROM market_orders o WHERE o.listing_id = l.id AND o.status IN ('inquiry', 'order_created', 'payment_pending', 'paid', 'processing', 'ready', 'delivered', 'disputed'))::int AS open_orders
      FROM market_listings l JOIN companies co ON co.id = l.company_id
      WHERE l.company_id = ${company.id} ${filter}
      ORDER BY ${order} LIMIT ${size} OFFSET ${(page - 1) * size}`;
    res.json({
      total,
      page,
      pageSize: size,
      listings: rows.map((row) => listingCard(row, { views: row.views, openOrders: row.open_orders, statusReason: row.status_reason, updatedAt: row.updated_at })),
    });
  }
);

r.post('/listings', limits.marketWrite, validate({ body: listingSchema }), async (req, res) => {
  const b = req.v.body;
  const company = await getCompany(req);
  assertCanSell(company);
  const settings = await marketSettings();
  const review = await checkListing(b, { req, companyId: company.id });
  const [{ n }] = await sql`SELECT COUNT(*)::int AS n FROM market_listings WHERE company_id = ${company.id} AND status <> 'removed'`;
  if (n >= settings.maxListingsPerSeller) throw conflict('listings_limit', { max: settings.maxListingsPerSeller });

  const listing = await sql.begin(async (tx) => {
    const [row] = await tx`
      INSERT INTO market_listings (company_id, created_by, category_id, title, material, description, condition, grade, specs, unit,
        quantity_available, min_order_qty, unit_price_halalas, price_negotiable, vat_included, city_id, area_id, pickup_available,
        delivery_available, delivery_notes, pickup_address, available_from, available_until, status, flagged_terms)
      VALUES (${company.id}, ${req.user.id}, ${b.categoryId}, ${b.title}, ${b.material}, ${b.description}, ${b.condition}, ${b.grade},
        ${tx.json(b.specs)}, ${b.unit}, ${b.quantity}, ${b.minOrderQty}, ${toHalalas(b.unitPrice)}, ${b.priceNegotiable}, ${b.vatIncluded},
        ${b.cityId}, ${b.areaId}, ${b.pickupAvailable}, ${b.deliveryAvailable}, ${b.deliveryNotes}, ${b.pickupAddress},
        ${b.availableFrom}, ${b.availableUntil}, 'draft', ${review.length ? tx.json(review) : null})
      RETURNING *`;
    await refreshListingSearch(row.id, tx);
    await marketLog(tx, { entityType: 'listing', entityId: row.id, actorId: req.user.id, actorRole: 'seller', action: 'created', to: 'draft', ip: req.ip });
    return row;
  });
  await audit(req, 'market.listing_created', { targetType: 'market_listing', targetId: listing.id });
  res.status(201).json({ listing: await fullListing(listing.id) });
});

r.get('/listings/:id', validate({ params: z.object({ id: zId }) }), async (req, res) => {
  const { listing } = await ownListing(req, req.v.params.id);
  res.json({ listing: await fullListing(listing.id) });
});

const CONTENT_FIELDS = ['title', 'material', 'description', 'grade', 'category_id', 'condition', 'delivery_notes'];

r.patch('/listings/:id', limits.marketWrite, validate({ params: z.object({ id: zId }), body: listingSchema }), async (req, res) => {
  const b = req.v.body;
  const { company, listing: current } = await ownListing(req, req.v.params.id);
  if (current.status === 'removed') throw new HttpError(403, 'listing_removed');
  assertCanSell(company);
  const review = await checkListing(b, { req, companyId: company.id, listingId: current.id });
  const settings = await marketSettings();

  const next = { title: b.title, material: b.material, description: b.description, grade: b.grade, category_id: b.categoryId, condition: b.condition, delivery_notes: b.deliveryNotes ?? null };
  const contentChanged =
    CONTENT_FIELDS.some((k) => (next[k] ?? null) !== (current[k] ?? null)) || JSON.stringify(b.specs) !== JSON.stringify(current.specs || []);

  let status = current.status;
  if (['published', 'paused', 'sold_out'].includes(status) && ((settings.requireListingReview && contentChanged) || review.length)) status = 'pending_review';
  if (status === 'published' && b.quantity <= 0) status = 'sold_out';
  if (status === 'sold_out' && b.quantity > 0) status = 'published';

  await sql.begin(async (tx) => {
    // الحالة تغيّرت بعد ما قرأناها (الإدارة حذفت أو رفضت الإعلان بنفس اللحظة): ما نكتب فوقها الحالة القديمة
    const saved = await tx`
      UPDATE market_listings SET category_id = ${b.categoryId}, title = ${b.title}, material = ${b.material}, description = ${b.description},
        condition = ${b.condition}, grade = ${b.grade}, specs = ${tx.json(b.specs)}, unit = ${b.unit}, quantity_available = ${b.quantity},
        min_order_qty = ${b.minOrderQty}, unit_price_halalas = ${toHalalas(b.unitPrice)}, price_negotiable = ${b.priceNegotiable},
        vat_included = ${b.vatIncluded}, city_id = ${b.cityId}, area_id = ${b.areaId}, pickup_available = ${b.pickupAvailable},
        delivery_available = ${b.deliveryAvailable}, delivery_notes = ${b.deliveryNotes}, pickup_address = ${b.pickupAddress},
        available_from = ${b.availableFrom}, available_until = ${b.availableUntil}, status = ${status},
        status_reason = ${status === 'pending_review' && current.status !== 'pending_review' ? 'edited' : current.status_reason},
        submitted_at = CASE WHEN ${status} = 'pending_review' AND status <> 'pending_review' THEN now() ELSE submitted_at END,
        flagged_terms = ${review.length ? tx.json(review) : null}, updated_at = now()
      WHERE id = ${current.id} AND status = ${current.status}`;
    if (!saved.count) throw new HttpError(409, 'invalid_status');
    await refreshListingSearch(current.id, tx);
    await marketLog(tx, {
      entityType: 'listing', entityId: current.id, actorId: req.user.id, actorRole: 'seller', action: 'updated', from: current.status, to: status, ip: req.ip,
      data: { contentChanged, unitPrice: b.unitPrice, quantity: b.quantity },
    });
  });
  if (status !== current.status) await afterStatus(req, current, status);
  await audit(req, 'market.listing_updated', { targetType: 'market_listing', targetId: current.id, meta: { from: current.status, to: status } });

  if (b.submit && ['draft', 'rejected'].includes(status)) return submitListing(req, res, current.id);
  res.json({ listing: await fullListing(current.id) });
});

async function submitListing(req, res, id) {
  const result = await sql.begin(async (tx) => {
    const { company, listing } = await ownListing(req, id, tx, { lock: true });
    assertCanSell(company);
    if (!['draft', 'rejected'].includes(listing.status)) throw new HttpError(409, 'invalid_status', { status: listing.status });
    const review = listing.flagged_terms || [];
    const status = await submissionStatus(tx, listing, review);
    await tx`
      UPDATE market_listings SET status = ${status}, status_reason = NULL, submitted_at = now(),
        published_at = CASE WHEN ${status} = 'published' THEN now() ELSE published_at END, updated_at = now()
      WHERE id = ${listing.id}`;
    await marketLog(tx, { entityType: 'listing', entityId: listing.id, actorId: req.user.id, actorRole: 'seller', action: 'submitted', from: listing.status, to: status, ip: req.ip });
    return { listing, status };
  });
  await afterStatus(req, result.listing, result.status);
  await audit(req, 'market.listing_submitted', { targetType: 'market_listing', targetId: id, meta: { status: result.status } });
  res.json({ listing: await fullListing(id) });
}

// ——— تعديل جماعي: أسعار أو كميات كذا إعلان مرة وحدة (تعيين، أو نسبة %، أو زيادة/نقص) ———
// السعر والكمية ما يحتاجون مراجعة الإدارة (نفس قاعدة التعديل الفردي)
r.post(
  '/listings/bulk',
  limits.marketWrite,
  validate({
    body: z.object({
      ids: z.array(zId).min(1).max(100),
      field: z.enum(['price', 'quantity']),
      mode: z.enum(['set', 'percent', 'add']),
      value: z.coerce.number().min(-1_000_000).max(10_000_000),
    }),
  }),
  async (req, res) => {
    const { ids, field, mode, value } = req.v.body;
    if (mode === 'percent' && (value < -90 || value > 500)) throw new HttpError(422, 'validation_failed', { fields: { value: 'invalid' } });
    if (mode === 'set' && value < (field === 'price' ? 0.01 : 0)) throw new HttpError(422, 'validation_failed', { fields: { value: 'invalid' } });
    const company = await getCompany(req);
    assertCanSell(company);
    const updated = await sql.begin(async (tx) => {
      const rows = await tx`
        SELECT * FROM market_listings WHERE id IN ${tx([...new Set(ids)])} AND company_id = ${company.id} AND status <> 'removed' FOR UPDATE`;
      let n = 0;
      for (const l of rows) {
        if (field === 'price') {
          const cur = Number(l.unit_price_halalas);
          const next = mode === 'set' ? toHalalas(value) : mode === 'percent' ? Math.round(cur * (1 + value / 100)) : cur + toHalalas(value);
          if (next < 1 || next === cur) continue;
          await tx`UPDATE market_listings SET unit_price_halalas = ${next}, updated_at = now() WHERE id = ${l.id}`;
          await marketLog(tx, { entityType: 'listing', entityId: l.id, actorId: req.user.id, actorRole: 'seller', action: 'bulk_price', ip: req.ip, data: { from: cur / 100, to: next / 100 } });
        } else {
          const cur = Number(l.quantity_available);
          const raw = mode === 'set' ? value : mode === 'percent' ? cur * (1 + value / 100) : cur + value;
          const next = Math.max(0, Math.round(raw * 1000) / 1000);
          if (next === cur) continue;
          const status = l.status === 'published' && next <= 0 ? 'sold_out' : l.status === 'sold_out' && next > 0 ? 'published' : l.status;
          await tx`UPDATE market_listings SET quantity_available = ${next}, status = ${status}, updated_at = now() WHERE id = ${l.id}`;
          await marketLog(tx, { entityType: 'listing', entityId: l.id, actorId: req.user.id, actorRole: 'seller', action: 'bulk_quantity', from: l.status, to: status, ip: req.ip, data: { from: cur, to: next } });
        }
        // نص البحث ما فيه سعر ولا كمية: ما يتحدّث هنا (تحديثه يقرأ المدن على الاتصال العام والصفوف مقفلة)
        n++;
      }
      return n;
    });
    await audit(req, 'market.listings_bulk_updated', { meta: { field, mode, value, count: updated } });
    res.json({ updated });
  }
);

r.post('/listings/:id/submit', limits.marketWrite, validate({ params: z.object({ id: zId }) }), async (req, res) => {
  await submitListing(req, res, req.v.params.id);
});

r.post('/listings/:id/pause', limits.marketWrite, validate({ params: z.object({ id: zId }) }), async (req, res) => {
  await sql.begin(async (tx) => {
    const { listing } = await ownListing(req, req.v.params.id, tx, { lock: true });
    if (!['published', 'sold_out'].includes(listing.status)) throw new HttpError(409, 'invalid_status', { status: listing.status });
    await tx`UPDATE market_listings SET status = 'paused', updated_at = now() WHERE id = ${listing.id}`;
    await marketLog(tx, { entityType: 'listing', entityId: listing.id, actorId: req.user.id, actorRole: 'seller', action: 'paused', from: listing.status, to: 'paused', ip: req.ip });
  });
  res.json({ listing: await fullListing(req.v.params.id) });
});

r.post('/listings/:id/resume', limits.marketWrite, validate({ params: z.object({ id: zId }) }), async (req, res) => {
  await sql.begin(async (tx) => {
    const { company, listing } = await ownListing(req, req.v.params.id, tx, { lock: true });
    assertCanSell(company);
    if (listing.status !== 'paused') throw new HttpError(409, 'invalid_status', { status: listing.status });
    const to = Number(listing.quantity_available) > 0 ? 'published' : 'sold_out';
    await tx`UPDATE market_listings SET status = ${to}, published_at = COALESCE(published_at, now()), updated_at = now() WHERE id = ${listing.id}`;
    await marketLog(tx, { entityType: 'listing', entityId: listing.id, actorId: req.user.id, actorRole: 'seller', action: 'resumed', from: 'paused', to, ip: req.ip });
  });
  res.json({ listing: await fullListing(req.v.params.id) });
});

// حذف المسودات والمرفوضة فقط (الإعلان الذي عليه طلبات يبقى للسجل — يمكن إيقافه)
r.delete('/listings/:id', validate({ params: z.object({ id: zId }) }), async (req, res) => {
  const keys = await sql.begin(async (tx) => {
    const { listing } = await ownListing(req, req.v.params.id, tx, { lock: true });
    if (!['draft', 'rejected'].includes(listing.status)) throw new HttpError(409, 'listing_delete_not_allowed');
    const [{ n }] = await tx`SELECT COUNT(*)::int AS n FROM market_orders WHERE listing_id = ${listing.id}`;
    if (n) throw new HttpError(409, 'listing_delete_not_allowed');
    const files = await tx`
      SELECT storage_key FROM market_listing_images WHERE listing_id = ${listing.id}
      UNION ALL SELECT storage_key FROM market_listing_documents WHERE listing_id = ${listing.id}`;
    await tx`DELETE FROM market_listings WHERE id = ${listing.id}`;
    return files.map((f) => f.storage_key);
  });
  for (const k of keys) await storage.delete(k);
  await audit(req, 'market.listing_deleted', { targetType: 'market_listing', targetId: req.v.params.id });
  res.status(204).end();
});

// ——— صور الإعلان (عامة، يعاد ترميزها WebP) ———
r.post(
  '/listings/:id/images',
  limits.upload,
  validate({ params: z.object({ id: zId }) }),
  imageUpload({ field: 'photos', maxFiles: 6, maxSizeMb: 8 }),
  async (req, res) => {
    const files = req.files || [];
    if (!files.length) throw badRequest('file_required');
    const settings = await marketSettings();
    const { listing: l0 } = await ownListing(req, req.v.params.id);
    if (l0.status === 'removed') throw new HttpError(403, 'listing_removed');
    const [{ n: n0 }] = await sql`SELECT COUNT(*)::int AS n FROM market_listing_images WHERE listing_id = ${l0.id}`;
    if (n0 + files.length > settings.maxImages) throw conflict('listing_images_limit', { max: settings.maxImages });

    for (const f of files) {
      await screenChatPhoto(f.buffer, { user: req.user.id }).catch((err) => {
        if (err.code !== 'photo_check_unavailable' || !settings.requireListingReview) throw err;
      });
    }
    const saved = [];
    try {
      for (const f of files) saved.push(await saveImage(f.buffer, 'market', { maxSize: 1600, thumb: true }));
      await sql.begin(async (tx) => {
        const { listing } = await ownListing(req, req.v.params.id, tx, { lock: true });
        const [{ n }] = await tx`SELECT COUNT(*)::int AS n FROM market_listing_images WHERE listing_id = ${listing.id}`;
        if (n + saved.length > settings.maxImages) throw conflict('listing_images_limit', { max: settings.maxImages });
        for (const [i, img] of saved.entries()) {
          await tx`
            INSERT INTO market_listing_images (listing_id, storage_key, width, height, sort_order)
            VALUES (${listing.id}, ${img.key}, ${img.width}, ${img.height}, ${n + i})`;
        }
        // صور جديدة على إعلان منشور تحتاج مراجعة إن كانت المراجعة مفعلة
        if (settings.requireListingReview && ['published', 'paused', 'sold_out'].includes(listing.status)) {
          await tx`UPDATE market_listings SET status = 'pending_review', status_reason = 'edited', submitted_at = now(), updated_at = now() WHERE id = ${listing.id}`;
          await marketLog(tx, { entityType: 'listing', entityId: listing.id, actorId: req.user.id, actorRole: 'seller', action: 'images_added', from: listing.status, to: 'pending_review', ip: req.ip });
        }
      });
    } catch (err) {
      for (const img of saved) await storage.delete(img.key);
      throw err;
    }
    res.status(201).json({ listing: await fullListing(req.v.params.id) });
  }
);

r.put(
  '/listings/:id/images/order',
  limits.marketWrite,
  validate({ params: z.object({ id: zId }), body: z.object({ ids: z.array(zId).min(1).max(30) }) }),
  async (req, res) => {
    const { listing } = await ownListing(req, req.v.params.id);
    await sql.begin(async (tx) => {
      for (const [i, id] of req.v.body.ids.entries()) {
        await tx`UPDATE market_listing_images SET sort_order = ${i} WHERE id = ${id} AND listing_id = ${listing.id}`;
      }
    });
    res.json({ listing: await fullListing(listing.id) });
  }
);

r.delete('/listings/:id/images/:imageId', validate({ params: z.object({ id: zId, imageId: zId }) }), async (req, res) => {
  const { listing } = await ownListing(req, req.v.params.id);
  const [row] = await sql`DELETE FROM market_listing_images WHERE id = ${req.v.params.imageId} AND listing_id = ${listing.id} RETURNING storage_key`;
  if (!row) throw notFound();
  await storage.delete(row.storage_key);
  res.json({ listing: await fullListing(listing.id) });
});

// ——— شهادات ومستندات الإعلان (ملفات خاصة) ———
r.post(
  '/listings/:id/documents',
  limits.upload,
  validate({ params: z.object({ id: zId }) }),
  documentUpload({ field: 'file', maxSizeMb: 10 }),
  async (req, res) => {
    const meta = parseOrThrow(z.object({ title: zText(2, 80) }), req.body);
    assertNoContactInfo({ title: meta.title });
    if (!req.file) throw badRequest('file_required');
    const { listing } = await ownListing(req, req.v.params.id);
    if (listing.status === 'removed') throw new HttpError(403, 'listing_removed');
    // عنوان الشهادة يطلع للعامة: نفس فحص المواد الممنوعة، والإعلان المنشور يرجع للمراجعة مثل الصور الجديدة
    const banned = await checkProhibited([meta.title]);
    if (banned.blocked.length) throw new HttpError(422, 'prohibited_item', { terms: banned.blocked });
    const settings = await marketSettings();
    const [{ n }] = await sql`SELECT COUNT(*)::int AS n FROM market_listing_documents WHERE listing_id = ${listing.id}`;
    if (n >= 5) throw conflict('documents_limit');
    const saved = await saveCompanyDocument(req.file.buffer, { folder: 'market-docs' });
    try {
      await sql`
        INSERT INTO market_listing_documents (listing_id, title, storage_key, mime, size_bytes, sha256, scan_status)
        VALUES (${listing.id}, ${meta.title}, ${saved.key}, ${saved.mime}, ${saved.size}, ${saved.sha256}, ${saved.scanStatus})`;
    } catch (err) {
      await storage.delete(saved.key);
      throw err;
    }
    if (settings.requireListingReview && ['published', 'paused', 'sold_out'].includes(listing.status)) {
      await sql`
        UPDATE market_listings SET status = 'pending_review', status_reason = 'edited', submitted_at = now(), updated_at = now()
        WHERE id = ${listing.id} AND status IN ('published', 'paused', 'sold_out')`;
    }
    await audit(req, 'market.listing_document_uploaded', { targetType: 'market_listing', targetId: listing.id });
    res.status(201).json({ listing: await fullListing(listing.id) });
  }
);

r.delete('/listings/:id/documents/:docId', validate({ params: z.object({ id: zId, docId: zId }) }), async (req, res) => {
  const { listing } = await ownListing(req, req.v.params.id);
  const [row] = await sql`DELETE FROM market_listing_documents WHERE id = ${req.v.params.docId} AND listing_id = ${listing.id} RETURNING storage_key`;
  if (!row) throw notFound();
  await storage.delete(row.storage_key);
  res.json({ listing: await fullListing(listing.id) });
});

// ——— حساب استلام المستحقات (IBAN مشفّر ولا يُعرض كاملًا أبدًا للواجهة) ———
function accountView(a) {
  if (!a) return null;
  return {
    beneficiaryName: a.beneficiary_name,
    bankName: a.bank_name,
    ibanMasked: `SA•• •••• ${a.iban_last4}`,
    status: a.status,
    reviewNote: a.review_note,
    updatedAt: a.updated_at,
  };
}

r.get('/payout-account', async (req, res) => {
  const company = await getCompany(req);
  res.json({ account: accountView(await one(sql`SELECT * FROM market_payout_accounts WHERE company_id = ${company.id}`)) });
});

r.put(
  '/payout-account',
  limits.write,
  validate({
    body: z.object({
      beneficiaryName: zText(2, 150),
      bankName: zOptText(80),
      iban: z.string().max(40).transform((v, ctx) => {
        const iban = normalizeSaudiIban(v);
        if (!iban) {
          ctx.addIssue({ code: 'custom', message: 'invalid_iban' });
          return z.NEVER;
        }
        return iban;
      }),
    }),
  }),
  async (req, res) => {
    const b = req.v.body;
    const company = await getCompany(req);
    assertCanSell(company);
    const existing = await one(sql`SELECT * FROM market_payout_accounts WHERE company_id = ${company.id}`);
    const same = existing && existing.beneficiary_name === b.beneficiaryName && decrypt(existing.iban_enc) === b.iban && existing.status === 'verified';
    if (!same) {
      await sql`
        INSERT INTO market_payout_accounts (company_id, beneficiary_name, bank_name, iban_enc, iban_last4, status)
        VALUES (${company.id}, ${b.beneficiaryName}, ${b.bankName}, ${encrypt(b.iban)}, ${b.iban.slice(-4)}, 'pending')
        ON CONFLICT (company_id) DO UPDATE SET beneficiary_name = EXCLUDED.beneficiary_name, bank_name = EXCLUDED.bank_name,
          iban_enc = EXCLUDED.iban_enc, iban_last4 = EXCLUDED.iban_last4, status = 'pending', review_note = NULL,
          reviewed_by = NULL, reviewed_at = NULL, updated_at = now()`;
      // أي مستحق جاهز للتحويل يتعلق حتى تُراجع البيانات الجديدة (حماية من تغيير الحساب بعد اختراق)
      await sql`
        UPDATE market_payouts SET status = 'on_hold', hold_reason = 'payout_account_unverified', updated_at = now()
        WHERE company_id = ${company.id}
          AND (status = 'pending' OR (status = 'on_hold' AND hold_reason = 'payout_account_missing'))`;
      await marketLog(sql, { entityType: 'account', entityId: company.id, actorId: req.user.id, actorRole: 'seller', action: 'payout_account_submitted', ip: req.ip, data: { last4: b.iban.slice(-4) } });
      await notifyAdmins('market_payout_account_submitted', { company: company.name }, '/admin/market/payouts', { email: true });
    } else {
      await sql`UPDATE market_payout_accounts SET bank_name = ${b.bankName}, updated_at = now() WHERE company_id = ${company.id}`;
    }
    await audit(req, 'market.payout_account_updated', { targetType: 'company', targetId: company.id, meta: { last4: b.iban.slice(-4), reverify: !same } });
    res.json({ account: accountView(await one(sql`SELECT * FROM market_payout_accounts WHERE company_id = ${company.id}`)) });
  }
);

r.get('/payouts', validate({ query: z.object({ page: zPage }) }), async (req, res) => {
  const company = await getCompany(req);
  const size = 30;
  const rows = await sql`
    SELECT p.*, o.ref AS order_ref FROM market_payouts p JOIN market_orders o ON o.id = p.order_id
    WHERE p.company_id = ${company.id} ORDER BY p.id DESC LIMIT ${size} OFFSET ${(req.v.query.page - 1) * size}`;
  res.json({
    payouts: rows.map((p) => ({
      id: p.id,
      orderRef: p.order_ref,
      amount: toSar(p.amount_halalas),
      status: p.status,
      holdReason: p.hold_reason,
      reference: p.reference,
      ibanLast4: p.iban_last4,
      paidAt: p.paid_at,
      createdAt: p.created_at,
    })),
  });
});

export default r;
