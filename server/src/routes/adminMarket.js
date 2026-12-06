import { Router } from 'express';
import { sql, one } from '../db/index.js';
import { HttpError, notFound, conflict } from '../lib/errors.js';
import { validate, z, zText, zOptText, optional, zId, zPage } from '../lib/validation.js';
import { escapeLike, normalizeArabic } from '../lib/text.js';
import { decrypt } from '../lib/crypto.js';
import { toSar } from '../lib/money.js';
import { audit } from '../lib/audit.js';
import { requireAdmin, requireRecentMfa } from '../middleware/auth.js';
import { limits } from '../middleware/security.js';
import { publicUrl } from '../integrations/storage.js';
import { notify } from '../services/notifications.js';
import { refundForIssue, releaseRequestPayment } from '../services/requestPayments.js';
import { marketSettings, saveMarketSettings, MARKET_SETTINGS_SCHEMA } from '../services/marketSettings.js';
import {
  CONDITIONS, categoryView, marketCategories, invalidateMarketCategories, invalidateProhibitedTerms, refreshListingSearch, marketLog,
  listingCard, listingSelect, assertNoContactInfo,
} from '../services/market.js';
import {
  ORDER_STATUSES, orderView, orderListItem, orderListSelect, recordBankTransfer, issueRefund, completeOrder, markPayoutPaid, releaseAccountHolds,
} from '../services/marketOrders.js';
import { adminDisputeAction, disputeView } from '../services/marketDisputes.js';
import { loadThreadFor, threadView } from '../services/marketMessages.js';
import { requireMarketScope } from '../middleware/adminScopes.js';

// إدارة فزعة ماركت — كل إجراء هنا يُسجل في audit_logs العام وفي market_audit_logs.
// العمليات المالية (استرداد، تسجيل تحويل، صرف مستحقات، اعتماد حساب بنكي، حسم نزاع، العمولة) تتطلب تأكيد هوية حديث (requireRecentMfa).
const r = Router();
r.use(requireAdmin);
r.use(limits.admin);
r.use(requireMarketScope);

const SIZE = 25;
const like = (q) => `%${escapeLike(q)}%`;
const offset = (page) => (page - 1) * SIZE;

// ——— نظرة عامة وتحليلات (أرقام حقيقية فقط) ———
r.get('/overview', async (_req, res) => {
  const [t] = await sql`
    SELECT
      (SELECT COUNT(*) FROM market_listings WHERE status = 'published')::int AS "listingsPublished",
      (SELECT COUNT(*) FROM market_listings WHERE status = 'pending_review')::int AS "listingsPending",
      (SELECT COUNT(*) FROM market_listings)::int AS "listingsTotal",
      (SELECT COUNT(DISTINCT company_id) FROM market_listings WHERE status = 'published')::int AS "activeSellers",
      (SELECT COUNT(*) FROM market_orders)::int AS "ordersTotal",
      (SELECT COUNT(*) FROM market_orders WHERE status IN ('inquiry', 'order_created', 'payment_pending'))::int AS "ordersPrePayment",
      (SELECT COUNT(*) FROM market_orders WHERE status IN ('paid', 'processing', 'ready', 'delivered'))::int AS "ordersInProgress",
      (SELECT COUNT(*) FROM market_orders WHERE status IN ('completed', 'paid_out'))::int AS "ordersCompleted",
      (SELECT COUNT(*) FROM market_orders WHERE status = 'disputed')::int AS "ordersDisputed",
      (SELECT COALESCE(SUM(total_halalas - refunded_halalas), 0) FROM market_orders WHERE status IN ('completed', 'paid_out'))::bigint AS gmv,
      (SELECT COALESCE(SUM(total_halalas - refunded_halalas), 0) FROM market_orders WHERE status IN ('completed', 'paid_out') AND completed_at >= now() - interval '30 days')::bigint AS "gmv30",
      (SELECT COALESCE(SUM(amount_halalas), 0) FROM market_transactions WHERE type = 'commission')::bigint AS commission,
      (SELECT COALESCE(SUM(amount_halalas), 0) FROM market_transactions WHERE type = 'commission' AND created_at >= now() - interval '30 days')::bigint AS "commission30",
      (SELECT COALESCE(SUM(amount_halalas), 0) FROM market_transactions WHERE type = 'refund' AND created_at >= now() - interval '30 days')::bigint AS "refunds30",
      (SELECT COALESCE(SUM(amount_halalas), 0) FROM market_transactions WHERE type = 'processing_fee')::bigint AS fees,
      (SELECT COALESCE(SUM(amount_halalas), 0) FROM market_payments WHERE kind = 'charge' AND status = 'paid' AND applied
         AND order_id IN (SELECT id FROM market_orders WHERE status IN ('paid', 'processing', 'ready', 'delivered', 'disputed')))::bigint AS "heldFunds",
      (SELECT COALESCE(SUM(amount_halalas), 0) FROM market_payouts WHERE status = 'pending')::bigint AS "payoutsPending",
      (SELECT COUNT(*) FROM market_payouts WHERE status = 'pending')::int AS "payoutsPendingCount",
      (SELECT COUNT(*) FROM market_payouts WHERE status = 'on_hold')::int AS "payoutsOnHold",
      (SELECT COUNT(*) FROM market_payout_accounts WHERE status = 'pending')::int AS "accountsPending",
      (SELECT COUNT(*) FROM market_disputes WHERE status IN ('open', 'under_review', 'awaiting_evidence'))::int AS "disputesOpen",
      (SELECT COUNT(*) FROM market_reports WHERE status IN ('open', 'in_review'))::int AS "reportsOpen",
      (SELECT COUNT(*) FROM market_flags WHERE reviewed_at IS NULL)::int AS "flagsOpen",
      (SELECT COUNT(*) FROM market_flags WHERE reviewed_at IS NULL AND severity = 'high')::int AS "flagsHigh"`;
  const series = await sql`
    SELECT to_char(d, 'YYYY-MM-DD') AS day, COALESCE(x.n, 0)::int AS n, COALESCE(x.gmv, 0)::bigint AS gmv
    FROM generate_series((now() - interval '29 days')::date, now()::date, interval '1 day') d
    LEFT JOIN (
      SELECT created_at::date AS day, COUNT(*) AS n, SUM(CASE WHEN status IN ('completed', 'paid_out') THEN total_halalas - refunded_halalas ELSE 0 END) AS gmv
      FROM market_orders WHERE created_at >= now() - interval '30 days' GROUP BY 1
    ) x ON x.day = d::date ORDER BY d`;
  const topCategories = await sql`
    SELECT c.id, c.name_ar, c.name_en, COUNT(o.id)::int AS orders, COALESCE(SUM(o.total_halalas - o.refunded_halalas), 0)::bigint AS gmv
    FROM market_orders o JOIN market_listings l ON l.id = o.listing_id JOIN market_categories c ON c.id = l.category_id
    WHERE o.status IN ('completed', 'paid_out')
    GROUP BY c.id ORDER BY gmv DESC LIMIT 6`;
  const money = ['gmv', 'gmv30', 'commission', 'commission30', 'refunds30', 'fees', 'heldFunds', 'payoutsPending'];
  const totals = { ...t };
  for (const k of money) totals[k] = toSar(t[k]);
  res.json({
    totals,
    settings: await marketSettings(),
    series: series.map((s) => ({ day: s.day, n: s.n, gmv: toSar(s.gmv) })),
    topCategories: topCategories.map((c) => ({ id: c.id, nameAr: c.name_ar, nameEn: c.name_en, orders: c.orders, gmv: toSar(c.gmv) })),
  });
});

// ——— الإعلانات والمراجعة ———
const LISTING_STATUSES = ['draft', 'pending_review', 'published', 'rejected', 'paused', 'sold_out', 'removed'];

r.get(
  '/listings',
  validate({ query: z.object({ status: optional(z.enum(LISTING_STATUSES)), q: z.string().trim().max(100).optional(), companyId: optional(zId), page: zPage }) }),
  async (req, res) => {
    const { status, q, companyId, page } = req.v.query;
    const where = [sql`TRUE`];
    if (status) where.push(sql`l.status = ${status}`);
    if (companyId) where.push(sql`l.company_id = ${companyId}`);
    if (q) where.push(sql`(l.title ILIKE ${like(q)} OR co.name ILIKE ${like(q)} OR l.id::text = ${q})`);
    const w = where.reduce((a, b) => sql`${a} AND ${b}`);
    const [{ n: total }] = await sql`SELECT COUNT(*)::int AS n FROM market_listings l JOIN companies co ON co.id = l.company_id WHERE ${w}`;
    const rows = await sql`
      SELECT ${listingSelect(sql)} FROM market_listings l JOIN companies co ON co.id = l.company_id
      WHERE ${w} ORDER BY (l.status = 'pending_review') DESC, l.updated_at DESC LIMIT ${SIZE} OFFSET ${offset(page)}`;
    res.json({
      total, page, pageSize: SIZE,
      listings: rows.map((row) => listingCard(row, { statusReason: row.status_reason, flaggedTerms: row.flagged_terms || [], submittedAt: row.submitted_at, updatedAt: row.updated_at })),
    });
  }
);

