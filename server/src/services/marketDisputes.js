import { sql, one } from '../db/index.js';
import { HttpError, notFound, forbidden } from '../lib/errors.js';
import { randomRef } from '../lib/crypto.js';
import { toSar, toHalalas } from '../lib/money.js';
import { notify, notifyAdmins } from './notifications.js';
import { marketLog, assertNoContactInfo } from './market.js';
import { loadOrderFor, DISPUTABLE, issueRefund, completeOrder } from './marketOrders.js';

// نزاعات فزعة ماركت: يفتحها المشتري أو البائع قبل اكتمال الطلب، فيُجمَّد الطلب ومستحق البائع
// حتى تراجعه الإدارة وتقرر: استرداد كامل، استرداد جزئي، تحويل المبلغ للبائع، أو استكمال الطلب.

export const DISPUTE_REASONS = [
  'not_received', 'not_as_described', 'damaged', 'quantity_mismatch', 'quality_issue', 'seller_unresponsive', 'buyer_unresponsive', 'payment_issue', 'other',
];
const ACTIVE = ['open', 'under_review', 'awaiting_evidence'];

export async function loadDisputeFor(user, ref, q = sql, { lock = false } = {}) {
  const dispute = await one(q`SELECT * FROM market_disputes WHERE ref = ${ref} ${lock ? q`FOR UPDATE` : q``}`);
  if (!dispute) throw notFound();
  const order = await one(q`SELECT o.ref FROM market_orders o WHERE o.id = ${dispute.order_id}`);
  const { order: full, side } = await loadOrderFor(user, order.ref, q, { lock });
  return { dispute, order: full, side };
}

export async function disputeView(dispute, side) {
  const [entries, order] = await Promise.all([
    sql`SELECT id, author_side, kind, body, mime, size_bytes, storage_key IS NOT NULL AS has_file, created_at FROM market_dispute_entries WHERE dispute_id = ${dispute.id} ORDER BY id`,
    one(sql`SELECT ref, status, total_halalas, refunded_halalas FROM market_orders WHERE id = ${dispute.order_id}`),
  ]);
  return {
    ref: dispute.ref,
    orderRef: order.ref,
    orderStatus: order.status,
    side,
    status: dispute.status,
    reason: dispute.reason,
    description: dispute.description,
    openedSide: dispute.opened_side,
    requestedRefund: toSar(dispute.requested_refund_halalas),
    refundable: toSar(order.total_halalas - order.refunded_halalas),
    resolution: dispute.resolution,
    refundAmount: toSar(dispute.refund_halalas),
    resolutionNote: dispute.resolution_note,
    resolvedAt: dispute.resolved_at,
    createdAt: dispute.created_at,
    canAddEvidence: side !== 'admin' && ACTIVE.includes(dispute.status),
    canWithdraw: side === dispute.opened_side && ACTIVE.includes(dispute.status),
    entries: entries.map((e) => ({
      id: e.id,
      authorSide: e.author_side,
      kind: e.kind,
      body: e.body,
      file: e.has_file && (side === 'admin' || e.author_side === side) ? { url: `/api/market/disputes/${dispute.ref}/entries/${e.id}/file`, mime: e.mime, size: e.size_bytes } : null,
      fileForAdmin: e.has_file && side !== 'admin' && e.author_side !== side,
      createdAt: e.created_at,
    })),
  };
}

