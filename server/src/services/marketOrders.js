import { effectivePlan } from './billing.js';
import { sql, one } from '../db/index.js';
import { adminCan } from '../middleware/adminScopes.js';
import { config } from '../config.js';
import { HttpError, notFound, forbidden } from '../lib/errors.js';
import { randomRef } from '../lib/crypto.js';
import { HOUR, DAY } from '../lib/time.js';
import { log } from '../lib/logger.js';
import { lineTotal, settlement, percentToBp, toSar, toHalalas } from '../lib/money.js';
import * as gateway from '../integrations/moyasar.js';
import { publicUrl } from '../integrations/storage.js';
import { notify, notifyAdmins } from './notifications.js';
import { marketSettings, revealStatuses } from './marketSettings.js';
import { marketLog, raiseFlag, sellerBadges, assertCanBuy, assertCanSell } from './market.js';
import { maskName } from './companies.js';

// طلبات فزعة ماركت — آلة الحالات كاملة في الخادم:
//   inquiry → order_created → payment_pending → paid → processing → ready → delivered → completed → paid_out
//   + cancelled | refunded | disputed
// لا يُقبل من الواجهة أي سعر أو عمولة أو حالة دفع أو حالة طلب — كلها تُحسب وتُتحقق هنا.
//
// الدفع: المشتري يدفع لفزعة عبر بوابة ميسّر (أو تحويل بنكي تؤكده الإدارة). المبلغ يبقى في حساب فزعة لدى البوابة
// حتى يكتمل الطلب، ثم يُحوَّل مبلغ البائع (بعد خصم العمولة) بتحويل بنكي تسجله الإدارة برقم مرجعي.
// هذا ليس "ضمان أموال" (Escrow) مرخصًا — هو تحصيل وتسوية عبر المنصة، ويُعرض للمستخدمين بهذا الوصف بدقة.

export const ORDER_STATUSES = [
  'inquiry', 'order_created', 'payment_pending', 'paid', 'processing', 'ready', 'delivered', 'completed', 'paid_out', 'cancelled', 'refunded', 'disputed',
];
export const OPEN_STATUSES = ['inquiry', 'order_created', 'payment_pending', 'paid', 'processing', 'ready', 'delivered', 'disputed'];
export const DISPUTABLE = ['paid', 'processing', 'ready', 'delivered'];
const PRE_PAYMENT = ['inquiry', 'order_created', 'payment_pending'];
const PAID_STAGES = ['paid', 'processing', 'ready', 'delivered', 'completed', 'paid_out', 'disputed'];
// سقف حماية لقيمة الطلب الواحد (10 ملايين ريال)
const HARD_MAX_TOTAL = 10_000_000 * 100;

/** الإجراءات المتاحة لكل طرف حسب الحالة — نفس القائمة تُستخدم للتحقق في الخادم ولإظهار الأزرار في الواجهة */
export function allowedActions(order, side) {
  const s = order.status;
  const list = [];
  if (side === 'seller') {
    if (s === 'inquiry') list.push('confirm', 'decline');
    if (['order_created', 'payment_pending', 'paid', 'processing'].includes(s)) list.push('cancel');
    if (s === 'paid') list.push('start_processing');
    if (['paid', 'processing'].includes(s)) list.push('mark_ready');
    if (s === 'ready') list.push('mark_delivered');
  } else if (side === 'buyer') {
    if (PRE_PAYMENT.includes(s)) list.push('cancel');
    if (['ready', 'delivered'].includes(s)) list.push('confirm_receipt');
  }
  return list;
}

// ——— التحميل والصلاحيات ———
/** الطلب مع التحقق أن المستخدم طرف فيه (المشتري أو مالك الشركة البائعة) أو مدير — غير ذلك 404 */
export async function loadOrderFor(user, ref, q = sql, { lock = false } = {}) {
  const order = await one(q`
    SELECT o.*, co.owner_id AS seller_owner_id
    FROM market_orders o JOIN companies co ON co.id = o.company_id
    WHERE o.ref = ${ref} ${lock ? q`FOR UPDATE OF o` : q``}`);
  if (!order) throw notFound();
  const side = order.buyer_id === user.id ? 'buyer' : order.seller_owner_id === user.id ? 'seller' : adminCan(user, 'finance') ? 'admin' : null;
  if (!side) throw notFound();
  return { order, side };
}

async function systemMessage(q, order, code) {
  if (!order.thread_id) return;
  await q`INSERT INTO market_messages (thread_id, sender_side, body, order_id) VALUES (${order.thread_id}, 'system', ${code}, ${order.id})`;
  await q`UPDATE market_threads SET last_message_at = now() WHERE id = ${order.thread_id}`;
}

async function sellerOwner(q, companyId) {
  const [c] = await q`SELECT owner_id, name FROM companies WHERE id = ${companyId}`;
  return c;
}

async function releaseReservation(q, order) {
  if (!order.quantity_reserved) return;
  await q`
    UPDATE market_listings SET quantity_available = quantity_available + ${order.quantity},
      status = CASE WHEN status = 'sold_out' THEN 'published' ELSE status END, updated_at = now()
    WHERE id = ${order.listing_id}`;
  await q`UPDATE market_orders SET quantity_reserved = false WHERE id = ${order.id}`;
}

async function transition(q, order, to, { action, actorRole, actorId = null, note = null, ip = null, set = null }) {
  await q`UPDATE market_orders SET status = ${to}, updated_at = now() ${set ?? q``} WHERE id = ${order.id}`;
  await marketLog(q, { entityType: 'order', entityId: order.id, orderId: order.id, actorId, actorRole, action, from: order.status, to, note, ip });
}

