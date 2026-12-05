import { Router } from 'express';
import { sql, one } from '../db/index.js';
import { HttpError, notFound, forbidden, badRequest, conflict } from '../lib/errors.js';
import { validate, parseOrThrow, z, zText, zOptText, optional, zId, zPage, zBool } from '../lib/validation.js';
import { roundQty } from '../lib/money.js';
import { escapeLike } from '../lib/text.js';
import { audit } from '../lib/audit.js';
import { requireAuth, requireVerifiedEmail } from '../middleware/auth.js';
import { documentUpload, imageUpload } from '../middleware/upload.js';
import { limits } from '../middleware/security.js';
import { publicUrl, storage, thumbUrl, thumbKey } from '../integrations/storage.js';
import { moyasarConfigured } from '../integrations/moyasar.js';
import { saveCompanyDocument, sendPrivateFile, saveImage } from '../services/media.js';
import { findCity, findArea } from '../services/catalog.js';
import { notifyAdmins } from '../services/notifications.js';
import { screenChatPhoto } from '../services/chatGuard.js';
import { marketSettings } from '../services/marketSettings.js';
import {
  UNITS, CONDITIONS, MARKET_SORTS, categoryTree, findMarketCategory, searchListings, listingCard, listingSelect, publicListingWhere, assertNoContactInfo, assertCanBuy, raiseFlag,
} from '../services/market.js';
import {
  loadOrderFor, orderView, orderListItem, orderListSelect, createInquiry, performAction, createOrderCheckout, verifyMarketPayment, OPEN_STATUSES,
} from '../services/marketOrders.js';
import { DISPUTE_REASONS, openDispute, loadDisputeFor, disputeView, addDisputeEntry, withdrawDispute } from '../services/marketDisputes.js';
import { loadThreadFor, threadView, markRead, listThreads, postMessage, startThread, unreadThreadsCount } from '../services/marketMessages.js';
import { dedupe } from '../middleware/dedupe.js';
import wantedRoutes from './marketWanted.js';

// فزعة ماركت — التصفح متاح بدون تسجيل. الشراء والمراسلة والحفظ والبلاغات تتطلب حسابًا مؤكدًا.
// المشتري والبائع يُحددان دائمًا من الجلسة وملكية السجل في قاعدة البيانات — لا يُقبل أي معرّف مستخدم أو شركة من الواجهة.
const r = Router();

async function marketEnabled(req, _res, next) {
  if (req.path === '/meta') return next();
  const s = await marketSettings();
  if (!s.enabled && req.user?.role !== 'admin') return next(new HttpError(403, 'feature_disabled', { feature: 'market' }));
  next();
}
r.use(marketEnabled);
// "مطلوب": المشتري يكتب وش يبي (routes/marketWanted.js)
r.use('/wanted', wantedRoutes);

r.get('/meta', async (_req, res) => {
  const s = await marketSettings();
  res.json({
    enabled: s.enabled,
    categories: await categoryTree(),
    units: UNITS,
    conditions: CONDITIONS,
    commissionPercent: s.commissionPercent,
    contactReveal: s.contactReveal,
    autoCompleteDays: s.autoCompleteDays,
    paymentWindowHours: s.paymentWindowHours,
    minOrderAmount: s.minOrderAmount,
    maxOnlinePaymentAmount: s.maxOnlinePaymentAmount,
    paymentsAvailable: moyasarConfigured(),
    bankTransferEnabled: s.bankTransferEnabled,
    requireListingReview: s.requireListingReview,
    rulesAr: s.rulesAr,
    rulesEn: s.rulesEn,
  });
});

