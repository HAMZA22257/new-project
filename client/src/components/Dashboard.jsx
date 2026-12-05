import { NavLink, useLocation } from 'react-router-dom';
import { Check, X } from 'lucide-react';
import { Badge, cx } from './ui.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { arPlural, formatDate, formatNumber } from '../lib/format.js';
import { useEnterClass } from '../lib/motion.js';

/** إطار اللوحات (الشركة، حسابي، الإدارة، البائع): رأس فاتح بهوية الموقع + قائمة جانبية ثابتة */
export function DashboardShell({ title, subtitle, nav, children, aside }) {
  const { tr } = useI18n();
  const { pathname } = useLocation();
  const enterClass = useEnterClass(pathname);
  return (
    <>
      <div className="page-top under-header">
        <div className="street-grid" aria-hidden="true" />
        <div className="container-page relative py-7 sm:py-9">
          <h1 className="animate-rise text-2xl font-bold sm:text-[2rem]">{title}</h1>
          {subtitle && <div className="animate-rise mt-1.5 text-slate-600" style={{ '--delay': '60ms' }}>{subtitle}</div>}
        </div>
      </div>
      <div className="container-page py-6 sm:py-8">
        <div className="grid gap-6 lg:grid-cols-[250px_minmax(0,1fr)] lg:gap-8">
          <nav aria-label={tr('قائمة لوحة التحكم', 'Dashboard menu')} className="no-scrollbar -mx-4 overflow-x-auto px-4 lg:mx-0 lg:overflow-visible lg:px-0">
            <div className="lg:sticky lg:top-[calc(var(--header-h)+1rem)] lg:-m-2 lg:max-h-[calc(100dvh-var(--header-h)-1.5rem)] lg:overflow-y-auto lg:overscroll-contain lg:p-2">
              <ul className="flex gap-1.5 lg:flex-col lg:gap-0.5 lg:rounded-[22px] lg:bg-[var(--surface)] lg:p-2 lg:shadow-[var(--shadow-card)] lg:ring-1 lg:ring-[var(--line)]">
                {nav.filter(Boolean).map((item, i, list) => [
                  // عنوان مجموعة (اختياري): يظهر على الشاشة الكبيرة بس، لأن القائمة على الجوال شريط أفقي
                  item.group && item.group !== list[i - 1]?.group && (
                    <li key={`g-${item.group}`} className="hidden px-3 pb-1 pt-3 text-xs font-bold text-slate-500 first:pt-1 lg:block">{item.group}</li>
                  ),
                  <li key={item.to} className="shrink-0">
                    <NavLink to={item.to} end={item.end} className={({ isActive }) => cx('dash-link', isActive && 'is-active')}>
                      {item.icon && <item.icon className="size-[18px] shrink-0" aria-hidden="true" />}
                      <span className="flex-1">{item.label}</span>
                      {item.badge > 0 && <span className="rounded-full bg-red-600 px-1.5 text-xs font-bold text-white">{item.badge}</span>}
                    </NavLink>
                  </li>
                ])}
              </ul>
              {aside && <div className="mt-4 hidden lg:block">{aside}</div>}
            </div>
          </nav>
          {/* محتوى الصفحة يظهر بنعومة عند التنقل بين أقسام اللوحة (القائمة الجانبية تبقى ثابتة) */}
          <div key={pathname} className={cx('min-w-0', enterClass)}>{children}</div>
        </div>
      </div>
    </>
  );
}

