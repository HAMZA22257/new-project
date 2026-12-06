import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CalendarClock, CalendarX2, Check, ClipboardList, Copy, MoonStar, Navigation, Plus, Share2, ShoppingBag, Truck, UserCog, Users, X } from 'lucide-react';
import { Button, ErrorAlert, Modal, Segmented, TextArea, TextField, cx } from './ui.jsx';
import { Picker } from './Picker.jsx';
import { useToast } from '../lib/toast.jsx';
import { errorMessage } from '../lib/messages.js';
import { AppointmentFields, appointmentText } from './RequestChat.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { del, get, post } from '../lib/api.js';
import { formatNumber, formatOpensAt, formatPrice, formatTime, intl, timeAgo, whatsappHref } from '../lib/format.js';
import { QuoteTemplates } from './CompanyExtras.jsx';

const LocationMap = lazy(() => import('./LocationMap.jsx'));

/** إجابات أسئلة الخدمة الجاهزة (نوع المكيف، عدد الوحدات...) */
export function AnswersList({ answers }) {
  const { tr, isAr } = useI18n();
  if (!answers?.length) return null;
  return (
    <dl className="mt-4 grid gap-2 sm:grid-cols-2" aria-label={tr('إجابات العميل', 'Customer answers')}>
      {answers.map((a) => (
        <div key={a.id} className="flex items-start gap-2.5 rounded-2xl bg-brand-50/70 p-3 ring-1 ring-brand-100">
          <ClipboardList className="mt-0.5 size-4.5 shrink-0 text-brand-600" />
          <div>
            <dt className="text-xs font-semibold text-slate-500">{isAr ? a.q : a.qEn || a.q}</dt>
            <dd className="font-bold text-slate-800">{isAr ? a.a : a.aEn || a.a}</dd>
          </div>
        </div>
      ))}
    </dl>
  );
}