r.get('/listings/:id', validate({ params: z.object({ id: zId }) }), async (req, res) => {
  const row = await one(sql`SELECT ${listingSelect(sql)} FROM market_listings l JOIN companies co ON co.id = l.company_id WHERE l.id = ${req.v.params.id}`);
  if (!row) throw notFound();
  const [images, documents, history, orders, reports] = await Promise.all([
    sql`SELECT id, storage_key, width, height FROM market_listing_images WHERE listing_id = ${row.id} ORDER BY sort_order, id`,
    sql`SELECT id, title, mime, size_bytes, scan_status FROM market_listing_documents WHERE listing_id = ${row.id} ORDER BY id`,
    sql`SELECT action, from_status, to_status, actor_role, note, created_at FROM market_audit_logs WHERE entity_type = 'listing' AND entity_id = ${row.id} ORDER BY id DESC LIMIT 50`,
    sql`SELECT ref, status, total_halalas, created_at FROM market_orders WHERE listing_id = ${row.id} ORDER BY id DESC LIMIT 20`,
    sql`SELECT id, reason, status, created_at FROM market_reports WHERE listing_id = ${row.id} ORDER BY id DESC LIMIT 20`,
  ]);
  res.json({
    listing: {
      ...listingCard(row),
      description: row.description,
      specs: row.specs || [],
      deliveryNotes: row.delivery_notes,
      pickupAddress: row.pickup_address,
      statusReason: row.status_reason,
      flaggedTerms: row.flagged_terms || [],
      views: row.views,
      submittedAt: row.submitted_at,
      images: images.map((i) => ({ id: i.id, url: publicUrl(i.storage_key) })),
      documents: documents.map((d) => ({ id: d.id, title: d.title, mime: d.mime, size: d.size_bytes, scanStatus: d.scan_status })),
    },
    history: history.map((h) => ({ action: h.action, from: h.from_status, to: h.to_status, actorRole: h.actor_role, note: h.note, createdAt: h.created_at })),
    orders: orders.map((o) => ({ ref: o.ref, status: o.status, total: toSar(o.total_halalas), createdAt: o.created_at })),
    reports: reports.map((x) => ({ id: x.id, reason: x.reason, status: x.status, createdAt: x.created_at })),
  });
});

const MODERATION = {
  approve: { from: ['pending_review'], notice: 'market_listing_approved' },
  reject: { from: ['pending_review', 'published', 'paused', 'sold_out'], to: 'rejected', notice: 'market_listing_rejected', needsReason: true },
  remove: { from: ['draft', 'pending_review', 'published', 'rejected', 'paused', 'sold_out'], to: 'removed', notice: 'market_listing_removed', needsReason: true },
  restore: { from: ['removed', 'rejected'], notice: 'market_listing_approved' },
};

r.post(
  '/listings/:id/moderate',
  validate({ params: z.object({ id: zId }), body: z.object({ action: z.enum(Object.keys(MODERATION)), reason: zOptText(500) }) }),
  async (req, res) => {
    const { action, reason } = req.v.body;
    const result = await moderateListing(req, req.v.params.id, action, reason);
    res.json({ ok: true, status: result.to });
  }
);

// إجراء جماعي على الإعلانات (موافقة، رفض، إزالة، إرجاع)
r.post(
  '/listings/bulk',
  validate({ body: z.object({ ids: z.array(zId).min(1).max(100), action: z.enum(Object.keys(MODERATION)), reason: zOptText(500) }) }),
  async (req, res) => {
    const { ids, action, reason } = req.v.body;
    if (MODERATION[action].needsReason && !reason) throw new HttpError(422, 'validation_failed', { fields: { reason: 'required' } });
    const failed = [];
    let done = 0;
    for (const id of [...new Set(ids)]) {
      try {
        await moderateListing(req, id, action, reason);
        done++;
      } catch (err) {
        failed.push({ id, code: err.code || 'failed' });
      }
    }
    res.json({ done, failed });
  }
);

async function moderateListing(req, id, action, reason) {
    const rule = MODERATION[action];
    if (rule.needsReason && !reason) throw new HttpError(422, 'validation_failed', { fields: { reason: 'required' } });
    const result = await sql.begin(async (tx) => {
      const l = await one(tx`SELECT l.*, co.owner_id FROM market_listings l JOIN companies co ON co.id = l.company_id WHERE l.id = ${id} FOR UPDATE OF l`);
      if (!l) throw notFound();
      if (!rule.from.includes(l.status)) throw new HttpError(409, 'invalid_status', { status: l.status });
      if (action === 'approve' || action === 'restore') {
        const [{ n }] = await tx`SELECT COUNT(*)::int AS n FROM market_listing_images WHERE listing_id = ${l.id}`;
        if (!n) throw new HttpError(409, 'listing_needs_image');
      }
      const to = rule.to || (Number(l.quantity_available) > 0 ? 'published' : 'sold_out');
      await tx`
        UPDATE market_listings SET status = ${to}, status_reason = ${reason ?? null}, reviewed_by = ${req.user.id}, reviewed_at = now(),
          published_at = CASE WHEN ${to} IN ('published', 'sold_out') THEN COALESCE(published_at, now()) ELSE published_at END,
          flagged_terms = CASE WHEN ${action} IN ('approve', 'restore') THEN NULL ELSE flagged_terms END, updated_at = now()
        WHERE id = ${l.id}`;
      await marketLog(tx, { entityType: 'listing', entityId: l.id, actorId: req.user.id, actorRole: 'admin', action: `moderation_${action}`, from: l.status, to, note: reason, ip: req.ip });
      await notify(l.owner_id, rule.notice, { title: l.title, reason }, `/market/seller/listings/${l.id}`, { email: true }, tx);
      return { from: l.status, to };
    });
    await audit(req, `admin.market_listing_${action}`, { targetType: 'market_listing', targetId: id, meta: { ...result, reason } });
    return result;
}

// تعديل محتوى إعلان (تصحيح عنوان أو وصف أو تصنيف) — السعر والكمية يبقيان للبائع
r.patch(
  '/listings/:id',
  validate({
    params: z.object({ id: zId }),
    body: z.object({
      title: zText(4, 120),
      material: zOptText(80),
      description: zText(0, 5000),
      grade: zOptText(60),
      categoryId: zId,
      condition: z.enum(CONDITIONS),
      note: zOptText(300),
    }),
  }),
  async (req, res) => {
    const b = req.v.body;
    const cats = await marketCategories();
    if (!cats.some((c) => c.id === b.categoryId)) throw new HttpError(422, 'validation_failed', { fields: { categoryId: 'invalid' } });
    assertNoContactInfo({ title: b.title, material: b.material, description: b.description, grade: b.grade });
    await sql.begin(async (tx) => {
      const updated = await tx`
        UPDATE market_listings SET title = ${b.title}, material = ${b.material}, description = ${b.description}, grade = ${b.grade},
          category_id = ${b.categoryId}, condition = ${b.condition}, updated_at = now()
        WHERE id = ${req.v.params.id} RETURNING id`;
      if (!updated.count) throw notFound();
      await refreshListingSearch(req.v.params.id, tx);
      await marketLog(tx, { entityType: 'listing', entityId: req.v.params.id, actorId: req.user.id, actorRole: 'admin', action: 'admin_edited', note: b.note, ip: req.ip });
    });
    await audit(req, 'admin.market_listing_edited', { targetType: 'market_listing', targetId: req.v.params.id, meta: { note: b.note } });
    res.json({ ok: true });
  }
);

