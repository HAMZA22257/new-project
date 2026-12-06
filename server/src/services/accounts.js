import { sql, one } from '../db/index.js';
import { hashPassword } from '../lib/password.js';
import { randomToken, hmac } from '../lib/crypto.js';
import { storage, thumbKey } from '../integrations/storage.js';
import { log } from '../lib/logger.js';
import { destroyAllSessions } from './sessions.js';
import { REMOVED } from './retention.js';

/*
  حذف الحساب بالكامل (حق المستخدم في نظام حماية البيانات الشخصية) — لكل أنواع الحسابات:
    - كل البيانات الشخصية تنمسح: الاسم، البريد، الجوال، كلمة المرور، الدخول بجوجل، العناوين، المفضلة،
      الإشعارات، الأجهزة، الصور اللي رفعها (المحادثات، التقييمات، صور المشكلة)، وملاحظات الشركات عنه.
    - صاحب الشركة: صفحة الشركة تنحذف (ما تظهر في أي مكان)، والشعار وصور الأعمال ووثائق السجل والحساب البنكي
      تنمسح، والاشتراك يتلغى، وإعلانات الماركت تنشال، وحسابات الفنيين التابعين له تنحذف معه.
    - الطلبات والتقييمات القديمة تبقى عند الطرف الثاني بدون أي بيانات شخصية ("مستخدم محذوف") —
      عشان سجل الشركة وتقييمها ما يختل، وسجل العمليات الأمنية يبقى (التزام نظامي).
    - البريد ينفك: يقدر يسجل من جديد بنفس البريد أو بنفس حساب جوجل.
*/

const OPEN_REQUEST = ['new', 'accepted', 'in_progress'];
const OPEN_ORDER = ['inquiry', 'order_created', 'payment_pending', 'paid', 'processing', 'ready', 'delivered', 'disputed'];

/** سبب يمنع الحذف الحين (رمز خطأ) أو null */
export async function deletionBlocker(user) {
  if (user.role === 'admin') return 'admin_cannot_self_delete';
  const company = user.role === 'company' ? await one(sql`SELECT id FROM companies WHERE owner_id = ${user.id}`) : null;
  const [{ n }] = await sql`
    SELECT (SELECT COUNT(*) FROM service_requests WHERE customer_id = ${user.id} AND status = ANY(${OPEN_REQUEST}))
         + (SELECT COUNT(*) FROM market_orders WHERE buyer_id = ${user.id} AND status = ANY(${OPEN_ORDER}))
         + ${company ? sql`(SELECT COUNT(*) FROM service_requests WHERE company_id = ${company.id} AND status = ANY(${OPEN_REQUEST}))` : sql`0`}
         + ${company ? sql`(SELECT COUNT(*) FROM market_orders WHERE company_id = ${company.id} AND status = ANY(${OPEN_ORDER}))` : sql`0`}
      AS n`;
  if (n > 0) return 'has_open_requests';
  if (company) {
    // الحذف يمسح الحساب البنكي: مستحقات الماركت والخدمات، والمبلغ المحجوز لطلب خدمة، كلها تمنعه لين تتسوى
    const [{ p }] = await sql`
      SELECT ((SELECT COUNT(*) FROM market_payouts WHERE company_id = ${company.id} AND status IN ('pending', 'on_hold'))
            + (SELECT COUNT(*) FROM request_payouts WHERE company_id = ${company.id} AND status IN ('pending', 'on_hold'))
            + (SELECT COUNT(*) FROM service_requests WHERE company_id = ${company.id} AND pay_status = 'held'))::int AS p`;
    if (p > 0) return 'has_pending_payouts';
  }
  return null;
}

