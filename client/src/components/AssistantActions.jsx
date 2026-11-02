import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Check, Heart, Star, X } from 'lucide-react';
import { cx } from './ui.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useTheme } from '../lib/theme.js';
import { setTextSize } from '../lib/textSize.js';
import { useToast } from '../lib/toast.jsx';
import { errorMessage } from '../lib/messages.js';
import { formatDate, formatNumber, formatPrice } from '../lib/format.js';
import { del, patch, post, put } from '../lib/api.js';

const SLOT = { morning: ['الصبح', 'Morning'], afternoon: ['العصر', 'Afternoon'], evening: ['المسا', 'Evening'] };

/** طلب جديد للشركة داخل المحادثة: "اقبل" (بموعد العميل المفضّل لو موجود) أو "اعتذر" بتأكيد — نفس مسار صفحة الطلب */
export function IncomingCard({ card, onNavigate }) {
  const { tr, locale } = useI18n();
  const toast = useToast();
  const qc = useQueryClient();
  const [state, setState] = useState(null);
  const slot = card.when && SLOT[card.when.time];
  async function answer(status) {
    setState('busy');
    try {
      await post(`/requests/${card.ref}/status`, status === 'accepted' && card.when ? { status, appointmentDate: card.when.date, appointmentTime: card.when.time } : { status });
      qc.invalidateQueries();
      setState(status);
    } catch (err) {
      setState(null);
      toast.error(errorMessage(err, locale));
    }
  }
  return (
    <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-3">
      <div className="flex items-start justify-between gap-2">
        <Link to={`/company/requests/${card.ref}`} onClick={onNavigate} className="min-w-0 font-bold text-slate-900 hover:text-brand-700">
          {card.service} <span className="text-sm font-semibold text-slate-500">— {card.where}</span>
        </Link>
        <span dir="ltr" className="shrink-0 text-xs tabular-nums text-slate-500">{card.ref}</span>
      </div>
      {card.details && <p className="mt-1 line-clamp-2 text-sm text-slate-600">{card.details}</p>}
      {card.when && (
        <p className="mt-1 text-xs font-semibold text-slate-500">
          {tr('يفضّل:', 'Prefers:')} {formatDate(card.when.date, locale, { year: undefined })}
          {slot && ` — ${tr(slot[0], slot[1])}`}
        </p>
      )}
      {state === 'accepted' ? (
        <p className="mt-2 text-sm font-bold text-brand-700">✅ {card.when ? tr('قبلته وثبّتنا موعده المفضّل — بلّغنا العميل', 'Accepted at the preferred time — the customer was notified') : tr('قبلته وبلّغنا العميل — حدد الموعد من صفحة الطلب', 'Accepted — set the visit time from the request page')}</p>
      ) : state === 'rejected' ? (
        <p className="mt-2 text-sm font-semibold text-slate-500">{tr('اعتذرت عن الطلب وبلّغنا العميل', 'Declined — the customer was notified')}</p>
      ) : (
        <div className="mt-2.5 flex flex-wrap gap-2">
          <button type="button" disabled={state === 'busy'} onClick={() => answer('accepted')} className="inline-flex items-center gap-1.5 rounded-full bg-brand-600 px-3.5 py-1.5 text-sm font-bold text-white transition hover:bg-brand-700 disabled:opacity-60">
            <Check className="size-4" /> {tr('اقبل', 'Accept')}
          </button>
          <button type="button" disabled={state === 'busy'} onClick={() => (state === 'sure' ? answer('rejected') : setState('sure'))} className={cx('inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-semibold ring-1 transition disabled:opacity-60', state === 'sure' ? 'bg-rose-600 text-white ring-rose-600' : 'bg-[var(--surface)] text-rose-700 ring-rose-200 hover:bg-rose-50')}>
            <X className="size-4" /> {state === 'sure' ? tr('متأكد؟ اعتذر', 'Sure? Decline') : tr('اعتذر', 'Decline')}
          </button>
          <Link to={`/company/requests/${card.ref}`} onClick={onNavigate} className="inline-flex items-center rounded-full px-3 py-1.5 text-sm font-semibold text-brand-700 ring-1 ring-brand-200 hover:bg-brand-50">
            {tr('التفاصيل والسعر', 'Details & price')}
          </Link>
        </div>
      )}
    </div>
  );
}