// ——— الطلبات ———
r.get(
  '/orders',
  validate({ query: z.object({ status: optional(z.enum(ORDER_STATUSES)), q: z.string().trim().max(100).optional(), page: zPage }) }),
  async (req, res) => {
    const { status, q, page } = req.v.query;
    const where = [sql`TRUE`];
    if (status) where.push(sql`o.status = ${status}`);
    if (q) where.push(sql`(o.ref = ${q.toUpperCase()} OR co.name ILIKE ${like(q)} OR u.email ILIKE ${like(q)} OR EXISTS (SELECT 1 FROM market_order_items it WHERE it.order_id = o.id AND it.title ILIKE ${like(q)}))`);
    const w = where.reduce((a, b) => sql`${a} AND ${b}`);
    const base = sql`FROM market_orders o JOIN companies co ON co.id = o.company_id JOIN users u ON u.id = o.buyer_id LEFT JOIN companies bc ON bc.id = o.buyer_company_id`;
    const [{ n: total }] = await sql`SELECT COUNT(*)::int AS n ${base} WHERE ${w}`;
    const rows = await sql`SELECT ${orderListSelect(sql)}, u.email AS buyer_email ${base} WHERE ${w} ORDER BY o.updated_at DESC LIMIT ${SIZE} OFFSET ${offset(page)}`;
    res.json({ total, page, pageSize: SIZE, orders: rows.map((row) => ({ ...orderListItem(row, 'admin'), buyerName: row.buyer_company_name || row.buyer_name, buyerEmail: row.buyer_email })) });
  }
);

const zOrderRef = z.string().regex(/^MK-[23456789A-HJKMNP-Z]{8}$/);

async function adminOrder(ref) {
  const order = await one(sql`SELECT o.*, co.owner_id AS seller_owner_id FROM market_orders o JOIN companies co ON co.id = o.company_id WHERE o.ref = ${ref}`);
  if (!order) throw notFound();
  return order;
}

r.get('/orders/:ref', validate({ params: z.object({ ref: zOrderRef }) }), async (req, res) => {
  const order = await adminOrder(req.v.params.ref);
  const [ledger, payout, flags, buyer] = await Promise.all([
    sql`SELECT type, amount_halalas, note, created_at FROM market_transactions WHERE order_id = ${order.id} ORDER BY id`,
    one(sql`SELECT * FROM market_payouts WHERE order_id = ${order.id}`),
    sql`SELECT id, kind, severity, data, reviewed_at, created_at FROM market_flags WHERE order_id = ${order.id} ORDER BY id DESC`,
    one(sql`SELECT id, name, email, market_suspended_at FROM users WHERE id = ${order.buyer_id}`),
  ]);
  res.json({
    order: await orderView(order, 'admin'),
    buyerAccount: { id: buyer.id, name: buyer.name, email: buyer.email, marketSuspended: !!buyer.market_suspended_at },
    sellerCompanyId: order.company_id,
    ledger: ledger.map((l) => ({ type: l.type, amount: toSar(l.amount_halalas), note: l.note, createdAt: l.created_at })),
    payout: payout ? { id: payout.id, amount: toSar(payout.amount_halalas), status: payout.status, holdReason: payout.hold_reason, reference: payout.reference, paidAt: payout.paid_at } : null,
    flags: flags.map((f) => ({ id: f.id, kind: f.kind, severity: f.severity, data: f.data, reviewed: !!f.reviewed_at, createdAt: f.created_at })),
  });
});

r.post(
  '/orders/:ref/actions',
  requireRecentMfa,
  validate({
    params: z.object({ ref: zOrderRef }),
    body: z.object({
      action: z.enum(['record_bank_payment', 'cancel', 'complete']),
      amount: optional(z.coerce.number().positive().max(10_000_000)),
      reference: zOptText(120),
      note: zOptText(500),
    }),
  }),
  async (req, res) => {
    const b = req.v.body;
    const order = await adminOrder(req.v.params.ref);
    if (b.action === 'record_bank_payment') {
      if (!b.amount || !b.reference) throw new HttpError(422, 'validation_failed', { fields: { ...(!b.amount && { amount: 'required' }), ...(!b.reference && { reference: 'required' }) } });
      await recordBankTransfer({ admin: req.user, ref: order.ref, amount: b.amount, reference: b.reference, note: b.note, ip: req.ip });
    } else if (b.action === 'complete') {
      await sql.begin(async (tx) => {
        const o = await one(tx`SELECT * FROM market_orders WHERE id = ${order.id} FOR UPDATE`);
        if (!['ready', 'delivered'].includes(o.status)) throw new HttpError(409, 'invalid_transition', { status: o.status });
        await completeOrder(tx, o, { actorRole: 'admin', actorId: req.user.id, action: 'admin_completed', note: b.note, ip: req.ip });
      });
    } else {
      if (!b.note) throw new HttpError(422, 'validation_failed', { fields: { note: 'required' } });
      if (['inquiry', 'order_created', 'payment_pending'].includes(order.status)) {
        await sql.begin(async (tx) => {
          const o = await one(tx`SELECT * FROM market_orders WHERE id = ${order.id} FOR UPDATE`);
          if (!['inquiry', 'order_created', 'payment_pending'].includes(o.status)) throw new HttpError(409, 'invalid_transition', { status: o.status });
          await tx`
            UPDATE market_orders SET status = 'cancelled', cancelled_at = now(), cancelled_by = 'admin', cancel_reason = ${b.note},
              payment_status = CASE WHEN payment_status = 'pending' THEN 'unpaid' ELSE payment_status END, updated_at = now()
            WHERE id = ${o.id}`;
          if (o.quantity_reserved) {
            await tx`
              UPDATE market_listings SET quantity_available = quantity_available + ${o.quantity},
                status = CASE WHEN status = 'sold_out' THEN 'published' ELSE status END, updated_at = now()
              WHERE id = ${o.listing_id}`;
            await tx`UPDATE market_orders SET quantity_reserved = false WHERE id = ${o.id}`;
          }
          await marketLog(tx, { entityType: 'order', entityId: o.id, orderId: o.id, actorId: req.user.id, actorRole: 'admin', action: 'admin_cancelled', from: o.status, to: 'cancelled', note: b.note, ip: req.ip });
          await notify(o.buyer_id, 'market_order_cancelled', { ref: o.ref, by: 'admin' }, `/market/orders/${o.ref}`, { email: true }, tx);
          await notify(order.seller_owner_id, 'market_order_cancelled', { ref: o.ref, by: 'admin' }, `/market/orders/${o.ref}`, { email: true }, tx);
        });
      } else if (['paid', 'processing', 'ready', 'delivered'].includes(order.status)) {
        const result = await issueRefund({
          orderId: order.id,
          amount: order.total_halalas - order.refunded_halalas,
          actorId: req.user.id,
          actorRole: 'admin',
          reason: b.note,
          expectStatuses: ['paid', 'processing', 'ready', 'delivered'],
          reference: b.reference,
          ip: req.ip,
          onSuccess: async (tx, o) => {
            await tx`
              UPDATE market_orders SET status = 'refunded', refunded_at = now(), cancelled_at = now(), cancelled_by = 'admin', cancel_reason = ${b.note},
                auto_complete_at = NULL, updated_at = now()
              WHERE id = ${o.id}`;
            if (o.quantity_reserved && ['paid', 'processing'].includes(o.status)) {
              await tx`
                UPDATE market_listings SET quantity_available = quantity_available + ${o.quantity},
                  status = CASE WHEN status = 'sold_out' THEN 'published' ELSE status END, updated_at = now()
                WHERE id = ${o.listing_id}`;
              await tx`UPDATE market_orders SET quantity_reserved = false WHERE id = ${o.id}`;
            }
            await marketLog(tx, { entityType: 'order', entityId: o.id, orderId: o.id, actorId: req.user.id, actorRole: 'admin', action: 'admin_cancelled_refunded', from: o.status, to: 'refunded', note: b.note, ip: req.ip });
          },
        });
        if (!result.ok) throw new HttpError(502, 'refund_failed');
      } else {
        throw new HttpError(409, 'invalid_transition', { status: order.status });
      }
    }
    await audit(req, `admin.market_order_${b.action}`, { targetType: 'market_order', targetId: order.id, meta: { ref: order.ref, reference: b.reference, note: b.note } });
    const fresh = await adminOrder(order.ref);
    res.json({ order: await orderView(fresh, 'admin') });
  }
);

// ——— المدفوعات والعمولات ———
r.get(
  '/payments',
  validate({ query: z.object({ kind: optional(z.enum(['charge', 'refund'])), status: optional(z.enum(['pending', 'paid', 'failed', 'expired', 'cancelled', 'succeeded'])), page: zPage }) }),
  async (req, res) => {
    const { kind, status, page } = req.v.query;
    const where = [sql`TRUE`];
    if (kind) where.push(sql`p.kind = ${kind}`);
    if (status) where.push(sql`p.status = ${status}`);
    const w = where.reduce((a, b) => sql`${a} AND ${b}`);
    const [{ n: total }] = await sql`SELECT COUNT(*)::int AS n FROM market_payments p WHERE ${w}`;
    const rows = await sql`
      SELECT p.*, o.ref AS order_ref FROM market_payments p JOIN market_orders o ON o.id = p.order_id
      WHERE ${w} ORDER BY p.id DESC LIMIT ${SIZE} OFFSET ${offset(page)}`;
    res.json({
      total, page, pageSize: SIZE,
      payments: rows.map((p) => ({
        ref: p.ref, orderRef: p.order_ref, kind: p.kind, amount: toSar(p.amount_halalas), status: p.status, provider: p.provider, testMode: p.test_mode,
        applied: p.applied, fee: toSar(p.fee_halalas), reference: p.reference, failureReason: p.failure_reason, paidAt: p.paid_at, createdAt: p.created_at,
      })),
    });
  }
);

