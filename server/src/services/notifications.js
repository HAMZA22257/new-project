import { sql } from '../db/index.js';
import { config } from '../config.js';
import { sendMail, emails } from '../integrations/email.js';
import { log } from '../lib/logger.js';

// نص البريد لكل نوع إشعار (نص الإشعار داخل الموقع يُترجم في الواجهة حسب لغة المستخدم)
const EMAIL_TEXT = {
  request_new: (d) => `وصلك طلب خدمة جديد رقم ${d.ref}`,
  request_accepted: (d) => `تم قبول طلبك ${d.ref} من ${d.company}`,
  request_rejected: (d) => `اعتذرت ${d.company} عن طلبك ${d.ref}`,
  request_in_progress: (d) => `بدأ تنفيذ طلبك ${d.ref}`,
  request_completed: (d) => `تم إنجاز طلبك ${d.ref} — شاركنا تقييمك للخدمة`,
  request_cancelled: (d) => `ألغى العميل الطلب ${d.ref}`,
  request_cancelled_by_company: (d) => `ألغت ${d.company} الطلب ${d.ref}`,
  review_new: (d) => `وصلك تقييم جديد (${d.rating} من 5)`,
  company_verified: () => 'تم التحقق من شركتك وأصبحت صفحتك ظاهرة في صلّح',
  company_review_started: () => 'بدأت مراجعة ملف شركتك',
  company_rejected: (d) => `تمت مراجعة طلب تسجيل شركتك ويحتاج إلى تعديلات${d.reason ? `: ${d.reason}` : ''}`,
  company_suspended: (d) => `تم تعليق صفحة شركتك${d.reason ? `: ${d.reason}` : ''}`,
  company_submitted: (d) => `شركة جديدة بانتظار المراجعة: ${d.company}`,
  cr_verified: () => 'تم التحقق من السجل التجاري لشركتك ✓',
  document_rejected: (d) => `مستند السجل التجاري يحتاج إعادة رفع${d.note ? `: ${d.note}` : ''}`,
  report_new: (d) => `بلاغ جديد على ${d.company}`,
  contact_new: (d) => `رسالة جديدة في تواصل معنا: ${d.subject}`,
  review_reply: (d) => `ردّت ${d.company} على تقييمك`,
  plan_activated: (d) => `تم تفعيل اشتراك صلّح Pro حتى ${d.until} — شكرًا لك`,
  plan_expiring: (d) => `اشتراك صلّح Pro ينتهي في ${d.until} — جدّده حتى لا تتوقف المزايا`,
  plan_expired: () => 'انتهى اشتراك صلّح Pro وعادت شركتك للباقة المجانية',
  payment_failed: () => 'لم تكتمل عملية الدفع لاشتراك صلّح Pro',
  broadcast: (d) => d.titleAr || 'إشعار من إدارة صلّح',
  // ——— صلّح Market ———
  market_inquiry_new: (d) => `طلب شراء جديد ${d.ref} على إعلانك: ${d.title}`,
  market_order_confirmed: (d) => `أكّد البائع طلبك ${d.ref} بإجمالي ${d.total} ريال — أكمل الدفع داخل صلّح`,
  market_order_declined: (d) => `اعتذر البائع عن الطلب ${d.ref}`,
  market_order_cancelled: (d) => `تم إلغاء الطلب ${d.ref}`,
  market_order_status: (d) => `تحديث على الطلب ${d.ref}`,
  market_order_delivered: (d) => `سلّم البائع الطلب ${d.ref} — أكّد الاستلام خلال ${d.days} أيام أو افتح نزاعًا إن وُجدت مشكلة`,
  market_order_completed: (d) => `اكتمل الطلب ${d.ref} — مستحقك ${d.amount} ريال سيُحوَّل بعد مراجعة الإدارة`,
  market_order_completed_buyer: (d) => `اكتمل الطلب ${d.ref}. شكرًا لتعاملك عبر صلّح`,
  market_payment_confirmed: (d) => `تم تأكيد دفعتك للطلب ${d.ref} (${d.total} ريال)`,
  market_order_paid: (d) => `دفع المشتري قيمة الطلب ${d.ref} — ابدأ التجهيز`,
  market_payment_failed: (d) => `لم تكتمل عملية الدفع للطلب ${d.ref}`,
  market_refund: (d) => `تم استرداد ${d.amount} ريال للطلب ${d.ref}`,
  market_payout_sent: (d) => `تم تحويل مستحقك ${d.amount} ريال عن الطلب ${d.ref}`,
  market_order_expired: (d) => `انتهت مهلة الطلب ${d.ref} وتم إلغاؤه`,
  market_message: (d) => `رسالة جديدة بخصوص: ${d.title}`,
  market_dispute_opened: (d) => `تم فتح نزاع على الطلب ${d.ref}`,
  market_dispute_admin: (d) => `نزاع جديد في صلّح Market: ${d.ref}`,
  market_dispute_update: (d) => `تحديث على النزاع الخاص بالطلب ${d.ref}`,
  market_dispute_resolved: (d) => `صدر قرار الإدارة في نزاع الطلب ${d.ref}`,
  market_listing_approved: (d) => `تمت الموافقة على إعلانك ونشره: ${d.title}`,
  market_listing_rejected: (d) => `إعلانك يحتاج تعديلات: ${d.title}${d.reason ? ` — ${d.reason}` : ''}`,
  market_listing_removed: (d) => `تمت إزالة إعلانك: ${d.title}${d.reason ? ` — ${d.reason}` : ''}`,
  market_listing_review: (d) => `إعلان جديد بانتظار المراجعة في صلّح Market: ${d.title}`,
  market_report_new: (d) => `بلاغ جديد في صلّح Market (${d.target})`,
  market_payout_account_submitted: (d) => `حساب استلام مستحقات جديد بانتظار المراجعة: ${d.company}`,
  market_payout_account_reviewed: (d) => (d.status === 'verified' ? 'تم اعتماد حساب استلام المستحقات' : `حساب استلام المستحقات يحتاج تعديلًا${d.note ? `: ${d.note}` : ''}`),
  market_suspended: (d) => `تم إيقاف مشاركتك في صلّح Market${d.reason ? `: ${d.reason}` : ''}`,
  market_reinstated: () => 'تمت إعادة تفعيل مشاركتك في صلّح Market',
};

export const NOTIFICATION_TYPES = Object.keys(EMAIL_TEXT);

async function emailUser(userId, type, data, link) {
  const [user] = await sql`SELECT name, email, status FROM users WHERE id = ${userId}`;
  if (!user || user.status !== 'active') return;
  const message = EMAIL_TEXT[type](data);
  const mail = emails.notification(user.name, message, link ? `${config.appUrl}${link}` : null);
  await sendMail({ to: user.email, ...mail });
}

/**
 * إشعار داخل الموقع (+ بريد للأحداث المهمة). يُحفظ داخل المعاملة إن مُررت q،
 * والبريد يُرسل بعدها في الخلفية (فشل البريد لا يلغي العملية).
 */
export async function notify(userId, type, data = {}, link = null, { email = false } = {}, q = sql) {
  await q`INSERT INTO notifications (user_id, type, data, link) VALUES (${userId}, ${type}, ${q.json(data)}, ${link})`;
  if (email && EMAIL_TEXT[type]) {
    emailUser(userId, type, data, link).catch((err) => log.error('notification email failed', { type, err }));
  }
}

export async function notifyAdmins(type, data = {}, link = null, { email = true } = {}) {
  const admins = await sql`SELECT id FROM users WHERE role = 'admin' AND status = 'active'`;
  for (const a of admins) await notify(a.id, type, data, link, { email });
}
