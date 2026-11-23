import { sql } from '../db/index.js';
import { config } from '../config.js';
import { sendMail, emailsFor } from '../integrations/email.js';
import { log } from '../lib/logger.js';
import { sendPush } from './push.js';

// نص البريد لكل نوع إشعار (نص الإشعار داخل الموقع يُترجم في الواجهة حسب لغة المستخدم)
// سبب نزول درجة فزعة (الجزء اللي نزل أكثر)
import { notificationPair } from './notificationTexts.js';

const SCORE_REASON = { rating: 'التقييمات', reliability: 'إلغاء طلبات بعد قبولها أو تجاهل طلبات الضمان', speed: 'سرعة الرد على الطلبات', verification: 'التوثيق', experience: 'الخبرة', profile: 'اكتمال الملف' };

const SLOT_AR = { morning: 'الصبح', afternoon: 'العصر', evening: 'المسا' };

const EMAIL_TEXT = {
  instant_tip: () => '⚡ عندك أسعار ثابتة — فعّل "الحجز الفوري" عليها والعملاء يحجزون موعد متأكد بدون ما تحتاج ترد',
  instant_booking_new: (d) => `⚡ حجز فوري جديد ${d.ref}: ${d.pkg} — يوم ${d.date} ${SLOT_AR[d.time] || ''}. الموعد متأكد، جهّز نفسك.`,
  score_dropped: (d) => `درجة فزعة نزلت من ${d.from} إلى ${d.to} هالأسبوع — السبب الأكبر: ${SCORE_REASON[d.reason] || 'تغيّر في أدائك'}. افتح لوحتك وشوف كيف ترفعها.`,
  error_repeating: (d) => (d.source === 'job' && d.count === 1 ? `مهمة تلقائية فشلت: ${d.message}` : `خطأ تكرر ${d.count} مرة في الموقع: ${d.message}`),
  contact_changed_by_support: () => 'فريق فزعة غيّر بيانات التواصل في حسابك بناءً على طلبك — لو مو أنت كلّمنا على طول',
  new_device_login: (d) => `دخول جديد لحسابك من ${d.device} — لو مو أنت، غيّر كلمة المرور من صفحة الأمان`,
  request_new: (d) => `وصلك طلب خدمة جديد رقم ${d.ref}`,
  request_accepted: (d) => `${d.company} قبلت طلبك ${d.ref}`,
  request_rejected: (d) => `اعتذرت ${d.company} عن طلبك ${d.ref}`,
  request_in_progress: (d) => `بدأ الشغل على طلبك ${d.ref}`,
  request_completed: (d) => `خلص طلبك ${d.ref} — قيّم الخدمة وشاركنا رأيك`,
  request_cancelled: (d) => `ألغى العميل الطلب ${d.ref}`,
  request_cancelled_by_company: (d) => `ألغت ${d.company} الطلب ${d.ref}`,
  warranty_claim: (d) => `🛡️ العميل طلب الضمان على الطلب ${d.ref}: «${d.reason}» — رد خلال 48 ساعة وحدد زيارة، وإلا تنحسب عليك في درجة فزعة`,
  warranty_scheduled: (d) => `🛡️ ${d.company} حددت زيارة ضمان مجانية للطلب ${d.ref} يوم ${d.date} ${SLOT_AR[d.time] || ''}`,
  warranty_declined: (d) => `${d.company} ردّت على طلب الضمان ${d.ref}: «${d.note}»`,
  warranty_resolved: (d) => `العميل أكّد إن مشكلة الضمان في الطلب ${d.ref} انحلت 👍`,
  warranty_ignored: (d) => `${d.company} ما ردّت على طلب الضمان ${d.ref} خلال 48 ساعة — انحسبت عليها في درجة فزعة. تقدر تطلب شركة ثانية من فزعة.`,
  warranty_review: (d) => `انحلت مشكلة الضمان في الطلب ${d.ref} 👍 قيّم تجربتك — تقييمك يساعد غيرك يختار الشركة اللي تلتزم`,
  welcome_tip: (d) => d.text,
  quote_signed: (d) => `العميل وقّع على عرض سعرك (${d.amount} ريال) للطلب ${d.ref} ✍️`,
  quote_approved: (d) => `العميل وافق على عرض سعرك (${d.amount} ريال) للطلب ${d.ref} ✅`,
  request_referred: (d) => `${d.from} ما تقدر على طلبك، فحوّلته لـ ${d.to} (شركة موثّقة) — تابع الطلب الجديد ${d.ref}`,
  request_arrived: (d) => `فني ${d.company} وصل وبدأ الشغل ✅ (الطلب ${d.ref})`,
  schedule_reminder: (d) => `العميل ينتظر موعد الطلب ${d.ref} من يوم 📅 حدده الحين عشان ما يدوّر على غيرك`,
  quote_waiting: (d) => `${d.company} أرسلت لك عرض سعر (${d.amount} ريال) على طلبك ${d.ref} من يومين — وافق عليه بضغطة، أو اقترح سعر ثاني 👇`,
  quote_expiring: (d) => `عرض سعر ${d.company} على طلبك ${d.ref} ينتهي بكرة ⏳ — وافق أو فاوض قبل لا ينتهي`,
  company_invite_joined: (d) => `${d.name} سجّل في فزعة من رابطك وصار يتابع شركتك 🎉`,
  support_reply: (d) => `ردّ عليك دعم فزعة على «${d.subject}» 💬`,
  request_tip: (d) => `وصلتك إكرامية ${d.amount} ريال من العميل على الطلب ${d.ref} 💚 شغلك مقدّر`,
  gift_paid: (d) => `هديتك لـ ${d.name} جاهزة 🎁 رصيد ${d.amount} ريال — الكود: ${d.code}`,
  gift_redeemed: (d) => `${d.name} استخدم هديتك 💚`,
  appointment_missed: (d) => `${d.company} ما وصلت في موعدها — عوضناك بـ ${d.points} نقطة تخصمها من دفعتك الجاية 💚 (الطلب ${d.ref})`,
  appointment_missed_company: (d) => `فاتك موعد الطلب ${d.ref} بدون "في الطريق" — انحسب عليك في درجة فزعة. كلّم العميل وحدد موعد جديد.`,
  company_followed_offer: (d) => `${d.company} ${d.kind === 'deal' ? 'فتحت عرض حي جديد' : 'نزّلت عرض جديد'}: ${d.title} 🏷️`,
  company_campaign: (d) => `${d.company}: ${d.title} — ${d.body}`,
  deal_reached: (d) => `اكتمل عدد الجيران في «${d.title}» 🎉 انفتح طلبك ${d.ref} بالسعر المخفّض`,
  deal_company_reached: (d) => `${d.first ? 'اكتمل عرض الحي' : 'جار جديد انضم لعرض الحي'} «${d.title}» — عندك ${d.count} طلب جديد`,
  deal_failed: (d) => `عرض الحي «${d.title}» ${d.cancelled ? 'انلغى' : 'ما اكتمل عدده'} — ما انفتحت طلبات وما عليك شي`,
  request_forwarded: (d) => `${d.company} ما ردت خلال 3 ساعات — بعتنا طلبك لـ ${d.count} شركات ثانية عشان ما تستنى`,
  request_work_photos: (d) => `${d.company} رفعت صور الشغل بعد ما خلص 📸 — شوف النتيجة في طلبك ${d.ref}`,
  question_new: (d) => `عميل سأل سؤال في خدماتك — جوابك يعرّف الناس عليك`,
  question_answered: (d) => `${d.company} جاوبت على سؤالك 💬`,
  plus_active: (d) => `اشتراكك في فزعة بلس شغّال ${d.period === 'yearly' ? 'لسنة' : 'لشهر'} 👑 استمتع بالمزايا`,
  asset_due: (d) => `موعد صيانة «${d.label}» قرّب (${d.date}) — اطلبها بضغطة من «بيتي»`,
  open_job_new: (d) => `عميل نشر شغل في خدماتك ومدينتك — قدّم سعرك قبل غيرك`,
  open_job_bid: (d) => `${d.company} قدّمت سعر ${d.amount} ريال على شغلك — قارن واختار`,
  open_job_won: (d) => `العميل اختار عرضك (${d.amount} ريال) 🎉 صار طلب مقبول ${d.ref} — تواصل معه وحدد الموعد`,
  open_job_lost: (d) => `العميل اختار عرض ثاني هالمرة — في سوق الطلبات شغلات ثانية تنتظرك`,
  deposit_expired: (d) => `انلغى حجزك ${d.ref} لأن العربون ما انْدفع خلال ساعة — تقدر تحجز من جديد`,
  deposit_expired_company: (d) => `انلغى الحجز الفوري ${d.ref} (العميل ما دفع العربون) — الموعد فضى`,
  identity_verified: (d) => `تم توثيق هويتك ✅ شارة «هوية موثّقة» تطلع للعملاء الحين`,
  identity_rejected: (d) => `ما قدرنا نوثّق هويتك${d.reason ? `: ${d.reason}` : ''} — ارفع صورة أوضح للهوية أو الإقامة`,
  identity_pending: (d) => `فيه هوية فني تحتاج مراجعتك`,
  cr_dispute_new: (d) => `فيه شخص يقول إن السجل التجاري ${d.cr} حقه ومسجّل باسم شركة ثانية — راجع المستند وقرر`,
  cr_dispute_transferred: (d) => `راجعنا مستندك: السجل ${d.cr} صار متاح لك ✅ كمّل تسجيل شركتك فيه`,
  cr_dispute_dismissed: (d) => `راجعنا طلبك على السجل ${d.cr}، وما قدرنا نثبت إنه لك — تواصل معنا لو عندك مستند ثاني`,
  cr_released: (d) => `انسحب السجل التجاري من شركتك بعد ما أثبت صاحبه الحقيقي إنه له — صفحتك مخفية لين تضيف سجلك الصحيح`,
  request_draft: (d) => `ما كمّلت طلبك من ${d.company} — كل اللي كتبته محفوظ، كمّله بضغطة`,
  quote_counter: (d) => `العميل يقترح ${d.amount} ريال على عرضك في الطلب ${d.ref} — وافق أو ارفض أو أرسل عرض جديد`,
  counter_accepted: (d) => `${d.company} وافقت على سعرك ${d.amount} ريال 👍 (الطلب ${d.ref})`,
  counter_declined: (d) => `${d.company} ما وافقت على السعر اللي اقترحته (الطلب ${d.ref}) — العرض الأصلي باقي`,
  pay_issue_opened: (d) => `العميل بلّغ عن مشكلة في الطلب ${d.ref} — وقفنا تحويل المبلغ لين تنحل. كلّمه في المحادثة`,
  pay_issue_fixed: (d) => `${d.company} تقول إنها حلّت المشكلة في الطلب ${d.ref} — أكّد لو تمام`,
  pay_issue_escalated: (d) => `مشكلة دفع في الطلب ${d.ref} تحتاج قرارك (العميل رفض حل الشركة)`,
  market_wanted_offer: (d) => `${d.company} عرض عليك إعلان على طلبك "${d.title}"`,
  market_wanted_match: (d) => `نزل ${d.count > 1 ? `${d.count} إعلانات` : 'إعلان'} يطابق طلبك "${d.title}"`,
  request_paid: (d) => `العميل دفع ${d.amount} ريال عن طريق فزعة للطلب ${d.ref} — محفوظة عندنا وتتحول لك بعد ما يخلص الشغل`,
  request_payment_received: (d) => `وصلنا ${d.amount} ريال للطلب ${d.ref} — محفوظة عندنا وما توصل ${d.company || 'الشركة'} إلا بعد ما يخلص الشغل`,
  request_refunded: (d) => `رجّعنا لك ${d.amount} ريال للطلب ${d.ref}`,
  request_payout_ready: (d) => `${d.amount} ريال من الطلب ${d.ref} جاهزة وبتتحول لحسابك خلال يومين عمل`,
  request_payout_needs_account: (d) => `عندك ${d.amount} ريال من الطلب ${d.ref} — أضف حساب الآيبان عشان نحوّلها لك`,
  request_payout_paid: (d) => `حوّلنا لك ${d.amount} ريال (الطلب ${d.ref})`,
  payment_mismatch: (d) => `دفعة ${d.ref} ما تطابق السجل — راجعها في ميسّر`,
  loyalty_referral: (d) => `${d.side === 'inviter' ? 'صديقك خلّص أول طلب' : 'خلّصت أول طلب لك'} — كسبت ${d.points} نقطة 🎉`,
  schedule_visit_created: (d) => `طلبنا لك الزيارة الدورية ${d.ref} من ${d.company} لموعد ${d.date}`,
  schedule_ended: (d) => `وقفنا تكرار طلبك مع ${d.company}${d.reason === 'company' ? ' لأن الشركة ما عادت تقدم الخدمة' : ''}`,
  warranty_ignored_company: (d) => `ما رديت على طلب الضمان ${d.ref} خلال 48 ساعة — هذا ينزّل درجة فزعة (الالتزام). رد على طلبات الضمان بسرعة.`,
  quote_request_new: (d) => `طلب عرض سعر جديد رقم ${d.ref} — العميل يقارن بين كذا شركة، أرسل سعرك بسرعة`,
  quote_received: (d) => `أرسلت ${d.company} عرض سعر لطلبك: ${d.amount} ريال — وافق عليه بضغطة، أو قارن العروض 👇`,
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
  request_assigned: (d) => (d.sameTech ? `عميل طلبك بالاسم مرة ثانية 👏 الطلب ${d.ref} صار عندك` : `وزّع عليك صاحب الشركة الطلب ${d.ref}${d.service ? ` (${d.service})` : ''}`),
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
  site_check: (d) => `فحص الموقع الشهري: ${d.broken} صفحة فيها مشكلة و${d.slow} بطيئة من ${d.checked}${d.sample ? ` (${d.sample})` : ''}`,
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

/** نص الإشعار بلغة المستخدم: الإنجليزي لمن اختار English أو الأردو (ولو ناقص نرجع للعربي) */
export function notificationMessage(type, data, locale) {
  if (locale === 'en' || locale === 'ur') {
    const en = notificationPair(type, data)?.[1];
    if (en) return en;
  }
  return EMAIL_TEXT[type](data);
}

async function emailUser(userId, type, data, link) {
  const [user] = await sql`SELECT name, email, status, locale FROM users WHERE id = ${userId}`;
  if (!user || user.status !== 'active') return;
  const message = notificationMessage(type, data, user.locale);
  const mail = emailsFor(user.locale).notification(user.name, message, link ? `${config.appUrl}${link}` : null);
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
    pushTarget(userId, type)
      .then((t) => t && sendPush(userId, { body: notificationMessage(type, data, t.locale), url: link || '/', tag, urgent: type.startsWith('urgent_') }))
      .catch((err) => log.debug('push skipped', { type, err: String(err?.message || err).slice(0, 80) }));
  }
}