export async function openDispute({ user, ref, body, ip }) {
  // وصف النزاع يشوفه الطرف الثاني: ممنوع فيه أرقام أو وسائل تواصل (الأدلة ترفق كملف تشوفه الإدارة)
  assertNoContactInfo({ description: body.description });
  return sql.begin(async (tx) => {
    const { order, side } = await loadOrderFor(user, ref, tx, { lock: true });
    if (side !== 'buyer' && side !== 'seller') throw forbidden();
    if (!DISPUTABLE.includes(order.status)) throw new HttpError(409, 'dispute_not_allowed', { status: order.status });
    let requested = null;
    if (body.requestedRefund != null) {
      if (side !== 'buyer') throw new HttpError(422, 'validation_failed', { fields: { requestedRefund: 'invalid' } });
      requested = toHalalas(body.requestedRefund);
      const refundable = order.total_halalas - order.refunded_halalas;
      if (requested > refundable) throw new HttpError(422, 'validation_failed', { fields: { requestedRefund: `invalid_refund_amount:${toSar(refundable)}` } });
    }
    // فتح وسحب النزاع بالتكرار يجمّد الطلب ويؤخر دفع البائع (كل سحب يبدأ 3 أيام جديدة): بعد سحبين من نفس الطرف يقرر الدعم
    const [{ n: withdrawn }] = await tx`SELECT COUNT(*)::int AS n FROM market_disputes WHERE order_id = ${order.id} AND opened_side = ${side} AND resolution = 'withdrawn'`;
    if (withdrawn >= 2) throw new HttpError(409, 'dispute_limit');
    const dref = `MD-${randomRef(8)}`;
    let dispute;
    try {
      [dispute] = await tx`
        INSERT INTO market_disputes (ref, order_id, opened_by, opened_side, reason, description, requested_refund_halalas)
        VALUES (${dref}, ${order.id}, ${user.id}, ${side}, ${body.reason}, ${body.description}, ${requested})
        RETURNING *`;
    } catch (err) {
      if (err?.code === '23505') throw new HttpError(409, 'dispute_exists');
      throw err;
    }
    await tx`
      UPDATE market_orders SET status = 'disputed', status_before_dispute = ${order.status}, auto_complete_at = NULL, updated_at = now()
      WHERE id = ${order.id}`;
    await marketLog(tx, { entityType: 'order', entityId: order.id, orderId: order.id, actorId: user.id, actorRole: side, action: 'dispute_opened', from: order.status, to: 'disputed', note: body.reason, ip });
    await marketLog(tx, { entityType: 'dispute', entityId: dispute.id, orderId: order.id, actorId: user.id, actorRole: side, action: 'opened', to: 'open', ip });
    if (order.thread_id) {
      await tx`INSERT INTO market_messages (thread_id, sender_side, body, order_id) VALUES (${order.thread_id}, 'system', 'disputed', ${order.id})`;
    }
    const [seller] = await tx`SELECT owner_id FROM companies WHERE id = ${order.company_id}`;
    const other = side === 'buyer' ? seller.owner_id : order.buyer_id;
    await notify(other, 'market_dispute_opened', { ref: order.ref, dispute: dref }, `/market/disputes/${dref}`, { email: true }, tx);
    return dispute;
  }).then(async (dispute) => {
    await notifyAdmins('market_dispute_admin', { ref: dispute.ref }, `/admin/market/disputes/${dispute.ref}`);
    return dispute;
  });
}

/** ملاحظة أو دليل من أحد الطرفين (الملف يُحفظ قبل الاستدعاء ويُمرر storage) */
export async function addDisputeEntry({ user, ref, body = null, file = null, ip }) {
  assertNoContactInfo({ [file ? 'note' : 'body']: body });
  return sql.begin(async (tx) => {
    const { dispute, order, side } = await loadDisputeFor(user, ref, tx, { lock: true });
    if (side === 'admin') throw forbidden();
    if (!ACTIVE.includes(dispute.status)) throw new HttpError(409, 'dispute_closed');
    const [{ n }] = await tx`SELECT COUNT(*)::int AS n FROM market_dispute_entries WHERE dispute_id = ${dispute.id} AND storage_key IS NOT NULL`;
    if (file && n >= 20) throw new HttpError(409, 'evidence_limit');
    await tx`
      INSERT INTO market_dispute_entries (dispute_id, author_id, author_side, kind, body, storage_key, mime, size_bytes)
      VALUES (${dispute.id}, ${user.id}, ${side}, ${file ? 'evidence' : 'note'}, ${body}, ${file?.key ?? null}, ${file?.mime ?? null}, ${file?.size ?? null})`;
    if (dispute.status === 'awaiting_evidence') {
      await tx`UPDATE market_disputes SET status = 'under_review', updated_at = now() WHERE id = ${dispute.id}`;
    } else {
      await tx`UPDATE market_disputes SET updated_at = now() WHERE id = ${dispute.id}`;
    }
    await marketLog(tx, { entityType: 'dispute', entityId: dispute.id, orderId: order.id, actorId: user.id, actorRole: side, action: file ? 'evidence_added' : 'note_added', ip });
    const [seller] = await tx`SELECT owner_id FROM companies WHERE id = ${order.company_id}`;
    const other = side === 'buyer' ? seller.owner_id : order.buyer_id;
    await notify(other, 'market_dispute_update', { ref: order.ref, dispute: dispute.ref }, `/market/disputes/${dispute.ref}`, {}, tx);
  });
}

