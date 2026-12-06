import { sql, one } from '../db/index.js';
import { adminCan } from '../middleware/adminScopes.js';
import { HttpError, notFound } from '../lib/errors.js';
import { detectContactInfo, detectScam, detectSplitContact } from '../lib/contactGuard.js';
import { assertNotMuted, MUTE_AFTER } from './chatGuard.js';
import { reviewMarketMessage } from './marketWatch.js';
import { publicUrl } from '../integrations/storage.js';
import { notify } from './notifications.js';
import { marketSettings, revealStatuses } from './marketSettings.js';
import { raiseFlag, assertCanBuy } from './market.js';
import { maskName } from './companies.js';
import { maskAbuse } from './moderation.js';

// المحادثات الداخلية بين المشتري والبائع. كل رسالة تُفحص في الخادم:
//  - منع تبادل الأرقام والبريد والروابط وحسابات التواصل قبل اكتمال الصفقة (حسب قاعدة الكشف في الإعدادات)
//  - منع تكرار نفس الرسالة (إغراق) — مع حد معدل للطلبات في المسار نفسه
//  - كل محاولة تحايل تُسجل كنشاط مشبوه لمراجعة الإدارة

/** الطرف في المحادثة: buyer أو seller (مالك الشركة) أو admin — غير ذلك 404 */
export async function loadThreadFor(user, threadId, q = sql) {
  const t = await one(q`
    SELECT t.*, co.owner_id AS seller_owner_id, co.name AS company_name, co.slug AS company_slug, co.logo AS company_logo,
           l.title AS listing_title, u.name AS buyer_name, bc.name AS buyer_company_name
    FROM market_threads t
    JOIN companies co ON co.id = t.company_id
    JOIN market_listings l ON l.id = t.listing_id
    JOIN users u ON u.id = t.buyer_id
    LEFT JOIN companies bc ON bc.owner_id = t.buyer_id AND bc.status = 'verified'
    WHERE t.id = ${threadId}`);
  if (!t) throw notFound();
  const side = t.buyer_id === user.id ? 'buyer' : t.seller_owner_id === user.id ? 'seller' : adminCan(user, 'finance') ? 'admin' : null;
  if (!side) throw notFound();
  return { thread: t, side };
}

/** هل وصلت أي صفقة في هذه المحادثة لمرحلة كشف بيانات التواصل؟ */
async function threadUnlocked(threadId) {
  const statuses = revealStatuses(await marketSettings());
  if (!statuses.length) return false;
  return !!(await one(sql`SELECT 1 FROM market_orders WHERE thread_id = ${threadId} AND status IN ${sql(statuses)} LIMIT 1`));
}

function messageView(m, viewerSide) {
  return {
    id: m.id,
    side: m.sender_side,
    mine: m.sender_side === viewerSide,
    body: m.hidden_at ? null : m.body,
    photo: m.image_key && !m.hidden_at ? `/api/market/threads/${m.thread_id}/messages/${m.id}/photo` : null,
    hidden: !!m.hidden_at,
    orderRef: m.order_ref ?? null,
    createdAt: m.created_at,
  };
}

export async function threadView(thread, side, { limit = 200 } = {}) {
  const messages = await sql`
    SELECT m.*, o.ref AS order_ref FROM market_messages m LEFT JOIN market_orders o ON o.id = m.order_id
    WHERE m.thread_id = ${thread.id} ORDER BY m.id DESC LIMIT ${limit}`;
  const orders = await sql`
    SELECT ref, status, total_halalas, created_at FROM market_orders WHERE thread_id = ${thread.id} ORDER BY id DESC LIMIT 20`;
  const cover = await one(sql`SELECT storage_key FROM market_listing_images WHERE listing_id = ${thread.listing_id} ORDER BY sort_order, id LIMIT 1`);
  return {
    id: thread.id,
    side,
    status: thread.status,
    listing: { id: thread.listing_id, title: thread.listing_title, image: publicUrl(cover?.storage_key) },
    seller: { companyId: thread.company_id, name: thread.company_name, slug: thread.company_slug, logo: publicUrl(thread.company_logo) },
    buyer: { name: thread.buyer_company_name || (side === 'buyer' ? thread.buyer_name : maskName(thread.buyer_name)) },
    unlocked: await threadUnlocked(thread.id),
    orders: orders.map((o) => ({ ref: o.ref, status: o.status, total: o.total_halalas / 100, createdAt: o.created_at })),
    messages: messages.reverse().map((m) => messageView(m, side)),
  };
}

