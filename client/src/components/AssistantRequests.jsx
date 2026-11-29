import { Suspense, lazy, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CalendarClock, CalendarX2, CheckCircle2, CreditCard, LifeBuoy, PenLine, Repeat2, Star } from 'lucide-react';
import { Alert, Button, ErrorAlert, Modal, cx } from './ui.jsx';
import { CancelReasons, RescheduleModal } from './RequestExtras.jsx';
import { appointmentText } from './RequestChat.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { formatPrice } from '../lib/format.js';
import { errorMessage } from '../lib/messages.js';
import { useToast } from '../lib/toast.jsx';
import { post } from '../lib/api.js';

// نفس نموذج التقييم اللي في صفحة الطلب (4 نجوم + تعليق + صور) — ينحمّل بس لما يضغط "قيّم"
const ReviewForm = lazy(() => import('./RequestDetail.jsx').then((m) => ({ default: m.ReviewForm })));

const TONE = {
  new: 'bg-amber-50 text-amber-800 ring-amber-200',
  accepted: 'bg-brand-50 text-brand-800 ring-brand-200',
  in_progress: 'bg-sky-50 text-sky-800 ring-sky-200',
  completed: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
};

/** إلغاء من المحادثة: نفس تأكيد صفحة الطلب (السبب + تنبيه الإلغاء المتأخر) */
function CancelModal({ card, onClose, onDone }) {
  const { tr } = useI18n();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      onDone((await post(`/requests/${card.ref}/status`, { status: 'cancelled', reason })).request);
      onClose();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      open
      onClose={onClose}
      title={tr('إلغاء الطلب', 'Cancel request')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{tr('رجوع', 'Back')}</Button>
          <Button variant="danger" loading={busy} disabled={!reason} onClick={confirm}>{tr('أيوه، ألغِ الطلب', 'Yes, cancel it')}</Button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-[0.9375rem] text-slate-700">{tr(`${card.service} عند ${card.company.name} (${card.ref})`, `${card.service} with ${card.company.name} (${card.ref})`)}</p>
        {card.lateCancel && (
          <Alert tone="warning">{tr('باقي على موعدك أقل من 24 ساعة — الإلغاء الحين يعتبر "إلغاء متأخر"، و3 إلغاءات متأخرة توقف الحجز الفوري عن حسابك 30 يوم.', 'Your visit is less than 24 hours away — cancelling now counts as a late cancellation; 3 of them pause instant booking for 30 days.')}</Alert>
        )}
        <CancelReasons value={reason} onChange={setReason} />
        <ErrorAlert error={error} />
      </div>
    </Modal>
  );
}