/** العميل يطلب موعد ثاني (قبل القبول يتغير على طول، وبعده توافق الشركة) */
export function RescheduleModal({ r, onClose, onSaved }) {
  const { tr } = useI18n();
  const current = r.appointment || (r.preferredDate ? { date: r.preferredDate, time: r.preferredTime } : null);
  const [v, setV] = useState({ date: '', time: current?.time || 'any' });
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const direct = r.status === 'new';
  async function save() {
    setBusy(true);
    setError(null);
    try {
      onSaved(await post(`/requests/${r.ref}/reschedule`, { date: v.date, time: v.time, note: note.trim() || null }), direct);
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
      title={tr('تغيير الموعد', 'Change the time')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{tr('رجوع', 'Back')}</Button>
          <Button onClick={save} loading={busy} disabled={!v.date}>{direct ? tr('غيّر الموعد', 'Change time') : tr('أرسل للشركة', 'Ask the company')}</Button>
        </>
      }
    >
      <div className="space-y-4">
        <ErrorAlert error={error} />
        <p className="text-[0.9375rem] text-slate-700">
          {direct
            ? tr('الشركة ما ردت على طلبك للحين، فالموعد يتغير على طول ونبلّغها.', 'The company hasn’t replied yet, so the time changes right away and we’ll tell them.')
            : tr('نرسل الموعد الجديد للشركة، وتوافق عليه بضغطة. الموعد الحالي يبقى لين توافق.', 'We’ll send the new time to the company to approve. The current visit stays until they do.')}
        </p>
        <AppointmentFields value={v} onChange={setV} />
        {!direct && <TextArea label={tr('ملاحظة للشركة (اختياري)', 'Note for the company (optional)')} rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />}
      </div>
    </Modal>
  );
}

/** طلب تغيير موعد معلّق: العميل يشوف إنه ينتظر، والشركة توافق أو تعتذر بضغطة */
export function RescheduleBanner({ r, side, onUpdated }) {
  const { tr, locale } = useI18n();
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  if (!r.reschedule) return null;
  const when = appointmentText(r.reschedule, tr, locale);
  async function answer(approve) {
    setBusy(approve ? 'yes' : 'no');
    setError(null);
    try {
      onUpdated(await post(`/requests/${r.ref}/reschedule/answer`, { approve }), approve);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(null);
    }
  }
  return (
    <section className="flex flex-wrap items-center gap-3 rounded-[24px] bg-amber-50 p-4 ring-1 ring-amber-200 sm:px-5" aria-live="polite">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[var(--surface)] text-amber-700"><CalendarClock className="size-5" /></span>
      <div className="min-w-0 flex-1">
        <p className="font-bold text-slate-900">
          {side === 'company' ? tr(`العميل يطلب موعد ثاني: ${when}`, `The customer asks for a new time: ${when}`) : tr(`طلبت موعد ثاني: ${when}`, `You asked for a new time: ${when}`)}
        </p>
        <p className="text-sm text-slate-600">
          {r.reschedule.note || (side === 'company' ? tr('وافق ويتحدث موعد الزيارة على طول، أو اعتذر وكلّم العميل.', 'Approve to update the visit, or decline and talk to the customer.') : tr('ننتظر رد الشركة، وبيوصلك إشعار.', 'Waiting for the company — you’ll be notified.'))}
        </p>
        <ErrorAlert error={error} className="mt-2" />
      </div>
      {side === 'company' && (
        <div className="flex gap-2">
          <Button size="sm" loading={busy === 'yes'} onClick={() => answer(true)}><Check className="size-4" /> {tr('وافق', 'Approve')}</Button>
          <Button size="sm" variant="secondary" loading={busy === 'no'} onClick={() => answer(false)}><X className="size-4" /> {tr('اعتذر', 'Decline')}</Button>
        </div>
      )}
    </section>
  );
}

/** للعميل: "الفني في الطريق" مع الوقت المتوقع للوصول */
export function OnTheWayBanner({ r }) {
  const { tr, locale } = useI18n();
  if (!r.onTheWay) return null;
  const at = new Date(r.onTheWay.at);
  const hhmm = intl('DateTimeFormat', 'en-GB', { timeZone: 'Asia/Riyadh', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(at);
  const arrive = r.onTheWay.eta ? intl('DateTimeFormat', 'en-GB', { timeZone: 'Asia/Riyadh', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(at.getTime() + r.onTheWay.eta * 60_000)) : null;
  return (
    <section className="on-the-way relative overflow-hidden rounded-[24px] bg-brand-50 p-4 ring-1 ring-brand-200 sm:px-5" aria-live="polite">
      <div className="flex items-center gap-3">
        <span className="relative flex size-11 shrink-0 items-center justify-center rounded-full bg-brand-600 text-white">
          <Truck className="size-5" />
          <span className="absolute inset-0 animate-ping rounded-full bg-brand-500/40" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-lg font-extrabold text-brand-900">{tr('الفني في الطريق لك', 'Your technician is on the way')}</p>
          <p className="text-sm text-slate-600">
            {tr(`طلع الساعة ${formatTime(hhmm, locale)}`, `Left at ${formatTime(hhmm, locale)}`)}
            {arrive && tr(` — يوصل تقريبًا ${formatTime(arrive, locale)} (خلال ${formatNumber(r.onTheWay.eta, locale)} دقيقة)`, ` — arriving around ${formatTime(arrive, locale)} (${r.onTheWay.eta} min)`)}
          </p>
        </div>
      </div>
      {r.liveLocation ? (
        <div className="mt-3">
          <Suspense fallback={<div className="h-52 rounded-2xl bg-[var(--surface)]" />}>
            <LocationMap lat={r.liveLocation.lat} lng={r.liveLocation.lng} label={tr('الفني', 'Technician')} ariaLabel={tr('مكان الفني الحين على الخريطة', 'Technician location on the map')} className="h-52 overflow-hidden rounded-2xl ring-1 ring-brand-200" />
          </Suspense>
          <p className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm text-slate-600">
            <span>{tr(`مكان الفني مباشر — آخر تحديث ${timeAgo(r.liveLocation.at, locale)}`, `Live technician location — updated ${timeAgo(r.liveLocation.at, locale)}`)}</span>
            <a href={`https://www.google.com/maps?q=${r.liveLocation.lat},${r.liveLocation.lng}`} target="_blank" rel="noopener noreferrer" className="link">{tr('افتح في الخرائط', 'Open in Maps')}</a>
          </p>
        </div>
      ) : (
        <div className="road mt-3 h-1.5 overflow-hidden rounded-full bg-[var(--surface)]" aria-hidden="true">
          <span className="road-dot block h-full w-1/4 rounded-full bg-brand-500" />
        </div>
      )}
    </section>
  );
}

const ETAS = [15, 30, 45, 60, 90];

/** للشركة: زر "في الطريق" + الوقت المتوقع للوصول */
export function OnTheWayModal({ r, onClose, onSaved }) {
  const { tr, locale } = useI18n();
  const [eta, setEta] = useState(30);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  async function send() {
    setBusy(true);
    setError(null);
    try {
      onSaved(await post(`/requests/${r.ref}/on-the-way`, { eta }));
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
      title={tr('بلّغ العميل إنك في الطريق', 'Tell the customer you’re on the way')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{tr('رجوع', 'Back')}</Button>
          <Button onClick={send} loading={busy}><Navigation className="size-4.5" /> {tr('أرسل', 'Send')}</Button>
        </>
      }
    >
      <div className="space-y-4">
        <ErrorAlert error={error} />
        <p className="text-[0.9375rem] text-slate-700">{tr('يوصل العميل إشعار على طول إن الفني طالع له. كم تتوقع توصل؟', 'The customer is notified right away. When will you arrive?')}</p>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={tr('الوقت المتوقع للوصول', 'Arrival time')}>
          {ETAS.map((m) => (
            <button key={m} type="button" role="radio" aria-checked={eta === m} onClick={() => setEta(m)} className={cx('rounded-full px-4 py-2 text-sm font-bold ring-1 transition', eta === m ? 'bg-brand-600 text-white ring-brand-600' : 'bg-[var(--surface)] text-slate-700 ring-[var(--line)] hover:ring-brand-300')}>
              {tr(`${formatNumber(m, locale)} دقيقة`, `${m} min`)}
            </button>
          ))}
        </div>
      </div>
    </Modal>
  );
}

export const CANCEL_REASONS = (tr) => [
  { value: 'found_other', label: tr('لقيت شركة ثانية', 'Found another company') },
  { value: 'not_needed', label: tr('ما عاد أحتاج الخدمة', 'No longer needed') },
  { value: 'time', label: tr('الموعد ما يناسبني', 'The timing doesn’t suit me') },
  { value: 'price', label: tr('السعر عالي', 'Too expensive') },
  { value: 'slow', label: tr('تأخروا بالرد', 'They were slow to reply') },
  { value: 'deal_outside', label: tr('اتفقنا برا فزعة', 'We agreed outside Fazaa') },
  { value: 'other', label: tr('سبب ثاني', 'Something else') },
];

export function cancelReasonLabel(code, tr) {
  return CANCEL_REASONS(tr).find((x) => x.value === code)?.label || '';
}

/** سبب الإلغاء (للعميل) */
export function CancelReasons({ value, onChange }) {
  const { tr } = useI18n();
  return (
    <fieldset>
      <legend className="label">{tr('ليش تبي تلغي؟', 'Why are you cancelling?')}</legend>
      <div className="flex flex-wrap gap-2">
        {CANCEL_REASONS(tr).map((o) => (
          <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)} className={cx('flex items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-semibold ring-1 transition', value === o.value ? 'bg-rose-600 text-white ring-rose-600' : 'bg-[var(--surface)] text-slate-700 ring-[var(--line)] hover:ring-rose-300')}>
            <CalendarX2 className={cx('size-4', value === o.value ? 'opacity-100' : 'hidden')} /> {o.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

/** طلب عاجل وصل الشركة وهي مسكّرة */
export function OpensAtNotice({ at, className }) {
  const { tr, locale } = useI18n();
  if (!at) return null;
  return (
    <p className={cx('inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-sm font-semibold text-amber-800 ring-1 ring-amber-200', className)}>
      <MoonStar className="size-4" /> {tr(`الشركة مسكّرة الحين وبتشوف طلبك أول ما تفتح (${formatOpensAt(at, locale)})`, `Closed now — they’ll see it when they open (${formatOpensAt(at, locale)})`)}
    </p>
  );
}

/** الباقة اللي طلبها العميل من قائمة أسعار الشركة */
export function PackageBox({ pkg }) {
  const { tr, locale } = useI18n();
  if (!pkg) return null;
  return (
    <p className="mt-4 flex flex-wrap items-center gap-2 rounded-2xl bg-brand-50 p-3 text-[0.9375rem] ring-1 ring-brand-100">
      <ShoppingBag className="size-4.5 text-brand-700" />
      <span className="font-bold text-brand-900">{tr('باقة:', 'Package:')}</span> {pkg.label}
      {pkg.amount != null && <span className="rounded-full bg-[var(--surface)] px-2.5 py-0.5 font-bold tabular-nums text-brand-800">{formatPrice(pkg.amount, locale)}</span>}
    </p>
  );
}

/** صاحب الشركة يوزّع الطلب على فني من فريقه (أو يخليه له) */
export function AssignBox({ r, onUpdated }) {
  const { tr, locale } = useI18n();
  const { data } = useQuery({ queryKey: ['company-team'], queryFn: () => get('/company/team'), enabled: !!r.canAssign, staleTime: 60_000 });
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const team = (data?.team || []).filter((m) => m.active);
  if (!r.canAssign || (!team.length && !r.assignee)) return null;
  async function assign(v) {
    setBusy(true);
    try {
      onUpdated(await post(`/requests/${r.ref}/assign`, { userId: v ? Number(v) : null }));
      toast.success(v ? tr('وزّعنا الطلب وبلّغنا الفني', 'Assigned and the technician was notified') : tr('رجع الطلب لك', 'The request is back with you'));
    } catch (err) {
      toast.error(errorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mt-4 border-t border-[var(--line)] pt-4">
      <p className="label flex items-center gap-1.5"><Users className="size-4" /> {tr('الفني المسؤول', 'Assigned technician')}</p>
      <Picker
        label={tr('الفني المسؤول', 'Assigned technician')}
        icon={UserCog}
        value={r.assignee ? String(r.assignee.id) : ''}
        onChange={assign}
        disabled={busy}
        allLabel={tr('أنا (بدون توزيع)', 'Me (unassigned)')}
        options={team.map((m) => ({ value: String(m.userId), label: m.title ? `${m.name} — ${m.title}` : m.name }))}
      />
    </div>
  );
}

const round2 = (n) => Math.round(n * 100) / 100;
export function quoteTotals(items, vat) {
  // نفس ما ينرسل للخادم (RequestDetail): البند بلا اسم ما ينحسب، والكمية الفاضية = 1
  const subtotal = round2(items.filter((it) => String(it.label ?? '').trim()).reduce((s, it) => s + (Number(it.qty) || 1) * (Number(it.price) || 0), 0));
  const vatAmount = vat === 'added' ? round2(subtotal * 0.15) : vat === 'included' ? round2(subtotal - subtotal / 1.15) : 0;
  return { subtotal, vatAmount, total: vat === 'added' ? round2(subtotal + vatAmount) : subtotal };
}

/** عرض سعر بالبنود: وصف + كمية + سعر الوحدة، والضريبة (بدون / شامل / تنضاف 15%) */
/** «من المخزون»: يضيف قطعة كبند في عرض السعر (والكمية تنقص من المخزون لما يكتمل الطلب) */
function PartsPicker({ onPick }) {
  const { tr, locale } = useI18n();
  const { data, error } = useQuery({ queryKey: ['company-parts'], queryFn: () => get('/company/parts'), retry: false, staleTime: 60_000 });
  const parts = data?.parts || [];
  if (error || !parts.length) return null;
  return (
    <label className="block text-sm">
      <span className="sr-only">{tr('أضف قطعة من المخزون', 'Add a part from stock')}</span>
      <select
        value=""
        onChange={(e) => {
          const p = parts.find((x) => String(x.id) === e.target.value);
          if (p) onPick(p);
        }}
        className="input h-10 w-full py-1"
      >
        <option value="">{tr('+ أضف قطعة من المخزون', '+ Add a part from stock')}</option>
        {parts.map((p) => (
          <option key={p.id} value={p.id}>{`${p.name} — ${formatNumber(p.price, locale)} ${tr('ريال', 'SAR')} (${tr('متوفر', 'in stock')}: ${p.qty})`}</option>
        ))}
      </select>
    </label>
  );
}

export function QuoteItemsEditor({ value, onChange }) {
  const { tr, locale } = useI18n();
  const items = value.items;
  const set = (i, patch) => onChange({ ...value, items: items.map((it, k) => (k === i ? { ...it, ...patch } : it)) });
  const t = quoteTotals(items, value.vat);
  return (
    <div className="space-y-3">
      <QuoteTemplates value={value} onApply={(tpl) => onChange({ ...value, ...tpl })} />
      <PartsPicker onPick={(p) => onChange({ ...value, items: [...items.filter((it) => it.label.trim() || it.price !== ''), { label: p.name, qty: 1, price: p.price }] })} />
      <div className="space-y-2">
        {items.map((it, i) => (
          <div key={i} className="grid grid-cols-[minmax(0,1fr)_70px_100px_auto] items-end gap-2">
            <TextField label={i === 0 ? tr('البند', 'Item') : undefined} aria-label={tr('البند', 'Item')} maxLength={120} value={it.label} onChange={(e) => set(i, { label: e.target.value })} placeholder={tr('مثلًا: تنظيف مكيف سبليت', 'e.g. Split AC cleaning')} />
            <TextField label={i === 0 ? tr('الكمية', 'Qty') : undefined} aria-label={tr('الكمية', 'Qty')} type="number" min="1" inputMode="decimal" value={it.qty} onChange={(e) => set(i, { qty: e.target.value })} />
            <TextField label={i === 0 ? tr('سعر الوحدة', 'Unit price') : undefined} aria-label={tr('سعر الوحدة', 'Unit price')} type="number" min="0" inputMode="decimal" value={it.price} onChange={(e) => set(i, { price: e.target.value })} />
            <button type="button" disabled={items.length === 1} onClick={() => onChange({ ...value, items: items.filter((_, k) => k !== i) })} className="mb-1 rounded-full p-2.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30" aria-label={tr('احذف البند', 'Remove item')}>
              <X className="size-4" />
            </button>
          </div>
        ))}
      </div>
      {items.length < 20 && (
        <button type="button" onClick={() => onChange({ ...value, items: [...items, { label: '', qty: '1', price: '' }] })} className="link inline-flex items-center gap-1 text-sm">
          <Plus className="size-4" /> {tr('بند جديد', 'Add item')}
        </button>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[var(--mist)] p-3 ring-1 ring-[var(--line)]">
        <Segmented
          value={value.vat}
          onChange={(vat) => onChange({ ...value, vat })}
          options={[
            { value: 'none', label: tr('بدون ضريبة', 'No VAT') },
            { value: 'added', label: tr('+ ضريبة 15%', '+ 15% VAT') },
            { value: 'included', label: tr('شامل الضريبة', 'VAT included') },
          ]}
        />
        <div className="text-end text-sm">
          {value.vat !== 'none' && <p className="text-slate-500">{tr('الضريبة', 'VAT')}: <b className="tabular-nums text-slate-700">{formatPrice(t.vatAmount, locale)}</b></p>}
          <p className="text-base">{tr('الإجمالي', 'Total')}: <b className="text-lg tabular-nums text-brand-800">{formatPrice(t.total, locale)}</b></p>
        </div>
      </div>
      <div className="max-w-[220px]">
        <TextField type="number" min="1" max="90" label={tr('العرض صالح لمدة (أيام، اختياري)', 'Valid for (days, optional)')} value={value.validDays} onChange={(e) => onChange({ ...value, validDays: e.target.value })} />
      </div>
    </div>
  );
}

/** جدول بنود عرض السعر (للعميل والشركة) */
export function QuoteItemsTable({ quote }) {
  const { tr, locale } = useI18n();
  if (!quote?.items?.length) return null;
  return (
    <div className="mt-3 overflow-hidden rounded-2xl ring-1 ring-[var(--line)]">
      <table className="w-full text-sm">
        <thead className="bg-[var(--mist)] text-slate-500">
          <tr>
            <th className="px-3 py-2 text-start font-semibold">{tr('البند', 'Item')}</th>
            <th className="px-3 py-2 text-center font-semibold">{tr('الكمية', 'Qty')}</th>
            <th className="px-3 py-2 text-end font-semibold">{tr('المبلغ', 'Amount')}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--line)] bg-[var(--surface)]">
          {quote.items.map((it, i) => (
            <tr key={i}>
              <td className="px-3 py-2">{it.label}</td>
              <td className="px-3 py-2 text-center tabular-nums">{formatNumber(it.qty, locale)} × {formatPrice(it.price, locale)}</td>
              <td className="px-3 py-2 text-end font-semibold tabular-nums">{formatPrice(it.total, locale)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot className="bg-[var(--mist)] text-[0.9375rem]">
          {quote.vat !== 'none' && (
            <tr>
              <td colSpan={2} className="px-3 py-1.5 text-slate-500">{quote.vat === 'added' ? tr('ضريبة القيمة المضافة 15%', 'VAT 15%') : tr('منها ضريبة 15%', 'Includes 15% VAT')}</td>
              <td className="px-3 py-1.5 text-end tabular-nums">{formatPrice(quote.vatAmount, locale)}</td>
            </tr>
          )}
          <tr>
            <td colSpan={2} className="px-3 py-2 font-bold">{tr('الإجمالي', 'Total')}</td>
            <td className="px-3 py-2 text-end text-base font-extrabold tabular-nums text-brand-800">{formatPrice(quote.total, locale)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

/** رابط متابعة يرسله العميل لأهله: يشوفون حالة الطلب والموعد بدون تسجيل دخول (بدون العنوان أو الجوال) */
export function ShareTracking({ r, onChange }) {
  const { tr, locale } = useI18n();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const start = async () => {
    if (r.shareUrl) return setOpen(true);
    setBusy(true);
    try {
      const res = await post(`/requests/${r.ref}/share`);
      onChange(res.shareUrl);
      setOpen(true);
    } catch (err) {
      toast.error(errorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  };
  const stop = async () => {
    setBusy(true);
    try {
      await del(`/requests/${r.ref}/share`);
      onChange(null);
      setOpen(false);
      toast.success(tr('وقّفنا الرابط — اللي معه ما عاد يقدر يفتحه', 'Link stopped — it no longer opens'));
    } catch (err) {
      toast.error(errorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(r.shareUrl);
      toast.success(tr('نسخنا الرابط', 'Link copied'));
    } catch {
      toast.error(tr('ما قدرنا ننسخ — انسخه يدويًا', "Couldn't copy — copy it manually"));
    }
  };
  return (
    <>
      <button type="button" onClick={start} disabled={busy} className="link mt-3 inline-flex items-center gap-1.5 text-sm">
        <Share2 className="size-4" /> {r.shareUrl ? tr('رابط متابعة الطلب (مشارك)', 'Tracking link (shared)') : tr('شارك حالة الطلب مع أهلك', 'Share request status')}
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={tr('رابط متابعة الطلب', 'Request tracking link')}>
        <p className="text-[0.9375rem] text-slate-600">
          {tr('أي أحد معه الرابط يشوف حالة الطلب والموعد واسم الفني — بدون عنوانك أو جوالك. تقدر توقفه متى ما بغيت.', 'Anyone with the link sees the status, visit time and technician name — never your address or phone. You can stop it anytime.')}
        </p>
        {r.shareUrl && (
          <>
            <p className="mt-3 select-all break-all rounded-xl bg-slate-50 px-3 py-2 text-sm ring-1 ring-slate-200" dir="ltr">{r.shareUrl}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button href={whatsappHref('', tr(`تابع طلبي على فزعة: ${r.shareUrl}`, `Follow my Fazaa request: ${r.shareUrl}`))} target="_blank" rel="noopener noreferrer" variant="whatsapp">
                {tr('أرسله واتساب', 'Send on WhatsApp')}
              </Button>
              <Button variant="secondary" onClick={copy}><Copy className="size-4" /> {tr('انسخ', 'Copy')}</Button>
              <Button variant="ghost" onClick={stop} disabled={busy} className="text-rose-600">{tr('وقّف الرابط', 'Stop sharing')}</Button>
            </div>
          </>
        )}
      </Modal>
    </>
  );
}

/** الفني يشارك موقعه المباشر مع العميل وهو في الطريق (طول ما الصفحة مفتوحة، تحديث كل 20 ثانية) */
export function LiveLocationShare({ r }) {
  const { tr } = useI18n();
  const toast = useToast();
  const [on, setOn] = useState(false);
  const watch = useRef(null);
  const last = useRef(0);
  const clear = () => {
    if (watch.current != null) navigator.geolocation.clearWatch(watch.current);
    watch.current = null;
  };
  useEffect(() => () => clear(), []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!r.onTheWay || !['accepted', 'in_progress'].includes(r.status)) return null;

  function start() {
    if (!navigator.geolocation) return toast.error(tr('المتصفح ما يدعم تحديد الموقع', 'Location is not supported in this browser'));
    setOn(true);
    last.current = 0;
    watch.current = navigator.geolocation.watchPosition(
      (pos) => {
        if (Date.now() - last.current < 20_000) return;
        last.current = Date.now();
        post(`/requests/${r.ref}/live-location`, { lat: pos.coords.latitude, lng: pos.coords.longitude }).catch((err) => {
          if (err.status === 409 || err.status === 403) {
            clear();
            setOn(false);
          }
        });
      },
      () => {
        clear();
        setOn(false);
        toast.error(tr('ما قدرنا نحدد موقعك — اسمح للمتصفح بالموقع وجرّب مرة ثانية', "Couldn't get your location — allow location access and try again"));
      },
      { enableHighAccuracy: true, maximumAge: 15_000, timeout: 30_000 }
    );
  }
  async function stop() {
    clear();
    setOn(false);
    await del(`/requests/${r.ref}/live-location`).catch(() => {});
  }

  return (
    <section className={cx('flex flex-wrap items-center gap-3 rounded-[24px] p-4 ring-1 sm:px-5', on ? 'bg-brand-50 ring-brand-200' : 'bg-[var(--surface)] ring-[var(--line)]')} aria-live="polite">
      <Navigation className={cx('size-5 shrink-0', on ? 'text-brand-700' : 'text-slate-500')} />
      <p className="min-w-0 flex-1 text-[0.9375rem]">
        {on
          ? tr('العميل يشوف مكانك الحين على الخريطة — خلّ هذي الصفحة مفتوحة لين توصل.', 'The customer sees your location live — keep this page open until you arrive.')
          : tr('شارك موقعك المباشر مع العميل عشان يعرف متى توصل بالضبط.', 'Share your live location so the customer knows exactly when you arrive.')}
      </p>
      {on ? (
        <Button variant="secondary" onClick={stop}><X className="size-4" /> {tr('وقّف المشاركة', 'Stop sharing')}</Button>
      ) : (
        <Button onClick={start}><Navigation className="size-4" /> {r.sharingLocation ? tr('كمّل المشاركة', 'Resume sharing') : tr('شارك موقعي', 'Share my location')}</Button>
      )}
    </section>
  );
}
