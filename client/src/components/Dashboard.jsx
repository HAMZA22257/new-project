import { NavLink } from 'react-router-dom';
import { Check, X } from 'lucide-react';
import { Badge, cx } from './ui.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { formatDate, formatNumber } from '../lib/format.js';

export function DashboardShell({ title, subtitle, nav, children, aside }) {
  const { tr } = useI18n();
  return (
    <div className="container-page py-6 sm:py-8">
      <div className="mb-6">
        <h1 className="text-2xl font-bold sm:text-3xl">{title}</h1>
        {subtitle && <p className="mt-1 text-slate-600">{subtitle}</p>}
      </div>
      <div className="grid gap-6 lg:grid-cols-[240px_1fr]">
        <nav aria-label={tr('قائمة لوحة التحكم', 'Dashboard menu')} className="-mx-4 overflow-x-auto px-4 lg:mx-0 lg:overflow-visible lg:px-0">
          <ul className="flex gap-1.5 lg:sticky lg:top-20 lg:flex-col">
            {nav.filter(Boolean).map((item) => (
              <li key={item.to} className="shrink-0">
                <NavLink
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    cx(
                      'flex items-center gap-2.5 whitespace-nowrap rounded-xl px-3.5 py-2.5 text-[15px] font-medium transition',
                      isActive ? 'bg-brand-600 text-white shadow-sm' : 'bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50 lg:bg-transparent lg:ring-0'
                    )
                  }
                >
                  {item.icon && <item.icon className="size-4.5 shrink-0" aria-hidden="true" />}
                  <span className="flex-1">{item.label}</span>
                  {item.badge > 0 && <span className="rounded-full bg-red-500 px-1.5 text-xs font-bold text-white">{item.badge}</span>}
                </NavLink>
              </li>
            ))}
          </ul>
          {aside && <div className="mt-4 hidden lg:block">{aside}</div>}
        </nav>
        <div className="min-w-0">{children}</div>
      </div>
    </div>
  );
}

const STATUS = {
  new: ['جديد', 'New', 'brand'],
  accepted: ['تم القبول', 'Accepted', 'green'],
  in_progress: ['جاري التنفيذ', 'In progress', 'amber'],
  completed: ['تم الإنجاز', 'Completed', 'green'],
  rejected: ['مرفوض', 'Rejected', 'red'],
  cancelled: ['ملغي', 'Cancelled', 'slate'],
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
  submitted: ['مرسلة للمراجعة', 'Submitted', 'amber'],
  under_review: ['قيد المراجعة', 'Under review', 'amber'],
  verified: ['موثّقة ومنشورة', 'Verified', 'green'],
  rejected: ['تحتاج تعديلات', 'Needs changes', 'red'],
  suspended: ['معلّقة', 'Suspended', 'red'],
};

export function companyStatusLabel(status, tr) {
  const [ar, en] = COMPANY_STATUS[status] || [status, status];
  return tr(ar, en);
}

export function CompanyStatus({ status }) {
  const { tr } = useI18n();
  const [ar, en, tone] = COMPANY_STATUS[status] || [status, status, 'slate'];
  return <Badge tone={tone}>{tr(ar, en)}</Badge>;
}

/** مراحل الطلب: جديد ← مقبول ← جاري التنفيذ ← تم الإنجاز ← التقييم */
export function RequestSteps({ status, reviewed }) {
  const { tr } = useI18n();
  const steps = [
    ['new', tr('جديد', 'New')],
    ['accepted', tr('تم القبول', 'Accepted')],
    ['in_progress', tr('جاري التنفيذ', 'In progress')],
    ['completed', tr('تم الإنجاز', 'Completed')],
    ['reviewed', tr('تقييم الخدمة', 'Review')],
  ];
  const order = ['new', 'accepted', 'in_progress', 'completed', 'reviewed'];
  const stopped = status === 'rejected' || status === 'cancelled';
  const current = reviewed ? 4 : order.indexOf(status);

  return (
    <ol className="flex items-start">
      {steps.map(([key, label], i) => {
        const done = !stopped && i <= current;
        const isCurrent = !stopped && i === current;
        return (
          <li key={key} className="relative flex flex-1 flex-col items-center text-center">
            {i > 0 && <span className={cx('absolute top-4 h-0.5', done ? 'bg-brand-600' : 'bg-slate-200')} style={{ insetInlineStart: '-50%', width: '100%' }} aria-hidden="true" />}
            <span
              className={cx(
                'relative z-10 flex size-8 items-center justify-center rounded-full text-sm font-bold ring-4 ring-white',
                done ? 'bg-brand-600 text-white' : 'bg-slate-200 text-slate-500',
                isCurrent && 'ring-brand-100'
              )}
            >
              {done ? <Check className="size-4" /> : i + 1}
            </span>
            <span className={cx('mt-2 text-xs sm:text-sm', isCurrent ? 'font-bold text-brand-800' : 'text-slate-600')}>{label}</span>
          </li>
        );
      })}
      {stopped && (
        <li className="sr-only">
          <X /> {status}
        </li>
      )}
    </ol>
  );
}