// ——— البحث والتصفح ———
const slugOrId = z.string().trim().regex(/^[a-z0-9-]{1,50}$/);
const searchSchema = z.object({
  q: z.string().trim().max(100).optional(),
  category: slugOrId.optional(),
  city: slugOrId.optional(),
  minQty: optional(z.coerce.number().positive().max(1e9)),
  priceMin: optional(z.coerce.number().min(0).max(10_000_000)),
  priceMax: optional(z.coerce.number().min(0).max(10_000_000)),
  condition: optional(z.enum(CONDITIONS)),
  unit: optional(z.enum(UNITS)),
  verified: zBool.optional(),
  available: zBool.optional(),
  negotiable: zBool.optional(),
  delivery: optional(z.enum(['pickup', 'delivery'])),
  sort: z.enum(MARKET_SORTS).default('relevant'),
  lat: optional(z.coerce.number().min(15).max(33)),
  lng: optional(z.coerce.number().min(34).max(57)),
  page: zPage,
});

r.get('/listings', limits.search, validate({ query: searchSchema }), async (req, res) => {
  res.json(await searchListings(req.v.query, { userId: req.user?.id ?? null }));
});

/** الإعلان: علني إن كان منشورًا (أو نفدت كميته) والبائع موثّق — المالك والإدارة يرون أي حالة */
async function loadVisibleListing(req, id, q = sql) {
  const row = await one(q`
    SELECT ${listingSelect(q)}, co.owner_id, co.city_id AS company_city_id, co.verified_at AS company_verified_at
    FROM market_listings l JOIN companies co ON co.id = l.company_id
    WHERE l.id = ${id}`);
  if (!row) throw notFound();
  const isOwner = req.user && row.owner_id === req.user.id;
  const isAdmin = req.user?.role === 'admin';
  const publicOk = ['published', 'sold_out'].includes(row.status) && row.company_status === 'verified' && !row.company_market_suspended_at;
  if (!publicOk && !isOwner && !isAdmin) throw notFound();
  return { row, isOwner, isAdmin, publicOk };
}

r.get('/listings/:id', validate({ params: z.object({ id: zId }) }), async (req, res) => {
  const { row, isOwner, publicOk } = await loadVisibleListing(req, req.v.params.id);
  const [images, documents, stats, similar, fav, thread] = await Promise.all([
    sql`SELECT id, storage_key, width, height FROM market_listing_images WHERE listing_id = ${row.id} ORDER BY sort_order, id`,
    sql`SELECT id, title, mime, size_bytes FROM market_listing_documents WHERE listing_id = ${row.id} ORDER BY id`,
    one(sql`
      SELECT (SELECT COUNT(*) FROM market_orders WHERE company_id = ${row.company_id} AND status IN ('completed', 'paid_out'))::int AS completed,
             (SELECT COUNT(*) FROM market_listings WHERE company_id = ${row.company_id} AND status = 'published')::int AS active`),
    sql`
      SELECT ${listingSelect(sql)} FROM market_listings l JOIN companies co ON co.id = l.company_id
      WHERE ${publicListingWhere(sql)} AND l.category_id = ${row.category_id} AND l.id <> ${row.id}
      ORDER BY l.published_at DESC LIMIT 4`,
    req.user ? one(sql`SELECT 1 FROM market_favorites WHERE user_id = ${req.user.id} AND listing_id = ${row.id}`) : null,
    req.user ? one(sql`SELECT id FROM market_threads WHERE listing_id = ${row.id} AND buyer_id = ${req.user.id}`) : null,
  ]);
  if (publicOk && !isOwner) await sql`UPDATE market_listings SET views = views + 1 WHERE id = ${row.id}`;
  const card = listingCard(row, { isFavorite: !!fav });
  res.json({
    listing: {
      ...card,
      description: row.description,
      descriptionEn: row.description_en || null,
      descriptionUr: row.description_ur || null,
      specs: row.specs || [],
      deliveryNotes: row.delivery_notes,
      statusReason: isOwner || req.user?.role === 'admin' ? row.status_reason : undefined,
      images: images.map((i) => ({ id: i.id, url: publicUrl(i.storage_key), thumb: thumbUrl(i.storage_key), width: i.width, height: i.height })),
      documents: documents.map((d) => ({ id: d.id, title: d.title, mime: d.mime, size: d.size_bytes })),
      seller: {
        ...card.seller,
        cityId: row.company_city_id,
        memberSince: row.company_verified_at,
        completedOrders: stats.completed,
        activeListings: stats.active,
      },
      views: isOwner ? row.views : undefined,
      isOwner: !!isOwner,
      threadId: thread?.id ?? null,
    },
    similar: similar.map((s) => listingCard(s)),
  });
});