// ——— العرض ———
export async function orderView(order, side) {
  const settings = await marketSettings();
  const [item, listing, company, buyer, payments, dispute, timeline] = await Promise.all([
    one(sql`SELECT * FROM market_order_items WHERE order_id = ${order.id} ORDER BY id LIMIT 1`),
    one(sql`
      SELECT l.id, l.title, l.status, l.pickup_address, l.city_id, l.area_id, l.price_negotiable, l.unit_price_halalas,
        (SELECT storage_key FROM market_listing_images i WHERE i.listing_id = l.id ORDER BY i.sort_order, i.id LIMIT 1) AS cover_key
      FROM market_listings l WHERE l.id = ${order.listing_id}`),
    one(sql`SELECT id, name, slug, logo, status AS company_status, cr_verified_at, phone_verified_at, phone, email, whatsapp, address FROM companies WHERE id = ${order.company_id}`),
    one(sql`
      SELECT u.id, u.name, u.email, u.phone, bc.name AS company_name, bc.status AS company_status, bc.cr_verified_at, bc.phone AS company_phone
      FROM users u LEFT JOIN companies bc ON bc.id = ${order.buyer_company_id}
      WHERE u.id = ${order.buyer_id}`),
    sql`SELECT * FROM market_payments WHERE order_id = ${order.id} ORDER BY id`,
    one(sql`SELECT * FROM market_disputes WHERE order_id = ${order.id} ORDER BY id DESC LIMIT 1`),
    sql`SELECT action, from_status, to_status, actor_role, note, created_at FROM market_audit_logs WHERE order_id = ${order.id} ORDER BY id`,
  ]);

  const revealed = revealStatuses(settings).includes(order.status) || side === 'admin';
  const paidStage = PAID_STAGES.includes(order.status) && !!order.paid_at;
  const isSellerOrAdmin = side === 'seller' || side === 'admin';
  const buyerDisplay = buyer.company_name && buyer.company_status === 'verified' ? buyer.company_name : side === 'buyer' || revealed ? buyer.name : maskName(buyer.name);
  const pending = payments.find((p) => p.kind === 'charge' && p.status === 'pending' && p.provider === 'moyasar' && p.checkout_url);

  return {
    ref: order.ref,
    side,
    status: order.status,
    statusBeforeDispute: order.status_before_dispute,
    paymentStatus: order.payment_status,
    listing: listing
      ? { id: listing.id, title: listing.title, status: listing.status, image: publicUrl(listing.cover_key), negotiable: listing.price_negotiable }
      : null,
    item: item
      ? { title: item.title, material: item.material, condition: item.condition, unit: item.unit, quantity: item.quantity, unitPrice: toSar(item.unit_price_halalas), lineTotal: toSar(item.line_total_halalas) }
      : null,
    quantity: order.quantity,
    unit: order.unit,
    proposedUnitPrice: toSar(order.proposed_unit_price_halalas),
    listingUnitPrice: listing ? toSar(listing.unit_price_halalas) : null,
    unitPrice: toSar(order.unit_price_halalas),
    subtotal: toSar(order.subtotal_halalas),
    deliveryFee: toSar(order.delivery_fee_halalas),
    total: toSar(order.total_halalas),
    refunded: toSar(order.refunded_halalas),
    currency: order.currency,
    commissionPercent: order.commission_rate_bp != null ? order.commission_rate_bp / 100 : null,
    // العمولة ومبلغ البائع للبائع والإدارة فقط
    commission: isSellerOrAdmin ? toSar(order.commission_halalas) : undefined,
    sellerAmount: isSellerOrAdmin ? toSar(order.seller_amount_halalas) : undefined,
    processingFee: side === 'admin' ? toSar(order.processing_fee_halalas) : undefined,
    fulfillment: order.fulfillment,
    deliveryCityId: order.delivery_city_id,
    deliveryAreaId: order.delivery_area_id,
    // عنوان التوصيل يظهر للبائع بعد الدفع فقط (يحتاجه للتسليم)
    deliveryAddress: side === 'buyer' || side === 'admin' || paidStage ? order.delivery_address : null,
    buyerNote: order.buyer_note,
    sellerNote: order.seller_note,
    seller: {
      companyId: company.id,
      name: company.name,
      slug: company.slug,
      logo: publicUrl(company.logo),
      ...sellerBadges(company),
      // عنوان الاستلام يظهر للمشتري بعد الدفع، ووسائل التواصل حسب قاعدة الكشف في الإعدادات
      pickupAddress: order.fulfillment === 'pickup' && (side !== 'buyer' || paidStage) ? listing?.pickup_address || company.address || null : null,
      contact: revealed && side !== 'seller' ? { phone: company.phone, whatsapp: company.whatsapp, email: company.email } : null,
    },
    buyer: {
      name: buyerDisplay,
      isCompany: !!(buyer.company_name && buyer.company_status === 'verified'),
      crVerified: !!(buyer.company_status === 'verified' && buyer.cr_verified_at),
      contact: revealed && side !== 'buyer' ? { email: buyer.email, phone: buyer.phone || buyer.company_phone || null } : null,
    },
    contactRevealed: revealed && side !== 'admin',
    contactRevealRule: settings.contactReveal,
    paymentDueAt: order.payment_due_at,
    autoCompleteAt: order.auto_complete_at,
    createdAt: order.created_at,
    confirmedAt: order.confirmed_at,
    paidAt: order.paid_at,
    readyAt: order.ready_at,
    deliveredAt: order.delivered_at,
    completedAt: order.completed_at,
    paidOutAt: order.paid_out_at,
    cancelledAt: order.cancelled_at,
    cancelledBy: order.cancelled_by,
    cancelReason: order.cancel_reason,
    refundedAt: order.refunded_at,
    threadId: order.thread_id,
    payments: payments
      .filter((p) => side === 'admin' || side === 'buyer' || p.applied || p.kind === 'refund')
      .map((p) => ({
        ref: p.ref,
        kind: p.kind,
        amount: toSar(p.amount_halalas),
        status: p.status,
        provider: p.provider,
        testMode: p.test_mode,
        applied: p.applied,
        reference: side === 'admin' ? p.reference : undefined,
        failureReason: side === 'admin' ? p.failure_reason : undefined,
        paidAt: p.paid_at,
        createdAt: p.created_at,
      })),
    pendingCheckoutUrl: side === 'buyer' && order.status === 'payment_pending' ? pending?.checkout_url || null : null,
    dispute: dispute
      ? { ref: dispute.ref, status: dispute.status, reason: dispute.reason, openedSide: dispute.opened_side, resolution: dispute.resolution, createdAt: dispute.created_at }
      : null,
    timeline: timeline.map((t) => ({ action: t.action, from: t.from_status, to: t.to_status, actorRole: t.actor_role, note: t.note, createdAt: t.created_at })),
    allowedActions: allowedActions(order, side),
    canPay: side === 'buyer' && ['order_created', 'payment_pending'].includes(order.status) && (!order.payment_due_at || order.payment_due_at > new Date()),
    canDispute: (side === 'buyer' || side === 'seller') && DISPUTABLE.includes(order.status),
    onlinePaymentLimit: settings.maxOnlinePaymentAmount,
    paymentsAvailable: gateway.moyasarConfigured(),
    bankTransfer:
      side === 'buyer' && settings.bankTransferEnabled && ['order_created', 'payment_pending'].includes(order.status)
        ? { bankName: settings.bankName, beneficiary: settings.bankBeneficiary, iban: settings.bankIban, reference: order.ref }
        : null,
  };
}