/** بيانات المستخدم الشخصية (مشتركة بين كل الأنواع) */
async function scrubUser(tx, user, reason = 'self_deleted') {
  const placeholder = await hashPassword(randomToken(32));
  await tx`
    UPDATE users SET name = 'مستخدم محذوف', email = ${`deleted-${user.id}-${hmac(user.email).slice(0, 8)}@deleted.invalid`}, phone = NULL,
      password_hash = ${placeholder}, status = 'deleted', status_reason = ${reason}, google_sub = NULL,
      totp_enabled = false, totp_secret_enc = NULL, recovery_codes = NULL, locked_until = NULL, avatar = NULL, updated_at = now()
    WHERE id = ${user.id}`;
  for (const t of ['favorites', 'market_favorites', 'notifications', 'user_addresses', 'push_subscriptions', 'user_devices', 'service_alerts', 'market_saved_searches', 'auth_tokens', 'email_codes', 'mfa_challenges', 'home_assets']) {
    await tx`DELETE FROM ${tx(t)} WHERE user_id = ${user.id}`;
  }
  // «انشر شغلك» و«مطلوب»: تتسكر مثل ما يسكرها صاحبها (الشركات كانت تشوفها وتقدّم عليها بعد الحذف)، والجوال والعنوان ينشالون
  await tx`UPDATE job_bids SET status = 'lost', updated_at = now() WHERE status = 'active' AND job_id IN (SELECT id FROM open_jobs WHERE customer_id = ${user.id} AND status = 'open')`;
  await tx`UPDATE open_jobs SET status = CASE WHEN status = 'open' THEN 'closed' ELSE status END, contact_phone = '', address = NULL, updated_at = now() WHERE customer_id = ${user.id}`;
  await tx`UPDATE market_wanted SET status = 'closed', updated_at = now() WHERE user_id = ${user.id} AND status = 'open'`;
  await tx`DELETE FROM company_customer_notes WHERE customer_id = ${user.id}`;
  await tx`DELETE FROM company_members WHERE user_id = ${user.id}`;
  // رابط مشاركة السجل (/history/<token>) يموت مع الحساب، وتذاكر الدعم تفقد بياناتها الشخصية (الاسم والإيميل والجوال ونصوص المستخدم)
  await tx`DELETE FROM history_shares WHERE user_id = ${user.id}`;
  await tx`UPDATE support_replies SET body = '[محذوف بطلب صاحب الحساب]' WHERE sender_id = ${user.id} AND NOT from_admin`;
  await tx`DELETE FROM assistant_memory WHERE user_id = ${user.id}`;
  await tx`UPDATE contact_messages SET name = 'مستخدم محذوف', email = 'deleted@deleted.invalid', phone = NULL, message = '[محذوف بطلب صاحب الحساب]' WHERE user_id = ${user.id}`;
  // الطلبات تبقى عند الشركة بدون جوال ولا عنوان، والفني المحذوف ينشال من الطلبات المسندة له
  await tx`UPDATE service_requests SET contact_phone = NULL, address = NULL, on_site_name = NULL, on_site_phone = NULL WHERE customer_id = ${user.id}`;
  // اشتراكه في عروض الحي اللي ما انفتح لها طلب: جواله وعنوانه ما يتحولون لطلب جديد بعد الحذف
  await tx`DELETE FROM group_deal_members WHERE user_id = ${user.id} AND request_id IS NULL`;
  await tx`UPDATE service_requests SET assigned_to = NULL WHERE assigned_to = ${user.id}`;
  await tx`UPDATE market_orders SET delivery_address = NULL WHERE buyer_id = ${user.id}`;
}

/** الصور اللي رفعها المستخدم (المحادثات، التقييمات، صور المشكلة مع الطلب): نشيلها من السجلات ونرجع مفاتيحها للحذف */
async function takeUserFiles(tx, userId) {
  const rows = await tx`
    SELECT image_key AS k FROM request_messages WHERE sender_id = ${userId} AND image_key IS NOT NULL
    UNION ALL SELECT voice_key FROM request_messages WHERE sender_id = ${userId} AND voice_key IS NOT NULL
    UNION ALL SELECT video_key FROM request_messages WHERE sender_id = ${userId} AND video_key IS NOT NULL
    UNION ALL SELECT image_key FROM market_messages WHERE sender_id = ${userId} AND image_key IS NOT NULL
    UNION ALL SELECT rp.storage_key FROM review_photos rp JOIN reviews rv ON rv.id = rp.review_id WHERE rv.customer_id = ${userId}
    UNION ALL SELECT ra.storage_key FROM request_attachments ra JOIN service_requests sr ON sr.id = ra.request_id WHERE sr.customer_id = ${userId}
    UNION ALL SELECT storage_key FROM identity_checks WHERE user_id = ${userId} AND storage_key IS NOT NULL
    UNION ALL SELECT storage_key FROM cr_disputes WHERE claimant_id = ${userId} AND storage_key IS NOT NULL`;
  await tx`DELETE FROM identity_checks WHERE user_id = ${userId}`;
  await tx`DELETE FROM cr_disputes WHERE claimant_id = ${userId}`;
  await tx`
    UPDATE request_messages SET image_key = NULL, lat = NULL, lng = NULL, voice_key = NULL, voice_mime = NULL, voice_seconds = NULL, video_key = NULL, video_mime = NULL, body = CASE WHEN body = '' THEN ${REMOVED} ELSE body END
    WHERE sender_id = ${userId} AND (image_key IS NOT NULL OR lat IS NOT NULL OR voice_key IS NOT NULL OR video_key IS NOT NULL)`;
  await tx`UPDATE market_messages SET image_key = NULL, body = CASE WHEN body = '' THEN ${REMOVED} ELSE body END WHERE sender_id = ${userId} AND image_key IS NOT NULL`;
  await tx`DELETE FROM review_photos WHERE review_id IN (SELECT id FROM reviews WHERE customer_id = ${userId})`;
  await tx`DELETE FROM request_attachments WHERE request_id IN (SELECT id FROM service_requests WHERE customer_id = ${userId})`;
  return rows.map((r) => r.k);
}