// الشهادات والمستندات: للمستخدمين المسجلين فقط
r.get('/listings/:id/documents/:docId', requireAuth, validate({ params: z.object({ id: zId, docId: zId }) }), async (req, res) => {
  const { row } = await loadVisibleListing(req, req.v.params.id);
  const doc = await one(sql`SELECT * FROM market_listing_documents WHERE id = ${req.v.params.docId} AND listing_id = ${row.id}`);
  if (!doc) throw notFound();
  await sendPrivateFile(res, doc.storage_key, { mime: doc.mime, downloadName: `listing-${row.id}-document-${doc.id}` });
});

// ——— المحفوظات ———
// البحث المحفوظ: يوصلك إشعار (وإيميل) أول ما ينزل إعلان مطابق — services/engagement.js
const alertSchema = z.object({ q: zOptText(100), category: zOptText(80), city: zOptText(80), priceMax: z.coerce.number().positive().max(1e9).nullish() });
async function alertView(row) {
  return { id: row.id, q: row.q, categoryId: row.category_id, cityId: row.city_id, priceMax: row.max_price == null ? null : Number(row.max_price), createdAt: row.created_at };
}
r.get('/alerts', requireAuth, async (req, res) => {
  const rows = await sql`SELECT * FROM market_saved_searches WHERE user_id = ${req.user.id} ORDER BY created_at DESC`;
  res.json({ alerts: await Promise.all(rows.map(alertView)) });
});
r.post('/alerts', requireAuth, requireVerifiedEmail, limits.write, validate({ body: alertSchema }), async (req, res) => {
  const b = req.v.body;
  const category = b.category ? await findMarketCategory(b.category) : null;
  const city = b.city ? await findCity(b.city) : null;
  if (!b.q && !category && !city) throw new HttpError(422, 'validation_failed', { fields: { q: 'alert_needs_filter' } });
  const [{ n }] = await sql`SELECT COUNT(*)::int AS n FROM market_saved_searches WHERE user_id = ${req.user.id}`;
  if (n >= 20) throw conflict('alerts_limit');
  const [row] = await sql`
    INSERT INTO market_saved_searches (user_id, q, category_id, city_id, max_price)
    VALUES (${req.user.id}, ${b.q || null}, ${category?.id ?? null}, ${city?.id ?? null}, ${b.priceMax ?? null}) RETURNING *`;
  res.status(201).json({ alert: await alertView(row) });
});
r.delete('/alerts/:id', requireAuth, validate({ params: z.object({ id: zId }) }), async (req, res) => {
  await sql`DELETE FROM market_saved_searches WHERE id = ${req.v.params.id} AND user_id = ${req.user.id}`;
  res.json({ ok: true });
});

r.get('/favorites', requireAuth, async (req, res) => {
  const rows = await sql`
    SELECT ${listingSelect(sql)} FROM market_favorites f
    JOIN market_listings l ON l.id = f.listing_id JOIN companies co ON co.id = l.company_id
    WHERE f.user_id = ${req.user.id}
    ORDER BY f.created_at DESC LIMIT 500`;
  res.json({
    listings: rows.map((row) => {
      const available = ['published', 'sold_out'].includes(row.status) && row.company_status === 'verified' && !row.company_market_suspended_at;
      return listingCard(row, { isFavorite: true, unavailable: !available });
    }),
  });
});