/** رسم أعمدة بسيط بدون مكتبات (SVG) */
export function BarChart({ data, valueKey = 'n', label, height = 120 }) {
  const { locale } = useI18n();
  const max = Math.max(1, ...data.map((d) => d[valueKey]));
  const w = 100 / data.length;
  const total = data.reduce((s, d) => s + d[valueKey], 0);
  return (
    <figure>
      <figcaption className="mb-2 flex items-baseline justify-between text-sm">
        <span className="font-semibold text-slate-700">{label}</span>
        <span className="tabular-nums text-slate-500">{formatNumber(total, locale)}</span>
      </figcaption>
      <svg viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" className="h-28 w-full" role="img" aria-label={label} dir="ltr">
        {data.map((d, i) => {
          const h = (d[valueKey] / max) * (height - 4);
          return (
            <rect key={d.day} x={i * w + w * 0.15} y={height - h} width={w * 0.7} height={Math.max(h, 0.8)} rx="0.6" className={d[valueKey] ? 'fill-brand-500' : 'fill-slate-200'}>
              <title>{`${formatDate(d.day, locale)}: ${d[valueKey]}`}</title>
            </rect>
          );
        })}
      </svg>
      <div className="mt-1 flex justify-between text-xs text-slate-400" dir="ltr">
        <span>{formatDate(data[0]?.day, locale, { year: undefined })}</span>
        <span>{formatDate(data[data.length - 1]?.day, locale, { year: undefined })}</span>
      </div>
    </figure>
  );
}

