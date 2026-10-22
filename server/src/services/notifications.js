import { sql } from '../db/index.js';
import { config } from '../config.js';
import { sendMail, emails } from '../integrations/email.js';
import { log } from '../lib/logger.js';
import { sendPush } from './push.js';

// نص البريد لكل نوع إشعار (نص الإشعار داخل الموقع يُترجم في الواجهة حسب لغة المستخدم)
const EMAIL_TEXT = {
  error_repeating: (d) => (d.source === 'job' && d.count === 1 ? `مهمة تلقائية فشلت: ${d.message}` : `خطأ تكرر ${d.count} مرة في الموقع: ${d.message}`),
  new_device_login: (d) => `دخول جديد لحسابك من ${d.device} — لو مو أنت، غيّر كلمة المرور من صفحة الأمان`,
  request_new: (d) => `وصلك طلب خدمة جديد رقم ${d.ref}`,
  request_accepted: (d) => `${d.company} قبلت طلبك ${d.ref}`,
  request_rejected: (d) => `اعتذرت ${d.company} عن طلبك ${d.ref}`,
  request_in_progress: (d) => `بدأ الشغل على طلبك ${d.ref}`,
  request_completed: (d) => `خلص طلبك ${d.ref} — قيّم الخدمة وشاركنا رأيك`,
  request_cancelled: (d) => `ألغى العميل الطلب ${d.ref}`,
  request_cancelled_by_company: (d) => `ألغت ${d.company} الطلب ${d.ref}`,
  quote_request_new: (d) => `طلب عرض سعر جديد رقم ${d.ref} — العميل يقارن بين كذا شركة، أرسل سعرك بسرعة`,
  quote_received: (d) => `أرسلت ${d.company} عرض سعر لطلبك: ${d.amount} ريال`,
  quote_chosen: (d) => `العميل اختار عرضك للطلب ${d.ref} — كلّمه الحين`,
  quote_not_chosen: (d) => `العميل اختار شركة ثانية للطلب ${d.ref}`,
  review_new: (d) => `وصلك تقييم جديد (${d.rating} من 5)`,
  urgent_request_new: (d) => `🚨 طلب عاجل رقم ${d.ref} — العميل يحتاج فزعة الحين وأرسل لأقرب الشركات الفاتحة، رد بسرعة`,
  request_message: (d) => (d.from === 'customer' ? `رسالة جديدة من العميل على الطلب ${d.ref}` : `رسالة جديدة من ${d.company} على طلبك ${d.ref}`),
  request_appointment: (d) => `${d.company} حددت موعد الزيارة لطلبك ${d.ref}: ${d.date}`,
  appointment_reminder: (d) =>
    d.when === 'tomorrow'
      ? `تذكير: موعد ${d.service || 'الزيارة'} بكرة${d.slot ? ` (${d.slot})` : ''} — الطلب ${d.ref}`
      : `تذكير: موعد ${d.service || 'الزيارة'} اليوم${d.slot ? ` (${d.slot})` : ''} — الطلب ${d.ref}`,
  request_reschedule: (d) => `العميل يطلب تغيير موعد الطلب ${d.ref} إلى ${d.date}${d.slot ? ` (${d.slot})` : ''}`,
  reschedule_approved: (d) => `${d.company} وافقت على الموعد الجديد لطلبك ${d.ref}: ${d.date}`,
  reschedule_declined: (d) => `${d.company} ما قدرت على الموعد اللي طلبته للطلب ${d.ref} — كلّمها من المحادثة`,
  request_time_changed: (d) => `العميل غيّر الموعد المناسب للطلب ${d.ref} إلى ${d.date}`,
  request_on_the_way: (d) => `${d.company}: الفني في الطريق لك${d.eta ? ` ويوصل خلال ${d.eta} دقيقة تقريبًا` : ''} (${d.ref})`,
  upkeep_reminder: (d) => `صار لك ${d.months} شهور من ${d.service} مع ${d.company} — تبي تطلبها مرة ثانية؟`,
  urgent_request_waiting: (d) => `طلب عاجل ينتظرك من وقت ما كنت مسكّر (${d.ref}) — رد عليه الحين`,
  request_assigned: (d) => `وزّع عليك صاحب الشركة الطلب ${d.ref}${d.service ? ` (${d.service})` : ''}`,
  trial_started: (d) => `هديّة الترحيب: فزعة Pro مجانًا ${d.days} يوم (لين ${d.until}) — جرّب كل المزايا`,
  referral_reward: (d) => (d.side === 'referrer' ? `${d.company} انضمت بدعوتك — أخذت ${d.days} يوم Pro مجانًا 🎁` : `أخذت ${d.days} يوم Pro مجانًا لأنك سجلت بدعوة من ${d.company} 🎁`),
  staff_update: (d) => `${d.staff} ${d.status === 'completed' ? 'خلّص' : 'بدأ'} الطلب ${d.ref}`,
  service_alert: (d) => `انضمت ${d.count > 1 ? `${d.count} شركات جديدة` : 'شركة جديدة'} لخدمة ${d.service}${d.city ? ` في ${d.city}` : ''}`,
  review_reminder: (d) => `كيف كانت خدمة ${d.company}؟ قيّمها بدقيقة وساعد غيرك يختار صح (${d.ref})`,
  market_alert: (d) => `نزل ${d.count > 1 ? `${d.count} إعلانات جديدة` : 'إعلان جديد'} يطابق بحثك المحفوظ${d.title ? `: ${d.title}` : ''}`,
  company_verified: () => 'تحققنا من شركتك وصارت صفحتك تطلع في فزعة',
  company_review_started: () => 'بدأنا نراجع ملف شركتك',
  company_rejected: (d) => `راجعنا طلب تسجيل شركتك ويحتاج تعديلات${d.reason ? `: ${d.reason}` : ''}`,
  company_suspended: (d) => `علّقنا صفحة شركتك${d.reason ? `: ${d.reason}` : ''}`,
  company_submitted: (d) => `شركة جديدة تنتظر المراجعة: ${d.company}`,
  cr_verified: () => 'تحققنا من السجل التجاري لشركتك',
  contact_verified: () => 'وثّقنا رقم التواصل لشركتك وطلعت شارة "تواصل موثّق"',
  contact_whatsapp_request: (d) => `طلب توثيق رقم بالواتساب من ${d.company} — افتح واتساب فزعة وأكّد الرمز من لوحة الإدارة`,
  whatsapp_link_lost: () => 'رقم الواتساب المربوط بفزعة انفصل، ووقف توثيق أرقام الشركات التلقائي. اربطه من جديد من لوحة الإدارة ← النظام والتكاملات.',
  document_rejected: (d) => `مستند السجل التجاري يحتاج إعادة رفع${d.note ? `: ${d.note}` : ''}`,
  report_new: (d) => `بلاغ جديد على ${d.company}`,
  contact_new: (d) => `رسالة جديدة في تواصل معنا: ${d.subject}`,
  review_updated: (d) => `العميل عدّل تقييمه على الطلب ${d.ref}`,
  review_reply: (d) => `ردّت ${d.company} على تقييمك`,
  plan_activated: (d) => `تفعّل اشتراك فزعة Pro لين ${d.until} — شكرًا لك`,
  plan_expiring: (d) => `اشتراك فزعة Pro ينتهي في ${d.until} — جدّده عشان ما توقف المزايا`,
  plan_expired: () => 'انتهى اشتراك فزعة Pro ورجعت شركتك للباقة المجانية',
  payment_failed: () => 'عملية الدفع لاشتراك فزعة Pro ما كملت',
  bank_transfer_submitted: (d) => `تحويل بنكي جديد ينتظر التأكيد: ${d.company} — ${d.amount} ريال (${d.ref})`,
  bank_transfer_rejected: (d) => `ما قدرنا نأكد التحويل البنكي ${d.ref}${d.reason ? `: ${d.reason}` : ''}`,
  broadcast: (d) => d.titleAr || 'إشعار من إدارة فزعة',
  // ——— فزعة ماركت ———
  market_inquiry_new: (d) => `طلب شراء جديد ${d.ref} على إعلانك: ${d.title}`,
  market_order_confirmed: (d) => `البائع أكّد طلبك ${d.ref} بإجمالي ${d.total} ريال — كمّل الدفع داخل فزعة`,
  market_order_declined: (d) => `البائع اعتذر عن الطلب ${d.ref}`,
  market_offer_accepted: (d) => `البائع قبل عرضك (${d.unitPrice} ريال للوحدة) — كمّل الدفع للطلب ${d.ref}`,
  market_offer_countered: (d) => `البائع رد على عرضك بسعر ${d.unitPrice} ريال للوحدة بدل ${d.offer} — الطلب ${d.ref}`,
  market_price_drop: (d) => `نزل سعر "${d.title}" من ${d.from} إلى ${d.to} ريال`,
  market_order_cancelled: (d) => `انلغى الطلب ${d.ref}`,
  market_order_status: (d) => `تحديث على الطلب ${d.ref}`,
  market_order_delivered: (d) => `البائع سلّم الطلب ${d.ref} — أكّد الاستلام خلال ${d.days} أيام أو افتح نزاع إذا فيه مشكلة`,
  market_order_completed: (d) => `اكتمل الطلب ${d.ref} — مستحقك ${d.amount} ريال بيتحوّل بعد مراجعة الإدارة`,
  market_order_completed_buyer: (d) => `اكتمل الطلب ${d.ref}. شكرًا لتعاملك مع فزعة`,
  market_payment_confirmed: (d) => `تأكدت دفعتك للطلب ${d.ref} (${d.total} ريال)`,
  market_order_paid: (d) => `دفع المشتري قيمة الطلب ${d.ref} — ابدأ التجهيز`,
  market_payment_failed: (d) => `عملية الدفع للطلب ${d.ref} ما كملت`,
  market_refund: (d) => `رجّعنا ${d.amount} ريال للطلب ${d.ref}`,
  market_payout_sent: (d) => `حوّلنا مستحقك ${d.amount} ريال عن الطلب ${d.ref}`,
  market_order_expired: (d) => `انتهت مهلة الطلب ${d.ref} وانلغى`,
  market_message: (d) => `رسالة جديدة بخصوص: ${d.title}`,
  market_dispute_opened: (d) => `انفتح نزاع على الطلب ${d.ref}`,
  market_dispute_admin: (d) => `نزاع جديد في فزعة ماركت: ${d.ref}`,
  market_dispute_update: (d) => `تحديث على النزاع الخاص بالطلب ${d.ref}`,
  market_dispute_resolved: (d) => `صدر قرار الإدارة في نزاع الطلب ${d.ref}`,
  market_listing_approved: (d) => `وافقنا على إعلانك ونشرناه: ${d.title}`,
  market_listing_rejected: (d) => `إعلانك يحتاج تعديلات: ${d.title}${d.reason ? ` — ${d.reason}` : ''}`,
  market_listing_removed: (d) => `شلنا إعلانك: ${d.title}${d.reason ? ` — ${d.reason}` : ''}`,
  market_listing_review: (d) => `إعلان جديد ينتظر المراجعة في فزعة ماركت: ${d.title}`,
  market_report_new: (d) => `بلاغ جديد في فزعة ماركت (${d.target})`,
  market_payout_account_submitted: (d) => `حساب استلام مستحقات جديد ينتظر المراجعة: ${d.company}`,
  market_payout_account_reviewed: (d) => (d.status === 'verified' ? 'اعتمدنا حساب استلام المستحقات' : `حساب استلام المستحقات يحتاج تعديلًا${d.note ? `: ${d.note}` : ''}`),
  market_suspended: (d) => `وقّفنا مشاركتك في فزعة ماركت${d.reason ? `: ${d.reason}` : ''}`,
  market_reinstated: () => 'رجّعنا تفعيل مشاركتك في فزعة ماركت',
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
  // إشعار على الجوال (لو المستخدم فعّله على جهازه وما وقّف هذا النوع) — في الخلفية، وفشله ما يأثر على العملية
  if (EMAIL_TEXT[type]) {
    const tag = data.ref ? `ref-${data.ref}` : type;
    pushAllowed(userId, type)
      .then((ok) => ok && sendPush(userId, { body: EMAIL_TEXT[type](data), url: link || '/', tag, urgent: type.startsWith('urgent_') }))
      .catch((err) => log.debug('push skipped', { type, err: String(err?.message || err).slice(0, 80) }));
  }
}