r.post('/listings/:id/favorite', requireAuth, requireVerifiedEmail, limits.write, validate({ params: z.object({ id: zId }) }), async (req, res) => {
  await loadVisibleListing(req, req.v.params.id);
  const [{ n }] = await sql`SELECT COUNT(*)::int AS n FROM market_favorites WHERE user_id = ${req.user.id}`;
  if (n >= 500) throw conflict('favorites_limit');
  await sql`
    INSERT INTO market_favorites (user_id, listing_id, saved_price_halalas)
    SELECT ${req.user.id}, l.id, l.unit_price_halalas FROM market_listings l WHERE l.id = ${req.v.params.id}
    ON CONFLICT DO NOTHING`;
  res.json({ isFavorite: true });
});

r.delete('/listings/:id/favorite', requireAuth, validate({ params: z.object({ id: zId }) }), async (req, res) => {
  await sql`DELETE FROM market_favorites WHERE user_id = ${req.user.id} AND listing_id = ${req.v.params.id}`;
  res.json({ isFavorite: false });
});

// ——— طلب شراء / استفسار ———
const qty = z.coerce.number().positive().max(1e9).transform(roundQty).pipe(z.number().positive());
const inquirySchema = z
  .object({
    quantity: qty,
    fulfillment: z.enum(['pickup', 'delivery']),
    deliveryCityId: optional(zId),
    deliveryAreaId: optional(zId),
    deliveryAddress: zOptText(300),
    proposedUnitPrice: optional(z.coerce.number().positive().max(10_000_000)),
    note: zOptText(1000),
  })
  .superRefine((v, ctx) => {
    if (v.fulfillment === 'delivery' && !v.deliveryCityId) ctx.addIssue({ code: 'custom', path: ['deliveryCityId'], message: 'required' });
  });

r.post(
  '/listings/:id/inquiries',
  requireAuth,
  requireVerifiedEmail,
  limits.marketOrder,
  validate({ params: z.object({ id: zId }), body: inquirySchema }),
  dedupe(),
  async (req, res) => {
    const b = req.v.body;
    if (b.fulfillment === 'delivery') {
      if (!(await findCity(b.deliveryCityId))) throw new HttpError(422, 'validation_failed', { fields: { deliveryCityId: 'invalid' } });
      if (b.deliveryAreaId && !(await findArea(b.deliveryCityId, b.deliveryAreaId))) throw new HttpError(422, 'validation_failed', { fields: { deliveryAreaId: 'invalid' } });
    }
    assertNoContactInfo({ note: b.note, deliveryAddress: b.deliveryAddress });
    const order = await createInquiry({ user: req.user, listingId: req.v.params.id, body: b, ip: req.ip });
    await audit(req, 'market.inquiry_created', { targetType: 'market_order', targetId: order.id, meta: { ref: order.ref } });
    res.status(201).json({ ref: order.ref });
  }
);

// ——— الطلبات (للمشتري والبائع) ———
const listSchema = z.object({
  role: z.enum(['buyer', 'seller']).default('buyer'),
  status: z.enum(['open', 'action', 'completed', 'closed', 'all']).default('all'),
  // بحث برقم الطلب أو المادة أو اسم الطرف الثاني، وترتيب: آخر تحديث، الأحدث، الأعلى قيمة
  q: zOptText(60),
  sort: z.enum(['updated', 'newest', 'total_desc', 'total_asc']).default('updated'),
  page: zPage,
});