export async function markRead(thread, side) {
  if (side === 'buyer') await sql`UPDATE market_threads SET buyer_last_read_at = now() WHERE id = ${thread.id}`;
  if (side === 'seller') await sql`UPDATE market_threads SET seller_last_read_at = now() WHERE id = ${thread.id}`;
}

/** قائمة محادثات المستخدم: كمشترٍ، وكبائع إن كان يملك شركة */
export async function listThreads(user) {
  const rows = await sql`
    SELECT t.*, l.title AS listing_title, co.name AS company_name, co.owner_id AS seller_owner_id, u.name AS buyer_name, bc.name AS buyer_company_name,
      (SELECT storage_key FROM market_listing_images i WHERE i.listing_id = t.listing_id ORDER BY i.sort_order, i.id LIMIT 1) AS cover_key,
      (SELECT CASE WHEN m.body = '' AND m.image_key IS NOT NULL THEN '📷' ELSE m.body END FROM market_messages m WHERE m.thread_id = t.id AND m.hidden_at IS NULL ORDER BY m.id DESC LIMIT 1) AS last_body,
      (SELECT sender_side FROM market_messages m WHERE m.thread_id = t.id ORDER BY m.id DESC LIMIT 1) AS last_side,
      (SELECT COUNT(*) FROM market_messages m WHERE m.thread_id = t.id AND m.sender_side <> 'buyer' AND m.hidden_at IS NULL
         AND m.created_at > COALESCE(t.buyer_last_read_at, '-infinity'))::int AS unread_buyer,
      (SELECT COUNT(*) FROM market_messages m WHERE m.thread_id = t.id AND m.sender_side <> 'seller' AND m.hidden_at IS NULL
         AND m.created_at > COALESCE(t.seller_last_read_at, '-infinity'))::int AS unread_seller
    FROM market_threads t
    JOIN market_listings l ON l.id = t.listing_id
    JOIN companies co ON co.id = t.company_id
    JOIN users u ON u.id = t.buyer_id
    LEFT JOIN companies bc ON bc.owner_id = t.buyer_id AND bc.status = 'verified'
    WHERE (t.buyer_id = ${user.id} OR co.owner_id = ${user.id})
      AND EXISTS (SELECT 1 FROM market_messages m WHERE m.thread_id = t.id)
    ORDER BY t.last_message_at DESC
    LIMIT 200`;
  return rows.map((t) => {
    const side = t.buyer_id === user.id ? 'buyer' : 'seller';
    return {
      id: t.id,
      side,
      listing: { id: t.listing_id, title: t.listing_title, image: publicUrl(t.cover_key) },
      counterpart: side === 'buyer' ? t.company_name : t.buyer_company_name || maskName(t.buyer_name),
      lastMessage: t.last_body,
      lastSide: t.last_side,
      lastMessageAt: t.last_message_at,
      unread: side === 'buyer' ? t.unread_buyer : t.unread_seller,
    };
  });
}

export async function unreadThreadsCount(userId) {
  const [{ n }] = await sql`
    SELECT COUNT(*)::int AS n FROM market_threads t JOIN companies co ON co.id = t.company_id
    WHERE (t.buyer_id = ${userId} AND EXISTS (SELECT 1 FROM market_messages m WHERE m.thread_id = t.id AND m.sender_side <> 'buyer' AND m.hidden_at IS NULL
             AND m.created_at > COALESCE(t.buyer_last_read_at, '-infinity')))
       OR (co.owner_id = ${userId} AND EXISTS (SELECT 1 FROM market_messages m WHERE m.thread_id = t.id AND m.sender_side <> 'seller' AND m.hidden_at IS NULL
             AND m.created_at > COALESCE(t.seller_last_read_at, '-infinity')))`;
  return n;
}

/**
 * الرقم المقسوم على كذا رسالة ("0551" ثم "234567") — نجمع أرقام آخر رسايل نفس المرسل.
 * q: معاملة ماسكة قفل المرسل لما الفحص لازم يكون ورا الحفظ مباشرة (رسالتان متزامنتان كل وحدة ما تشوف الثانية).
 */