// ——— اختيار وش يوصل على الجوال ———
export const PUSH_GROUPS = ['requests', 'messages', 'market', 'reminders'];
/** وقت الراحة: ما يوصل الجوال شي عادي من 11 بالليل لـ 7 الصبح (بتوقيت الرياض) — اختياري، مطفي افتراضيًا */
export const PUSH_PREF_KEYS = [...PUSH_GROUPS, 'quiet'];
export const isQuietHour = (d = new Date()) => { const h = (d.getUTCHours() + 3) % 24; return h >= 23 || h < 7; };
const REMINDER_TYPES = new Set(['asset_due', 'request_draft', 'upkeep_reminder', 'service_alert', 'review_reminder', 'market_alert', 'market_price_drop', 'broadcast', 'referral_reward', 'trial_started']);

/** مجموعة نوع الإشعار — null = يوصل دايمًا (الأمان، الدفع، التوثيق، أعطال الموقع) */
export function pushGroup(type) {
  if (type === 'request_message' || type === 'market_message') return 'messages';
  if (REMINDER_TYPES.has(type)) return 'reminders';
  if (type.startsWith('market_')) return 'market';
  if (/^(request_(?!payout)|open_job_|question_|deal_|quote_|urgent_|appointment_|reschedule_|warranty_|schedule_|review_new$|review_reply$|staff_update$)/.test(type)) return 'requests';
  return null;
}