r.get('/orders', requireAuth, validate({ query: listSchema }), async (req, res) => {
  const { role, status, q, sort, page } = req.v.query;
  let scope;
  if (role === 'seller') {
    const company = await one(sql`SELECT id FROM companies WHERE owner_id = ${req.user.id}`);
    if (!company) return res.json({ total: 0, page, pageSize: 20, orders: [] });
    scope = sql`o.company_id = ${company.id}`;
  } else {
    scope = sql`o.buyer_id = ${req.user.id}`;
  }
  const needsAction =
    role === 'seller'
      ? sql`o.status IN ('inquiry', 'paid', 'processing', 'ready')`
      : sql`o.status IN ('order_created', 'payment_pending', 'ready', 'delivered')`;
  const filter = {
    open: sql`AND o.status IN ${sql(OPEN_STATUSES)}`,
    action: sql`AND ${needsAction}`,
    completed: sql`AND o.status IN ('completed', 'paid_out')`,
    closed: sql`AND o.status IN ('cancelled', 'refunded')`,
    all: sql``,
  }[status];
  const term = q ? `%${escapeLike(q.toLowerCase())}%` : null;
  const search = term
    ? sql`AND (lower(o.ref) LIKE ${term}
        OR EXISTS (SELECT 1 FROM market_order_items it WHERE it.order_id = o.id AND lower(it.title) LIKE ${term})
        ${role === 'seller' ? sql`` : sql`OR EXISTS (SELECT 1 FROM users bu WHERE bu.id = o.buyer_id AND lower(bu.name) LIKE ${term})`}
        OR EXISTS (SELECT 1 FROM companies sc WHERE sc.id = o.company_id AND lower(sc.name) LIKE ${term}))`
    : sql``;
  const order = { updated: sql`o.updated_at DESC`, newest: sql`o.created_at DESC`, total_desc: sql`o.total_halalas DESC`, total_asc: sql`o.total_halalas ASC` }[sort];
  const size = 20;
  const [{ n: total }] = await sql`SELECT COUNT(*)::int AS n FROM market_orders o WHERE ${scope} ${filter} ${search}`;
  const rows = await sql`
    SELECT ${orderListSelect(sql)}
    FROM market_orders o JOIN companies co ON co.id = o.company_id JOIN users u ON u.id = o.buyer_id
    LEFT JOIN companies bc ON bc.id = o.buyer_company_id AND bc.status = 'verified'
    WHERE ${scope} ${filter} ${search}
    ORDER BY ${order}, o.id DESC LIMIT ${size} OFFSET ${(page - 1) * size}`;
  res.json({ total, page, pageSize: size, orders: rows.map((row) => orderListItem(row, role)) });
});

const zOrderRef = z.string().regex(/^MK-[23456789A-HJKMNP-Z]{8}$/);

r.get('/orders/:ref', requireAuth, validate({ params: z.object({ ref: zOrderRef }) }), async (req, res) => {
  const { order, side } = await loadOrderFor(req.user, req.v.params.ref);
  res.json({ order: await orderView(order, side) });
});

const actionSchema = z.object({
  action: z.enum(['confirm', 'decline', 'cancel', 'start_processing', 'mark_ready', 'mark_delivered', 'confirm_receipt']),
  unitPrice: optional(z.coerce.number().positive().max(10_000_000)),
  deliveryFee: optional(z.coerce.number().min(0).max(1_000_000)),
  note: zOptText(1000),
  reason: zOptText(500),
});

r.post(
  '/orders/:ref/actions',
  requireAuth,
  requireVerifiedEmail,
  limits.marketWrite,
  validate({ params: z.object({ ref: zOrderRef }), body: actionSchema }),
  async (req, res) => {
    const b = req.v.body;
    // الملاحظات تظهر للطرف الآخر — نفس حماية التواصل
    assertNoContactInfo({ note: b.note, reason: b.reason });
    await performAction({ user: req.user, ref: req.v.params.ref, action: b.action, body: b, ip: req.ip });
    await audit(req, `market.order_${b.action}`, { targetType: 'market_order', meta: { ref: req.v.params.ref } });
    const { order, side } = await loadOrderFor(req.user, req.v.params.ref);
    res.json({ order: await orderView(order, side) });
  }
);

r.post('/orders/:ref/checkout', requireAuth, requireVerifiedEmail, limits.checkout, validate({ params: z.object({ ref: zOrderRef }) }), async (req, res) => {
  await assertCanBuy(req.user);
  const result = await createOrderCheckout({ user: req.user, ref: req.v.params.ref, ip: req.ip });
  await audit(req, 'market.checkout_created', { targetType: 'market_order', meta: { ref: req.v.params.ref, payment: result.ref, reused: result.reused } });
  res.json({ ref: result.ref, url: result.url });
});