/** طلب ينتظر سعر الشركة: تكتب المبلغ (وملاحظة لو تبي) وترسله من المحادثة — نفس مسار صفحة الطلب */
export function QuoteCard({ card, onNavigate }) {
  const { tr, locale } = useI18n();
  const toast = useToast();
  const qc = useQueryClient();
  const [amount, setAmount] = useState(card.amount ? String(card.amount) : '');
  const [note, setNote] = useState('');
  const [state, setState] = useState(null);
  const value = Number(amount);
  async function send() {
    setState('busy');
    try {
      await post(`/requests/${card.ref}/quote`, { amount: value, ...(note.trim() ? { note: note.trim() } : {}) });
      qc.invalidateQueries();
      setState('done');
    } catch (err) {
      setState(null);
      toast.error(errorMessage(err, locale));
    }
  }
  const field = 'w-full rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-sm text-slate-800 focus:border-brand-400 focus:outline-none';
  return (
    <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-3">
      <div className="flex items-start justify-between gap-2">
        <Link to={`/company/requests/${card.ref}`} onClick={onNavigate} className="min-w-0 font-bold text-slate-900 hover:text-brand-700">
          {card.service} <span className="text-sm font-semibold text-slate-500">— {card.where}</span>
        </Link>
        <span dir="ltr" className="shrink-0 text-xs tabular-nums text-slate-500">{card.ref}</span>
      </div>
      {card.details && <p className="mt-1 line-clamp-2 text-sm text-slate-600">{card.details}</p>}
      {(card.wantsQuote || card.budget) && (
        <p className="mt-1 text-xs font-semibold text-slate-500">
          {card.wantsQuote && tr('يقارن أسعار أكثر من شركة', 'Comparing prices from several companies')}
          {card.wantsQuote && card.budget && ' · '}
          {card.budget && `${tr('ميزانيته:', 'Budget:')} ${card.budget}`}
        </p>
      )}
      {state === 'done' ? (
        <p className="mt-2 text-sm font-bold text-brand-700">✅ {tr(`أرسلنا عرضك (${formatPrice(value, locale)}) — بلّغنا العميل`, `Quote sent (${formatPrice(value, locale)}) — the customer was notified`)}</p>
      ) : (
        <div className="mt-2.5 space-y-2">
          <div className="flex gap-2">
            <label className="w-32 shrink-0">
              <span className="sr-only">{tr('المبلغ بالريال', 'Amount in SAR')}</span>
              <input type="number" inputMode="numeric" min="1" value={amount} onChange={(e) => setAmount(e.target.value.slice(0, 7))} placeholder={tr('المبلغ (ريال)', 'Amount (SAR)')} className={cx(field, 'tabular-nums')} />
            </label>
            <label className="min-w-0 flex-1">
              <span className="sr-only">{tr('ملاحظة للعميل', 'Note for the customer')}</span>
              <input value={note} onChange={(e) => setNote(e.target.value.slice(0, 300))} placeholder={tr('ملاحظة (اختياري)', 'Note (optional)')} className={field} />
            </label>
          </div>
          <button type="button" disabled={state === 'busy' || !(value >= 1)} onClick={send} className="inline-flex items-center gap-1.5 rounded-full bg-brand-600 px-3.5 py-1.5 text-sm font-bold text-white transition hover:bg-brand-700 disabled:opacity-60">
            <Check className="size-4" /> {tr('أرسل العرض', 'Send quote')}
          </button>
        </div>
      )}
    </div>
  );
}

const ETAS = [15, 30, 45, 60];