/**
 * يحذف الحساب نهائيًا. يُستدعى بعد التحقق من الهوية (كلمة المرور أو رمز التأكيد).
 * يرجع { companyDeleted, staffDeleted, files }.
 */
export async function deleteAccount(user, { audit, reason = 'self_deleted' } = {}) {
  const keys = [];
  const result = await sql.begin(async (tx) => {
    keys.push(...(await takeUserFiles(tx, user.id)));
    if (user.avatar) keys.push(user.avatar);

    let companyDeleted = false;
    let staffDeleted = 0;
    const company = user.role === 'company' ? await one(tx`SELECT * FROM companies WHERE owner_id = ${user.id}`) : null;
    if (company) {
      const files = await tx`
        SELECT storage_key AS k FROM portfolio_images WHERE company_id = ${company.id}
        UNION ALL SELECT storage_key FROM commercial_documents WHERE company_id = ${company.id}
        UNION ALL SELECT i.storage_key FROM market_listing_images i JOIN market_listings l ON l.id = i.listing_id WHERE l.company_id = ${company.id}
        UNION ALL SELECT d.storage_key FROM market_listing_documents d JOIN market_listings l ON l.id = d.listing_id WHERE l.company_id = ${company.id}`;
      keys.push(...files.map((r) => r.k));
      if (company.logo) keys.push(company.logo);
      if (company.intro_video) keys.push(company.intro_video);
      await tx`DELETE FROM portfolio_images WHERE company_id = ${company.id}`;
      await tx`DELETE FROM commercial_documents WHERE company_id = ${company.id}`;
      await tx`DELETE FROM market_listing_images WHERE listing_id IN (SELECT id FROM market_listings WHERE company_id = ${company.id})`;
      await tx`DELETE FROM market_listing_documents WHERE listing_id IN (SELECT id FROM market_listings WHERE company_id = ${company.id})`;
      await tx`UPDATE market_listings SET status = 'removed', status_reason = 'account_deleted', pickup_address = NULL, updated_at = now() WHERE company_id = ${company.id}`;
      await tx`DELETE FROM market_payout_accounts WHERE company_id = ${company.id}`;
      await tx`DELETE FROM phone_otps WHERE company_id = ${company.id}`;
      await tx`DELETE FROM company_reply_templates WHERE company_id = ${company.id}`;
      await tx`DELETE FROM favorites WHERE company_id = ${company.id}`;
      await tx`DELETE FROM company_customer_notes WHERE company_id = ${company.id}`;
      await tx`UPDATE subscriptions SET status = 'cancelled', cancelled_at = now(), updated_at = now() WHERE company_id = ${company.id} AND status = 'active'`;
      await tx`
        UPDATE companies SET status = 'deleted', status_reason = 'account_deleted', name = 'شركة محذوفة', slug = ${`deleted-${company.id}`},
          cr_number = NULL, cr_legal_name = NULL, cr_activities = DEFAULT, vat_number = NULL, description = DEFAULT, logo = NULL,
          phone = NULL, whatsapp = NULL, email = NULL, website = NULL, socials = DEFAULT, address = NULL, lat = NULL, lng = NULL,
          accepts_requests = false, vacation_note = NULL, search_text = '', intro_video = NULL, intro_video_mime = NULL, faqs = DEFAULT, updated_at = now()
        WHERE id = ${company.id}`;
      companyDeleted = true;
      // حسابات الفنيين تابعة للشركة: تنحذف معها
      const staff = await tx`
        SELECT u.* FROM company_members m JOIN users u ON u.id = m.user_id WHERE m.company_id = ${company.id} AND u.role = 'staff' AND u.status <> 'deleted'`;
      for (const s of staff) {
        keys.push(...(await takeUserFiles(tx, s.id)));
        if (s.avatar) keys.push(s.avatar);
        await scrubUser(tx, s);
        await destroyAllSessions(s.id, {}, tx);
        staffDeleted++;
      }
      await tx`DELETE FROM company_members WHERE company_id = ${company.id}`;
    }

    await scrubUser(tx, user, reason);
    await destroyAllSessions(user.id, {}, tx);
    if (audit) await audit(tx, { companyDeleted, staffDeleted, files: keys.length });
    return { companyDeleted, staffDeleted };
  });

  // الملفات بعد ما تثبت المعاملة (فشل حذف ملف ما يرجّع الحساب)
  let files = 0;
  for (const key of keys.filter(Boolean)) {
    for (const k of new Set([key, thumbKey(key)])) {
      try {
        await storage.delete(k);
        files++;
      } catch (err) {
        log.debug('account deletion: file delete skipped', { err: String(err?.message || err).slice(0, 80) });
      }
    }
  }
  return { ...result, files };
}