/** خط صغير لاتجاه آخر الأيام (يُرسم بحركة عند الظهور) */
export function Sparkline({ values, className = 'h-10 w-full', tone = 'stroke-brand-600' }) {
  if (!values?.length) return null;
  const max = Math.max(1, ...values);
  const step = 100 / Math.max(1, values.length - 1);
  const pts = values.map((v, i) => `${(i * step).toFixed(2)},${(38 - (v / max) * 34).toFixed(2)}`);
  const line = `M${pts.join(' L')}`;
  return (
    <svg viewBox="0 0 100 40" preserveAspectRatio="none" className={className} aria-hidden="true" dir="ltr">
      <path d={`${line} L100,40 L0,40 Z`} className="fill-brand-50" />
      <path d={line} pathLength="1" className={cx('spark-draw fill-none', tone)} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** حلقة تقدم (نسبة إكمال الملف مثلًا) */
export function ProgressRing({ value, size = 88, label }) {
  const pct = Math.max(0, Math.min(100, value));
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="img" aria-label={label}>
      <svg viewBox="0 0 36 36" className="size-full -rotate-90">
        <circle cx="18" cy="18" r="15.5" className="fill-none stroke-slate-100" strokeWidth="3.5" />
        <circle cx="18" cy="18" r="15.5" pathLength="100" className="ring-draw fill-none stroke-brand-600" strokeWidth="3.5" strokeLinecap="round" strokeDasharray="100" style={{ '--to': 100 - pct }} />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-lg font-extrabold tabular-nums text-ink-700">{Math.round(pct)}%</span>
    </div>
  );
}

const STATUS = {
  new: ['جديد', 'New', 'brand'],
  accepted: ['انقبل', 'Accepted', 'green'],
  in_progress: ['قاعد يتنفذ', 'In progress', 'amber'],
  completed: ['خلص', 'Completed', 'green'],
  rejected: ['مرفوض', 'Rejected', 'red'],
  cancelled: ['ملغي', 'Cancelled', 'slate'],
  // أحداث في سجل الطلب (وليست حالات)
  quoted: ['الشركة أرسلت عرض سعر', 'Quote sent', 'brand'],
  quote_approved: ['العميل وافق على العرض', 'Customer approved the quote', 'green'],
  quote_signed: ['العميل وقّع على العرض', 'Customer signed the quote', 'green'],
  on_the_way: ['الفني في الطريق', 'Technician on the way', 'brand'],
  time_changed: ['العميل غيّر الموعد المناسب', 'Preferred time changed', 'amber'],
  reschedule_requested: ['العميل طلب موعد ثاني', 'New time requested', 'amber'],
  reschedule_approved: ['الشركة وافقت على الموعد الجديد', 'New time approved', 'green'],
  reschedule_declined: ['الشركة اعتذرت عن الموعد الجديد', 'New time declined', 'slate'],
  assigned: ['انوزّع على فني', 'Assigned to a technician', 'brand'],
  paid: ['العميل دفع عن طريق فزعة (المبلغ محفوظ)', 'Paid via Fazaa (held)', 'green'],
  counter: ['العميل اقترح سعر ثاني', 'The customer suggested another price', 'amber'],
};

export function RequestStatus({ status }) {
  const { tr } = useI18n();
  const [ar, en, tone] = STATUS[status] || [status, status, 'slate'];
  return <Badge tone={tone}>{tr(ar, en)}</Badge>;
}

export function statusLabel(status, tr) {
  const [ar, en] = STATUS[status] || [status, status];
  return tr(ar, en);
}

const COMPANY_STATUS = {
  draft: ['مسودة', 'Draft', 'slate'],
  submitted: ['بانتظار مطابقة السجل', 'Matching CR', 'amber'],
  under_review: ['قيد المراجعة', 'Under review', 'amber'],
  verified: ['موثّقة ومنشورة', 'Verified', 'green'],
  rejected: ['تحتاج تعديلات', 'Needs changes', 'red'],
  suspended: ['معلّقة', 'Suspended', 'red'],
  deleted: ['محذوفة', 'Deleted', 'slate'],
};

export function CompanyStatus({ status }) {
  const { tr } = useI18n();
  const [ar, en, tone] = COMPANY_STATUS[status] || [status, status, 'slate'];
  return <Badge tone={tone}>{tr(ar, en)}</Badge>;
}

/** مراحل الطلب: جديد ← مقبول ← جاري التنفيذ ← تم الإنجاز ← التقييم */
/**
 * مسار حالة الطلب: خط يمتلئ حتى المرحلة الحالية، والمراحل تضيء واحدة بعد الثانية، والحالية تنبض.
 * events (اختياري) = سجل الطلب، لعرض تاريخ كل مرحلة تحتها.
 */
export function RequestSteps({ status, reviewed, events = [] }) {
  const { tr, locale } = useI18n();
  const steps = [
    ['new', tr('انرسل', 'Sent')],
    ['accepted', tr('انقبل', 'Accepted')],
    ['in_progress', tr('قاعد يتنفذ', 'In progress')],
    ['completed', tr('خلص', 'Completed')],
    ['reviewed', tr('التقييم', 'Review')],
  ];
  const order = ['new', 'accepted', 'in_progress', 'completed', 'reviewed'];
  const stopped = status === 'rejected' || status === 'cancelled';
  // عند الإيقاف: آخر مرحلة وصلها الطلب قبل الرفض أو الإلغاء
  const reached = stopped ? Math.max(0, ...events.map((e) => order.indexOf(e.status)).filter((i) => i >= 0)) : reviewed ? 4 : order.indexOf(status);
  const current = Math.max(0, reached);
  const pct = (current / (steps.length - 1)) * 100;
  const dateOf = (key) => events.find((e) => e.status === key)?.createdAt;

  return (
    <div data-animate className="relative">
      <div className="absolute inset-x-[10%] top-[18px] h-1 overflow-hidden rounded-full bg-slate-200" aria-hidden="true">
        <span className={cx('track-progress block h-full rounded-full', stopped ? 'bg-slate-400' : 'bg-linear-to-l from-brand-600 to-brand-400 ltr:bg-linear-to-r')} style={{ width: `${pct}%` }} />
      </div>
      <ol className="relative grid grid-cols-5">
        {steps.map(([key, label], i) => {
          const done = i <= current;
          const isCurrent = !stopped && i === current && key !== 'reviewed';
          const when = dateOf(key);
          return (
            <li key={key} className="flex flex-col items-center text-center" style={{ '--i': i }}>
              <span
                className={cx(
                  'step-dot relative flex size-9 items-center justify-center rounded-full text-sm font-bold ring-4 ring-[var(--surface)]',
                  done ? (stopped ? 'bg-slate-400 text-white' : 'bg-brand-600 text-white') : 'bg-slate-100 text-slate-600',
                  isCurrent && 'step-current'
                )}
              >
                {done ? <Check className="size-4" strokeWidth={3} /> : i + 1}
              </span>
              <span className={cx('mt-2 text-xs font-semibold sm:text-sm', isCurrent ? 'text-brand-800' : done ? 'text-slate-800' : 'text-slate-500')}>{label}</span>
              {when && done && <span className="mt-0.5 hidden text-xs text-slate-500 sm:block">{formatDate(when, locale, { year: undefined })}</span>}
            </li>
          );
        })}
      </ol>
      {stopped && (
        <p className="mt-4 flex items-center justify-center gap-2 text-sm font-bold text-rose-700">
          <span className="flex size-5 items-center justify-center rounded-full bg-rose-100"><X className="size-3.5" /></span>
          {status === 'rejected' ? tr('الشركة اعتذرت عن الطلب', 'The company declined') : tr('الطلب انلغى', 'The request was cancelled')}
        </p>
      )}
    </div>
  );
}

/** رسم أعمدة بسيط بدون مكتبات (SVG) */
export function BarChart({ data, valueKey = 'n', label, height = 120 }) {
  const { locale } = useI18n();
  const max = Math.max(1, ...data.map((d) => d[valueKey]));
  const w = 100 / data.length;
  const total = data.reduce((s, d) => s + d[valueKey], 0);
  return (
    <figure data-animate>
      <figcaption className="mb-2 flex items-baseline justify-between text-sm">
        <span className="font-semibold text-slate-700">{label}</span>
        <span className="tabular-nums text-slate-500">{formatNumber(total, locale)}</span>
      </figcaption>
      <svg viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" className="h-32 w-full" role="img" aria-label={label} dir="ltr">
        {data.map((d, i) => {
          const h = (d[valueKey] / max) * (height - 4);
          return (
            <rect key={d.day} x={i * w + w * 0.15} y={height - h} width={w * 0.7} height={Math.max(h, 0.8)} rx="0.6" className={cx('svg-bar', d[valueKey] ? 'fill-brand-500' : 'fill-slate-200')} style={{ '--i': i }}>
              <title>{`${formatDate(d.day, locale)}: ${d[valueKey]}`}</title>
            </rect>
          );
        })}
      </svg>
      <div className="mt-1 flex justify-between text-xs text-slate-500" dir="ltr">
        <span>{formatDate(data[0]?.day, locale, { year: undefined })}</span>
        <span>{formatDate(data[data.length - 1]?.day, locale, { year: undefined })}</span>
      </div>
    </figure>
  );
}

export function notificationText(n, tr) {
  const d = n.data || {};
  const map = {
    error_repeating: [d.source === 'job' && d.count === 1 ? `مهمة تلقائية فشلت: ${d.message}` : `خطأ تكرر ${d.count} مرة في الموقع: ${d.message}`, d.source === 'job' && d.count === 1 ? `An automatic task failed: ${d.message}` : `An error repeated ${d.count} times: ${d.message}`],
    new_device_login: [`دخول جديد لحسابك من ${d.device} — لو مو أنت، غيّر كلمة المرور على طول`, `New sign-in to your account from ${d.device} — if it wasn't you, change your password now`],
    request_new: [`وصلك طلب خدمة جديد رقم ${d.ref}`, `New service request ${d.ref}`],
    urgent_request_new: [`🚨 طلب عاجل رقم ${d.ref} — رد بسرعة`, `🚨 Urgent request ${d.ref} — reply fast`],
    request_message: [d.from === 'customer' ? `رسالة جديدة من العميل على الطلب ${d.ref}` : `رسالة جديدة من ${d.company} على طلبك ${d.ref}`, `New message on request ${d.ref}`],
    request_appointment: [`${d.company} حددت موعد الزيارة لطلبك ${d.ref}: ${d.date}`, `${d.company} set the visit for ${d.ref}: ${d.date}`],
    appointment_reminder: [
      `تذكير: موعد ${d.service || 'الزيارة'} ${d.when === 'tomorrow' ? 'بكرة' : 'اليوم'}${d.slot ? ` (${d.slot})` : ''} — ${d.side === 'company' ? 'الطلب' : d.company || 'الطلب'} ${d.ref}`,
      `Reminder: visit ${d.when === 'tomorrow' ? 'tomorrow' : 'today'} — ${d.ref}`,
    ],
    request_reschedule: [`العميل يطلب تغيير موعد الطلب ${d.ref} إلى ${d.date}${d.slot ? ` (${d.slot})` : ''}`, `The customer asks to move ${d.ref} to ${d.date}`],
    reschedule_approved: [`${d.company} وافقت على الموعد الجديد: ${d.date}`, `${d.company} approved the new time: ${d.date}`],
    reschedule_declined: [`${d.company} ما قدرت على الموعد اللي طلبته — كلّمها من المحادثة`, `${d.company} couldn’t do that time — message them`],
    request_time_changed: [`العميل غيّر الموعد المناسب للطلب ${d.ref} إلى ${d.date}`, `The customer changed the preferred time of ${d.ref} to ${d.date}`],
    request_on_the_way: [`${d.company}: الفني في الطريق لك${d.eta ? ` ويوصل خلال ${d.eta} دقيقة` : ''}`, `${d.company}: your technician is on the way${d.eta ? ` (${d.eta} min)` : ''}`],
    upkeep_reminder: [`صار لك ${d.months} شهور من ${d.service} مع ${d.company} — تبي تطلبها مرة ثانية؟`, `It’s been ${d.months} months since your ${d.service} with ${d.company} — book again?`],
    urgent_request_waiting: [`طلب عاجل ينتظرك من وقت ما كنت مسكّر (${d.ref})`, `An urgent request has been waiting since you were closed (${d.ref})`],
    request_assigned: [d.sameTech ? `عميل طلبك بالاسم مرة ثانية 👏 الطلب ${d.ref} صار عندك` : `وزّع عليك صاحب الشركة الطلب ${d.ref}${d.service ? ` (${d.service})` : ''}`, d.sameTech ? `A customer asked for you by name again 👏 ${d.ref} is yours` : `You were assigned request ${d.ref}`],
    trial_started: [`هديّة الترحيب: فزعة Pro مجانًا ${d.days} يوم (لين ${d.until})`, `Welcome gift: Fazaa Pro free for ${d.days} days (until ${d.until})`],
    referral_reward: [
      d.side === 'referrer' ? `${d.company} انضمت بدعوتك — أخذت ${d.days} يوم Pro مجانًا 🎁` : `أخذت ${d.days} يوم Pro مجانًا لأنك سجلت بدعوة من ${d.company} 🎁`,
      d.side === 'referrer' ? `${d.company} joined with your invite — you got ${d.days} free Pro days 🎁` : `You got ${d.days} free Pro days for joining via ${d.company} 🎁`,
    ],
    staff_update: [`${d.staff} ${d.status === 'completed' ? 'خلّص' : 'بدأ'} الطلب ${d.ref}`, `${d.staff} ${d.status === 'completed' ? 'completed' : 'started'} ${d.ref}`],
    service_alert: [`انضمت ${d.count > 1 ? `${d.count} شركات جديدة` : 'شركة جديدة'} لخدمة ${d.service}${d.city ? ` في ${d.city}` : ''}`, `${d.count} new compan${d.count > 1 ? 'ies' : 'y'} for ${d.service}`],
    review_reminder: [`كيف كانت خدمة ${d.company}؟ قيّمها بدقيقة (${d.ref})`, `How was ${d.company}? Leave a quick review (${d.ref})`],
    market_alert: [`نزل ${d.count > 1 ? `${d.count} إعلانات جديدة` : 'إعلان جديد'} يطابق بحثك المحفوظ${d.title ? `: ${d.title}` : ''}`, `${d.count} new listing(s) match your saved search${d.title ? `: ${d.title}` : ''}`],
    request_accepted: [`${d.company} قبلت طلبك ${d.ref}`, `${d.company} accepted your request ${d.ref}`],
    request_rejected: [`اعتذرت ${d.company} عن طلبك ${d.ref}`, `${d.company} declined request ${d.ref}`],
    request_in_progress: [`بدأ الشغل على طلبك ${d.ref}`, `Work started on request ${d.ref}`],
    request_completed: [`خلص طلبك ${d.ref} — قيّم الخدمة الحين`, `Request ${d.ref} completed — time to review`],
    request_cancelled: [`ألغى العميل الطلب ${d.ref}${d.late ? ' (إلغاء متأخر — قبل الموعد بأقل من 24 ساعة)' : ''}`, `The customer cancelled ${d.ref}${d.late ? ' (late — less than 24h before the visit)' : ''}`],
    request_cancelled_by_company: [`ألغت ${d.company} الطلب ${d.ref}`, `${d.company} cancelled ${d.ref}`],
    quote_request_new: [`طلب عرض سعر جديد ${d.ref} — العميل يقارن بين كذا شركة`, `New quote request ${d.ref} — the customer is comparing companies`],
    quote_received: [`أرسلت ${d.company} عرض سعر: ${d.amount} ريال — وافق عليه بضغطة، أو قارن العروض 👇`, `${d.company} sent a quote: SAR ${d.amount} — approve it with one tap, or compare 👇`],
    quote_chosen: [`العميل اختار عرضك للطلب ${d.ref}`, `The customer chose your quote for ${d.ref}`],
    quote_not_chosen: [`العميل اختار شركة ثانية للطلب ${d.ref}`, `The customer chose another company for ${d.ref}`],
    instant_tip: ['⚡ عندك أسعار ثابتة — فعّل الحجز الفوري عليها والعملاء يحجزون موعد متأكد بدون ما تحتاج ترد', '⚡ You have fixed prices — turn on instant booking so customers book confirmed visits'],
    instant_booking_new: [`⚡ حجز فوري جديد ${d.ref}: ${d.pkg} — ${d.date}`, `⚡ New instant booking ${d.ref}: ${d.pkg} — ${d.date}`],
    warranty_claim: [`🛡️ العميل طلب الضمان على الطلب ${d.ref} — رد خلال 48 ساعة`, `🛡️ Guarantee claimed on ${d.ref} — reply within 48 hours`],
    warranty_scheduled: [`🛡️ ${d.company} حددت زيارة ضمان مجانية يوم ${d.date}`, `🛡️ ${d.company} scheduled a free guarantee visit on ${d.date}`],
    warranty_declined: [`${d.company} اعتذرت عن ضمان الطلب ${d.ref}`, `${d.company} declined the guarantee on ${d.ref}`],
    warranty_resolved: [`العميل أكّد إن مشكلة الضمان ${d.ref} انحلت 👍`, `The customer confirmed ${d.ref} is fixed 👍`],
    warranty_ignored: [`${d.company} ما ردّت على طلب الضمان ${d.ref} خلال 48 ساعة`, `${d.company} didn’t answer the guarantee claim on ${d.ref} in 48 hours`],
    warranty_review: [`انحلت مشكلة الضمان في الطلب ${d.ref} 👍 قيّم تجربتك`, `Guarantee issue on ${d.ref} resolved 👍 Rate your experience`],
    welcome_tip: [d.text, d.textEn || d.text],
    quote_signed: [`العميل وقّع على عرض سعرك (${d.amount} ريال) للطلب ${d.ref} ✍️`, `The customer signed your ${d.amount} SAR quote on ${d.ref} ✍️`],
    quote_approved: [`العميل وافق على عرض سعرك (${d.amount} ريال) للطلب ${d.ref} ✅`, `The customer approved your ${d.amount} SAR quote on ${d.ref} ✅`],
    request_referred: [`${d.from} ما تقدر على طلبك، فحوّلته لـ ${d.to} (شركة موثّقة) — تابع الطلب الجديد ${d.ref}`, `${d.from} couldn’t take your request, so they passed it to ${d.to} (verified) — see ${d.ref}`],
    request_arrived: [`فني ${d.company} وصل وبدأ الشغل ✅ (الطلب ${d.ref})`, `${d.company}’s technician arrived and started ✅ (${d.ref})`],
    schedule_reminder: [`العميل ينتظر موعد الطلب ${d.ref} من يوم 📅 حدده الحين عشان ما يدوّر على غيرك`, `The customer has been waiting a day for a visit time on ${d.ref} 📅 Set it now so they don’t look elsewhere`],
    quote_waiting: [`${d.company} أرسلت لك عرض سعر (${d.amount} ريال) على طلبك ${d.ref} من يومين — وافق عليه بضغطة، أو اقترح سعر ثاني 👇`, `${d.company} sent you a ${d.amount} SAR quote on ${d.ref} two days ago — approve it with one tap, or suggest another price 👇`],
    quote_expiring: [`عرض سعر ${d.company} على طلبك ${d.ref} ينتهي بكرة ⏳ — وافق أو فاوض قبل لا ينتهي`, `${d.company}’s quote on ${d.ref} expires tomorrow ⏳`],
    company_invite_joined: [`${d.name} سجّل في فزعة من رابطك وصار يتابع شركتك 🎉`, `${d.name} joined Fazaa from your link and follows your company 🎉`],
    support_reply: [`ردّ عليك دعم فزعة على «${d.subject}» 💬`, `Fazaa support replied to «${d.subject}» 💬`],
    request_tip: [`وصلتك إكرامية ${d.amount} ريال من العميل على الطلب ${d.ref} 💚 شغلك مقدّر`, `You got a ${d.amount} SAR tip on ${d.ref} 💚`],
    gift_paid: [`هديتك لـ ${d.name} جاهزة 🎁 رصيد ${d.amount} ريال — الكود: ${d.code}`, `Your gift for ${d.name} is ready 🎁 ${d.amount} SAR — code: ${d.code}`],
    gift_redeemed: [`${d.name} استخدم هديتك 💚`, `${d.name} redeemed your gift 💚`],
    appointment_missed: [`${d.company} ما وصلت في موعدها — عوضناك بـ ${d.points} نقطة تخصمها من دفعتك الجاية 💚 (الطلب ${d.ref})`, `${d.company} missed the appointment — we added ${d.points} points to your account 💚 (${d.ref})`],
    appointment_missed_company: [`فاتك موعد الطلب ${d.ref} بدون "في الطريق" — انحسب عليك في درجة فزعة. كلّم العميل وحدد موعد جديد.`, `You missed the appointment for ${d.ref} — it counts against your Fazaa score. Reschedule with the customer.`],
    company_followed_offer: [`${d.company} ${d.kind === 'deal' ? 'فتحت عرض حي جديد' : 'نزّلت عرض جديد'}: ${d.title} 🏷️`, `${d.company} posted a new ${d.kind === 'deal' ? 'neighborhood deal' : 'offer'}: ${d.title} 🏷️`],
    company_campaign: [`${d.company}: ${d.title} — ${d.body}`, `${d.company}: ${d.title} — ${d.body}`],
    deal_reached: [`اكتمل عدد الجيران في «${d.title}» 🎉 انفتح طلبك ${d.ref} بالسعر المخفّض`, `«${d.title}» unlocked 🎉 your request ${d.ref} is open at the deal price`],
    deal_company_reached: [`${d.first ? 'اكتمل عرض الحي' : 'جار جديد انضم لعرض الحي'} «${d.title}» — عندك ${arPlural(d.count, { one: 'طلب جديد', two: 'طلبين جداد', few: 'طلبات جديدة', many: 'طلب جديد' })}`, `${d.first ? 'Your neighborhood deal unlocked' : 'A new neighbor joined'} «${d.title}» — ${d.count} new request(s)`],
    deal_failed: [`عرض الحي «${d.title}» ${d.cancelled ? 'انلغى' : 'ما اكتمل عدده'} — ما انفتحت طلبات وما عليك شي`, `The neighborhood deal «${d.title}» ${d.cancelled ? 'was cancelled' : 'didn’t reach enough neighbors'} — nothing to pay`],
    request_forwarded: [`${d.company} ما ردت خلال 3 ساعات — بعتنا طلبك لـ ${d.count} شركات ثانية عشان ما تستنى`, `${d.company} didn’t reply in 3 hours — we sent your request to ${d.count} other companies`],
    request_work_photos: [`${d.company} رفعت صور الشغل بعد ما خلص 📸 — شوف النتيجة في طلبك ${d.ref}`, `${d.company} uploaded after-work photos 📸 — see the result in ${d.ref}`],
    question_new: [`عميل سأل سؤال في خدماتك — جوابك يعرّف الناس عليك`, `A customer asked a question in your services — your answer gets you noticed`],
    question_answered: [`${d.company} جاوبت على سؤالك 💬`, `${d.company} answered your question 💬`],
    plus_active: [`اشتراكك في فزعة بلس شغّال ${d.period === 'yearly' ? 'لسنة' : 'لشهر'} 👑 استمتع بالمزايا`, `Your Fazaa Plus is active for a ${d.period === 'yearly' ? 'year' : 'month'} 👑`],
    asset_due: [`موعد صيانة «${d.label}» قرّب (${d.date}) — اطلبها بضغطة من «بيتي»`, `Service for "${d.label}" is due soon (${d.date}) — request it from My home`],
    site_check: [`فحص الموقع الشهري: ${d.broken} صفحة فيها مشكلة و${d.slow} بطيئة من ${d.checked}`, `Monthly site check: ${d.broken} broken and ${d.slow} slow pages out of ${d.checked}`],
    open_job_new: [`عميل نشر شغل في خدماتك ومدينتك — قدّم سعرك قبل غيرك`, `A customer posted a job in your services and city — send your price first`],
    open_job_bid: [`${d.company} قدّمت سعر ${d.amount} ريال على شغلك — قارن واختار`, `${d.company} offered SAR ${d.amount} for your job — compare and choose`],
    open_job_won: [`العميل اختار عرضك (${d.amount} ريال) 🎉 صار طلب مقبول ${d.ref} — تواصل معه وحدد الموعد`, `The customer chose your offer (SAR ${d.amount}) 🎉 It is now accepted request ${d.ref}`],
    open_job_lost: [`العميل اختار عرض ثاني هالمرة — في سوق الطلبات شغلات ثانية تنتظرك`, `The customer picked another offer this time — more jobs are waiting on the job board`],
    deposit_expired: [`انلغى حجزك ${d.ref} لأن العربون ما انْدفع خلال ساعة — تقدر تحجز من جديد`, `Your booking ${d.ref} was cancelled because the deposit wasn’t paid within an hour`],
    deposit_expired_company: [`انلغى الحجز الفوري ${d.ref} (العميل ما دفع العربون) — الموعد فضى`, `Instant booking ${d.ref} was cancelled (no deposit) — the slot is free again`],
    identity_verified: [`تم توثيق هويتك ✅ شارة «هوية موثّقة» تطلع للعملاء الحين`, `Your identity is verified ✅ customers now see the "verified identity" badge`],
    identity_rejected: [`ما قدرنا نوثّق هويتك${d.reason ? `: ${d.reason}` : ''} — ارفع صورة أوضح للهوية أو الإقامة`, `We couldn’t verify your identity${d.reason ? `: ${d.reason}` : ''} — upload a clearer photo`],
    identity_pending: [`فيه هوية فني تحتاج مراجعتك`, `A technician identity needs your review`],
    cr_dispute_new: [`فيه شخص يقول إن السجل التجاري ${d.cr} حقه ومسجّل باسم شركة ثانية — راجع المستند وقرر`, `Someone says CR ${d.cr} is theirs but another company holds it — review the document`],
    cr_dispute_transferred: [`راجعنا مستندك: السجل ${d.cr} صار متاح لك ✅ كمّل تسجيل شركتك فيه`, `We reviewed your document: CR ${d.cr} is now available to you ✅ finish registering your company`],
    cr_dispute_dismissed: [`راجعنا طلبك على السجل ${d.cr}، وما قدرنا نثبت إنه لك — تواصل معنا لو عندك مستند ثاني`, `We reviewed your claim on CR ${d.cr} and could not confirm it is yours — contact us if you have another document`],
    cr_released: [`انسحب السجل التجاري من شركتك بعد ما أثبت صاحبه الحقيقي إنه له — صفحتك مخفية لين تضيف سجلك الصحيح`, `The CR was removed from your company after its real owner proved it is theirs — your page is hidden until you add your own CR`],
    request_draft: [`ما كمّلت طلبك من ${d.company} — كل اللي كتبته محفوظ، كمّله بضغطة`, `You didn’t finish your request to ${d.company} — everything you wrote is saved`],
    quote_counter: [`العميل يقترح ${d.amount} ريال على عرضك في الطلب ${d.ref} — وافق أو ارفض أو أرسل عرض جديد`, `The customer suggests SAR ${d.amount} for ${d.ref} — accept, decline or send a new quote`],
    counter_accepted: [`${d.company} وافقت على سعرك ${d.amount} ريال 👍 (الطلب ${d.ref})`, `${d.company} accepted your price of SAR ${d.amount} 👍 (${d.ref})`],
    counter_declined: [`${d.company} ما وافقت على السعر اللي اقترحته (الطلب ${d.ref}) — العرض الأصلي باقي`, `${d.company} declined your suggested price (${d.ref}) — the original quote stands`],
    pay_issue_opened: [`العميل بلّغ عن مشكلة في الطلب ${d.ref} — وقفنا تحويل المبلغ لين تنحل. كلّمه في المحادثة`, `The customer reported a problem on ${d.ref} — the payout is paused until it is solved`],
    pay_issue_fixed: [`${d.company} تقول إنها حلّت المشكلة في الطلب ${d.ref} — أكّد لو تمام`, `${d.company} says the problem on ${d.ref} is fixed — please confirm`],
    pay_issue_escalated: [`مشكلة دفع في الطلب ${d.ref} تحتاج قرارك (العميل رفض حل الشركة)`, `A payment problem on ${d.ref} needs your decision`],
    market_wanted_offer: [`${d.company} عرض عليك إعلان على طلبك "${d.title}"`, `${d.company} offered a listing for "${d.title}"`],
    market_wanted_match: [`نزل ${d.count > 1 ? `${d.count} إعلانات` : 'إعلان'} يطابق طلبك "${d.title}"`, `${d.count} new listing(s) match "${d.title}"`],
    request_paid: [`العميل دفع ${d.amount} ريال عن طريق فزعة للطلب ${d.ref} — محفوظة عندنا وتتحول لك بعد ما يخلص الشغل`, `The customer paid SAR ${d.amount} via Fazaa for ${d.ref} — held until the job is done, then sent to you`],
    request_payment_received: [`وصلنا ${d.amount} ريال للطلب ${d.ref} — محفوظة عندنا وما توصل ${d.company || 'الشركة'} إلا بعد ما يخلص الشغل`, `We received SAR ${d.amount} for ${d.ref} — held safely until the job is done`],
    request_refunded: [`رجّعنا لك ${d.amount} ريال للطلب ${d.ref}`, `We refunded SAR ${d.amount} for ${d.ref}`],
    request_payout_ready: [`${d.amount} ريال من الطلب ${d.ref} جاهزة وبتتحول لحسابك خلال يومين عمل`, `SAR ${d.amount} from ${d.ref} is ready and will reach your account within 2 business days`],
    request_payout_needs_account: [`عندك ${d.amount} ريال من الطلب ${d.ref} — أضف حساب الآيبان عشان نحوّلها لك`, `You have SAR ${d.amount} from ${d.ref} — add your IBAN so we can send it`],
    request_payout_paid: [`حوّلنا لك ${d.amount} ريال (الطلب ${d.ref})`, `We sent you SAR ${d.amount} (request ${d.ref})`],
    payment_mismatch: [`دفعة ${d.ref} ما تطابق السجل — راجعها في ميسّر`, `Payment ${d.ref} does not match our record — check it in Moyasar`],
    loyalty_referral: [`${d.side === 'inviter' ? 'صديقك خلّص أول طلب' : 'خلّصت أول طلب لك'} — كسبت ${d.points} نقطة 🎉`, `${d.side === 'inviter' ? 'Your friend finished their first request' : 'You finished your first request'} — you earned ${d.points} points 🎉`],
    schedule_visit_created: [`طلبنا لك الزيارة الدورية ${d.ref} من ${d.company} لموعد ${d.date}`, `We booked your recurring visit ${d.ref} with ${d.company} for ${d.date}`],
    schedule_ended: [`وقفنا تكرار طلبك مع ${d.company}${d.reason === 'company' ? ' لأن الشركة ما عادت تقدم الخدمة' : ''}`, `Your recurring request with ${d.company} was stopped${d.reason === 'company' ? ' because the company no longer offers the service' : ''}`],
    warranty_ignored_company: [`ما رديت على طلب الضمان ${d.ref} خلال 48 ساعة — ينزّل درجة فزعة`, `You missed the 48-hour guarantee reply on ${d.ref} — it lowers your score`],
    score_dropped: [
      `درجة فزعة نزلت من ${d.from} إلى ${d.to} — السبب الأكبر: ${({ rating: 'التقييمات', reliability: 'إلغاء طلبات بعد قبولها أو تجاهل الضمان', speed: 'سرعة الرد', verification: 'التوثيق', experience: 'الخبرة', profile: 'اكتمال الملف' })[d.reason] || 'تغيّر في الأداء'}`,
      `Your Fazaa score dropped from ${d.from} to ${d.to} — mainly: ${({ rating: 'reviews', reliability: 'cancelled accepted jobs', speed: 'reply speed', verification: 'verification', experience: 'experience', profile: 'profile' })[d.reason] || 'performance change'}`,
    ],
    review_new: [`وصلك تقييم جديد (${d.rating} من 5)`, `New review (${d.rating}/5)`],
    review_updated: [`العميل عدّل تقييمه على الطلب ${d.ref} (${d.rating} من 5)`, `A customer updated their review on ${d.ref} (${d.rating}/5)`],
    review_reply: [`ردّت ${d.company} على تقييمك`, `${d.company} replied to your review`],
    company_verified: ['تحققنا من شركتك وصارت صفحتك تطلع للعملاء', 'Your company is verified and now live'],
    company_review_started: ['بدأ فريقنا مراجعة ملف شركتك', 'Our team started reviewing your company'],
    company_rejected: [`ملف شركتك يحتاج تعديلات${d.reason ? `: ${d.reason}` : ''}`, `Your company needs changes${d.reason ? `: ${d.reason}` : ''}`],
    company_suspended: [`علّقنا صفحة شركتك${d.reason ? `: ${d.reason}` : ''}`, `Your company was suspended${d.reason ? `: ${d.reason}` : ''}`],
    company_submitted: [`شركة جديدة بانتظار المراجعة: ${d.company}`, `New company awaiting review: ${d.company}`],
    cr_verified: ['تحققنا من السجل التجاري لشركتك', 'Your commercial registration was verified'],
    contact_verified: ['وثّقنا رقم التواصل لشركتك', 'Your contact number was verified'],
    contact_whatsapp_request: [`طلب توثيق رقم عن طريق الواتساب من ${d.company}`, `WhatsApp number verification request from ${d.company}`],
    whatsapp_link_lost: ['رقم الواتساب المربوط انفصل ووقف التوثيق التلقائي — اربطه من جديد', 'The linked WhatsApp number disconnected; auto-verification stopped. Link it again'],
    document_rejected: [`وثيقة السجل التجاري تحتاج إعادة رفع${d.note ? `: ${d.note}` : ''}`, `Please re-upload your CR document${d.note ? `: ${d.note}` : ''}`],
    report_new: [`بلاغ جديد على ${d.company}`, `New report on ${d.company}`],
    gallery_pair_rejected: [d.reason === 'contact' ? 'صورة «قبل وبعد» فيها رقم أو وسيلة تواصل — رجّعناها صور عادية. ارفعها بدون أرقام' : 'صورتين «قبل وبعد» ما يبينون نفس المكان — رجّعناهم صور عادية في معرضك', d.reason === 'contact' ? 'A before/after photo showed contact details — it is now a normal photo' : 'Your before/after photos did not show the same place — they are now normal photos'],
    contacts_hidden: ['تحديث مهم: جوالك وواتسابك صاروا ما يطلعون للعملاء — العملاء يطلبون منك ويكلمونك من محادثة الطلب داخل فزعة، والدفع محمي. رد على الطلبات بسرعة عشان ترتفع درجتك.', 'Important update: your phone and WhatsApp are no longer shown publicly — customers request and chat with you inside Fazaa, with protected payment. Reply fast to raise your score.'],
    winback: ['وحشتنا 👋 صار لك فترة ما طلبت — أي شي في البيت يحتاج صيانة؟ شركات موثّقة جاهزة تخدمك في فزعة', 'We miss you 👋 Anything at home need fixing? Verified companies are ready on Fazaa'],
    market_ai_scam: [`مساعد فزعة شك في محاولة نصب في محادثة ماركت (${d.risk}%) — راجعها وقول عادي ولا مهم`, `Fazaa assistant suspects a scam in a market chat (${d.risk}%) — review it`],
    chat_flag_high: ['مخالفة خطيرة في محادثة (أرقام أو تواصل برا فزعة) — شوف مراقبة المحادثات', 'Serious chat violation (contact details / off-platform) — see Chat watch'],
    contact_new: [`رسالة جديدة في تواصل معنا: ${d.subject}`, `New contact message: ${d.subject}`],
    plan_activated: [`تفعّل اشتراك Pro لين ${d.until}`, `Pro is active until ${d.until}`],
    plan_expiring: [`اشتراك Pro ينتهي في ${d.until} — جدّده عشان ما توقف المزايا`, `Pro ends on ${d.until} — renew to keep the benefits`],
    plan_expired: ['انتهى اشتراك Pro ورجعت شركتك للباقة المجانية', 'Pro ended; your company is back on the free plan'],
    payment_failed: ['عملية الدفع ما كملت', 'The payment did not go through'],
    bank_transfer_submitted: [`تحويل بنكي ينتظر التأكيد: ${d.company} — ${d.amount} ريال`, `Bank transfer awaiting confirmation: ${d.company} — SAR ${d.amount}`],
    bank_transfer_rejected: [`ما قدرنا نأكد تحويلك ${d.ref}${d.reason ? `: ${d.reason}` : ''}`, `We couldn’t confirm transfer ${d.ref}${d.reason ? `: ${d.reason}` : ''}`],
    broadcast: [d.titleAr ? `${d.titleAr}${d.bodyAr ? ` — ${d.bodyAr}` : ''}` : 'إشعار من الإدارة', d.titleEn ? `${d.titleEn}${d.bodyEn ? ` — ${d.bodyEn}` : ''}` : 'Announcement'],
    // فزعة ماركت
    market_inquiry_new: [`طلب شراء جديد ${d.ref} على إعلانك: ${d.title}`, `New order request ${d.ref} on: ${d.title}`],
    market_order_confirmed: [`البائع أكّد طلبك ${d.ref} (${d.total} ريال) — كمّل الدفع`, `Seller confirmed ${d.ref} (SAR ${d.total}) — complete payment`],
    market_order_declined: [`اعتذر البائع عن الطلب ${d.ref}`, `The seller declined ${d.ref}`],
    market_offer_accepted: [`البائع قبل عرضك (${d.unitPrice} ريال للوحدة) — كمّل الدفع`, `The seller accepted your offer (SAR ${d.unitPrice}/unit) — complete payment`],
    market_offer_countered: [`البائع رد على عرضك بسعر ${d.unitPrice} ريال للوحدة بدل ${d.offer}`, `The seller countered with SAR ${d.unitPrice}/unit instead of ${d.offer}`],
    market_price_drop: [`نزل سعر "${d.title}" من ${d.from} إلى ${d.to} ريال`, `"${d.title}" dropped from SAR ${d.from} to ${d.to}`],
    market_order_cancelled: [`انلغى الطلب ${d.ref}`, `Order ${d.ref} was cancelled`],
    market_order_status: [`تحديث على الطلب ${d.ref}`, `Update on order ${d.ref}`],
    market_order_delivered: [`البائع سلّم الطلب ${d.ref} — أكّد الاستلام خلال ${d.days} أيام`, `Seller delivered ${d.ref} — confirm within ${d.days} days`],
    market_order_completed: [`اكتمل الطلب ${d.ref} — مستحقك ${d.amount} ريال`, `Order ${d.ref} completed — your payout: SAR ${d.amount}`],
    market_order_completed_buyer: [`اكتمل الطلب ${d.ref}`, `Order ${d.ref} completed`],
    market_payment_confirmed: [`تم تأكيد دفعتك للطلب ${d.ref}`, `Your payment for ${d.ref} is confirmed`],
    market_order_paid: [`دفع المشتري قيمة الطلب ${d.ref} — ابدأ التجهيز`, `Buyer paid for ${d.ref} — start preparing`],
    market_payment_failed: [`عملية الدفع للطلب ${d.ref} ما كملت`, `Payment for ${d.ref} did not go through`],
    market_refund: [`رجّعنا ${d.amount} ريال للطلب ${d.ref}`, `SAR ${d.amount} refunded for ${d.ref}`],
    market_payout_sent: [`حوّلنا مستحقك ${d.amount} ريال عن الطلب ${d.ref}`, `Payout of SAR ${d.amount} sent for ${d.ref}`],
    market_order_expired: [`انتهت مهلة الطلب ${d.ref}`, `Order ${d.ref} expired`],
    market_message: [`رسالة جديدة بخصوص: ${d.title}`, `New message about: ${d.title}`],
    market_dispute_opened: [`فُتح نزاع على الطلب ${d.ref}`, `A dispute was opened on ${d.ref}`],
    market_dispute_admin: [`نزاع جديد: ${d.ref}`, `New dispute: ${d.ref}`],
    market_dispute_update: [`تحديث على نزاع الطلب ${d.ref}`, `Update on the dispute for ${d.ref}`],
    market_dispute_resolved: [`صدر قرار الإدارة في نزاع الطلب ${d.ref}`, `The admin decided the dispute on ${d.ref}`],
    market_listing_approved: [`نشرنا إعلانك: ${d.title}`, `Your listing is live: ${d.title}`],
    market_listing_rejected: [`إعلانك يحتاج تعديلات: ${d.title}${d.reason ? ` — ${d.reason}` : ''}`, `Your listing needs changes: ${d.title}${d.reason ? ` — ${d.reason}` : ''}`],
    market_listing_removed: [`انشال إعلانك: ${d.title}${d.reason ? ` — ${d.reason}` : ''}`, `Your listing was removed: ${d.title}${d.reason ? ` — ${d.reason}` : ''}`],
    market_listing_review: [`إعلان ينتظر المراجعة: ${d.title}`, `Listing awaiting review: ${d.title}`],
    market_report_new: ['بلاغ جديد في فزعة ماركت', 'New Fazaa Market report'],
    market_payout_account_submitted: [`حساب استلام جديد للمراجعة: ${d.company}`, `New payout account to review: ${d.company}`],
    market_payout_account_reviewed: [
      d.status === 'verified' ? 'اعتمدنا حساب استلام المستحقات' : `حساب الاستلام يحتاج تعديلًا${d.note ? `: ${d.note}` : ''}`,
      d.status === 'verified' ? 'Your payout account was verified' : `Your payout account needs changes${d.note ? `: ${d.note}` : ''}`,
    ],
    market_suspended: [`وقّفنا مشاركتك في فزعة ماركت${d.reason ? `: ${d.reason}` : ''}`, `You were suspended from Fazaa Market${d.reason ? `: ${d.reason}` : ''}`],
    market_reinstated: ['رجّعنا تفعيل مشاركتك في فزعة ماركت', 'Your Fazaa Market access was restored'],
  };
  const pair = map[n.type] || [n.type, n.type];
  return tr(pair[0], pair[1]);
}