/** سحب النزاع من الطرف الذي فتحه: يعود الطلب لحالته السابقة */
export async function withdrawDispute({ user, ref, ip }) {
  return sql.begin(async (tx) => {
    const { dispute, order, side } = await loadDisputeFor(user, ref, tx, { lock: true });
    if (side !== dispute.opened_side) throw forbidden();
    if (!ACTIVE.includes(dispute.status)) throw new HttpError(409, 'dispute_closed');
    await resumeOrder(tx, order, { actorId: user.id, actorRole: side, action: 'dispute_withdrawn', ip });
    await tx`UPDATE market_disputes SET status = 'closed', resolution = 'withdrawn', resolved_at = now(), resolved_by = ${user.id}, updated_at = now() WHERE id = ${dispute.id}`;
    await marketLog(tx, { entityType: 'dispute', entityId: dispute.id, orderId: order.id, actorId: user.id, actorRole: side, action: 'withdrawn', from: dispute.status, to: 'closed', ip });
  });
}

async function resumeOrder(tx, order, { actorId, actorRole, action, note = null, ip = null }) {
  const back = order.status_before_dispute;
  const autoAt = back === 'delivered' ? new Date(Date.now() + 3 * 86_400_000) : null;
  await tx`
    UPDATE market_orders SET status = ${back}, status_before_dispute = NULL, auto_complete_at = ${autoAt}, updated_at = now()
    WHERE id = ${order.id}`;
  await marketLog(tx, { entityType: 'order', entityId: order.id, orderId: order.id, actorId, actorRole, action, from: 'disputed', to: back, note, ip });
}

async function notifyParties(q, order, type, data) {
  const [seller] = await q`SELECT owner_id FROM companies WHERE id = ${order.company_id}`;
  const link = `/market/orders/${order.ref}`;
  await notify(order.buyer_id, type, data, link, { email: true }, q);
  await notify(seller.owner_id, type, data, link, { email: true }, q);
}