async function detectSplitInThread({ user, thread, body }, q = sql) {
  const recent = await q`
    SELECT body FROM market_messages WHERE thread_id = ${thread.id} AND sender_id = ${user.id} AND body <> ''
      AND created_at > now() - interval '30 minutes' ORDER BY id DESC LIMIT 8`;
  return recent.length ? detectSplitContact(recent.map((m) => m.body).reverse(), body) : { found: false, kinds: [] };
}

/** تسجيل محاولة التواصل (مع الإيقاف بعد التكرار) ورفض الرسالة — برا أي معاملة */
async function rejectContact({ user, thread, side, body, kinds }) {
  const [{ n }] = await sql`
    SELECT COUNT(*)::int AS n FROM market_flags WHERE user_id = ${user.id} AND kind = 'contact_info_attempt' AND created_at > now() - interval '24 hours'`;
  await raiseFlag({
    userId: user.id,
    companyId: side === 'seller' ? thread.company_id : null,
    kind: 'contact_info_attempt',
    severity: n >= 4 ? 'high' : n >= 2 ? 'medium' : 'low',
    threadId: thread.id,
    listingId: thread.listing_id,
    data: { kinds, side, excerpt: body.slice(0, 160) },
  });
  if (n + 1 >= MUTE_AFTER) await sql`UPDATE users SET chat_muted_until = now() + interval '24 hours' WHERE id = ${user.id}`;
  throw new HttpError(422, 'contact_info_blocked', { kinds });
}

/** فحص الرسالة قبل حفظها (يرمي 422 مع أنواع المخالفة، ويسجل المحاولة). يرجع true لو قاعدة منع التواصل سارية على المحادثة */
async function guardMessage({ user, thread, side, body }) {
  await assertNotMuted(user.id); // موقوف 24 ساعة بعد تكرار محاولات الأرقام (نفس إيقاف محادثة الطلبات)
  if (!body) return false; // صورة بدون نص
  // طلب كود تحقق / بيانات بطاقة / كلمة مرور / نفاذ: يتحجب دايمًا حتى بعد اكتمال الصفقة
  if (detectScam(body).kinds.includes('credentials')) {
    await raiseFlag({ userId: user.id, companyId: side === 'seller' ? thread.company_id : null, kind: 'scam_attempt', severity: 'high', threadId: thread.id, listingId: thread.listing_id, data: { side, excerpt: body.slice(0, 160) } });
    throw new HttpError(422, 'scam_blocked');
  }
  // دفع أو تحويل برا فزعة (حسابي، STC Pay، عربون كاش، بطاقات شحن…): ينحجب، وينزل تنبيه في المحادثة عشان الطرف الثاني يدري
  const scam = detectScam(body);
  // «حساب فزعة» مسموح ("حولت على حساب فزعة") — بس لو باقي الرسالة لسا فيه دفع برا ("على حسابي مو حساب فزعة") تنحجب
  const rest = body.replace(/(?:على|علي|ل|في)?\s*حساب\s+(?:فزعه|فزعة|المنصه|المنصة)/g, ' ');
  if (scam.kinds.includes('pay_outside') && detectScam(rest).kinds.includes('pay_outside')) {
    await raiseFlag({ userId: user.id, companyId: side === 'seller' ? thread.company_id : null, kind: 'scam_attempt', severity: 'medium', threadId: thread.id, listingId: thread.listing_id, data: { kinds: ['pay_outside'], side, excerpt: body.slice(0, 160) } });
    const warned = await one(sql`SELECT 1 FROM market_messages WHERE thread_id = ${thread.id} AND sender_side = 'system' AND body = 'scam_warning' AND created_at > now() - interval '6 hours' LIMIT 1`);
    if (!warned) await sql`INSERT INTO market_messages (thread_id, sender_side, body) VALUES (${thread.id}, 'system', 'scam_warning')`;
    throw new HttpError(422, 'pay_outside_blocked');
  }
  const locked = !(await threadUnlocked(thread.id));
  if (locked) {
    let result = detectContactInfo(body);
    if (!result.found) result = await detectSplitInThread({ user, thread, body });
    if (result.found) await rejectContact({ user, thread, side, body, kinds: result.kinds });
  }
  const dup = await one(sql`
    SELECT 1 FROM market_messages WHERE sender_id = ${user.id} AND body = ${body} AND created_at > now() - interval '10 minutes' LIMIT 1`);
  if (dup) {
    await raiseFlag({ userId: user.id, kind: 'duplicate_message', threadId: thread.id, data: { side } });
    throw new HttpError(429, 'duplicate_message');
  }
  return locked;
}