r.get('/commissions', async (_req, res) => {
  const months = await sql`
    SELECT to_char(date_trunc('month', created_at AT TIME ZONE 'Asia/Riyadh'), 'YYYY-MM') AS month,
      SUM(amount_halalas) FILTER (WHERE type = 'buyer_payment')::bigint AS collected,
      SUM(amount_halalas) FILTER (WHERE type = 'refund')::bigint AS refunded,
      SUM(amount_halalas) FILTER (WHERE type = 'commission')::bigint AS commission,
      SUM(amount_halalas) FILTER (WHERE type = 'processing_fee')::bigint AS fees,
      SUM(amount_halalas) FILTER (WHERE type = 'seller_payout')::bigint AS payouts
    FROM market_transactions GROUP BY 1 ORDER BY 1 DESC LIMIT 24`;
  const recent = await sql`
    SELECT o.ref, o.total_halalas, o.refunded_halalas, o.commission_rate_bp, o.commission_halalas, o.seller_amount_halalas, o.processing_fee_halalas, o.completed_at, co.name AS company_name
    FROM market_orders o JOIN companies co ON co.id = o.company_id
    WHERE o.status IN ('completed', 'paid_out') ORDER BY o.completed_at DESC LIMIT 50`;
  res.json({
    months: months.map((m) => ({
      month: m.month, collected: toSar(m.collected || 0), refunded: toSar(m.refunded || 0), commission: toSar(m.commission || 0), fees: toSar(m.fees || 0), payouts: toSar(m.payouts || 0),
    })),
    orders: recent.map((o) => ({
      ref: o.ref, company: o.company_name, total: toSar(o.total_halalas), refunded: toSar(o.refunded_halalas), commissionPercent: o.commission_rate_bp / 100,
      commission: toSar(o.commission_halalas), sellerAmount: toSar(o.seller_amount_halalas), processingFee: toSar(o.processing_fee_halalas), completedAt: o.completed_at,
    })),
  });
});

// ——— مستحقات البائعين وحسابات الاستلام ———
r.get('/payouts', validate({ query: z.object({ status: optional(z.enum(['on_hold', 'pending', 'paid', 'cancelled'])), page: zPage }) }), async (req, res) => {
  const { status, page } = req.v.query;
  const w = status ? sql`p.status = ${status}` : sql`TRUE`;
  const [{ n: total }] = await sql`SELECT COUNT(*)::int AS n FROM market_payouts p WHERE ${w}`;
  const rows = await sql`
    SELECT p.*, o.ref AS order_ref, co.name AS company_name, a.status AS account_status
    FROM market_payouts p JOIN market_orders o ON o.id = p.order_id JOIN companies co ON co.id = p.company_id
    LEFT JOIN market_payout_accounts a ON a.company_id = p.company_id
    WHERE ${w} ORDER BY (p.status = 'pending') DESC, p.id DESC LIMIT ${SIZE} OFFSET ${offset(page)}`;
  res.json({
    total, page, pageSize: SIZE,
    payouts: rows.map((p) => ({
      id: p.id, orderRef: p.order_ref, companyId: p.company_id, company: p.company_name, amount: toSar(p.amount_halalas), status: p.status, holdReason: p.hold_reason,
      accountStatus: p.account_status, ibanLast4: p.iban_last4, reference: p.reference, paidAt: p.paid_at, createdAt: p.created_at,
    })),
  });
});

// ——— مشاكل الدفع اللي وصلت للإدارة (العميل رفض حل الشركة) ———
r.get('/pay-issues', async (_req, res) => {
  const rows = await sql`
    SELECT pi.*, sr.ref, sr.paid_halalas, co.name AS company_name, u.name AS customer_name
    FROM payment_issues pi JOIN service_requests sr ON sr.id = pi.request_id JOIN companies co ON co.id = sr.company_id JOIN users u ON u.id = sr.customer_id
    WHERE pi.status = 'escalated' ORDER BY pi.escalated_at LIMIT 100`;
  res.json({ issues: rows.map((x) => ({ id: x.id, ref: x.ref, reason: x.reason, details: x.details, company: x.company_name, customer: x.customer_name, amount: toSar(x.paid_halalas || 0), createdAt: x.created_at, escalatedAt: x.escalated_at })) });
});
r.post('/pay-issues/:id', requireRecentMfa, validate({ params: z.object({ id: zId }), body: z.object({ decision: z.enum(['refund', 'release']) }) }), async (req, res) => {
  const issue = await one(sql`SELECT * FROM payment_issues WHERE id = ${req.v.params.id} AND status = 'escalated'`);
  if (!issue) throw notFound();
  const ok = req.v.body.decision === 'refund' ? await refundForIssue(issue.request_id) : !!(await releaseRequestPayment(issue.request_id, { force: true }));
  if (!ok) throw new HttpError(409, 'invalid_status');
  await audit(req, `admin.pay_issue_${req.v.body.decision}`, { targetType: 'request', targetId: issue.request_id });
  res.json({ ok: true });
});

// ——— مستحقات الشركات من "ادفع عن طريق فزعة" (طلبات الخدمات) ———
r.get('/service-payouts', validate({ query: z.object({ status: optional(z.enum(['on_hold', 'pending', 'paid'])), page: zPage }) }), async (req, res) => {
  const { status, page } = req.v.query;
  const w = status ? sql`p.status = ${status}` : sql`TRUE`;
  const [{ n: total }] = await sql`SELECT COUNT(*)::int AS n FROM request_payouts p WHERE ${w}`;
  const rows = await sql`
    SELECT p.*, sr.ref AS request_ref, co.name AS company_name, a.status AS account_status
    FROM request_payouts p JOIN service_requests sr ON sr.id = p.request_id JOIN companies co ON co.id = p.company_id
    LEFT JOIN market_payout_accounts a ON a.company_id = p.company_id
    WHERE ${w} ORDER BY (p.status = 'pending') DESC, p.id DESC LIMIT ${SIZE} OFFSET ${offset(page)}`;
  res.json({
    total, page, pageSize: SIZE,
    payouts: rows.map((p) => ({
      id: p.id, orderRef: p.request_ref, companyId: p.company_id, company: p.company_name, amount: toSar(p.amount_halalas), status: p.status, holdReason: p.hold_reason,
      accountStatus: p.account_status, ibanLast4: p.iban_last4, reference: p.reference, paidAt: p.paid_at, createdAt: p.created_at,
    })),
  });
});
r.get('/service-payouts/:id', requireRecentMfa, validate({ params: z.object({ id: zId }) }), async (req, res) => {
  const p = await one(sql`
    SELECT p.*, sr.ref AS request_ref, co.name AS company_name, co.cr_number, co.cr_legal_name, a.beneficiary_name AS acct_name, a.bank_name, a.iban_enc, a.status AS account_status
    FROM request_payouts p JOIN service_requests sr ON sr.id = p.request_id JOIN companies co ON co.id = p.company_id
    LEFT JOIN market_payout_accounts a ON a.company_id = p.company_id
    WHERE p.id = ${req.v.params.id}`);
  if (!p) throw notFound();
  await audit(req, 'admin.service_payout_iban_viewed', { targetType: 'request_payout', targetId: p.id });
  res.json({
    payout: {
      id: p.id, orderRef: p.request_ref, company: p.company_name, crNumber: p.cr_number, crLegalName: p.cr_legal_name, amount: toSar(p.amount_halalas), status: p.status,
      holdReason: p.hold_reason, reference: p.reference, paidAt: p.paid_at,
      account: p.iban_enc ? { beneficiaryName: p.acct_name, bankName: p.bank_name, iban: decrypt(p.iban_enc), status: p.account_status } : null,
    },
  });
});
r.post(
  '/service-payouts/:id',
  requireRecentMfa,
  validate({ params: z.object({ id: zId }), body: z.object({ action: z.enum(['mark_paid', 'hold', 'release']), reference: zOptText(120), note: zOptText(300) }) }),
  async (req, res) => {
    const b = req.v.body;
    await sql.begin(async (tx) => {
      const p = await one(tx`SELECT p.*, sr.ref, c.owner_id FROM request_payouts p JOIN service_requests sr ON sr.id = p.request_id JOIN companies c ON c.id = p.company_id WHERE p.id = ${req.v.params.id} FOR UPDATE OF p`);
      if (!p) throw notFound();
      const acct = await one(tx`SELECT * FROM market_payout_accounts WHERE company_id = ${p.company_id}`);
      if (b.action === 'mark_paid') {
        if (!b.reference) throw new HttpError(422, 'validation_failed', { fields: { reference: 'required' } });
        if (p.status !== 'pending') throw new HttpError(409, 'invalid_status', { status: p.status });
        if (acct?.status !== 'verified') throw new HttpError(409, 'payout_account_unverified');
        await tx`UPDATE request_payouts SET status = 'paid', reference = ${b.reference}, paid_at = now(), processed_by = ${req.user.id}, updated_at = now() WHERE id = ${p.id}`;
        await notify(p.owner_id, 'request_payout_paid', { ref: p.ref, amount: toSar(p.amount_halalas) }, `/company/requests/${p.ref}`, { email: true }, tx);
      } else if (b.action === 'hold') {
        if (p.status !== 'pending') throw new HttpError(409, 'invalid_status', { status: p.status });
        await tx`UPDATE request_payouts SET status = 'on_hold', hold_reason = ${b.note || 'admin_hold'}, updated_at = now() WHERE id = ${p.id}`;
      } else {
        if (p.status !== 'on_hold') throw new HttpError(409, 'invalid_status', { status: p.status });
        if (acct?.status !== 'verified') throw new HttpError(409, 'payout_account_unverified');
        await tx`UPDATE request_payouts SET status = 'pending', hold_reason = NULL, beneficiary_name = ${acct.beneficiary_name}, iban_last4 = ${acct.iban_last4}, updated_at = now() WHERE id = ${p.id}`;
      }
    });
    await audit(req, `admin.service_payout_${b.action}`, { targetType: 'request_payout', targetId: req.v.params.id, meta: { reference: b.reference, note: b.note } });
    res.json({ ok: true });
  }
);