function RequestCard({ initial, onNavigate }) {
  const { tr, locale } = useI18n();
  const toast = useToast();
  const navigate = useNavigate();
  const [card, setCard] = useState(initial);
  const [open, setOpen] = useState(null);
  const [approving, setApproving] = useState(false);
  const when = card.appointment || (card.preferredDate ? { date: card.preferredDate, time: card.preferredTime } : null);
  // الرد من مسارات الطلب نفسها ← نحدّث البطاقة بدون ما نعيد السؤال
  const update = (r) =>
    setCard((c) => ({
      ...c,
      status: r.status,
      statusText: r.status === 'cancelled' ? tr('ملغي', 'cancelled') : c.statusText,
      appointment: r.appointment,
      preferredDate: r.preferredDate,
      preferredTime: r.preferredTime,
      reschedulePending: !!r.reschedule,
      can: r.status === 'cancelled' ? { rebook: true } : { ...c.can, reschedule: c.can.reschedule && !r.reschedule },
    }));
  const go = (to, state) => {
    onNavigate?.();
    navigate(to, state ? { state } : undefined);
  };
  const rebook = () => go(`/companies/${card.company.slug}`, { reorder: card.reorder });
  // «أوافق على العرض»: نفس زر صفحة الطلب (العرض الأقل من 1000 ريال)
  async function approveQuote() {
    setApproving(true);
    try {
      await post(`/requests/${card.ref}/quote/approve`);
      setCard((c) => ({ ...c, quote: { ...c.quote, approved: true }, can: { ...c.can, approveQuote: false } }));
      toast.success(tr('وافقت على العرض ✓ — بلّغنا الشركة', 'Quote approved ✓ — we told the company'));
    } catch (err) {
      toast.error(errorMessage(err, locale));
    } finally {
      setApproving(false);
    }
  }
  const btn = (key) => cx('inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold ring-1 transition', card.focus === key ? (key === 'cancel' ? 'bg-rose-600 text-white ring-rose-600 hover:bg-rose-700' : 'bg-brand-600 text-white ring-brand-600 hover:bg-brand-700') : key === 'cancel' ? 'bg-[var(--surface)] text-rose-700 ring-rose-200 hover:bg-rose-50' : 'bg-[var(--surface)] text-brand-700 ring-brand-200 hover:bg-brand-50');
  return (
    <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-3">
      <div className="flex items-start justify-between gap-2">
        <Link to={`/account/requests/${card.ref}`} onClick={onNavigate} className="min-w-0 font-bold text-slate-900 hover:text-brand-700">
          <span className="block truncate">{card.service}</span>
          <span className="block truncate text-sm font-semibold text-slate-500">{card.company.name}</span>
        </Link>
        <span className={cx('shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold ring-1', TONE[card.status] || 'bg-slate-50 text-slate-600 ring-slate-200')}>{card.statusText}</span>
      </div>
      <p className="mt-1 text-xs text-slate-500">
        <span dir="ltr" className="tabular-nums">{card.ref}</span>
        {when && ` · ${appointmentText(when, tr, locale)}`}
      </p>
      {card.quote && (
        <p className="mt-1.5 text-sm text-slate-700">
          {tr('عرض السعر:', 'Quote:')} <b className="tabular-nums text-brand-800">{formatPrice(card.quote.amount, locale)}</b>
          {card.quote.approved && <span className="ms-1.5 font-semibold text-emerald-700">{tr('✅ وافقت عليه', '✅ approved')}</span>}
        </p>
      )}
      {card.reschedulePending && <p className="mt-1.5 text-xs font-semibold text-amber-700">{tr('طلب تغيير الموعد ينتظر رد الشركة', 'Your time change is waiting for the company')}</p>}
      {Object.values(card.can).some(Boolean) && (
        <div className="mt-2.5 flex flex-wrap gap-2">
          {card.can.approveQuote && (
            <button type="button" className={btn('approveQuote')} onClick={approveQuote} disabled={approving} aria-busy={approving}>
              <CheckCircle2 className="size-4" /> {tr('أوافق على العرض', 'Approve the quote')}
            </button>
          )}
          {card.can.signQuote && (
            <button type="button" className={btn('signQuote')} onClick={() => go(`/account/requests/${card.ref}`)}>
              <PenLine className="size-4" /> {tr('اعتمد العرض بتوقيعك', 'Sign the quote')}
            </button>
          )}
          {card.can.pay && (
            <button type="button" className={btn('pay')} onClick={() => go(`/account/requests/${card.ref}`)}>
              <CreditCard className="size-4" /> {tr('ادفع', 'Pay')}
            </button>
          )}
          {card.can.review && (
            <button type="button" className={btn('review')} onClick={() => setOpen('review')}>
              <Star className="size-4" /> {tr('قيّم', 'Rate')}
            </button>
          )}
          {card.can.report && (
            <button type="button" className={btn('report')} onClick={() => go('/account/support', { ticket: { category: 'request', requestRef: card.ref, subject: tr(`مشكلة في طلب ${card.ref}`, `Problem with ${card.ref}`) } })}>
              <LifeBuoy className="size-4" /> {tr('بلّغ عن مشكلة', 'Report a problem')}
            </button>
          )}
          {card.can.reschedule && (
            <button type="button" className={btn('reschedule')} onClick={() => setOpen('reschedule')}>
              <CalendarClock className="size-4" /> {tr('غيّر الموعد', 'Change time')}
            </button>
          )}
          {card.can.cancel && (
            <button type="button" className={btn('cancel')} onClick={() => setOpen('cancel')}>
              <CalendarX2 className="size-4" /> {tr('ألغِ الطلب', 'Cancel request')}
            </button>
          )}
          {card.can.rebook && (
            <button type="button" className={btn('rebook')} onClick={rebook}>
              <Repeat2 className="size-4" /> {tr('اطلب مرة ثانية', 'Book again')}
            </button>
          )}
        </div>
      )}
      {open === 'cancel' && (
        <CancelModal
          card={card}
          onClose={() => setOpen(null)}
          onDone={(r) => {
            update(r);
            toast.success(tr('انلغى الطلب وبلّغنا الشركة', 'Cancelled — the company was notified'));
          }}
        />
      )}
      {open === 'review' && (
        <Modal open onClose={() => setOpen(null)} title={tr(`قيّم ${card.company.name}`, `Rate ${card.company.name}`)}>
          <Suspense fallback={<p className="py-6 text-center text-sm text-slate-500">{tr('لحظة…', 'One moment…')}</p>}>
            <ReviewForm
              refCode={card.ref}
              onCancel={() => setOpen(null)}
              onDone={() => {
                setOpen(null);
                setCard((c) => ({ ...c, can: { ...c.can, review: false } }));
                toast.success(tr('شكرًا! نشرنا تقييمك 💚 وبتنضاف لك 10 نقاط خلال دقايق.', 'Thanks! Your review is live 💚 10 points will be added shortly.'));
              }}
            />
          </Suspense>
        </Modal>
      )}
      {open === 'reschedule' && (
        <RescheduleModal
          r={card}
          onClose={() => setOpen(null)}
          onSaved={({ request }, direct) => {
            update(request);
            toast.success(direct ? tr('تغيّر الموعد وبلّغنا الشركة', 'Time changed — the company was notified') : tr('أرسلنا الموعد الجديد للشركة توافق عليه', 'Sent to the company for approval'));
          }}
        />
      )}
    </div>
  );
}

/** طلبات العميل داخل رد المساعد: متابعة + إلغاء + تغيير موعد + اطلب تاني، بدون ما يطلع من المحادثة */
export default function AssistantRequests({ requests, onNavigate }) {
  return (
    <div className="space-y-2">
      {requests.map((r) => <RequestCard key={r.ref} initial={r} onNavigate={onNavigate} />)}
    </div>
  );
}