r.post(
  '/orders/:ref/payments/:pref/verify',
  requireAuth,
  limits.write,
  validate({ params: z.object({ ref: zOrderRef, pref: z.string().regex(/^MP-[23456789A-HJKMNP-Z]{10}$/) }) }),
  async (req, res) => {
    const { order, side } = await loadOrderFor(req.user, req.v.params.ref);
    if (side !== 'buyer' && side !== 'admin') throw notFound();
    const payment = await one(sql`SELECT * FROM market_payments WHERE ref = ${req.v.params.pref} AND order_id = ${order.id} AND kind = 'charge'`);
    if (!payment) throw notFound();
    const result = await verifyMarketPayment(payment);
    const fresh = await loadOrderFor(req.user, req.v.params.ref);
    res.json({ status: result.status, error: result.error || null, order: await orderView(fresh.order, fresh.side) });
  }
);

// ——— النزاعات ———
const disputeSchema = z.object({
  reason: z.enum(DISPUTE_REASONS),
  description: zText(20, 4000),
  requestedRefund: optional(z.coerce.number().positive().max(10_000_000)),
});

r.post(
  '/orders/:ref/dispute',
  requireAuth,
  requireVerifiedEmail,
  limits.report,
  validate({ params: z.object({ ref: zOrderRef }), body: disputeSchema }),
  async (req, res) => {
    const dispute = await openDispute({ user: req.user, ref: req.v.params.ref, body: req.v.body, ip: req.ip });
    await audit(req, 'market.dispute_opened', { targetType: 'market_dispute', targetId: dispute.id, meta: { ref: dispute.ref, order: req.v.params.ref } });
    res.status(201).json({ ref: dispute.ref });
  }
);

const zDisputeRef = z.string().regex(/^MD-[23456789A-HJKMNP-Z]{8}$/);

r.get('/disputes/:ref', requireAuth, validate({ params: z.object({ ref: zDisputeRef }) }), async (req, res) => {
  const { dispute, side } = await loadDisputeFor(req.user, req.v.params.ref);
  res.json({ dispute: await disputeView(dispute, side) });
});

r.post(
  '/disputes/:ref/notes',
  requireAuth,
  requireVerifiedEmail,
  limits.marketWrite,
  validate({ params: z.object({ ref: zDisputeRef }), body: z.object({ body: zText(2, 4000) }) }),
  async (req, res) => {
    await addDisputeEntry({ user: req.user, ref: req.v.params.ref, body: req.v.body.body, ip: req.ip });
    const { dispute, side } = await loadDisputeFor(req.user, req.v.params.ref);
    res.status(201).json({ dispute: await disputeView(dispute, side) });
  }
);

r.post(
  '/disputes/:ref/evidence',
  requireAuth,
  requireVerifiedEmail,
  limits.upload,
  validate({ params: z.object({ ref: zDisputeRef }) }),
  documentUpload({ field: 'file', maxSizeMb: 10 }),
  async (req, res) => {
    const meta = parseOrThrow(z.object({ note: zOptText(1000) }), req.body);
    if (!req.file) throw badRequest('file_required');
    // التحقق من الصلاحية قبل معالجة الملف وتخزينه
    await loadDisputeFor(req.user, req.v.params.ref);
    const saved = await saveCompanyDocument(req.file.buffer, { folder: 'disputes' });
    try {
      await addDisputeEntry({ user: req.user, ref: req.v.params.ref, body: meta.note, file: saved, ip: req.ip });
    } catch (err) {
      await storage.delete(saved.key);
      throw err;
    }
    const { dispute, side } = await loadDisputeFor(req.user, req.v.params.ref);
    res.status(201).json({ dispute: await disputeView(dispute, side) });
  }
);