/** تفاصيل المستحق مع رقم IBAN الكامل للتحويل (يُسجل كل عرض في سجل العمليات) */
r.get('/payouts/:id', requireRecentMfa, validate({ params: z.object({ id: zId }) }), async (req, res) => {
  const p = await one(sql`
    SELECT p.*, o.ref AS order_ref, co.name AS company_name, co.cr_number, co.cr_legal_name, a.beneficiary_name AS acct_name, a.bank_name, a.iban_enc, a.status AS account_status
    FROM market_payouts p JOIN market_orders o ON o.id = p.order_id JOIN companies co ON co.id = p.company_id
    LEFT JOIN market_payout_accounts a ON a.company_id = p.company_id
    WHERE p.id = ${req.v.params.id}`);
  if (!p) throw notFound();
  await audit(req, 'admin.market_payout_iban_viewed', { targetType: 'market_payout', targetId: p.id });
  res.json({
    payout: {
      id: p.id, orderRef: p.order_ref, company: p.company_name, crNumber: p.cr_number, crLegalName: p.cr_legal_name, amount: toSar(p.amount_halalas), status: p.status,
      holdReason: p.hold_reason, reference: p.reference, paidAt: p.paid_at,
      account: p.iban_enc ? { beneficiaryName: p.acct_name, bankName: p.bank_name, iban: decrypt(p.iban_enc), status: p.account_status } : null,
    },
  });
});

r.post(
  '/payouts/:id',
  requireRecentMfa,
  validate({ params: z.object({ id: zId }), body: z.object({ action: z.enum(['mark_paid', 'hold', 'release']), reference: zOptText(120), note: zOptText(300) }) }),
  async (req, res) => {
    const b = req.v.body;
    if (b.action === 'mark_paid') {
      if (!b.reference) throw new HttpError(422, 'validation_failed', { fields: { reference: 'required' } });
      const acct = await one(sql`SELECT a.status FROM market_payouts p JOIN market_payout_accounts a ON a.company_id = p.company_id WHERE p.id = ${req.v.params.id}`);
      if (acct?.status !== 'verified') throw new HttpError(409, 'payout_account_unverified');
      await markPayoutPaid({ admin: req.user, payoutId: req.v.params.id, reference: b.reference, note: b.note, ip: req.ip });
    } else {
      await sql.begin(async (tx) => {
        const p = await one(tx`SELECT * FROM market_payouts WHERE id = ${req.v.params.id} FOR UPDATE`);
        if (!p) throw notFound();
        if (b.action === 'hold') {
          if (p.status !== 'pending') throw new HttpError(409, 'invalid_status', { status: p.status });
          await tx`UPDATE market_payouts SET status = 'on_hold', hold_reason = ${b.note || 'admin_hold'}, updated_at = now() WHERE id = ${p.id}`;
        } else {
          if (p.status !== 'on_hold') throw new HttpError(409, 'invalid_status', { status: p.status });
          const acct = await one(tx`SELECT * FROM market_payout_accounts WHERE company_id = ${p.company_id}`);
          if (acct?.status !== 'verified') throw new HttpError(409, 'payout_account_unverified');
          await tx`
            UPDATE market_payouts SET status = 'pending', hold_reason = NULL, beneficiary_name = ${acct.beneficiary_name}, iban_last4 = ${acct.iban_last4}, updated_at = now()
            WHERE id = ${p.id}`;
        }
        await marketLog(tx, { entityType: 'payout', entityId: p.id, orderId: p.order_id, actorId: req.user.id, actorRole: 'admin', action: `payout_${b.action}`, from: p.status, note: b.note, ip: req.ip });
      });
    }
    await audit(req, `admin.market_payout_${b.action}`, { targetType: 'market_payout', targetId: req.v.params.id, meta: { reference: b.reference, note: b.note } });
    res.json({ ok: true });
  }
);

r.get('/payout-accounts', validate({ query: z.object({ status: optional(z.enum(['pending', 'verified', 'rejected'])) }) }), async (req, res) => {
  const w = req.v.query.status ? sql`a.status = ${req.v.query.status}` : sql`TRUE`;
  const rows = await sql`
    SELECT a.*, co.name AS company_name, co.cr_legal_name, co.cr_number FROM market_payout_accounts a JOIN companies co ON co.id = a.company_id
    WHERE ${w} ORDER BY (a.status = 'pending') DESC, a.updated_at DESC LIMIT 200`;
  res.json({
    accounts: rows.map((a) => ({
      companyId: a.company_id, company: a.company_name, crLegalName: a.cr_legal_name, crNumber: a.cr_number, beneficiaryName: a.beneficiary_name,
      bankName: a.bank_name, ibanLast4: a.iban_last4, status: a.status, reviewNote: a.review_note, updatedAt: a.updated_at,
    })),
  });
});

r.post(
  '/payout-accounts/:companyId',
  requireRecentMfa,
  validate({ params: z.object({ companyId: zId }), body: z.object({ action: z.enum(['verify', 'reject']), note: zOptText(300), seen: z.string().datetime().optional() }) }),
  async (req, res) => {
    const b = req.v.body;
    if (b.action === 'reject' && !b.note) throw new HttpError(422, 'validation_failed', { fields: { note: 'required' } });
    await sql.begin(async (tx) => {
      const a = await one(tx`SELECT * FROM market_payout_accounts WHERE company_id = ${req.v.params.companyId} FOR UPDATE`);
      if (!a) throw notFound();
      // البائع بدّل الآيبان بعد ما فتحت الإدارة القائمة: الاعتماد كان للحساب القديم، ما ينطبق على الجديد بدون مراجعة
      if (b.action === 'verify' && b.seen && new Date(b.seen).getTime() !== a.updated_at.getTime()) throw new HttpError(409, 'invalid_status', { status: a.status });
      const status = b.action === 'verify' ? 'verified' : 'rejected';
      await tx`
        UPDATE market_payout_accounts SET status = ${status}, review_note = ${b.note}, reviewed_by = ${req.user.id}, reviewed_at = now(), updated_at = now()
        WHERE company_id = ${a.company_id}`;
      if (status === 'verified') await releaseAccountHolds(tx, a.company_id, a);
      await marketLog(tx, { entityType: 'account', entityId: a.company_id, actorId: req.user.id, actorRole: 'admin', action: `payout_account_${status}`, from: a.status, to: status, note: b.note, ip: req.ip });
      const [co] = await tx`SELECT owner_id FROM companies WHERE id = ${a.company_id}`;
      await notify(co.owner_id, 'market_payout_account_reviewed', { status, note: b.note }, '/market/seller/payouts', { email: true }, tx);
    });
    await audit(req, `admin.market_payout_account_${b.action}`, { targetType: 'company', targetId: req.v.params.companyId, meta: { note: b.note } });
    res.json({ ok: true });
  }
);