/** يوصل على الجوال؟ (حسب اختيار المستخدم) — ويرجع لغته عشان نص الإشعار */
async function pushTarget(userId, type) {
  const [u] = await sql`SELECT push_prefs, locale FROM users WHERE id = ${userId}`;
  const group = pushGroup(type);
  if (group && u?.push_prefs?.[group] === false) return null;
  // الطوارئ والأمان والدفع (group = null) توصل حتى في وقت الراحة
  if (group && u?.push_prefs?.quiet === true && !type.startsWith('urgent_') && isQuietHour()) return null;
  return { locale: u?.locale || 'ar' };
}

export async function getPushPrefs(userId) {
  const [u] = await sql`SELECT push_prefs FROM users WHERE id = ${userId}`;
  return { ...Object.fromEntries(PUSH_GROUPS.map((g) => [g, u?.push_prefs?.[g] !== false])), quiet: u?.push_prefs?.quiet === true };
}

export async function setPushPrefs(userId, input) {
  const current = await getPushPrefs(userId);
  const next = Object.fromEntries(PUSH_PREF_KEYS.map((g) => [g, typeof input[g] === 'boolean' ? input[g] : current[g]]));
  await sql`UPDATE users SET push_prefs = ${sql.json(next)} WHERE id = ${userId}`;
  return next;
}

export async function notifyAdmins(type, data = {}, link = null, { email = true } = {}) {
  const admins = await sql`SELECT id FROM users WHERE role = 'admin' AND status = 'active'`;
  for (const a of admins) await notify(a.id, type, data, link, { email });
}