// ——— قرارات الإدارة ———
export async function adminDisputeAction({ admin, ref, action, body, ip }) {
  const dispute = await one(sql`SELECT * FROM market_disputes WHERE ref = ${ref}`);
  if (!dispute) throw notFound();
  const order0 = await one(sql`SELECT * FROM market_orders WHERE id = ${dispute.order_id}`);

  if (action === 'start_review' || action === 'request_evidence' || action === 'note') {
    return sql.begin(async (tx) => {
      const d = await one(tx`SELECT * FROM market_disputes WHERE id = ${dispute.id} FOR UPDATE`);
      if (!ACTIVE.includes(d.status)) throw new HttpError(409, 'dispute_closed');
      if (action === 'start_review') {
        if (d.status !== 'open') throw new HttpError(409, 'invalid_status', { status: d.status });
        await tx`UPDATE market_disputes SET status = 'under_review', updated_at = now() WHERE id = ${d.id}`;
      }
      if (action === 'request_evidence') {
        await tx`UPDATE market_disputes SET status = 'awaiting_evidence', updated_at = now() WHERE id = ${d.id}`;
      }
      if (body.note || action === 'request_evidence') {
        await tx`
          INSERT INTO market_dispute_entries (dispute_id, author_id, author_side, kind, body)
          VALUES (${d.id}, ${admin.id}, 'admin', ${action === 'request_evidence' ? 'evidence_request' : 'note'}, ${body.note || null})`;
      }
      await marketLog(tx, { entityType: 'dispute', entityId: d.id, orderId: d.order_id, actorId: admin.id, actorRole: 'admin', action, from: d.status, note: body.note, ip });
      if (action !== 'note' || body.note) await notifyParties(tx, order0, 'market_dispute_update', { ref: order0.ref, dispute: d.ref });
    });
  }

  if (action !== 'resolve') throw new HttpError(400, 'invalid_action');
  if (!ACTIVE.includes(dispute.status)) throw new HttpError(409, 'dispute_closed');
  if (order0.status !== 'disputed') throw new HttpError(409, 'invalid_transition', { status: order0.status });
  const resolution = body.resolution;
  const refundable = order0.total_halalas - order0.refunded_halalas;

  const finalize = async (tx, order, refundHalalas) => {
    await tx`
      UPDATE market_disputes SET status = 'resolved', resolution = ${resolution}, refund_halalas = ${refundHalalas},
        resolution_note = ${body.note}, resolved_by = ${admin.id}, resolved_at = now(), updated_at = now()
      WHERE id = ${dispute.id}`;
    await tx`
      INSERT INTO market_dispute_entries (dispute_id, author_id, author_side, kind, body)
      VALUES (${dispute.id}, ${admin.id}, 'admin', 'decision', ${body.note})`;
    await marketLog(tx, { entityType: 'dispute', entityId: dispute.id, orderId: order.id, actorId: admin.id, actorRole: 'admin', action: `resolved_${resolution}`, from: dispute.status, to: 'resolved', note: body.note, data: { refund: toSar(refundHalalas) }, ip });
    if (order.thread_id) await tx`INSERT INTO market_messages (thread_id, sender_side, body, order_id) VALUES (${order.thread_id}, 'system', 'dispute_resolved', ${order.id})`;
    await notifyParties(tx, order, 'market_dispute_resolved', { ref: order.ref, dispute: dispute.ref, resolution });
  };

  if (resolution === 'resume' || resolution === 'release_to_seller') {
    return sql.begin(async (tx) => {
      const order = await one(tx`SELECT * FROM market_orders WHERE id = ${order0.id} FOR UPDATE`);
      if (order.status !== 'disputed') throw new HttpError(409, 'invalid_transition', { status: order.status });
      if (resolution === 'resume') await resumeOrder(tx, order, { actorId: admin.id, actorRole: 'admin', action: 'dispute_resumed', note: body.note, ip });
      else await completeOrder(tx, order, { actorRole: 'admin', actorId: admin.id, action: 'dispute_released_to_seller', note: body.note, ip });
      await finalize(tx, order, 0);
    });
  }

  let amount;
  if (resolution === 'refund_full') amount = refundable;
  else if (resolution === 'refund_partial') {
    amount = toHalalas(body.refundAmount);
    if (!(amount > 0) || amount >= refundable) {
      throw new HttpError(422, 'validation_failed', { fields: { refundAmount: `invalid_refund_amount:${toSar(refundable)}` } });
    }
  } else throw new HttpError(422, 'validation_failed', { fields: { resolution: 'invalid' } });

  const result = await issueRefund({
    orderId: order0.id,
    amount,
    actorId: admin.id,
    actorRole: 'admin',
    reason: `dispute ${dispute.ref}`,
    expectStatuses: ['disputed'],
    reference: body.refundReference || null,
    ip,
    onSuccess: async (tx, order) => {
      if (resolution === 'refund_full') {
        const releaseQty = ['paid', 'processing'].includes(order.status_before_dispute);
        await tx`
          UPDATE market_orders SET status = 'refunded', refunded_at = now(), cancelled_at = now(), cancelled_by = 'admin',
            cancel_reason = ${`dispute ${dispute.ref}`}, status_before_dispute = NULL, updated_at = now()
          WHERE id = ${order.id}`;
        await marketLog(tx, { entityType: 'order', entityId: order.id, orderId: order.id, actorId: admin.id, actorRole: 'admin', action: 'dispute_refund_full', from: 'disputed', to: 'refunded', note: body.note, ip });
        if (releaseQty && order.quantity_reserved) {
          await tx`
            UPDATE market_listings SET quantity_available = quantity_available + ${order.quantity},
              status = CASE WHEN status = 'sold_out' THEN 'published' ELSE status END, updated_at = now()
            WHERE id = ${order.listing_id}`;
          await tx`UPDATE market_orders SET quantity_reserved = false WHERE id = ${order.id}`;
        }
      } else {
        await completeOrder(tx, order, { actorRole: 'admin', actorId: admin.id, action: 'dispute_refund_partial', note: body.note, ip });
      }
      await finalize(tx, order, amount);
    },
  });
  if (!result.ok) throw new HttpError(502, 'refund_failed');
}