/** الفني في موعد اليوم: «في الطريق» (مع وقت الوصول) أو «وصلت» (برمز العميل) — نفس أزرار صفحة الطلب */
export function JobCard({ card, onNavigate }) {
  const { tr, locale } = useI18n();
  const toast = useToast();
  const qc = useQueryClient();
  const [eta, setEta] = useState(30);
  const [code, setCode] = useState('');
  const [state, setState] = useState(null);
  async function send() {
    setState('busy');
    try {
      await post(card.action === 'arrive' ? `/requests/${card.ref}/arrive` : `/requests/${card.ref}/on-the-way`, card.action === 'arrive' ? { code } : { eta });
      qc.invalidateQueries();
      setState('done');
    } catch (err) {
      setState(null);
      toast.error(errorMessage(err, locale));
    }
  }
  const chip = (on) => cx('rounded-full px-3 py-1 text-sm font-semibold ring-1 transition', on ? 'bg-brand-600 text-white ring-brand-600' : 'bg-[var(--surface)] text-brand-700 ring-brand-200 hover:bg-brand-50');
  return (
    <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-3">
      <div className="flex items-start justify-between gap-2">
        <Link to={card.to} onClick={onNavigate} className="min-w-0 font-bold text-slate-900 hover:text-brand-700">
          {card.service} <span className="text-sm font-semibold text-slate-500">— {card.where}</span>
        </Link>
        <span dir="ltr" className="shrink-0 text-xs tabular-nums text-slate-500">{card.ref}</span>
      </div>
      {card.time && <p className="mt-1 text-xs font-semibold text-slate-500">{card.time}</p>}
      {state === 'done' ? (
        <p className="mt-2 text-sm font-bold text-brand-700">✅ {card.action === 'arrive' ? tr('بدأ الشغل — بلّغنا العميل', 'Job started — the customer was notified') : tr('بلّغنا العميل إنك في الطريق', 'The customer knows you’re on the way')}</p>
      ) : card.action === 'arrive' ? (
        <div className="mt-2.5 flex gap-2">
          <label className="w-28 shrink-0">
            <span className="sr-only">{tr('رمز الوصول من العميل', 'Arrival code from the customer')}</span>
            <input dir="ltr" inputMode="numeric" autoComplete="one-time-code" maxLength={4} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 4))} placeholder="0000" className="w-full rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-center text-sm tracking-[0.3em] tabular-nums text-slate-800 focus:border-brand-400 focus:outline-none" />
          </label>
          <button type="button" disabled={state === 'busy' || code.length !== 4} onClick={send} className="inline-flex items-center gap-1.5 rounded-full bg-brand-600 px-3.5 py-1.5 text-sm font-bold text-white transition hover:bg-brand-700 disabled:opacity-60">
            <Check className="size-4" /> {tr('ابدأ الشغل', 'Start the job')}
          </button>
        </div>
      ) : (
        <div className="mt-2.5 space-y-2">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label={tr('أوصل بعد', 'Arriving in')}>
            {ETAS.map((m) => (
              <button key={m} type="button" aria-pressed={eta === m} onClick={() => setEta(m)} className={chip(eta === m)}>
                {tr(`${formatNumber(m, locale)} دقيقة`, `${m} min`)}
              </button>
            ))}
          </div>
          <button type="button" disabled={state === 'busy'} onClick={send} className="inline-flex items-center gap-1.5 rounded-full bg-brand-600 px-3.5 py-1.5 text-sm font-bold text-white transition hover:bg-brand-700 disabled:opacity-60">
            <Check className="size-4" /> {tr('بلّغ العميل إني في الطريق', 'Tell the customer I’m on the way')}
          </button>
        </div>
      )}
    </div>
  );
}

/** تقييم ما رد عليه صاحب الشركة: رد مقترح يعدّله وينشره بضغطة (نفس مسار صفحة التقييمات) */
export function ReviewReplyCard({ review }) {
  const { tr, locale } = useI18n();
  const toast = useToast();
  const [text, setText] = useState(review.draft);
  const [state, setState] = useState(null);
  async function publish() {
    setState('busy');
    try {
      await post(`/company/reviews/${review.id}/reply`, { reply: text.trim() });
      setState('done');
    } catch (err) {
      setState(null);
      toast.error(errorMessage(err, locale));
    }
  }
  return (
    <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-3">
      <p className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
        <Star className="size-4 fill-accent-400 text-accent-400" aria-hidden="true" /> {review.rating}
        <span className="font-semibold text-slate-500">— {review.customer}</span>
      </p>
      {review.comment && <p className="mt-1 line-clamp-3 text-sm text-slate-700">«{review.comment}»</p>}
      {state === 'done' ? (
        <p className="mt-2 text-sm font-bold text-brand-700">✅ {tr('نشرنا ردك تحت التقييم وبلّغنا العميل', 'Reply published under the review — the customer was notified')}</p>
      ) : (
        <>
          <label className="mt-2 block">
            <span className="sr-only">{tr('ردك', 'Your reply')}</span>
            <textarea value={text} onChange={(e) => setText(e.target.value.slice(0, 1000))} rows={3} className="w-full rounded-xl border border-[var(--line)] bg-[var(--surface)] p-2.5 text-sm leading-6 text-slate-800 focus:border-brand-400 focus:outline-none" />
          </label>
          <button type="button" disabled={state === 'busy' || text.trim().length < 2} onClick={publish} className="mt-1.5 inline-flex items-center gap-1.5 rounded-full bg-brand-600 px-3.5 py-1.5 text-sm font-bold text-white transition hover:bg-brand-700 disabled:opacity-60">
            <Check className="size-4" /> {tr('انشر الرد', 'Publish reply')}
          </button>
        </>
      )}
    </div>
  );
}