export function orderListItem(row, side) {
  return {
    ref: row.ref,
    side,
    status: row.status,
    paymentStatus: row.payment_status,
    title: row.item_title,
    image: publicUrl(row.cover_key),
    quantity: row.quantity,
    unit: row.unit,
    total: toSar(row.total_halalas),
    sellerAmount: side !== 'buyer' ? toSar(row.seller_amount_halalas) : undefined,
    sellerName: row.company_name,
    buyerName: side === 'buyer' ? undefined : row.buyer_company_name || maskName(row.buyer_name),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function orderListSelect(q) {
  return q`
    o.*, co.name AS company_name, u.name AS buyer_name, bc.name AS buyer_company_name,
    (SELECT title FROM market_order_items it WHERE it.order_id = o.id ORDER BY it.id LIMIT 1) AS item_title,
    (SELECT storage_key FROM market_listing_images i WHERE i.listing_id = o.listing_id ORDER BY i.sort_order, i.id LIMIT 1) AS cover_key`;
}

// ——— إنشاء طلب شراء / استفسار ———
export async function createInquiry({ user, listingId, body, ip }) {
  await assertCanBuy(user);
  const settings = await marketSettings();
  if (!settings.enabled) throw new HttpError(403, 'feature_disabled', { feature: 'market' });

  return sql.begin(async (tx) => {
    const listing = await one(tx`
      SELECT l.*, co.owner_id, co.status AS company_status, co.market_suspended_at AS company_ms, co.name AS company_name
      FROM market_listings l JOIN companies co ON co.id = l.company_id
      WHERE l.id = ${listingId} FOR UPDATE OF l`);
    if (!listing || listing.company_status !== 'verified' || listing.company_ms || !['published', 'sold_out'].includes(listing.status)) throw notFound();
    if (listing.owner_id === user.id) throw new HttpError(403, 'cannot_buy_own_listing');
    if (listing.status === 'sold_out' || Number(listing.quantity_available) <= 0) throw new HttpError(409, 'insufficient_quantity');

    const qty = body.quantity;
    const available = Number(listing.quantity_available);
    const minQ = Math.min(Number(listing.min_order_qty), available);
    if (qty > available) throw new HttpError(422, 'validation_failed', { fields: { quantity: `exceeds_available:${available}` } });
    if (qty < minQ) throw new HttpError(422, 'validation_failed', { fields: { quantity: `below_moq:${minQ}` } });

    if (body.fulfillment === 'pickup' && !listing.pickup_available) throw new HttpError(422, 'validation_failed', { fields: { fulfillment: 'invalid' } });
    if (body.fulfillment === 'delivery' && !listing.delivery_available) throw new HttpError(422, 'validation_failed', { fields: { fulfillment: 'invalid' } });

    let proposed = null;
    if (body.proposedUnitPrice != null) {
      if (!listing.price_negotiable) throw new HttpError(422, 'validation_failed', { fields: { proposedUnitPrice: 'not_negotiable' } });
      proposed = toHalalas(body.proposedUnitPrice);
    }

    const subtotal = lineTotal(qty, listing.unit_price_halalas);
    if (subtotal <= 0 || subtotal > HARD_MAX_TOTAL) throw new HttpError(422, 'validation_failed', { fields: { quantity: 'order_too_large' } });

    // منع الإغراق: حد للطلبات المفتوحة لكل مشترٍ وعلى نفس الإعلان
    const [{ total: openTotal, same }] = await tx`
      SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE listing_id = ${listing.id})::int AS same
      FROM market_orders WHERE buyer_id = ${user.id} AND status IN ('inquiry', 'order_created', 'payment_pending')`;
    if (same >= 2 || openTotal >= 20) throw new HttpError(409, 'too_many_open_orders');

    const buyerCompany = user.role === 'company' ? await one(tx`SELECT id FROM companies WHERE owner_id = ${user.id} AND status = 'verified'`) : null;

    const [thread] = await tx`
      INSERT INTO market_threads (listing_id, company_id, buyer_id) VALUES (${listing.id}, ${listing.company_id}, ${user.id})
      ON CONFLICT (listing_id, buyer_id) DO UPDATE SET last_message_at = now()
      RETURNING id`;

    const ref = `MK-${randomRef(8)}`;
    const [order] = await tx`
      INSERT INTO market_orders (ref, listing_id, company_id, buyer_id, buyer_company_id, thread_id, status, quantity, unit,
        proposed_unit_price_halalas, unit_price_halalas, subtotal_halalas, delivery_fee_halalas, total_halalas, fulfillment,
        delivery_city_id, delivery_area_id, delivery_address, buyer_note)
      VALUES (${ref}, ${listing.id}, ${listing.company_id}, ${user.id}, ${buyerCompany?.id ?? null}, ${thread.id}, 'inquiry', ${qty}, ${listing.unit},
        ${proposed}, ${listing.unit_price_halalas}, ${subtotal}, 0, ${subtotal}, ${body.fulfillment},
        ${body.fulfillment === 'delivery' ? body.deliveryCityId : null}, ${body.fulfillment === 'delivery' ? body.deliveryAreaId : null},
        ${body.fulfillment === 'delivery' ? body.deliveryAddress : null}, ${body.note})
      RETURNING *`;
    await tx`
      INSERT INTO market_order_items (order_id, listing_id, title, material, condition, unit, quantity, unit_price_halalas, line_total_halalas)
      VALUES (${order.id}, ${listing.id}, ${listing.title}, ${listing.material}, ${listing.condition}, ${listing.unit}, ${qty}, ${listing.unit_price_halalas}, ${subtotal})`;
    await marketLog(tx, { entityType: 'order', entityId: order.id, orderId: order.id, actorId: user.id, actorRole: 'buyer', action: 'inquiry_created', to: 'inquiry', ip });
    await systemMessage(tx, order, 'inquiry');
    await notify(listing.owner_id, 'market_inquiry_new', { ref, title: listing.title }, `/market/orders/${ref}`, { email: true }, tx);
    return order;
  });
}

// ——— إجراءات الأطراف ———
export async function performAction({ user, ref, action, body = {}, ip }) {
  // قبل الإلغاء أثناء انتظار الدفع: نتحقق من البوابة أولًا (ربما دفع المشتري للتو)
  if (action === 'cancel') {
    const o = await one(sql`SELECT id, status FROM market_orders WHERE ref = ${ref}`);
    if (o?.status === 'payment_pending') await syncOrderPayments(o.id);
  }

  const settings = await marketSettings();
  let refundAfter = null;

  await sql.begin(async (tx) => {
    const { order, side } = await loadOrderFor(user, ref, tx, { lock: true });
    if (side === 'admin') throw forbidden();
    if (!allowedActions(order, side).includes(action)) throw new HttpError(409, 'invalid_transition', { status: order.status });
    const actor = { actorRole: side, actorId: user.id, ip };
    const seller = await sellerOwner(tx, order.company_id);
    // البائع الموقوف ما يقدّم الطلب نحو الإكمال والدفع (يقدر بس يلغي — والإلغاء بعد الدفع يرجّع للمشتري)
    if (side === 'seller' && ['start_processing', 'mark_ready', 'mark_delivered'].includes(action)) {
      assertCanSell(await one(tx`SELECT * FROM companies WHERE id = ${order.company_id}`));
    }

    switch (action) {
      case 'confirm': {
        const company = await one(tx`SELECT * FROM companies WHERE id = ${order.company_id}`);
        assertCanSell(company);
        const listing = await one(tx`SELECT * FROM market_listings WHERE id = ${order.listing_id} FOR UPDATE`);
        if (!listing || !['published', 'sold_out'].includes(listing.status)) throw new HttpError(409, 'listing_unavailable');

        let unitPrice = order.unit_price_halalas;
        if (body.unitPrice != null) {
          const p = toHalalas(body.unitPrice);
          if (!listing.price_negotiable && p > order.unit_price_halalas) {
            throw new HttpError(422, 'validation_failed', { fields: { unitPrice: 'price_increase_not_allowed' } });
          }
          unitPrice = p;
        }
        let deliveryFee = 0;
        if (body.deliveryFee != null && body.deliveryFee > 0) {
          if (order.fulfillment !== 'delivery') throw new HttpError(422, 'validation_failed', { fields: { deliveryFee: 'invalid' } });
          deliveryFee = toHalalas(body.deliveryFee);
        }
        // سعر مؤكد أقل من نص سعر الإعلان: احتمال يكمّلون الباقي برا فزعة — تنبيه للإدارة (ما يوقف الصفقة: التفاوض مسموح)
        if (unitPrice * 2 < listing.unit_price_halalas) {
          await raiseFlag({ userId: user.id, companyId: order.company_id, kind: 'scam_attempt', severity: 'medium', orderId: order.id, listingId: listing.id, data: { reason: 'price_drop', listed: toSar(listing.unit_price_halalas), confirmed: toSar(unitPrice) } }, tx);
        }
        const subtotal = lineTotal(order.quantity, unitPrice);
        const total = subtotal + deliveryFee;
        const min = toHalalas(settings.minOrderAmount);
        if (total < min) throw new HttpError(422, 'validation_failed', { fields: { unitPrice: `below_min_order:${settings.minOrderAmount}` } });
        if (total > HARD_MAX_TOTAL) throw new HttpError(422, 'validation_failed', { fields: { unitPrice: 'order_too_large' } });

        // Pro: خصم على عمولة الماركت (افتراضيًا النص) — من مزايا الباقة
        const discount = Math.min(100, Math.max(0, Number((await effectivePlan(company, tx)).features.marketCommissionDiscount) || 0));
        const bp = Math.round(percentToBp(settings.commissionPercent) * (1 - discount / 100));
        const s = settlement({ subtotal, deliveryFee, refunded: 0, bp });

        // حجز الكمية (ذريًا): يفشل إن لم تعد الكمية متاحة
        const reserved = await tx`
          UPDATE market_listings SET quantity_available = quantity_available - ${order.quantity},
            status = CASE WHEN quantity_available - ${order.quantity} <= 0 THEN 'sold_out' ELSE status END, updated_at = now()
          WHERE id = ${listing.id} AND status = 'published' AND quantity_available >= ${order.quantity}
          RETURNING id`;
        if (!reserved.count) throw new HttpError(409, 'insufficient_quantity');

        const due = new Date(Date.now() + settings.paymentWindowHours * HOUR);
        await transition(tx, order, 'order_created', {
          ...actor,
          action: 'order_confirmed',
          note: body.note,
          set: tx`, unit_price_halalas = ${unitPrice}, subtotal_halalas = ${subtotal}, delivery_fee_halalas = ${deliveryFee},
                  total_halalas = ${total}, commission_rate_bp = ${bp}, commission_halalas = ${s.commission},
                  seller_amount_halalas = ${s.sellerAmount}, quantity_reserved = true, payment_due_at = ${due},
                  confirmed_at = now(), seller_note = ${body.note}`,
        });
        await tx`UPDATE market_order_items SET unit_price_halalas = ${unitPrice}, line_total_halalas = ${subtotal}, updated_at = now() WHERE order_id = ${order.id}`;
        // عرض سعر من المشتري: البائع قبله كما هو، أو رد بسعر ثاني
        const offer = order.proposed_unit_price_halalas;
        const reply = offer ? (unitPrice === offer ? 'offer_accepted' : 'offer_countered') : null;
        await systemMessage(tx, order, reply || 'confirmed');
        await notify(
          order.buyer_id,
          reply ? `market_${reply}` : 'market_order_confirmed',
          { ref: order.ref, total: toSar(total), unitPrice: toSar(unitPrice), offer: offer ? toSar(offer) : undefined },
          `/market/orders/${order.ref}`,
          { email: true },
          tx
        );
        break;
      }
      case 'decline': {
        if (!body.reason) throw new HttpError(422, 'validation_failed', { fields: { reason: 'required' } });
        await transition(tx, order, 'cancelled', { ...actor, action: 'order_declined', note: body.reason, set: tx`, cancelled_at = now(), cancelled_by = 'seller', cancel_reason = ${body.reason}` });
        await systemMessage(tx, order, 'declined');
        await notify(order.buyer_id, 'market_order_declined', { ref: order.ref }, `/market/orders/${order.ref}`, { email: true }, tx);
        break;
      }
      case 'cancel': {
        if (side === 'seller' && !body.reason) throw new HttpError(422, 'validation_failed', { fields: { reason: 'required' } });
        if (['paid', 'processing'].includes(order.status)) {
          // إلغاء بعد الدفع = استرداد كامل للمشتري (يُنفذ بعد هذه المعاملة عبر البوابة)
          refundAfter = { orderId: order.id, amount: order.total_halalas - order.refunded_halalas, reason: body.reason, side, userId: user.id };
          break;
        }
        await transition(tx, order, 'cancelled', {
          ...actor,
          action: 'order_cancelled',
          note: body.reason,
          set: tx`, cancelled_at = now(), cancelled_by = ${side}, cancel_reason = ${body.reason ?? null},
                  payment_status = CASE WHEN payment_status = 'pending' THEN 'unpaid' ELSE payment_status END`,
        });
        await releaseReservation(tx, order);
        await systemMessage(tx, order, 'cancelled');
        const other = side === 'buyer' ? seller.owner_id : order.buyer_id;
        await notify(other, 'market_order_cancelled', { ref: order.ref, by: side }, `/market/orders/${order.ref}`, { email: true }, tx);
        // كثرة الإلغاء من نفس الطرف مؤشر إساءة استخدام
        const [{ n }] = await tx`
          SELECT COUNT(*)::int AS n FROM market_orders
          WHERE cancelled_by = ${side} AND cancelled_at > now() - interval '7 days'
            AND ${side === 'buyer' ? tx`buyer_id = ${user.id}` : tx`company_id = ${order.company_id}`}`;
        if (n >= 5 && n % 5 === 0) {
          await raiseFlag({ userId: user.id, companyId: side === 'seller' ? order.company_id : null, kind: 'order_cancellations', severity: n >= 10 ? 'high' : 'medium', orderId: order.id, data: { count7d: n, side } }, tx);
        }
        break;
      }
      case 'start_processing': {
        await transition(tx, order, 'processing', { ...actor, action: 'order_processing', note: body.note, set: tx`, processing_at = now()` });
        await systemMessage(tx, order, 'processing');
        await notify(order.buyer_id, 'market_order_status', { ref: order.ref, status: 'processing' }, `/market/orders/${order.ref}`, {}, tx);
        break;
      }
      case 'mark_ready': {
        await transition(tx, order, 'ready', { ...actor, action: 'order_ready', note: body.note, set: tx`, ready_at = now()` });
        await systemMessage(tx, order, 'ready');
        await notify(order.buyer_id, 'market_order_status', { ref: order.ref, status: 'ready' }, `/market/orders/${order.ref}`, { email: true }, tx);
        break;
      }
      case 'mark_delivered': {
        const autoAt = new Date(Date.now() + settings.autoCompleteDays * DAY);
        await transition(tx, order, 'delivered', { ...actor, action: 'order_delivered', note: body.note, set: tx`, delivered_at = now(), auto_complete_at = ${autoAt}` });
        await systemMessage(tx, order, 'delivered');
        await notify(order.buyer_id, 'market_order_delivered', { ref: order.ref, days: settings.autoCompleteDays }, `/market/orders/${order.ref}`, { email: true }, tx);
        break;
      }
      case 'confirm_receipt': {
        await completeOrder(tx, order, { ...actor, action: 'receipt_confirmed', note: body.note });
        break;
      }
      default:
        throw new HttpError(400, 'invalid_action');
    }
  });

  if (refundAfter) {
    const result = await issueRefund({
      orderId: refundAfter.orderId,
      amount: refundAfter.amount,
      actorId: refundAfter.userId,
      actorRole: refundAfter.side,
      reason: refundAfter.reason,
      expectStatuses: ['paid', 'processing'],
      ip,
      onSuccess: async (tx, fresh) => {
        await transition(tx, fresh, 'refunded', {
          actorRole: refundAfter.side,
          actorId: refundAfter.userId,
          action: 'order_cancelled_refunded',
          note: refundAfter.reason,
          ip,
          set: tx`, cancelled_at = now(), refunded_at = now(), cancelled_by = ${refundAfter.side}, cancel_reason = ${refundAfter.reason}`,
        });
        await releaseReservation(tx, fresh);
        await systemMessage(tx, fresh, 'refunded');
      },
    });
    if (!result.ok) throw new HttpError(502, 'refund_failed');
  }
}

// ——— الإكمال والتسوية ———
/** إكمال الطلب: حساب العمولة النهائية ومبلغ البائع وإنشاء مستحق التحويل (داخل معاملة) */
export async function completeOrder(tx, order, { actorRole, actorId = null, action, note = null, ip = null }) {
  const s = settlement({
    subtotal: order.subtotal_halalas,
    deliveryFee: order.delivery_fee_halalas,
    refunded: order.refunded_halalas,
    bp: order.commission_rate_bp ?? 0,
  });
  await transition(tx, order, 'completed', {
    actorRole,
    actorId,
    action,
    note,
    ip,
    set: tx`, completed_at = now(), auto_complete_at = NULL, status_before_dispute = NULL,
            commission_halalas = ${s.commission}, seller_amount_halalas = ${s.sellerAmount}`,
  });
  await tx`
    INSERT INTO market_transactions (order_id, type, amount_halalas, note)
    VALUES (${order.id}, 'commission', ${s.commission}, ${`${(order.commission_rate_bp ?? 0) / 100}%`})
    ON CONFLICT DO NOTHING`;

  if (s.sellerAmount > 0) {
    const acct = await one(tx`SELECT * FROM market_payout_accounts WHERE company_id = ${order.company_id}`);
    // البائع الموقوف: مستحقاته تنحجز لين تقرر الإدارة (ما تطلع تلقائيًا)
    const seller = await one(tx`SELECT status, market_suspended_at FROM companies WHERE id = ${order.company_id}`);
    const sellerHold = ['suspended', 'rejected', 'deleted'].includes(seller?.status) || seller?.market_suspended_at ? 'company_suspended' : null;
    const hold = sellerHold || (!acct ? 'payout_account_missing' : acct.status !== 'verified' ? 'payout_account_unverified' : null);
    await tx`
      INSERT INTO market_payouts (order_id, company_id, amount_halalas, status, hold_reason, beneficiary_name, iban_last4)
      VALUES (${order.id}, ${order.company_id}, ${s.sellerAmount}, ${hold ? 'on_hold' : 'pending'}, ${hold},
              ${acct?.beneficiary_name ?? null}, ${acct?.iban_last4 ?? null})`;
  }
  await systemMessage(tx, order, 'completed');
  const seller = await sellerOwner(tx, order.company_id);
  await notify(seller.owner_id, 'market_order_completed', { ref: order.ref, amount: toSar(s.sellerAmount) }, `/market/orders/${order.ref}`, { email: true }, tx);
  await notify(order.buyer_id, 'market_order_completed_buyer', { ref: order.ref }, `/market/orders/${order.ref}`, {}, tx);
  return s;
}

// ——— الدفع عبر البوابة ———
export async function createOrderCheckout({ user, ref, ip }) {
  const settings = await marketSettings();
  if (!gateway.moyasarConfigured()) throw new HttpError(503, 'payments_not_configured');
  const testMode = !!gateway.moyasarStatus().testMode;

  const prep = await sql.begin(async (tx) => {
    const { order, side } = await loadOrderFor(user, ref, tx, { lock: true });
    if (side !== 'buyer') throw forbidden();
    if (!['order_created', 'payment_pending'].includes(order.status)) throw new HttpError(409, 'invalid_transition', { status: order.status });
    if (order.payment_due_at && order.payment_due_at <= new Date()) throw new HttpError(409, 'payment_window_expired');
    // البائع انوقف بعد ما انفتح الطلب: ما ناخذ فلوس المشتري له (نفس شرط فتح الطلب)
    const seller = await one(tx`SELECT status, market_suspended_at FROM companies WHERE id = ${order.company_id}`);
    if (seller?.status !== 'verified' || seller.market_suspended_at) throw new HttpError(409, 'company_suspended');
    if (order.total_halalas > toHalalas(settings.maxOnlinePaymentAmount)) {
      throw new HttpError(409, 'amount_exceeds_online_limit', { max: settings.maxOnlinePaymentAmount, bankTransfer: settings.bankTransferEnabled });
    }
    // فاتورة معلقة حديثة بنفس المبلغ تُعاد بدل إنشاء أخرى
    const recent = await one(tx`
      SELECT ref, checkout_url FROM market_payments
      WHERE order_id = ${order.id} AND kind = 'charge' AND status = 'pending' AND provider = 'moyasar'
        AND amount_halalas = ${order.total_halalas} AND checkout_url IS NOT NULL AND created_at > now() - interval '30 minutes'
      ORDER BY id DESC LIMIT 1`);
    if (recent) return { order, reused: recent };

    const pref = `MP-${randomRef(10)}`;
    const [payment] = await tx`
      INSERT INTO market_payments (ref, order_id, user_id, kind, amount_halalas, status, provider, test_mode)
      VALUES (${pref}, ${order.id}, ${user.id}, 'charge', ${order.total_halalas}, 'pending', 'moyasar', ${testMode})
      RETURNING *`;
    if (order.status === 'order_created') {
      await transition(tx, order, 'payment_pending', { actorRole: 'buyer', actorId: user.id, action: 'checkout_started', ip, set: tx`, payment_status = 'pending'` });
    }
    return { order, payment };
  });
  if (prep.reused) return { ref: prep.reused.ref, url: prep.reused.checkout_url, reused: true };

  const { order, payment } = prep;
  try {
    const invoice = await gateway.createInvoice({
      amount: payment.amount_halalas,
      currency: 'SAR',
      description: `Fazaa Market ${order.ref}`,
      callbackUrl: `${config.apiPublicUrl}/api/payments/moyasar/callback`,
      successUrl: `${config.appUrl}/market/orders/${order.ref}?payment=${payment.ref}`,
      backUrl: `${config.appUrl}/market/orders/${order.ref}`,
      expiresAt: new Date(Math.min(order.payment_due_at?.getTime() ?? Infinity, Date.now() + 2 * DAY)),
      metadata: { payment_ref: payment.ref, kind: 'market', order_ref: order.ref },
    });
    await sql`UPDATE market_payments SET provider_id = ${invoice.id}, checkout_url = ${invoice.url}, updated_at = now() WHERE id = ${payment.id}`;
    return { ref: payment.ref, url: invoice.url, reused: false };
  } catch (err) {
    await sql`UPDATE market_payments SET status = 'failed', failure_reason = ${err.code || 'gateway_error'}, updated_at = now() WHERE id = ${payment.id}`;
    if (err instanceof gateway.GatewayError) {
      throw new HttpError(err.code === 'payments_not_configured' ? 503 : 502, err.code === 'payments_not_configured' ? err.code : 'payment_gateway_error');
    }
    throw err;
  }
}

/**
 * تطبيق دفعة مؤكدة على الطلب (مرة واحدة فقط). الدفعة التي تصل بعد إلغاء الطلب أو المكررة
 * تُسجل كمدفوعة غير مطبقة (applied = false) وتُسترد تلقائيًا للمشتري.
 */
export async function activateMarketPayment(paymentId, { providerPaymentId = null, fee = null } = {}) {
  const outcome = await sql.begin(async (tx) => {
    const p = await one(tx`SELECT * FROM market_payments WHERE id = ${paymentId} AND kind = 'charge' FOR UPDATE`);
    if (!p) throw notFound();
    if (p.status === 'paid') return { already: true };
    if (!['pending', 'failed', 'expired'].includes(p.status)) return { status: p.status };
    const order = await one(tx`SELECT * FROM market_orders WHERE id = ${p.order_id} FOR UPDATE`);
    const otherPaid = await one(tx`SELECT 1 FROM market_payments WHERE order_id = ${order.id} AND kind = 'charge' AND status = 'paid' AND applied AND id <> ${p.id}`);
    const applicable = ['order_created', 'payment_pending'].includes(order.status) && p.amount_halalas === order.total_halalas && !otherPaid;

    await tx`
      UPDATE market_payments SET status = 'paid', applied = ${applicable}, paid_at = now(),
        provider_payment_id = COALESCE(${providerPaymentId}, provider_payment_id), fee_halalas = ${fee}, failure_reason = NULL, updated_at = now()
      WHERE id = ${p.id}`;
    if (!applicable) {
      await raiseFlag({ userId: p.user_id, kind: 'payment_after_cancel', severity: 'medium', orderId: order.id, data: { payment: p.ref, orderStatus: order.status } }, tx);
      await marketLog(tx, { entityType: 'payment', entityId: p.id, orderId: order.id, actorRole: 'system', action: 'payment_not_applied', note: order.status });
      return { orphan: true };
    }

    await transition(tx, order, 'paid', {
      actorRole: 'system',
      action: 'payment_confirmed',
      note: p.provider,
      set: tx`, payment_status = 'paid', paid_at = now(), payment_due_at = NULL, processing_fee_halalas = ${fee}`,
    });
    await tx`INSERT INTO market_transactions (order_id, type, amount_halalas, payment_id) VALUES (${order.id}, 'buyer_payment', ${p.amount_halalas}, ${p.id})`;
    if (fee) await tx`INSERT INTO market_transactions (order_id, type, amount_halalas, payment_id, note) VALUES (${order.id}, 'processing_fee', ${fee}, ${p.id}, 'gateway fee')`;
    await systemMessage(tx, order, 'paid');
    const seller = await sellerOwner(tx, order.company_id);
    await notify(order.buyer_id, 'market_payment_confirmed', { ref: order.ref, total: toSar(order.total_halalas) }, `/market/orders/${order.ref}`, { email: true }, tx);
    await notify(seller.owner_id, 'market_order_paid', { ref: order.ref }, `/market/orders/${order.ref}`, { email: true }, tx);
    return { activated: true };
  });
  if (outcome.orphan) await refundOrphanPayment(paymentId).catch((err) => log.error('orphan payment refund failed', { paymentId, err }));
  return outcome;
}

/** التحقق من حالة الدفعة من ميسّر مباشرة (الحالة + المبلغ + العملة + رقم العملية) */
export async function verifyMarketPayment(payment) {
  if (payment.status === 'paid') return { status: 'paid' };
  if (payment.kind !== 'charge' || payment.provider !== 'moyasar' || !payment.provider_id) return { status: payment.status };
  if (!gateway.moyasarConfigured()) return { status: payment.status, error: 'payments_not_configured' };

  let inv;
  try {
    inv = await gateway.getInvoice(payment.provider_id);
  } catch (err) {
    return { status: payment.status, error: err.code || 'payment_gateway_error' };
  }
  const matches =
    inv?.id === payment.provider_id &&
    Number(inv.amount) === payment.amount_halalas &&
    String(inv.currency || '').toUpperCase() === payment.currency &&
    (!inv.metadata?.payment_ref || inv.metadata.payment_ref === payment.ref);
  const paidAttempt = Array.isArray(inv?.payments) ? inv.payments.find((x) => x.status === 'paid' || x.status === 'captured') : null;

  if (inv?.status === 'paid' && matches) {
    let fee = Number.isFinite(Number(paidAttempt?.fee)) ? Number(paidAttempt.fee) : null;
    if (fee == null && paidAttempt?.id) {
      fee = await gateway
        .getPayment(paidAttempt.id)
        .then((x) => (Number.isFinite(Number(x?.fee)) ? Number(x.fee) : null))
        .catch(() => null);
    }
    await activateMarketPayment(payment.id, { providerPaymentId: paidAttempt?.id ?? null, fee });
    return { status: 'paid' };
  }
  if (inv?.status === 'paid' && !matches) {
    log.error('SECURITY: paid market invoice does not match the payment record', { ref: payment.ref });
    await sql`UPDATE market_payments SET failure_reason = 'mismatch', updated_at = now() WHERE id = ${payment.id}`;
    await raiseFlag({ userId: payment.user_id, kind: 'payment_mismatch', severity: 'high', orderId: payment.order_id, data: { payment: payment.ref } });
    return { status: payment.status, error: 'payment_mismatch' };
  }
  const map = { expired: 'expired', canceled: 'cancelled', voided: 'cancelled', failed: 'failed' };
  const next = map[inv?.status];
  if (next && next !== payment.status) {
    await sql`UPDATE market_payments SET status = ${next}, updated_at = now() WHERE id = ${payment.id}`;
    if (next === 'failed') {
      const [o] = await sql`SELECT ref, buyer_id FROM market_orders WHERE id = ${payment.order_id}`;
      await notify(o.buyer_id, 'market_payment_failed', { ref: o.ref }, `/market/orders/${o.ref}`);
    }
    return { status: next };
  }
  return { status: next || 'pending' };
}

export async function syncOrderPayments(orderId) {
  const pending = await sql`
    SELECT * FROM market_payments WHERE order_id = ${orderId} AND kind = 'charge' AND status = 'pending' AND provider = 'moyasar' AND provider_id IS NOT NULL`;
  for (const p of pending) await verifyMarketPayment(p).catch((err) => log.error('market payment sync failed', { ref: p.ref, err }));
}

/** إشعار من ميسّر لفاتورة من فواتير السوق: نتحقق منها بأنفسنا */
export async function handleMarketGatewayNotification(invoiceIds) {
  for (const id of invoiceIds) {
    const payment = await one(sql`SELECT * FROM market_payments WHERE provider = 'moyasar' AND provider_id = ${id} AND kind = 'charge'`);
    if (payment) return verifyMarketPayment(payment);
  }
  return { status: 'ignored' };
}

/** تحويل بنكي استلمته فزعة فعليًا — تسجله الإدارة برقم مرجعي (المبلغ يجب أن يطابق الطلب تمامًا) */
export async function recordBankTransfer({ admin, ref, amount, reference, note, ip }) {
  const order = await one(sql`SELECT * FROM market_orders WHERE ref = ${ref}`);
  if (!order) throw notFound();
  if (!['order_created', 'payment_pending'].includes(order.status)) throw new HttpError(409, 'invalid_transition', { status: order.status });
  if (toHalalas(amount) !== order.total_halalas) throw new HttpError(422, 'validation_failed', { fields: { amount: 'amount_mismatch' } });
  const [p] = await sql`
    INSERT INTO market_payments (ref, order_id, user_id, kind, amount_halalas, status, provider, reference, note, recorded_by)
    VALUES (${`MP-${randomRef(10)}`}, ${order.id}, ${order.buyer_id}, 'charge', ${order.total_halalas}, 'pending', 'bank_transfer', ${reference}, ${note}, ${admin.id})
    RETURNING id`;
  await marketLog(sql, { entityType: 'payment', entityId: p.id, orderId: order.id, actorId: admin.id, actorRole: 'admin', action: 'bank_transfer_recorded', note: reference, ip });
  return activateMarketPayment(p.id);
}

// ——— الاسترداد ———
// الرد ضاع (مهلة أو انقطاع) وميسّر نفّذ الاسترداد فعلًا: نسأله قبل ما نسجّل الفشل، وإلا يكمل الطلب ويتحول المبلغ للبائع بعد ما رجع للمشتري
async function gatewayRefund(paymentId, amount, alreadyRefunded = 0) {
  try {
    return await gateway.refundPayment(paymentId, amount);
  } catch (err) {
    const p = await gateway.getPayment(paymentId).catch(() => null);
    if (Number(p?.refunded) >= alreadyRefunded + amount) return p;
    throw err;
  }
}

/**
 * استرداد مبلغ للمشتري على 3 مراحل حتى لا تُحجز أقفال قاعدة البيانات أثناء الاتصال بالبوابة:
 *  1) معاملة: التحقق + تسجيل طلب استرداد "قيد التنفيذ" (فهرس فريد يمنع استردادين متزامنين)
 *  2) الاتصال بميسّر (أو رقم مرجع التحويل البنكي من الإدارة)
 *  3) معاملة: تسجيل النتيجة، تحديث المبالغ والعمولة، ثم onSuccess لتغيير حالة الطلب
 */
export async function issueRefund({ orderId, amount, actorId = null, actorRole, reason = null, expectStatuses = null, reference = null, ip = null, onSuccess = null }) {
  let prep;
  try {
    prep = await sql.begin(async (tx) => {
      const order = await one(tx`SELECT * FROM market_orders WHERE id = ${orderId} FOR UPDATE`);
      if (!order) throw notFound();
      if (expectStatuses && !expectStatuses.includes(order.status)) throw new HttpError(409, 'invalid_transition', { status: order.status });
      const charge = await one(tx`SELECT * FROM market_payments WHERE order_id = ${orderId} AND kind = 'charge' AND status = 'paid' AND applied ORDER BY id LIMIT 1`);
      if (!charge) throw new HttpError(409, 'no_payment_to_refund');
      const refundable = order.total_halalas - order.refunded_halalas;
      if (!(amount > 0) || amount > refundable) throw new HttpError(422, 'validation_failed', { fields: { amount: `invalid_refund_amount:${toSar(refundable)}` } });
      if (charge.provider === 'bank_transfer' && !reference) throw new HttpError(422, 'validation_failed', { fields: { reference: 'required' } });
      const [refund] = await tx`
        INSERT INTO market_payments (ref, order_id, user_id, kind, amount_halalas, status, provider, parent_payment_id, test_mode, recorded_by, reference, note)
        VALUES (${`MP-${randomRef(10)}`}, ${orderId}, ${order.buyer_id}, 'refund', ${amount}, 'pending', ${charge.provider}, ${charge.id},
                ${charge.test_mode}, ${actorRole === 'admin' ? actorId : null}, ${reference}, ${reason})
        RETURNING *`;
      return { order, charge, refund };
    });
  } catch (err) {
    if (err?.code === '23505') throw new HttpError(409, 'refund_in_progress');
    throw err;
  }

  let ok = false;
  let failure = null;
  if (prep.charge.provider === 'moyasar') {
    try {
      if (!prep.charge.provider_payment_id) throw new gateway.GatewayError('missing_payment_id');
      const res = await gatewayRefund(prep.charge.provider_payment_id, amount, prep.order.refunded_halalas);
      ok = res.status === 'refunded' || Number(res.refunded) >= amount;
      if (!ok) failure = `gateway_status_${res.status}`;
    } catch (err) {
      failure = err.code || 'payment_gateway_error';
    }
  } else {
    ok = true; // تحويل بنكي نفذته الإدارة وسجلت رقمه المرجعي
  }

  return sql.begin(async (tx) => {
    if (!ok) {
      await tx`UPDATE market_payments SET status = 'failed', failure_reason = ${failure}, updated_at = now() WHERE id = ${prep.refund.id}`;
      await raiseFlag({ kind: 'refund_failed', severity: 'high', orderId, data: { amount: toSar(amount), failure } }, tx);
      await marketLog(tx, { entityType: 'payment', entityId: prep.refund.id, orderId, actorId, actorRole, action: 'refund_failed', note: failure, ip });
      return { ok: false, error: failure };
    }
    const order = await one(tx`SELECT * FROM market_orders WHERE id = ${orderId} FOR UPDATE`);
    await tx`UPDATE market_payments SET status = 'succeeded', paid_at = now(), updated_at = now() WHERE id = ${prep.refund.id}`;
    const refunded = order.refunded_halalas + amount;
    const s = order.commission_rate_bp != null
      ? settlement({ subtotal: order.subtotal_halalas, deliveryFee: order.delivery_fee_halalas, refunded, bp: order.commission_rate_bp })
      : null;
    await tx`
      UPDATE market_orders SET refunded_halalas = ${refunded},
        payment_status = ${refunded >= order.total_halalas ? 'refunded' : 'partially_refunded'},
        commission_halalas = ${s ? s.commission : null}, seller_amount_halalas = ${s ? s.sellerAmount : null}, updated_at = now()
      WHERE id = ${orderId}`;
    await tx`INSERT INTO market_transactions (order_id, type, amount_halalas, payment_id, note) VALUES (${orderId}, 'refund', ${amount}, ${prep.refund.id}, ${reason})`;
    await marketLog(tx, { entityType: 'payment', entityId: prep.refund.id, orderId, actorId, actorRole, action: 'refund_succeeded', note: reason, data: { amount: toSar(amount) }, ip });
    await notify(order.buyer_id, 'market_refund', { ref: order.ref, amount: toSar(amount) }, `/market/orders/${order.ref}`, { email: true }, tx);
    if (onSuccess) await onSuccess(tx, await one(tx`SELECT * FROM market_orders WHERE id = ${orderId}`));
    return { ok: true };
  });
}

/** استرداد دفعة لم تُطبق على الطلب (وصلت بعد الإلغاء أو مكررة) */
export async function refundOrphanPayment(paymentId) {
  const p = await one(sql`SELECT * FROM market_payments WHERE id = ${paymentId} AND kind = 'charge' AND status = 'paid' AND NOT applied`);
  if (!p) return { ok: false };
  const done = await one(sql`SELECT 1 FROM market_payments WHERE parent_payment_id = ${p.id} AND kind = 'refund' AND status IN ('pending', 'succeeded')`);
  if (done) return { ok: true, already: true };
  if (p.provider !== 'moyasar' || !p.provider_payment_id) {
    await raiseFlag({ kind: 'refund_failed', severity: 'high', orderId: p.order_id, data: { payment: p.ref, reason: 'manual_refund_required' } });
    return { ok: false };
  }
  const [refund] = await sql`
    INSERT INTO market_payments (ref, order_id, user_id, kind, amount_halalas, status, provider, parent_payment_id, test_mode, note)
    VALUES (${`MP-${randomRef(10)}`}, ${p.order_id}, ${p.user_id}, 'refund', ${p.amount_halalas}, 'pending', 'moyasar', ${p.id}, ${p.test_mode}, 'payment not applied')
    RETURNING id`;
  try {
    const res = await gatewayRefund(p.provider_payment_id, p.amount_halalas);
    const ok = res.status === 'refunded' || Number(res.refunded) >= p.amount_halalas;
    await sql`UPDATE market_payments SET status = ${ok ? 'succeeded' : 'failed'}, paid_at = ${ok ? new Date() : null}, updated_at = now() WHERE id = ${refund.id}`;
    if (!ok) throw new Error('refund not confirmed');
    const [o] = await sql`SELECT ref FROM market_orders WHERE id = ${p.order_id}`;
    await notify(p.user_id, 'market_refund', { ref: o.ref, amount: toSar(p.amount_halalas) }, `/market/orders/${o.ref}`, { email: true });
    return { ok: true };
  } catch (err) {
    await sql`UPDATE market_payments SET status = 'failed', failure_reason = ${err.code || 'refund_failed'}, updated_at = now() WHERE id = ${refund.id} AND status = 'pending'`;
    await raiseFlag({ kind: 'refund_failed', severity: 'high', orderId: p.order_id, data: { payment: p.ref } });
    return { ok: false };
  }
}

// ——— مستحقات البائعين ———
export async function markPayoutPaid({ admin, payoutId, reference, note, ip }) {
  return sql.begin(async (tx) => {
    const payout = await one(tx`SELECT * FROM market_payouts WHERE id = ${payoutId} FOR UPDATE`);
    if (!payout) throw notFound();
    if (payout.status !== 'pending') throw new HttpError(409, 'invalid_status', { status: payout.status });
    const order = await one(tx`SELECT * FROM market_orders WHERE id = ${payout.order_id} FOR UPDATE`);
    if (order.status !== 'completed') throw new HttpError(409, 'invalid_transition', { status: order.status });
    if (order.seller_amount_halalas !== payout.amount_halalas) throw new HttpError(409, 'payout_amount_mismatch');
    await tx`
      UPDATE market_payouts SET status = 'paid', reference = ${reference}, processed_by = ${admin.id}, paid_at = now(), hold_reason = NULL, updated_at = now()
      WHERE id = ${payout.id}`;
    await tx`INSERT INTO market_transactions (order_id, type, amount_halalas, payout_id, note) VALUES (${order.id}, 'seller_payout', ${payout.amount_halalas}, ${payout.id}, ${reference})`;
    await transition(tx, order, 'paid_out', { actorRole: 'admin', actorId: admin.id, action: 'payout_sent', note, ip, set: tx`, paid_out_at = now()` });
    await marketLog(tx, { entityType: 'payout', entityId: payout.id, orderId: order.id, actorId: admin.id, actorRole: 'admin', action: 'payout_paid', note: reference, ip });
    const seller = await sellerOwner(tx, order.company_id);
    await notify(seller.owner_id, 'market_payout_sent', { ref: order.ref, amount: toSar(payout.amount_halalas) }, '/market/seller/payouts', { email: true }, tx);
  });
}

/** عند اعتماد حساب الاستلام: المستحقات المعلقة بسبب الحساب تصبح جاهزة للتحويل */
export async function releaseAccountHolds(q, companyId, acct) {
  await q`
    UPDATE market_payouts SET status = 'pending', hold_reason = NULL, beneficiary_name = ${acct.beneficiary_name}, iban_last4 = ${acct.iban_last4}, updated_at = now()
    WHERE company_id = ${companyId} AND status = 'on_hold' AND hold_reason IN ('payout_account_missing', 'payout_account_unverified')`;
}

// ——— المهام الدورية ———
export async function runMarketJobs() {
  const settings = await marketSettings();
  const result = { synced: 0, expiredUnpaid: 0, expiredInquiries: 0, autoCompleted: 0 };

  // 1) مزامنة الدفعات المعلقة مع ميسّر (يلتقط أي إشعار لم يصل)
  if (gateway.moyasarConfigured()) {
    const pending = await sql`
      SELECT * FROM market_payments WHERE kind = 'charge' AND status = 'pending' AND provider = 'moyasar' AND provider_id IS NOT NULL
        AND created_at < now() - interval '10 minutes' AND created_at > now() - interval '3 days'
      ORDER BY updated_at, id LIMIT 50`;
    for (const p of pending) {
      await verifyMarketPayment(p).catch((err) => log.error('market payment sync failed', { ref: p.ref, err }));
      // الأقدم فحصًا أول: الفواتير المتروكة ما تحجز الدور عن دفعة ضاع إشعارها
      await sql`UPDATE market_payments SET updated_at = now() WHERE id = ${p.id} AND status = 'pending'`;
      result.synced += 1;
    }
  }
  await sql`UPDATE market_payments SET status = 'expired', updated_at = now() WHERE kind = 'charge' AND status = 'pending' AND provider = 'moyasar' AND created_at < now() - interval '3 days'`;

  // 2) إلغاء الطلبات غير المدفوعة بعد انتهاء مهلة الدفع وإرجاع الكمية المحجوزة
  const overdue = await sql`SELECT id, status FROM market_orders WHERE status IN ('order_created', 'payment_pending') AND payment_due_at < now() LIMIT 100`;
  for (const o of overdue) {
    if (o.status === 'payment_pending') await syncOrderPayments(o.id);
    const done = await sql.begin(async (tx) => {
      const order = await one(tx`SELECT * FROM market_orders WHERE id = ${o.id} FOR UPDATE`);
      if (!['order_created', 'payment_pending'].includes(order.status) || !(order.payment_due_at < new Date())) return false;
      await transition(tx, order, 'cancelled', {
        actorRole: 'system',
        action: 'payment_window_expired',
        set: tx`, cancelled_at = now(), cancelled_by = 'system', cancel_reason = 'payment_window_expired', payment_status = 'unpaid'`,
      });
      await releaseReservation(tx, order);
      await systemMessage(tx, order, 'expired');
      const seller = await sellerOwner(tx, order.company_id);
      await notify(order.buyer_id, 'market_order_expired', { ref: order.ref }, `/market/orders/${order.ref}`, { email: true }, tx);
      await notify(seller.owner_id, 'market_order_expired', { ref: order.ref }, `/market/orders/${order.ref}`, {}, tx);
      return true;
    });
    if (done) result.expiredUnpaid += 1;
  }

  // 3) الاستفسارات التي لم يرد عليها البائع خلال المهلة
  const staleInquiries = await sql`
    SELECT id FROM market_orders WHERE status = 'inquiry' AND created_at < now() - make_interval(days => ${settings.inquiryExpiryDays}) LIMIT 100`;
  for (const o of staleInquiries) {
    await sql.begin(async (tx) => {
      const order = await one(tx`SELECT * FROM market_orders WHERE id = ${o.id} FOR UPDATE`);
      if (order.status !== 'inquiry') return;
      await transition(tx, order, 'cancelled', { actorRole: 'system', action: 'inquiry_expired', set: tx`, cancelled_at = now(), cancelled_by = 'system', cancel_reason = 'inquiry_expired'` });
      await systemMessage(tx, order, 'expired');
      await notify(order.buyer_id, 'market_order_expired', { ref: order.ref }, `/market/orders/${order.ref}`, {}, tx);
    });
    result.expiredInquiries += 1;
  }

  // 4) الإكمال التلقائي بعد مهلة تأكيد الاستلام (إن لم يفتح المشتري نزاعًا)
  const due = await sql`SELECT id FROM market_orders WHERE status = 'delivered' AND auto_complete_at < now() LIMIT 100`;
  for (const o of due) {
    await sql.begin(async (tx) => {
      const order = await one(tx`SELECT * FROM market_orders WHERE id = ${o.id} FOR UPDATE`);
      if (order.status !== 'delivered' || !(order.auto_complete_at < new Date())) return;
      await completeOrder(tx, order, { actorRole: 'system', action: 'auto_completed' });
    });
    result.autoCompleted += 1;
  }
  return result;
}

export { notifyAdmins };