r.get('/disputes/:ref/entries/:id/file', requireAuth, validate({ params: z.object({ ref: zDisputeRef, id: zId }) }), async (req, res) => {
  const { dispute, side } = await loadDisputeFor(req.user, req.v.params.ref);
  const entry = await one(sql`SELECT * FROM market_dispute_entries WHERE id = ${req.v.params.id} AND dispute_id = ${dispute.id} AND storage_key IS NOT NULL`);
  // ملف الدليل لصاحبه وللإدارة بس (الطرف الثاني ما يفتحه)
  if (!entry || (side !== 'admin' && entry.author_side !== side)) throw notFound();
  await sendPrivateFile(res, entry.storage_key, { mime: entry.mime, downloadName: `${dispute.ref}-evidence-${entry.id}` });
});

r.post('/disputes/:ref/withdraw', requireAuth, limits.write, validate({ params: z.object({ ref: zDisputeRef }) }), async (req, res) => {
  await withdrawDispute({ user: req.user, ref: req.v.params.ref, ip: req.ip });
  await audit(req, 'market.dispute_withdrawn', { targetType: 'market_dispute', meta: { ref: req.v.params.ref } });
  const { dispute, side } = await loadDisputeFor(req.user, req.v.params.ref);
  res.json({ dispute: await disputeView(dispute, side) });
});

// ——— المحادثات ———
r.get('/threads', requireAuth, async (req, res) => {
  res.json({ threads: await listThreads(req.user) });
});

r.get('/unread', requireAuth, async (req, res) => {
  res.json({ messages: await unreadThreadsCount(req.user.id) });
});

r.get('/threads/:id', requireAuth, validate({ params: z.object({ id: zId }) }), async (req, res) => {
  const { thread, side } = await loadThreadFor(req.user, req.v.params.id);
  await markRead(thread, side);
  res.json({ thread: await threadView(thread, side) });
});

const messageSchema = z.object({ body: zText(1, 2000) });

// رسالة نص أو صورة (صورة المادة، فاتورة، مكان الاستلام...) — الصور ملفات خاصة لطرفي المحادثة
r.post(
  '/threads/:id/messages',
  requireAuth,
  requireVerifiedEmail,
  limits.marketMessage,
  validate({ params: z.object({ id: zId }) }),
  imageUpload({ field: 'photo', maxFiles: 1, maxSizeMb: 8 }),
  async (req, res) => {
    const body = parseOrThrow(z.object({ body: zOptText(2000) }), req.body || {}).body || '';
    if (!body && !req.file) throw new HttpError(422, 'validation_failed', { fields: { body: 'required' } });
    const { thread, side } = await loadThreadFor(req.user, req.v.params.id);
    if (req.file) {
      await screenChatPhoto(req.file.buffer, {
        user: req.user.id,
        onBlocked: (found) => raiseFlag({ userId: req.user.id, companyId: side === 'seller' ? thread.company_id : null, kind: 'contact_info_attempt', severity: 'high', threadId: thread.id, listingId: thread.listing_id, data: { side, kinds: ['photo'], excerpt: `[صورة] ${found}`.slice(0, 160) } }),
      });
    }
    const image = req.file ? await saveImage(req.file.buffer, 'market-messages', { visibility: 'private', maxSize: 1600, thumb: true }) : null;
    try {
      const message = await postMessage({ user: req.user, thread, side, body, imageKey: image?.key ?? null });
      res.status(201).json({ message });
    } catch (err) {
      if (image) {
        await storage.delete(image.key);
        await storage.delete(thumbKey(image.key));
      }
      throw err;
    }
  }
);

r.get(
  '/threads/:id/messages/:mid/photo',
  requireAuth,
  validate({ params: z.object({ id: zId, mid: zId }), query: z.object({ size: z.enum(['full', 'thumb']).default('full') }) }),
  async (req, res) => {
    const { thread } = await loadThreadFor(req.user, req.v.params.id);
    const m = await one(sql`SELECT image_key, hidden_at FROM market_messages WHERE id = ${req.v.params.mid} AND thread_id = ${thread.id}`);
    if (!m?.image_key || m.hidden_at) throw notFound();
    const key = req.v.query.size === 'thumb' ? thumbKey(m.image_key) : m.image_key;
    try {
      await sendPrivateFile(res, key, { mime: 'image/webp' });
    } catch (err) {
      if (key !== m.image_key && err.status === 404) return sendPrivateFile(res, m.image_key, { mime: 'image/webp' });
      throw err;
    }
  }
);