// ——— النزاعات ———
r.get(
  '/disputes',
  validate({ query: z.object({ status: optional(z.enum(['open', 'under_review', 'awaiting_evidence', 'resolved', 'closed', 'active'])), page: zPage }) }),
  async (req, res) => {
    const { status, page } = req.v.query;
    const w = !status ? sql`TRUE` : status === 'active' ? sql`d.status IN ('open', 'under_review', 'awaiting_evidence')` : sql`d.status = ${status}`;
    const [{ n: total }] = await sql`SELECT COUNT(*)::int AS n FROM market_disputes d WHERE ${w}`;
    const rows = await sql`
      SELECT d.*, o.ref AS order_ref, o.total_halalas, co.name AS company_name, u.name AS buyer_name
      FROM market_disputes d JOIN market_orders o ON o.id = d.order_id JOIN companies co ON co.id = o.company_id JOIN users u ON u.id = o.buyer_id
      WHERE ${w} ORDER BY (d.status IN ('open', 'under_review', 'awaiting_evidence')) DESC, d.updated_at DESC LIMIT ${SIZE} OFFSET ${offset(page)}`;
    res.json({
      total, page, pageSize: SIZE,
      disputes: rows.map((d) => ({
        ref: d.ref, orderRef: d.order_ref, status: d.status, reason: d.reason, openedSide: d.opened_side, total: toSar(d.total_halalas),
        requestedRefund: toSar(d.requested_refund_halalas), company: d.company_name, buyer: d.buyer_name, resolution: d.resolution, createdAt: d.created_at, updatedAt: d.updated_at,
      })),
    });
  }
);

const zDisputeRef = z.string().regex(/^MD-[23456789A-HJKMNP-Z]{8}$/);

r.get('/disputes/:ref', validate({ params: z.object({ ref: zDisputeRef }) }), async (req, res) => {
  const d = await one(sql`SELECT * FROM market_disputes WHERE ref = ${req.v.params.ref}`);
  if (!d) throw notFound();
  const order = await one(sql`SELECT o.*, co.owner_id AS seller_owner_id FROM market_orders o JOIN companies co ON co.id = o.company_id WHERE o.id = ${d.order_id}`);
  res.json({ dispute: await disputeView(d, 'admin'), order: await orderView(order, 'admin') });
});

r.post(
  '/disputes/:ref/actions',
  requireRecentMfa,
  validate({
    params: z.object({ ref: zDisputeRef }),
    body: z.object({
      action: z.enum(['start_review', 'request_evidence', 'note', 'resolve']),
      resolution: optional(z.enum(['refund_full', 'refund_partial', 'release_to_seller', 'resume'])),
      refundAmount: optional(z.coerce.number().positive().max(10_000_000)),
      refundReference: zOptText(120),
      note: zOptText(2000),
    }),
  }),
  async (req, res) => {
    const b = req.v.body;
    if (b.action === 'resolve' && (!b.resolution || !b.note)) {
      throw new HttpError(422, 'validation_failed', { fields: { ...(!b.resolution && { resolution: 'required' }), ...(!b.note && { note: 'required' }) } });
    }
    if (b.action === 'note' && !b.note) throw new HttpError(422, 'validation_failed', { fields: { note: 'required' } });
    await adminDisputeAction({ admin: req.user, ref: req.v.params.ref, action: b.action, body: b, ip: req.ip });
    await audit(req, `admin.market_dispute_${b.action}`, { targetType: 'market_dispute', meta: { ref: req.v.params.ref, resolution: b.resolution, refund: b.refundAmount } });
    const d = await one(sql`SELECT * FROM market_disputes WHERE ref = ${req.v.params.ref}`);
    res.json({ dispute: await disputeView(d, 'admin') });
  }
);

// ——— البلاغات ———
r.get(
  '/reports',
  validate({ query: z.object({ status: optional(z.enum(['open', 'in_review', 'resolved', 'dismissed'])), page: zPage }) }),
  async (req, res) => {
    const { status, page } = req.v.query;
    const w = status ? sql`rp.status = ${status}` : sql`TRUE`;
    const [{ n: total }] = await sql`SELECT COUNT(*)::int AS n FROM market_reports rp WHERE ${w}`;
    const rows = await sql`
      SELECT rp.*, u.name AS reporter_name, u.email AS reporter_email, l.title AS listing_title, o.ref AS order_ref, m.body AS message_body, m.thread_id,
        co.name AS company_name
      FROM market_reports rp JOIN users u ON u.id = rp.reporter_id
      LEFT JOIN market_listings l ON l.id = rp.listing_id LEFT JOIN market_orders o ON o.id = rp.order_id
      LEFT JOIN market_messages m ON m.id = rp.message_id LEFT JOIN companies co ON co.id = rp.company_id
      WHERE ${w} ORDER BY (rp.status IN ('open', 'in_review')) DESC, rp.id DESC LIMIT ${SIZE} OFFSET ${offset(page)}`;
    res.json({
      total, page, pageSize: SIZE,
      reports: rows.map((x) => ({
        id: x.id, targetType: x.target_type, reason: x.reason, details: x.details, status: x.status, adminNote: x.admin_note,
        reporter: { name: x.reporter_name, email: x.reporter_email }, company: x.company_name,
        listing: x.listing_id ? { id: x.listing_id, title: x.listing_title } : null,
        orderRef: x.order_ref, message: x.message_id ? { id: x.message_id, body: x.message_body, threadId: x.thread_id } : null,
        createdAt: x.created_at, handledAt: x.handled_at,
      })),
    });
  }
);

r.post(
  '/reports/:id',
  validate({ params: z.object({ id: zId }), body: z.object({ status: z.enum(['in_review', 'resolved', 'dismissed']), note: zOptText(1000) }) }),
  async (req, res) => {
    const updated = await sql`
      UPDATE market_reports SET status = ${req.v.body.status}, admin_note = ${req.v.body.note}, handled_by = ${req.user.id}, handled_at = now()
      WHERE id = ${req.v.params.id} RETURNING id`;
    if (!updated.count) throw notFound();
    await audit(req, 'admin.market_report_handled', { targetType: 'market_report', targetId: req.v.params.id, meta: req.v.body });
    res.json({ ok: true });
  }
);

// ——— المحادثات (للتحقيق في البلاغات والنزاعات) ———
r.get('/threads/:id', validate({ params: z.object({ id: zId }) }), async (req, res) => {
  const { thread, side } = await loadThreadFor(req.user, req.v.params.id);
  await audit(req, 'admin.market_thread_viewed', { targetType: 'market_thread', targetId: thread.id });
  res.json({ thread: await threadView(thread, side) });
});

r.post('/messages/:id/hide', validate({ params: z.object({ id: zId }), body: z.object({ hidden: z.boolean() }) }), async (req, res) => {
  const updated = await sql`
    UPDATE market_messages SET hidden_at = ${req.v.body.hidden ? new Date() : null}, hidden_by = ${req.v.body.hidden ? req.user.id : null}
    WHERE id = ${req.v.params.id} AND sender_side <> 'system' RETURNING id`;
  if (!updated.count) throw notFound();
  await audit(req, 'admin.market_message_hidden', { targetType: 'market_message', targetId: req.v.params.id, meta: req.v.body });
  res.json({ ok: true });
});