export function notificationText(n, tr) {
  const d = n.data || {};
  const map = {
    request_new: [`وصلك طلب خدمة جديد رقم ${d.ref}`, `New service request ${d.ref}`],
    request_accepted: [`تم قبول طلبك ${d.ref} من ${d.company}`, `${d.company} accepted your request ${d.ref}`],
    request_rejected: [`اعتذرت ${d.company} عن طلبك ${d.ref}`, `${d.company} declined request ${d.ref}`],
    request_in_progress: [`بدأ تنفيذ طلبك ${d.ref}`, `Work started on request ${d.ref}`],
    request_completed: [`تم إنجاز طلبك ${d.ref} — حان وقت تقييم الخدمة`, `Request ${d.ref} completed — time to review`],
    request_cancelled: [`ألغى العميل الطلب ${d.ref}`, `The customer cancelled ${d.ref}`],
    request_cancelled_by_company: [`ألغت ${d.company} الطلب ${d.ref}`, `${d.company} cancelled ${d.ref}`],
    review_new: [`وصلك تقييم جديد (${d.rating} من 5)`, `New review (${d.rating}/5)`],
    review_reply: [`ردّت ${d.company} على تقييمك`, `${d.company} replied to your review`],
    company_verified: ['تم التحقق من شركتك وأصبحت صفحتك ظاهرة للعملاء', 'Your company is verified and now live'],
    company_review_started: ['بدأ فريقنا مراجعة ملف شركتك', 'Our team started reviewing your company'],
    company_rejected: [`ملف شركتك يحتاج تعديلات${d.reason ? `: ${d.reason}` : ''}`, `Your company needs changes${d.reason ? `: ${d.reason}` : ''}`],
    company_suspended: [`تم تعليق صفحة شركتك${d.reason ? `: ${d.reason}` : ''}`, `Your company was suspended${d.reason ? `: ${d.reason}` : ''}`],
    company_submitted: [`شركة جديدة بانتظار المراجعة: ${d.company}`, `New company awaiting review: ${d.company}`],
    cr_verified: ['تم التحقق من السجل التجاري لشركتك', 'Your commercial registration was verified'],
    document_rejected: [`وثيقة السجل التجاري تحتاج إعادة رفع${d.note ? `: ${d.note}` : ''}`, `Please re-upload your CR document${d.note ? `: ${d.note}` : ''}`],
    report_new: [`بلاغ جديد على ${d.company}`, `New report on ${d.company}`],
    contact_new: [`رسالة جديدة في تواصل معنا: ${d.subject}`, `New contact message: ${d.subject}`],
    plan_activated: [`تم تفعيل اشتراك Pro حتى ${d.until}`, `Pro is active until ${d.until}`],
    plan_expiring: [`اشتراك Pro ينتهي في ${d.until} — جدّده حتى لا تتوقف المزايا`, `Pro ends on ${d.until} — renew to keep the benefits`],
    plan_expired: ['انتهى اشتراك Pro وعادت شركتك للباقة المجانية', 'Pro ended; your company is back on the free plan'],
    payment_failed: ['لم تكتمل عملية الدفع', 'The payment did not go through'],
    broadcast: [d.titleAr ? `${d.titleAr}${d.bodyAr ? ` — ${d.bodyAr}` : ''}` : 'إشعار من الإدارة', d.titleEn ? `${d.titleEn}${d.bodyEn ? ` — ${d.bodyEn}` : ''}` : 'Announcement'],
    // صلّح Market
    market_inquiry_new: [`طلب شراء جديد ${d.ref} على إعلانك: ${d.title}`, `New order request ${d.ref} on: ${d.title}`],
    market_order_confirmed: [`أكّد البائع طلبك ${d.ref} (${d.total} ريال) — أكمل الدفع`, `Seller confirmed ${d.ref} (SAR ${d.total}) — complete payment`],
    market_order_declined: [`اعتذر البائع عن الطلب ${d.ref}`, `The seller declined ${d.ref}`],
    market_order_cancelled: [`تم إلغاء الطلب ${d.ref}`, `Order ${d.ref} was cancelled`],
    market_order_status: [`تحديث على الطلب ${d.ref}`, `Update on order ${d.ref}`],
    market_order_delivered: [`سلّم البائع الطلب ${d.ref} — أكّد الاستلام خلال ${d.days} أيام`, `Seller delivered ${d.ref} — confirm within ${d.days} days`],
    market_order_completed: [`اكتمل الطلب ${d.ref} — مستحقك ${d.amount} ريال`, `Order ${d.ref} completed — your payout: SAR ${d.amount}`],
    market_order_completed_buyer: [`اكتمل الطلب ${d.ref}`, `Order ${d.ref} completed`],
    market_payment_confirmed: [`تم تأكيد دفعتك للطلب ${d.ref}`, `Your payment for ${d.ref} is confirmed`],
    market_order_paid: [`دفع المشتري قيمة الطلب ${d.ref} — ابدأ التجهيز`, `Buyer paid for ${d.ref} — start preparing`],
    market_payment_failed: [`لم تكتمل عملية الدفع للطلب ${d.ref}`, `Payment for ${d.ref} did not go through`],
    market_refund: [`تم استرداد ${d.amount} ريال للطلب ${d.ref}`, `SAR ${d.amount} refunded for ${d.ref}`],
    market_payout_sent: [`تم تحويل مستحقك ${d.amount} ريال عن الطلب ${d.ref}`, `Payout of SAR ${d.amount} sent for ${d.ref}`],
    market_order_expired: [`انتهت مهلة الطلب ${d.ref}`, `Order ${d.ref} expired`],
    market_message: [`رسالة جديدة بخصوص: ${d.title}`, `New message about: ${d.title}`],
    market_dispute_opened: [`فُتح نزاع على الطلب ${d.ref}`, `A dispute was opened on ${d.ref}`],
    market_dispute_admin: [`نزاع جديد: ${d.ref}`, `New dispute: ${d.ref}`],
    market_dispute_update: [`تحديث على نزاع الطلب ${d.ref}`, `Update on the dispute for ${d.ref}`],
    market_dispute_resolved: [`صدر قرار الإدارة في نزاع الطلب ${d.ref}`, `The admin decided the dispute on ${d.ref}`],
    market_listing_approved: [`تم نشر إعلانك: ${d.title}`, `Your listing is live: ${d.title}`],
    market_listing_rejected: [`إعلانك يحتاج تعديلات: ${d.title}${d.reason ? ` — ${d.reason}` : ''}`, `Your listing needs changes: ${d.title}${d.reason ? ` — ${d.reason}` : ''}`],
    market_listing_removed: [`أُزيل إعلانك: ${d.title}${d.reason ? ` — ${d.reason}` : ''}`, `Your listing was removed: ${d.title}${d.reason ? ` — ${d.reason}` : ''}`],
    market_listing_review: [`إعلان بانتظار المراجعة: ${d.title}`, `Listing awaiting review: ${d.title}`],
    market_report_new: ['بلاغ جديد في صلّح Market', 'New Sallah Market report'],
    market_payout_account_submitted: [`حساب استلام جديد للمراجعة: ${d.company}`, `New payout account to review: ${d.company}`],
    market_payout_account_reviewed: [
      d.status === 'verified' ? 'تم اعتماد حساب استلام المستحقات' : `حساب الاستلام يحتاج تعديلًا${d.note ? `: ${d.note}` : ''}`,
      d.status === 'verified' ? 'Your payout account was verified' : `Your payout account needs changes${d.note ? `: ${d.note}` : ''}`,
    ],
    market_suspended: [`تم إيقاف مشاركتك في صلّح Market${d.reason ? `: ${d.reason}` : ''}`, `You were suspended from Sallah Market${d.reason ? `: ${d.reason}` : ''}`],
    market_reinstated: ['تمت إعادة تفعيل مشاركتك في صلّح Market', 'Your Sallah Market access was restored'],
  };
  const pair = map[n.type] || [n.type, n.type];
  return tr(pair[0], pair[1]);
}