// أول رسالة من صفحة الإعلان (تنشئ المحادثة أو تكملها)
r.post(
  '/listings/:id/messages',
  requireAuth,
  requireVerifiedEmail,
  limits.marketMessage,
  validate({ params: z.object({ id: zId }), body: messageSchema }),
  async (req, res) => {
    const { row, publicOk } = await loadVisibleListing(req, req.v.params.id);
    if (!publicOk) throw new HttpError(409, 'listing_unavailable');
    const threadId = await startThread({ user: req.user, listing: row });
    const { thread, side } = await loadThreadFor(req.user, threadId);
    const message = await postMessage({ user: req.user, thread, side, body: req.v.body.body });
    res.status(201).json({ threadId, message });
  }
);

// ——— البلاغات ———
const reportSchema = z
  .object({
    targetType: z.enum(['listing', 'message', 'order']),
    listingId: optional(zId),
    messageId: optional(zId),
    orderRef: optional(zOrderRef),
    reason: z.enum(['prohibited_item', 'fraud', 'misleading', 'counterfeit', 'contact_bypass', 'abuse', 'spam', 'other']),
    details: zOptText(2000),
  })
  .superRefine((v, ctx) => {
    const need = { listing: 'listingId', message: 'messageId', order: 'orderRef' }[v.targetType];
    if (!v[need]) ctx.addIssue({ code: 'custom', path: [need], message: 'required' });
  });

r.post('/reports', requireAuth, requireVerifiedEmail, limits.report, validate({ body: reportSchema }), async (req, res) => {
  const b = req.v.body;
  const target = { listingId: null, messageId: null, orderId: null, reportedUserId: null, companyId: null };
  if (b.targetType === 'listing') {
    const { row, isOwner } = await loadVisibleListing(req, b.listingId);
    if (isOwner) throw forbidden('cannot_report_own');
    Object.assign(target, { listingId: row.id, companyId: row.company_id, reportedUserId: row.owner_id });
  } else if (b.targetType === 'message') {
    const m = await one(sql`SELECT id, thread_id, sender_id, sender_side FROM market_messages WHERE id = ${b.messageId}`);
    if (!m) throw notFound();
    const { thread, side } = await loadThreadFor(req.user, m.thread_id);
    if (side === 'admin' || m.sender_side === side || m.sender_side === 'system') throw forbidden();
    Object.assign(target, { messageId: m.id, reportedUserId: m.sender_id, companyId: thread.company_id, listingId: thread.listing_id });
  } else {
    const { order, side } = await loadOrderFor(req.user, b.orderRef);
    if (side === 'admin') throw forbidden();
    Object.assign(target, { orderId: order.id, companyId: order.company_id, reportedUserId: side === 'buyer' ? order.seller_owner_id : order.buyer_id });
  }
  try {
    const [row] = await sql`
      INSERT INTO market_reports (reporter_id, target_type, listing_id, message_id, order_id, reported_user_id, company_id, reason, details)
      VALUES (${req.user.id}, ${b.targetType}, ${target.listingId}, ${target.messageId}, ${target.orderId}, ${target.reportedUserId},
              ${target.companyId}, ${b.reason}, ${b.details})
      RETURNING id`;
    await audit(req, 'market.report_created', { targetType: 'market_report', targetId: row.id, meta: { target: b.targetType, reason: b.reason } });
  } catch (err) {
    if (err?.code === '23505') throw conflict('report_exists');
    throw err;
  }
  await notifyAdmins('market_report_new', { target: b.targetType }, '/admin/market/reports', { email: false });
  res.status(201).json({ ok: true });
});

export default r;