// ——— النشاط المشبوه ———
r.get(
  '/flags',
  validate({ query: z.object({ status: z.enum(['open', 'all']).default('open'), kind: z.string().trim().max(40).optional(), page: zPage }) }),
  async (req, res) => {
    const { status, kind, page } = req.v.query;
    const where = [sql`TRUE`];
    if (status === 'open') where.push(sql`f.reviewed_at IS NULL`);
    if (kind) where.push(sql`f.kind = ${kind}`);
    const w = where.reduce((a, b) => sql`${a} AND ${b}`);
    const [{ n: total }] = await sql`SELECT COUNT(*)::int AS n FROM market_flags f WHERE ${w}`;
    const rows = await sql`
      SELECT f.*, u.name AS user_name, u.email AS user_email, u.market_suspended_at AS user_suspended, co.name AS company_name, o.ref AS order_ref,
        (SELECT COUNT(*) FROM market_flags f2 WHERE f2.user_id = f.user_id AND f2.created_at > now() - interval '30 days')::int AS user_flags_30d
      FROM market_flags f LEFT JOIN users u ON u.id = f.user_id LEFT JOIN companies co ON co.id = f.company_id LEFT JOIN market_orders o ON o.id = f.order_id
      WHERE ${w} ORDER BY f.reviewed_at IS NULL DESC, CASE f.severity WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END, f.id DESC
      LIMIT ${SIZE} OFFSET ${offset(page)}`;
    res.json({
      total, page, pageSize: SIZE,
      flags: rows.map((f) => ({
        id: f.id, kind: f.kind, severity: f.severity, data: f.data, reviewed: !!f.reviewed_at, verdict: f.verdict, createdAt: f.created_at,
        user: f.user_id ? { id: f.user_id, name: f.user_name, email: f.user_email, marketSuspended: !!f.user_suspended, flags30d: f.user_flags_30d } : null,
        company: f.company_id ? { id: f.company_id, name: f.company_name } : null,
        orderRef: f.order_ref, threadId: f.thread_id, listingId: f.listing_id,
      })),
    });
  }
);

// verdict: «fine» = تنبيه عادي، «important» = مهم — المراقب يتعلم من آخر الأحكام
r.post('/flags/:id/review', validate({ params: z.object({ id: zId }), body: z.object({ verdict: z.enum(['fine', 'important']).optional() }).default({}) }), async (req, res) => {
  const verdict = req.v.body?.verdict ?? null;
  const updated = await sql`UPDATE market_flags SET reviewed_at = now(), reviewed_by = ${req.user.id}, verdict = ${verdict} WHERE id = ${req.v.params.id} AND reviewed_at IS NULL RETURNING id`;
  if (!updated.count) throw notFound();
  await audit(req, 'admin.market_flag_reviewed', { targetType: 'market_flag', targetId: req.v.params.id, meta: verdict ? { verdict } : null });
  res.json({ ok: true });
});

// ——— إيقاف البائعين والمشترين في السوق ———
const suspensionSchema = z.object({ suspend: z.boolean(), reason: zOptText(300) });

r.post('/sellers/:companyId/suspension', validate({ params: z.object({ companyId: zId }), body: suspensionSchema }), async (req, res) => {
  const { suspend, reason } = req.v.body;
  if (suspend && !reason) throw new HttpError(422, 'validation_failed', { fields: { reason: 'required' } });
  const [c] = await sql`
    UPDATE companies SET market_suspended_at = ${suspend ? new Date() : null}, market_suspension_reason = ${suspend ? reason : null}, updated_at = now()
    WHERE id = ${req.v.params.companyId} RETURNING id, owner_id`;
  if (!c) throw notFound();
  await marketLog(sql, { entityType: 'account', entityId: c.id, actorId: req.user.id, actorRole: 'admin', action: suspend ? 'seller_suspended' : 'seller_reinstated', note: reason, ip: req.ip });
  await notify(c.owner_id, suspend ? 'market_suspended' : 'market_reinstated', { reason }, '/market/seller', { email: true });
  await audit(req, suspend ? 'admin.market_seller_suspended' : 'admin.market_seller_reinstated', { targetType: 'company', targetId: c.id, meta: { reason } });
  res.json({ ok: true });
});

r.post('/buyers/:userId/suspension', validate({ params: z.object({ userId: zId }), body: suspensionSchema }), async (req, res) => {
  const { suspend, reason } = req.v.body;
  if (suspend && !reason) throw new HttpError(422, 'validation_failed', { fields: { reason: 'required' } });
  const target = await one(sql`SELECT id, role FROM users WHERE id = ${req.v.params.userId}`);
  if (!target) throw notFound();
  if (target.role === 'admin') throw new HttpError(403, 'cannot_modify_admin');
  await sql`
    UPDATE users SET market_suspended_at = ${suspend ? new Date() : null}, market_suspension_reason = ${suspend ? reason : null}, updated_at = now()
    WHERE id = ${target.id}`;
  await marketLog(sql, { entityType: 'account', entityId: target.id, actorId: req.user.id, actorRole: 'admin', action: suspend ? 'buyer_suspended' : 'buyer_reinstated', note: reason, ip: req.ip });
  await notify(target.id, suspend ? 'market_suspended' : 'market_reinstated', { reason }, '/market', { email: true });
  await audit(req, suspend ? 'admin.market_buyer_suspended' : 'admin.market_buyer_reinstated', { targetType: 'user', targetId: target.id, meta: { reason } });
  res.json({ ok: true });
});

r.get(
  '/participants',
  validate({ query: z.object({ type: z.enum(['sellers', 'buyers']).default('sellers'), q: z.string().trim().max(100).optional(), suspended: z.enum(['1', '0']).optional() }) }),
  async (req, res) => {
    const { type, q, suspended } = req.v.query;
    if (type === 'sellers') {
      const rows = await sql`
        SELECT co.id, co.name, co.slug, co.status, co.market_suspended_at, co.market_suspension_reason,
          (SELECT COUNT(*) FROM market_listings l WHERE l.company_id = co.id AND l.status = 'published')::int AS listings,
          (SELECT COUNT(*) FROM market_orders o WHERE o.company_id = co.id)::int AS orders,
          (SELECT COUNT(*) FROM market_flags f WHERE f.company_id = co.id AND f.reviewed_at IS NULL)::int AS flags
        FROM companies co
        WHERE (EXISTS (SELECT 1 FROM market_listings l WHERE l.company_id = co.id) OR co.market_suspended_at IS NOT NULL)
          ${q ? sql`AND co.name ILIKE ${like(q)}` : sql``}
          ${suspended === '1' ? sql`AND co.market_suspended_at IS NOT NULL` : suspended === '0' ? sql`AND co.market_suspended_at IS NULL` : sql``}
        ORDER BY co.market_suspended_at DESC NULLS LAST, orders DESC LIMIT 100`;
      return res.json({
        sellers: rows.map((c) => ({ id: c.id, name: c.name, slug: c.slug, status: c.status, suspended: !!c.market_suspended_at, reason: c.market_suspension_reason, listings: c.listings, orders: c.orders, flags: c.flags })),
      });
    }
    const rows = await sql`
      SELECT u.id, u.name, u.email, u.role, u.market_suspended_at, u.market_suspension_reason,
        (SELECT COUNT(*) FROM market_orders o WHERE o.buyer_id = u.id)::int AS orders,
        (SELECT COUNT(*) FROM market_flags f WHERE f.user_id = u.id AND f.reviewed_at IS NULL)::int AS flags
      FROM users u
      WHERE u.role <> 'admin' AND (EXISTS (SELECT 1 FROM market_orders o WHERE o.buyer_id = u.id) OR EXISTS (SELECT 1 FROM market_threads t WHERE t.buyer_id = u.id) OR u.market_suspended_at IS NOT NULL)
        ${q ? sql`AND (u.name ILIKE ${like(q)} OR u.email ILIKE ${like(q)})` : sql``}
        ${suspended === '1' ? sql`AND u.market_suspended_at IS NOT NULL` : suspended === '0' ? sql`AND u.market_suspended_at IS NULL` : sql``}
      ORDER BY u.market_suspended_at DESC NULLS LAST, orders DESC LIMIT 100`;
    res.json({
      buyers: rows.map((u) => ({ id: u.id, name: u.name, email: u.email, role: u.role, suspended: !!u.market_suspended_at, reason: u.market_suspension_reason, orders: u.orders, flags: u.flags })),
    });
  }
);

// ——— التصنيفات ———
const slugSchema = z.string().trim().toLowerCase().regex(/^[a-z0-9](?:[a-z0-9-]{0,48}[a-z0-9])?$/, { message: 'invalid_slug' });
const categorySchema = z.object({
  parentId: optional(zId),
  slug: slugSchema,
  nameAr: zText(2, 60),
  nameEn: zText(2, 60),
  descriptionAr: zOptText(300),
  descriptionEn: zOptText(300),
  icon: z.string().trim().regex(/^[a-z0-9-]{1,40}$/).default('package'),
  sortOrder: z.coerce.number().int().min(0).max(9999).default(0),
  isActive: z.boolean().default(true),
});

async function checkParent(parentId, selfId = null) {
  if (!parentId) return;
  const cats = await marketCategories();
  const parent = cats.find((c) => c.id === parentId);
  if (!parent || parent.parent_id != null || parentId === selfId) throw new HttpError(422, 'validation_failed', { fields: { parentId: 'invalid' } });
  if (selfId && cats.some((c) => c.parent_id === selfId)) throw new HttpError(422, 'validation_failed', { fields: { parentId: 'has_children' } });
}