// ——— اختيار وش يوصل على الجوال ———
export const PUSH_GROUPS = ['requests', 'messages', 'market', 'reminders'];
const REMINDER_TYPES = new Set(['upkeep_reminder', 'service_alert', 'review_reminder', 'market_alert', 'market_price_drop', 'broadcast', 'referral_reward', 'trial_started']);

/** مجموعة نوع الإشعار — null = يوصل دايمًا (الأمان، الدفع، التوثيق، أعطال الموقع) */
export function pushGroup(type) {
  if (type === 'request_message' || type === 'market_message') return 'messages';
  if (REMINDER_TYPES.has(type)) return 'reminders';
  if (type.startsWith('market_')) return 'market';
  if (/^(request_|quote_|urgent_|appointment_|reschedule_|review_new$|review_reply$|staff_update$)/.test(type)) return 'requests';
  return null;
}

async function pushAllowed(userId, type) {
  const group = pushGroup(type);
  if (!group) return true;
  const [u] = await sql`SELECT push_prefs FROM users WHERE id = ${userId}`;
  return u?.push_prefs?.[group] !== false;
}

export async function getPushPrefs(userId) {
  const [u] = await sql`SELECT push_prefs FROM users WHERE id = ${userId}`;
  return Object.fromEntries(PUSH_GROUPS.map((g) => [g, u?.push_prefs?.[g] !== false]));
}

export async function setPushPrefs(userId, input) {
  const current = await getPushPrefs(userId);
  const next = Object.fromEntries(PUSH_GROUPS.map((g) => [g, typeof input[g] === 'boolean' ? input[g] : current[g]]));
  await sql`UPDATE users SET push_prefs = ${sql.json(next)} WHERE id = ${userId}`;
  return next;
}

export async function notifyAdmins(type, data = {}, link = null, { email = true } = {}) {
  const admins = await sql`SELECT id FROM users WHERE role = 'admin' AND status = 'active'`;
  for (const a of admins) await notify(a.id, type, data, link, { email });
}