/** ♥ احفظ الشركة من المحادثة (للعميل) — تطلع في "المحفوظة" */
export function SaveCompany({ company }) {
  const { tr, locale } = useI18n();
  const toast = useToast();
  const [saved, setSaved] = useState(!!company.isFavorite);
  async function toggle() {
    const next = !saved;
    setSaved(next);
    try {
      await (next ? put(`/me/favorites/${company.id}`) : del(`/me/favorites/${company.id}`));
    } catch (err) {
      setSaved(!next);
      toast.error(errorMessage(err, locale));
    }
  }
  return (
    <button type="button" onClick={toggle} aria-pressed={saved} aria-label={saved ? tr(`شيل ${company.name} من المحفوظة`, `Unsave ${company.name}`) : tr(`احفظ ${company.name}`, `Save ${company.name}`)} title={saved ? tr('محفوظة', 'Saved') : tr('احفظ', 'Save')} className={cx('shrink-0 rounded-full p-2 transition', saved ? 'text-rose-600' : 'text-slate-400 hover:bg-rose-50 hover:text-rose-600')}>
      <Heart className={cx('size-5', saved && 'fill-current')} />
    </button>
  );
}

/** أفعال العرض اللي يسويها المساعد على طول: الخط، الوضع الليلي، اللغة */
export function useApplyAct() {
  const { setLocale } = useI18n();
  const { isDark, toggle } = useTheme();
  return useCallback(
    (act) => {
      if (!act) return;
      if (act.textSize) setTextSize(act.textSize);
      if (act.theme && (act.theme === 'dark') !== isDark) toggle();
      if (act.locale) setLocale(act.locale);
    },
    [setLocale, isDark, toggle]
  );
}

// كل فعل يحتاج تأكيد ← نفس مسار الموقع اللي يستخدمه العميل/الشركة من صفحاتهم
const RUN = {
  vacation: (c) => patch('/company', { vacationUntil: c.until }),
  pause: () => patch('/company', { acceptsRequests: false }),
  resume: () => patch('/company', { acceptsRequests: true, vacationUntil: null }),
  alert: (c) => post('/me/service-alerts', { serviceId: c.serviceId, cityId: c.cityId }),
};

/** زر "أيوه سوّها" تحت رد المساعد: ينفذ الفعل ويقول تم */
export function ConfirmAction({ confirm }) {
  const { locale } = useI18n();
  const toast = useToast();
  const qc = useQueryClient();
  const [state, setState] = useState(null);
  if (!RUN[confirm.kind]) return null;
  async function run() {
    setState('busy');
    try {
      await RUN[confirm.kind](confirm);
      qc.invalidateQueries();
      setState('done');
    } catch (err) {
      setState(null);
      toast.error(errorMessage(err, locale));
    }
  }
  if (state === 'done') return <p className="w-fit rounded-2xl bg-brand-50 px-3.5 py-2 text-sm font-bold text-brand-800 ring-1 ring-brand-100">✅ {confirm.doneText}</p>;
  return (
    <button type="button" onClick={run} disabled={state === 'busy'} className="inline-flex items-center gap-1.5 rounded-full bg-brand-600 px-4 py-2 text-sm font-bold text-white transition hover:bg-brand-700 disabled:opacity-60">
      {confirm.label}
    </button>
  );
}