r.get('/categories', async (_req, res) => {
  const rows = await sql`
    SELECT c.*, (SELECT COUNT(*) FROM market_listings l WHERE l.category_id = c.id)::int AS listings
    FROM market_categories c ORDER BY c.sort_order, c.id`;
  const tops = rows.filter((c) => c.parent_id == null);
  res.json({
    categories: tops.map((t) => ({
      ...categoryView(t),
      listings: t.listings,
      children: rows.filter((c) => c.parent_id === t.id).map((c) => ({ ...categoryView(c), listings: c.listings })),
    })),
  });
});

r.post('/categories', validate({ body: categorySchema }), async (req, res) => {
  const b = req.v.body;
  await checkParent(b.parentId);
  if (await one(sql`SELECT 1 FROM market_categories WHERE slug = ${b.slug}`)) throw new HttpError(422, 'validation_failed', { fields: { slug: 'slug_taken' } });
  const [row] = await sql`
    INSERT INTO market_categories (parent_id, slug, name_ar, name_en, description_ar, description_en, icon, sort_order, is_active)
    VALUES (${b.parentId}, ${b.slug}, ${b.nameAr}, ${b.nameEn}, ${b.descriptionAr}, ${b.descriptionEn}, ${b.icon}, ${b.sortOrder}, ${b.isActive}) RETURNING id`;
  invalidateMarketCategories();
  await audit(req, 'admin.market_category_created', { targetType: 'market_category', targetId: row.id });
  res.status(201).json({ id: row.id });
});

r.patch('/categories/:id', validate({ params: z.object({ id: zId }), body: categorySchema }), async (req, res) => {
  const b = req.v.body;
  await checkParent(b.parentId, req.v.params.id);
  if (await one(sql`SELECT 1 FROM market_categories WHERE slug = ${b.slug} AND id <> ${req.v.params.id}`)) {
    throw new HttpError(422, 'validation_failed', { fields: { slug: 'slug_taken' } });
  }
  const updated = await sql`
    UPDATE market_categories SET parent_id = ${b.parentId}, slug = ${b.slug}, name_ar = ${b.nameAr}, name_en = ${b.nameEn},
      description_ar = ${b.descriptionAr}, description_en = ${b.descriptionEn}, icon = ${b.icon}, sort_order = ${b.sortOrder},
      is_active = ${b.isActive}, updated_at = now()
    WHERE id = ${req.v.params.id} RETURNING id`;
  if (!updated.count) throw notFound();
  invalidateMarketCategories();
  await audit(req, 'admin.market_category_updated', { targetType: 'market_category', targetId: req.v.params.id });
  res.json({ ok: true });
});

r.delete('/categories/:id', validate({ params: z.object({ id: zId }) }), async (req, res) => {
  const [{ listings, children }] = await sql`
    SELECT (SELECT COUNT(*) FROM market_listings WHERE category_id = ${req.v.params.id})::int AS listings,
           (SELECT COUNT(*) FROM market_categories WHERE parent_id = ${req.v.params.id})::int AS children`;
  if (listings || children) throw conflict('market_category_in_use');
  const del = await sql`DELETE FROM market_categories WHERE id = ${req.v.params.id} RETURNING id`;
  if (!del.count) throw notFound();
  invalidateMarketCategories();
  await audit(req, 'admin.market_category_deleted', { targetType: 'market_category', targetId: req.v.params.id });
  res.status(204).end();
});

// ——— المواد الممنوعة ———
const termSchema = z.object({
  term: zText(2, 60),
  action: z.enum(['block', 'review']),
  reasonAr: zOptText(200),
  reasonEn: zOptText(200),
  isActive: z.boolean().default(true),
});

r.get('/prohibited', async (_req, res) => {
  const rows = await sql`SELECT * FROM market_prohibited_terms ORDER BY action, term`;
  res.json({
    terms: rows.map((t) => ({ id: t.id, term: t.term, action: t.action, reasonAr: t.reason_ar, reasonEn: t.reason_en, isActive: t.is_active, createdAt: t.created_at })),
  });
});

r.post('/prohibited', validate({ body: termSchema }), async (req, res) => {
  const b = req.v.body;
  const norm = normalizeArabic(b.term);
  if (!norm) throw new HttpError(422, 'validation_failed', { fields: { term: 'invalid' } });
  try {
    const [row] = await sql`
      INSERT INTO market_prohibited_terms (term, term_norm, action, reason_ar, reason_en, is_active, created_by)
      VALUES (${b.term}, ${norm}, ${b.action}, ${b.reasonAr}, ${b.reasonEn}, ${b.isActive}, ${req.user.id}) RETURNING id`;
    invalidateProhibitedTerms();
    await audit(req, 'admin.market_prohibited_created', { targetType: 'market_term', targetId: row.id, meta: { term: b.term, action: b.action } });
    res.status(201).json({ id: row.id });
  } catch (err) {
    if (err?.code === '23505') throw new HttpError(422, 'validation_failed', { fields: { term: 'duplicate' } });
    throw err;
  }
});

r.patch('/prohibited/:id', validate({ params: z.object({ id: zId }), body: termSchema }), async (req, res) => {
  const b = req.v.body;
  try {
    const updated = await sql`
      UPDATE market_prohibited_terms SET term = ${b.term}, term_norm = ${normalizeArabic(b.term)}, action = ${b.action}, reason_ar = ${b.reasonAr},
        reason_en = ${b.reasonEn}, is_active = ${b.isActive}
      WHERE id = ${req.v.params.id} RETURNING id`;
    if (!updated.count) throw notFound();
  } catch (err) {
    if (err?.code === '23505') throw new HttpError(422, 'validation_failed', { fields: { term: 'duplicate' } });
    throw err;
  }
  invalidateProhibitedTerms();
  await audit(req, 'admin.market_prohibited_updated', { targetType: 'market_term', targetId: req.v.params.id, meta: { term: b.term, action: b.action } });
  res.json({ ok: true });
});

r.delete('/prohibited/:id', validate({ params: z.object({ id: zId }) }), async (req, res) => {
  const del = await sql`DELETE FROM market_prohibited_terms WHERE id = ${req.v.params.id} RETURNING term`;
  if (!del.count) throw notFound();
  invalidateProhibitedTerms();
  await audit(req, 'admin.market_prohibited_deleted', { targetType: 'market_term', targetId: req.v.params.id, meta: { term: del[0].term } });
  res.status(204).end();
});

// ——— الإعدادات (نسبة العمولة، قواعد السوق، المهل، التحويل البنكي) ———
r.get('/settings', async (_req, res) => {
  res.json({ settings: await marketSettings() });
});

r.put('/settings', requireRecentMfa, validate({ body: MARKET_SETTINGS_SCHEMA }), async (req, res) => {
  const before = await marketSettings();
  const next = req.v.body;
  await sql.begin(async (tx) => {
    await saveMarketSettings(next, req.user.id, tx);
    const changed = Object.keys(next).filter((k) => JSON.stringify(next[k]) !== JSON.stringify(before[k]));
    await marketLog(tx, {
      entityType: 'settings', actorId: req.user.id, actorRole: 'admin', action: 'settings_updated', ip: req.ip,
      data: { changed, commission: { from: before.commissionPercent, to: next.commissionPercent } },
    });
  });
  await audit(req, 'admin.market_settings_updated', { meta: { commissionFrom: before.commissionPercent, commissionTo: next.commissionPercent } });
  res.json({ settings: await marketSettings() });
});

// سجل عمليات السوق
r.get(
  '/audit',
  validate({ query: z.object({ entityType: optional(z.enum(['listing', 'order', 'dispute', 'payout', 'payment', 'settings', 'category', 'account'])), page: zPage }) }),
  async (req, res) => {
    const { entityType, page } = req.v.query;
    const w = entityType ? sql`a.entity_type = ${entityType}` : sql`TRUE`;
    const rows = await sql`
      SELECT a.*, u.name AS actor_name, o.ref AS order_ref FROM market_audit_logs a
      LEFT JOIN users u ON u.id = a.actor_id LEFT JOIN market_orders o ON o.id = a.order_id
      WHERE ${w} ORDER BY a.id DESC LIMIT ${SIZE} OFFSET ${offset(page)}`;
    res.json({
      logs: rows.map((a) => ({
        id: a.id, entityType: a.entity_type, entityId: a.entity_id, orderRef: a.order_ref, actor: a.actor_name, actorRole: a.actor_role, action: a.action,
        from: a.from_status, to: a.to_status, note: a.note, data: a.data, createdAt: a.created_at,
      })),
    });
  }
);

export default r;