export async function postMessage({ user, thread, side, body, imageKey = null }) {
  if (side === 'admin') throw new HttpError(403, 'forbidden');
  if (thread.status !== 'open') throw new HttpError(409, 'thread_closed');
  if (side === 'buyer') await assertCanBuy(user);
  if (side === 'seller') {
    const co = await one(sql`SELECT status, market_suspended_at FROM companies WHERE id = ${thread.company_id}`);
    if (co.status === 'suspended' || co.market_suspended_at) throw new HttpError(403, 'market_seller_suspended');
  }
  body = maskAbuse(body).text;
  const locked = await guardMessage({ user, thread, side, body });

  const recipient = side === 'buyer' ? thread.seller_owner_id : thread.buyer_id;
  const lastRead = side === 'buyer' ? thread.seller_last_read_at : thread.buyer_last_read_at;
  let split = null;
  const msg = await sql.begin(async (tx) => {
    // قفل المرسل، ثم فحص الرقم المقسوم من جديد والحفظ ورا بعض: رسالتان متزامنتان («0551» و«234567») كانت كل وحدة تعدّي الفحص لأنها ما تشوف الثانية
    await tx`SELECT pg_advisory_xact_lock(73215700, ${user.id})`;
    if (locked) split = await detectSplitInThread({ user, thread, body }, tx);
    if (split?.found) return null;
    // إشعار واحد فقط لكل دفعة رسائل غير مقروءة (لا إغراق للإشعارات)
    const [{ n: unreadBefore }] = await tx`
      SELECT COUNT(*)::int AS n FROM market_messages
      WHERE thread_id = ${thread.id} AND sender_side = ${side} AND created_at > COALESCE(${lastRead}, '-infinity'::timestamptz)`;
    const [m] = await tx`
      INSERT INTO market_messages (thread_id, sender_id, sender_side, body, image_key) VALUES (${thread.id}, ${user.id}, ${side}, ${body}, ${imageKey}) RETURNING *`;
    await tx`
      UPDATE market_threads SET last_message_at = now(),
        buyer_last_read_at = CASE WHEN ${side} = 'buyer' THEN now() ELSE buyer_last_read_at END,
        seller_last_read_at = CASE WHEN ${side} = 'seller' THEN now() ELSE seller_last_read_at END
      WHERE id = ${thread.id}`;
    // دفع برا فزعة: تنبيه نظام للطرفين (مرة كل 6 ساعات في نفس المحادثة)
    if (detectScam(body).kinds.includes('pay_outside')) {
      const warned = await tx`SELECT 1 FROM market_messages WHERE thread_id = ${thread.id} AND sender_side = 'system' AND body = 'scam_warning' AND created_at > now() - interval '6 hours' LIMIT 1`;
      if (!warned.length) await tx`INSERT INTO market_messages (thread_id, sender_side, body) VALUES (${thread.id}, 'system', 'scam_warning')`;
    }
    if (!unreadBefore) {
      await notify(recipient, 'market_message', { title: thread.listing_title, from: side }, `/market/messages/${thread.id}`, {}, tx);
    }
    return m;
  });
  // التسجيل والرفض بعد ما تنقفل المعاملة: ما نمسك اتصالين من المجمّع مع بعض
  if (!msg) await rejectContact({ user, thread, side, body, kinds: split.kinds });
  // مراقب الذكاء الاصطناعي في الخلفية (ما يأخر الإرسال)
  if (body) reviewMarketMessage({ thread, side, messageId: msg.id, body, userId: user.id }).catch(() => {});
  return messageView(msg, side);
}

/** بدء محادثة جديدة من صفحة الإعلان (المشتري فقط) أو متابعة المحادثة الموجودة */
export async function startThread({ user, listing }) {
  await assertCanBuy(user);
  if (listing.owner_id === user.id) throw new HttpError(403, 'cannot_message_own_listing');
  const [t] = await sql`
    INSERT INTO market_threads (listing_id, company_id, buyer_id) VALUES (${listing.id}, ${listing.company_id}, ${user.id})
    ON CONFLICT (listing_id, buyer_id) DO UPDATE SET listing_id = EXCLUDED.listing_id
    RETURNING id`;
  return t.id;
}
