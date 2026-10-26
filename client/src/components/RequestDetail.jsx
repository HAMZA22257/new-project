import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { PhoneCall, MessageCircle, MapPin, Calendar, Clock, Lock, ArrowRight, ArrowLeft, BadgeCheck, MessageSquareQuote, Lightbulb, RotateCcw, CalendarClock, Siren, Navigation, CalendarX2, Printer, HardHat, ReceiptText, Star } from 'lucide-react';
import Icon from './Icon.jsx';
import { SavedReplyChips } from './SavedReplies.jsx';
import { RequestChat, AppointmentFields, AppointmentModal, appointmentText } from './RequestChat.jsx';
import { AnswersList, AssignBox, CancelReasons, LiveLocationShare, ShareTracking, OnTheWayBanner, OnTheWayModal, OpensAtNotice, PackageBox, QuoteItemsEditor, QuoteItemsTable, RescheduleBanner, RescheduleModal, cancelReasonLabel, quoteTotals } from './RequestExtras.jsx';
import { PushPrompt } from './PushCard.jsx';
import { Alert, Avatar, Button, ConfirmModal, ErrorAlert, Modal, PageLoader, Segmented, StarInput, Stars, TextArea, TextField, useForm, cx } from './ui.jsx';
import { RequestStatus, RequestSteps, statusLabel } from './Dashboard.jsx';
import NotFound from '../pages/NotFound.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useCatalog } from '../lib/catalog.js';
import { useToast } from '../lib/toast.jsx';
import { get, post, put, upload } from '../lib/api.js';
import PhotoPicker from './PhotoPicker.jsx';
import ReviewPhotos from './ReviewPhotos.jsx';
import { errorMessage } from '../lib/messages.js';
import { displayPhone, formatDate, formatDateTime, formatNumber, formatPrice, telHref, whatsappHref } from '../lib/format.js';
import { usePageTitle } from '../lib/usePageTitle.js';
import { UserAvatar } from './ProfileCard.jsx';
import { WarrantyBox } from './Warranty.jsx';
import { ScheduleBox } from './MaintenancePlans.jsx';
import { PayBox } from './PayBox.jsx';
import { CustomerProfile, RateCustomer } from './CustomerRating.jsx';
import { CounterBox } from './Negotiation.jsx';
import { QuotePriceHint } from './PriceGuide.jsx';
import { IdentityBadge } from './Identity.jsx';

const TIME = { morning: ['صباحًا', 'Morning'], afternoon: ['بعد الظهر', 'Afternoon'], evening: ['مساءً', 'Evening'], any: ['أي وقت', 'Any time'] };

function ReviewForm({ refCode, onDone, existing = null, onCancel }) {
  const { tr } = useI18n();
  const f = useForm(
    existing
      ? { quality: existing.quality, punctuality: existing.punctuality, conduct: existing.conduct, value: existing.value, comment: existing.comment || '' }
      : { quality: 0, punctuality: 0, conduct: 0, value: 0, comment: '' }
  );
  const [photos, setPhotos] = useState([]);
  const complete = f.values.quality && f.values.punctuality && f.values.conduct && f.values.value;
  async function submit(e) {
    e.preventDefault();
    const ok = await f.submit((v) => {
      if (existing) return put(`/requests/${refCode}/review`, { ...v, comment: v.comment || null });
      const form = new FormData();
      for (const [k, val] of Object.entries(v)) form.append(k, val ?? '');
      photos.forEach((p) => form.append('photos', p));
      return upload(`/requests/${refCode}/review`, form);
    });
    if (ok) onDone();
  }
  return (
    <form onSubmit={submit} className="card space-y-5 border-accent-400/40 p-5">
      <div>
        <h2 className="text-lg font-bold">{existing ? tr('عدّل تقييمك', 'Edit your review') : tr('قيّم الخدمة', 'Rate the service')}</h2>
        <p className="text-sm text-slate-600">{tr('تقييمك يطلع للناس مع اسمك الأول بس، ويساعد غيرك يختار.', 'Shown publicly with your first name only.')}</p>
      </div>
      <ErrorAlert error={f.error} />
      <div className="grid gap-4 sm:grid-cols-2">
        <StarInput label={tr('جودة الخدمة', 'Quality')} value={f.values.quality} onChange={f.set('quality')} />
        <StarInput label={tr('الالتزام بالموعد', 'Punctuality')} value={f.values.punctuality} onChange={f.set('punctuality')} />
        <StarInput label={tr('التعامل', 'Conduct')} value={f.values.conduct} onChange={f.set('conduct')} />
        <StarInput label={tr('السعر مقابل الخدمة', 'Value for money')} value={f.values.value} onChange={f.set('value')} />
      </div>
      <TextArea label={tr('تعليقك (اختياري)', 'Comment (optional)')} rows={3} maxLength={1500} value={f.values.comment} onChange={f.set('comment')} error={f.errors.comment} />
      {!existing && <PhotoPicker
        photos={photos}
        onChange={setPhotos}
        label={tr('صور الشغل بعد الإنجاز (اختياري، حتى 4)', 'Photos of the finished work (optional, up to 4)')}
        hint={tr('الصور تطلع للناس مع التقييم — لا تصوّر أشخاص أو أرقام أو عناوين.', 'Photos are public with your review — avoid people, plates or addresses.')}
      />}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" loading={f.submitting} disabled={!complete}>{existing ? tr('احفظ التعديل', 'Save changes') : tr('انشر التقييم', 'Publish review')}</Button>
        {existing && <Button variant="ghost" onClick={onCancel}>{tr('إلغاء', 'Cancel')}</Button>}
      </div>
    </form>
  );
}

/** عرض السعر: الشركة ترسله أو تعدّله، والعميل يراه ويقارن بين العروض */
function QuoteBox({ r, side, onUpdated }) {
  const { tr, locale } = useI18n();
  const [editing, setEditing] = useState(false);
  const f = useForm({ amount: r.quote?.amount ?? '', note: r.quote?.note ?? '' });
  const [mode, setMode] = useState(r.quote?.items?.length ? 'items' : 'single');
  const [lines, setLines] = useState({
    items: r.quote?.items?.length ? r.quote.items.map((it) => ({ label: it.label, qty: String(it.qty), price: String(it.price) })) : [{ label: '', qty: '1', price: '' }],
    vat: r.quote?.vat || 'none',
    validDays: r.quote?.validDays ? String(r.quote.validDays) : '',
  });
  const itemsReady = lines.items.some((it) => it.label.trim() && Number(it.qty) > 0 && Number(it.price) >= 0) && quoteTotals(lines.items, lines.vat).total >= 1;

  async function submit(e) {
    e.preventDefault();
    const res = await f.submit((v) =>
      post(`/requests/${r.ref}/quote`, {
        note: v.note.trim() || null,
        ...(mode === 'items'
          ? {
              items: lines.items.filter((it) => it.label.trim()).map((it) => ({ label: it.label.trim(), qty: Number(it.qty) || 1, price: Number(it.price) || 0 })),
              vat: lines.vat,
              validDays: lines.validDays ? Number(lines.validDays) : undefined,
            }
          : { amount: Number(v.amount) }),
      })
    );
    if (res?.request) {
      setEditing(false);
      onUpdated(res);
    }
  }

  if (side === 'company') {
    if (!r.canQuote && !r.quote) return null;
    return (
      <section className="card space-y-4 border-brand-200 p-5">
        <div className="flex items-start gap-3">
          <MessageSquareQuote className="mt-0.5 size-6 shrink-0 text-brand-600" aria-hidden="true" />
          <div>
            <h3 className="font-bold">{tr('عرض سعرك', 'Your quote')}</h3>
            {r.isQuoteRequest && <p className="text-sm text-slate-600">{tr('العميل أرسل هذا الطلب لكذا شركة وبيختار أفضل عرض — أرسل سعرك بسرعة وبوضوح.', 'The customer sent this to several companies and will pick the best offer — send a clear price quickly.')}</p>}
          </div>
        </div>
        {r.quote && !editing ? (
          <div className="rounded-2xl bg-brand-50 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-2xl font-extrabold tabular-nums text-brand-800">{formatPrice(r.quote.amount, locale)}</p>
                {r.quote.note && <p className="text-[15px] text-slate-700">{r.quote.note}</p>}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" size="sm" href={`/print/quote/${r.ref}`} target="_blank" rel="noopener"><Printer className="size-4" /> {tr('اطبع / PDF', 'Print / PDF')}</Button>
                {r.invoiceAvailable && <Button variant="secondary" size="sm" href={`/print/invoice/${r.ref}`} target="_blank" rel="noopener"><ReceiptText className="size-4" /> {tr('الفاتورة الضريبية', 'Tax invoice')}</Button>}
                {r.canQuote && <Button variant="secondary" size="sm" onClick={() => setEditing(true)}>{tr('عدّل العرض', 'Edit quote')}</Button>}
              </div>
            </div>
            <QuoteItemsTable quote={r.quote} />
            <CounterBox r={r} side="company" />
          </div>
        ) : (
          r.canQuote && (
            <form onSubmit={submit} className="space-y-3" noValidate>
              <QuotePriceHint r={r} />
              <Segmented
                value={mode}
                onChange={setMode}
                options={[
                  { value: 'single', label: tr('سعر واحد', 'One price') },
                  { value: 'items', label: tr('بالبنود والضريبة', 'Itemized with VAT') },
                ]}
              />
              {mode === 'items' ? (
                <QuoteItemsEditor value={lines} onChange={setLines} />
              ) : (
                <TextField className="max-w-[220px]" type="number" min="1" inputMode="numeric" label={tr('السعر (ريال)', 'Price (SAR)')} required value={f.values.amount} onChange={f.set('amount')} error={f.errors.amount} />
              )}
              <TextField label={tr('وش يشمل؟ (اختياري)', 'What’s included? (optional)')} maxLength={500} value={f.values.note} onChange={f.set('note')} error={f.errors.note} placeholder={tr('مثلًا: يشمل قطع الغيار وضمان شهر', 'e.g. Includes parts and a 1-month warranty')} />
              <SavedReplyChips onPick={(text) => f.setValues((s) => ({ ...s, note: text.slice(0, 500) }))} />
              <ErrorAlert error={f.error} />
              <Button type="submit" loading={f.submitting} disabled={mode === 'items' ? !itemsReady : !Number(f.values.amount)}>{tr('أرسل العرض', 'Send quote')}</Button>
            </form>
          )
        )}
      </section>
    );
  }

  if (!r.quote && !r.isQuoteRequest) return null;
  return (
    <section className="card flex flex-wrap items-center justify-between gap-4 border-brand-200 p-5">
      <div className="flex items-start gap-3">
        <MessageSquareQuote className="mt-0.5 size-6 shrink-0 text-brand-600" aria-hidden="true" />
        {r.quote ? (
          <div>
            <p className="text-sm text-slate-600">{tr('عرض سعر الشركة', 'The company’s quote')}</p>
            <p className="text-2xl font-extrabold tabular-nums text-brand-800">{formatPrice(r.quote.amount, locale)}</p>
            {r.quote.note && <p className="text-[15px] text-slate-700">{r.quote.note}</p>}
          </div>
        ) : (
          <p className="text-slate-700">{tr('ننتظر عرض سعر الشركة.', 'Waiting for the company’s quote.')}</p>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        {r.quote && <Button variant="secondary" href={`/print/quote/${r.ref}`} target="_blank" rel="noopener"><Printer className="size-4.5" /> {tr('اطبع / PDF', 'Print / PDF')}</Button>}
        {r.invoiceAvailable && <Button variant="secondary" href={`/print/invoice/${r.ref}`} target="_blank" rel="noopener"><ReceiptText className="size-4.5" /> {tr('الفاتورة الضريبية', 'Tax invoice')}</Button>}
        {r.quoteGroup && <Button variant="soft" to={`/account/quotes/${r.quoteGroup}`}>{tr('قارن كل العروض', 'Compare all quotes')}</Button>}
      </div>
      {r.quote?.items?.length > 0 && <div className="w-full"><QuoteItemsTable quote={r.quote} /></div>}
      <CounterBox r={r} side="customer" />
    </section>
  );
}

/** ملاحظات سجل الطلب المحفوظة كرموز تُعرض نصًا مفهومًا */
function eventNote(e, tr, locale) {
  if (e.status === 'quoted') return formatPrice(Number(e.note), locale);
  if (e.note === 'quote_chosen') return tr('العميل اختار هذا العرض', 'The customer chose this quote');
  if (e.note === 'quote_not_chosen') return tr('العميل اختار عرض شركة ثانية', 'The customer chose another company');
  if (e.status === 'assigned') return e.note ? tr(`الفني: ${e.note}`, `Technician: ${e.note}`) : tr('رجع لصاحب الشركة', 'Back with the owner');
  if (e.status === 'on_the_way') return e.note ? tr(`يوصل خلال ${e.note} دقيقة تقريبًا`, `Arriving in about ${e.note} min`) : null;
  if (['time_changed', 'reschedule_requested', 'reschedule_approved', 'reschedule_declined'].includes(e.status) && /^\d{4}-\d{2}-\d{2}$/.test(e.note || '')) return formatDate(e.note, locale);
  return e.note;
}


/** بيانات "اطلبها تاني": نموذج الطلب في صفحة الشركة يفتح معبّى بها */
export const reorderState = (r) => ({ serviceId: r.service?.id, serviceTypeId: r.serviceType?.id, details: r.details, cityId: r.cityId, areaId: r.areaId, district: r.district, budget: r.budget });

export default function RequestDetail({ side }) {
  const { ref } = useParams();
  const { tr, L, locale, isRtl } = useI18n();
  const { cityById } = useCatalog();
  const qc = useQueryClient();
  const toast = useToast();
  // وهو "في الطريق": الصفحة تتحدث كل 30 ثانية (مكان الفني المباشر)
  const { data, isLoading, error } = useQuery({ queryKey: ['request', ref], queryFn: () => get(`/requests/${ref}`), refetchInterval: (q) => (q.state.data?.request?.onTheWay ? 30_000 : false) });
  const [action, setAction] = useState(null);
  const [editingReview, setEditingReview] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [appt, setAppt] = useState({ date: '', time: 'any' });
  const [apptOpen, setApptOpen] = useState(false);
  const [rescheduleOpen, setRescheduleOpen] = useState(false);
  const [onWayOpen, setOnWayOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const navigate = useNavigate();
  const Back = isRtl ? ArrowRight : ArrowLeft;
  usePageTitle(tr(`الطلب ${ref}`, `Request ${ref}`));

  if (isLoading) return <PageLoader />;
  if (error?.status === 404) return <NotFound />;
  if (error) return <ErrorAlert error={error} />;
  const r = data.request;
  const city = cityById(r.cityId);
  const backTo = r.staff ? '/team' : side === 'company' ? '/company/requests' : '/account/requests';
  // "اطلبها تاني": نفس الطلب لنفس الشركة بضغطة (نموذج الطلب يفتح معبّى ببيانات الطلب القديم)
  const canReorder = side === 'customer' && ['completed', 'rejected', 'cancelled'].includes(r.status) && r.company?.slug;
  const reorder = () => navigate(`/companies/${r.company.slug}`, { state: { reorder: reorderState(r) } });

  async function runAction() {
    setBusy(true);
    try {
      const withAppt = action === 'accepted' && side === 'company' && appt.date ? { appointmentDate: appt.date, appointmentTime: appt.time } : {};
      const withReason = action === 'cancelled' && side === 'customer' ? { reason: cancelReason || 'other' } : {};
      const res = await post(`/requests/${r.ref}/status`, { status: action, note: note.trim() || null, ...withAppt, ...withReason });
      qc.setQueryData(['request', ref], res);
      qc.invalidateQueries({ queryKey: ['requests'] });
      qc.invalidateQueries({ queryKey: ['me'] });
      toast.success(tr(`تحدّثت حالة الطلب: ${statusLabel(action, tr)}`, `Request updated: ${statusLabel(action, tr)}`));
      setAction(null);
      setNote('');
      setCancelReason('');
    } catch (err) {
      toast.error(errorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  }

  const actionLabels = {
    accepted: [tr('اقبل الطلب', 'Accept'), 'primary'],
    rejected: [tr('ارفض الطلب', 'Decline'), 'danger-soft'],
    in_progress: [tr('ابدأ التنفيذ', 'Start work'), 'primary'],
    completed: [tr('خلص الشغل', 'Mark completed'), 'primary'],
    cancelled: [tr('ألغِ الطلب', 'Cancel request'), 'danger-soft'],
  };

  // "وش اللي بعده؟" حسب حالة الطلب ومن يشوفه
  const nextHint = {
    customer: {
      new: tr('أرسلنا طلبك للشركة. بنبلّغك أول ما ترد عليه.', 'Your request is with the company. We’ll notify you as soon as they reply.'),
      accepted: tr('الشركة قبلت طلبك وتقدر الحين تكلّمها على طول لتنسيق الموعد.', 'The company accepted — contact them directly to arrange the visit.'),
      in_progress: tr('الشغل قاعد يتنفذ. لما تخلّص الشركة بنطلب منك تقيّم الخدمة.', 'Work is in progress. Once it’s done we’ll ask for your review.'),
      completed: r.canReview ? tr('الطلب خلص! شاركنا رأيك وقيّم الخدمة تحت.', 'All done! Rate the service below.') : tr('الطلب خلص. شكرًا لاستخدامك فزعة.', 'All done. Thanks for using Fazaa.'),
    },
    company: {
      new: tr('اقبل الطلب عشان يطلع لك رقم العميل وعنوانه، أو اعتذر عنه.', 'Accept to see the customer’s phone and address, or decline.'),
      accepted: tr('كلّم العميل ونسّق الموعد، وبعدين اضغط "ابدأ التنفيذ".', 'Contact the customer to arrange the visit, then tap “Start work”.'),
      in_progress: tr('لما تخلّص الشغل اضغط "خلص الشغل" ونطلب من العميل يقيّمك.', 'When the job is done, mark it completed and we’ll ask for a review.'),
      completed: tr('الطلب خلص. التقييمات الزينة ترفع ترتيبك في البحث.', 'Done. Good reviews lift your ranking.'),
    },
  }[side === 'company' ? 'company' : 'customer'][r.status];

  return (
    <div className="space-y-5">
      <Link to={backTo} className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 transition hover:text-brand-700">
        <Back className="size-4" /> {tr('كل الطلبات', 'All requests')}
      </Link>

      <section className="panel overflow-hidden">
        <div className="flex flex-wrap items-start justify-between gap-4 p-5 sm:p-7">
          <div className="flex items-start gap-4">
            <span className="service-icon size-12!"><Icon name={r.service?.icon} className="size-6" /></span>
            <div>
              <h2 className="text-xl font-bold sm:text-2xl">
                {L(r.service)}
                {r.serviceType && <span className="font-semibold text-slate-500"> — {L(r.serviceType)}</span>}
              </h2>
              <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-500">
                <span>{tr('رقم الطلب', 'Request')} <bdi className="font-mono font-semibold text-slate-700">{r.ref}</bdi></span>
                <span>{formatDateTime(r.createdAt, locale)}</span>
                {r.urgent && <span className="inline-flex items-center gap-1 rounded-full bg-coral-50 px-2.5 py-0.5 text-xs font-bold text-coral-700 ring-1 ring-coral-200"><Siren className="size-3.5" />{tr('طلب عاجل', 'Urgent')}</span>}
              </p>
              {side === 'customer' && <OpensAtNotice at={r.opensAt} className="mt-2.5" />}
              {(r.appointment || r.canSetAppointment) && (
                <p className="mt-2.5 flex flex-wrap items-center gap-2 text-[15px]">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-3 py-1 font-semibold text-brand-800 ring-1 ring-brand-100">
                    <CalendarClock className="size-4" />
                    {r.appointment ? tr(`موعد الزيارة: ${appointmentText(r.appointment, tr, locale)}`, `Visit: ${appointmentText(r.appointment, tr, locale)}`) : tr('ما تحدد موعد الزيارة للحين', 'No visit time set yet')}
                  </span>
                  {r.canSetAppointment && (
                    <button type="button" onClick={() => setApptOpen(true)} className="link text-sm">
                      {r.appointment ? tr('غيّر الموعد', 'Change') : tr('حدد الموعد', 'Set a time')}
                    </button>
                  )}
                  {r.canReschedule && !r.reschedule && (r.appointment || r.status !== 'new') && (
                    <button type="button" onClick={() => setRescheduleOpen(true)} className="link text-sm">{tr('اطلب موعد ثاني', 'Ask for another time')}</button>
                  )}
                  {r.appointment && ['accepted', 'in_progress'].includes(r.status) && (
                    // يفتح في تقويم الجوال مع تذكير قبل ساعة
                    <a href={`/api/requests/${r.ref}/calendar.ics`} download className="link text-sm">{tr('أضف لتقويم جوالك', 'Add to your calendar')}</a>
                  )}
                </p>
              )}
              {r.canReschedule && r.status === 'new' && (
                <button type="button" onClick={() => setRescheduleOpen(true)} className="link mt-2 inline-flex items-center gap-1 text-sm">
                  <CalendarClock className="size-4" /> {tr('غيّر الموعد المناسب لك', 'Change your preferred time')}
                </button>
              )}
            </div>
          </div>
          <RequestStatus status={r.status} />
        </div>
        <div className="border-t border-[var(--line)] bg-[var(--mist)] px-4 py-6 sm:px-7">
          <RequestSteps status={r.status} reviewed={!!r.review} events={r.events} />
        </div>
        {(nextHint || r.allowedActions.length > 0 || canReorder || r.canMarkOnTheWay) && (
          <div className="flex flex-wrap items-center gap-4 border-t border-[var(--line)] p-5 sm:px-7">
            {nextHint && (
              <p className="flex min-w-0 flex-1 items-start gap-2.5 text-[15px] text-slate-700">
                <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-accent-100 text-accent-800"><Lightbulb className="size-3.5" /></span>
                {nextHint}
              </p>
            )}
            {(r.allowedActions.length > 0 || canReorder || r.canMarkOnTheWay) && (
              <div className="flex flex-wrap gap-2">
                {r.allowedActions.map((a) => (
                  <Button
                    key={a}
                    variant={actionLabels[a][1]}
                    onClick={() => {
                      if (a === 'accepted') setAppt({ date: r.preferredDate?.slice(0, 10) || '', time: r.preferredTime || 'any' });
                      setAction(a);
                    }}
                  >
                    {actionLabels[a][0]}
                  </Button>
                ))}
                {r.canMarkOnTheWay && <Button variant="secondary" onClick={() => setOnWayOpen(true)}><Navigation className="size-4.5" /> {tr('في الطريق', 'On my way')}</Button>}
                {canReorder && <Button variant={r.status === 'completed' ? 'secondary' : 'primary'} onClick={reorder}><RotateCcw className="size-4.5" /> {tr('اطلبها تاني', 'Order again')}</Button>}
              </div>
            )}
          </div>
        )}
      </section>

      <RescheduleBanner
        r={r}
        side={side}
        onUpdated={(res, approved) => {
          qc.setQueryData(['request', ref], res);
          toast.success(approved ? tr('تمام! تحدّث موعد الزيارة وبلّغنا العميل.', 'Done! The visit was updated and the customer notified.') : tr('بلّغنا العميل إنك ما تقدر على هذا الموعد.', 'We told the customer that time doesn’t work.'));
        }}
      />
      {side === 'customer' && <OnTheWayBanner r={r} />}
      {side === 'company' && <LiveLocationShare r={r} />}
      {side !== 'admin' && <PayBox r={r} side={side} />}
      {side !== 'admin' && ['new', 'accepted', 'in_progress'].includes(r.status) && (
        <PushPrompt text={side === 'company' ? tr('فعّل الإشعارات عشان توصلك الطلبات والرسايل على جوالك أول بأول.', 'Turn on notifications to get requests and messages on your phone.') : undefined} />
      )}

      <QuoteBox r={r} side={side} onUpdated={(res) => { qc.setQueryData(['request', ref], res); toast.success(tr('أرسلنا عرض السعر للعميل', 'Quote sent to the customer')); }} />

      {side !== 'admin' && <RequestChat r={r} side={side} />}

      {r.warranty && <WarrantyBox r={r} side={side} onUpdated={(res) => qc.setQueryData(['request', ref], res)} />}
      {r.canReview && <ReviewForm refCode={r.ref} onDone={() => { qc.invalidateQueries({ queryKey: ['request', ref] }); toast.success(tr('شكرًا! نشرنا تقييمك.', 'Thanks! Your review is live.')); }} />}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <section className="panel p-5 sm:p-6">
          <h3 className="mb-3 font-bold">{tr('تفاصيل الطلب', 'Details')}</h3>
          <p className="whitespace-pre-line leading-relaxed text-slate-700">{r.details}</p>
          {r.instant && <p className="inline-flex items-center gap-1.5 rounded-full bg-accent-100 px-3 py-1 text-sm font-bold text-ink-700">⚡ {tr('حجز فوري — الموعد متأكد', 'Instant booking — visit confirmed')}</p>}
          <PackageBox pkg={r.package} />
          <ScheduleBox r={r} />
          <AnswersList answers={r.answers} />
          {r.status === 'cancelled' && r.cancelReason && (
            <p className="mt-4 flex items-center gap-2 rounded-2xl bg-rose-50 p-3 text-[15px] font-semibold text-rose-800 ring-1 ring-rose-100">
              <CalendarX2 className="size-4.5" /> {tr(`سبب الإلغاء: ${cancelReasonLabel(r.cancelReason, tr)}`, `Cancelled because: ${cancelReasonLabel(r.cancelReason, tr)}`)}
            </p>
          )}
          <dl className="mt-5 grid gap-3 text-[15px] sm:grid-cols-2">
            <div className="flex items-start gap-2.5 rounded-2xl bg-slate-50 p-3 sm:col-span-2">
              <MapPin className="mt-0.5 size-4.5 shrink-0 text-brand-600" />
              <div>
                <dt className="sr-only">{tr('الموقع', 'Location')}</dt>
                <dd className="font-semibold text-slate-800">{[L(city), r.district].filter(Boolean).join(' — ')}</dd>
                {r.address && <dd className="text-slate-600">{r.address}</dd>}
                {r.contactHidden && <dd className="text-sm text-slate-500">{tr('العنوان التفصيلي يطلع بعد قبول الطلب', 'Full address shown after acceptance')}</dd>}
              </div>
            </div>
            {r.preferredDate && (
              <div className="flex items-center gap-2.5 rounded-2xl bg-slate-50 p-3">
                <Calendar className="size-4.5 text-brand-600" />
                <dd className="font-semibold text-slate-800">{formatDate(r.preferredDate, locale)}</dd>
              </div>
            )}
            <div className="flex items-center gap-2.5 rounded-2xl bg-slate-50 p-3">
              <Clock className="size-4.5 text-brand-600" />
              <dd className="font-semibold text-slate-800">{tr(...TIME[r.preferredTime || 'any'])}</dd>
            </div>
          </dl>
          {r.attachments.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-2">
              {r.attachments.map((src) => (
                <a key={src} href={src} target="_blank" rel="noopener noreferrer" className="overflow-hidden rounded-2xl ring-1 ring-[var(--line)] transition hover:ring-brand-300">
                  <img src={src} alt={tr('صورة مرفقة', 'Attachment')} className="size-24 object-cover transition duration-300 hover:scale-105" loading="lazy" />
                </a>
              ))}
            </div>
          )}
        </section>

        <div className="space-y-5">
          <section className="panel p-5 sm:p-6">
            {side === 'company' ? (
              <>
                <h3 className="mb-3 font-bold">{tr('العميل', 'Customer')}</h3>
                <p className="flex items-center gap-3 font-semibold">
                  <UserAvatar user={r.customer} size="size-11" />
                  {r.customer?.name}
                </p>
                <CustomerProfile p={r.customerProfile} />
                {r.contactPhone ? (
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Button href={telHref(r.contactPhone)} variant="secondary"><PhoneCall className="size-4.5" /> <bdi dir="ltr">{displayPhone(r.contactPhone)}</bdi></Button>
                    <Button href={whatsappHref(r.contactPhone, tr(`السلام عليكم، بخصوص طلبك ${r.ref} على فزعة`, `Hello, about your Fazaa request ${r.ref}`))} target="_blank" rel="noopener noreferrer" variant="whatsapp">
                      <MessageCircle className="size-4.5" /> {tr('واتساب', 'WhatsApp')}
                    </Button>
                  </div>
                ) : (
                  <p className="mt-4 flex items-start gap-2 rounded-2xl bg-slate-50 p-3 text-sm text-slate-600">
                    <Lock className="mt-0.5 size-4 shrink-0" />
                    {tr('عشان نحمي خصوصية العميل، رقم الجوال والعنوان يطلعون بعد ما تقبل الطلب.', "For privacy, the customer's phone and address appear after you accept.")}
                  </p>
                )}
                <AssignBox r={r} onUpdated={(res) => qc.setQueryData(['request', ref], res)} />
                <RateCustomer r={r} />
                {r.staff && r.assignee && <p className="mt-4 flex items-center gap-2 text-sm text-slate-500"><HardHat className="size-4" /> {tr('الطلب موزّع عليك', 'Assigned to you')}</p>}
              </>
            ) : (
              <>
                <h3 className="mb-3 font-bold">{tr('الشركة', 'Company')}</h3>
                <Link to={`/companies/${r.company.slug}`} className="flex items-center gap-3 transition hover:text-brand-700">
                  <Avatar src={r.company.logo} name={r.company.name} size="size-12" className="rounded-2xl" />
                  <span className="font-semibold">{r.company.name}</span>
                </Link>
                {r.technician && <p className="mt-3 flex items-center gap-2 text-[15px] text-slate-700">{r.technician.avatar ? <UserAvatar user={r.technician} size="size-8" /> : <HardHat className="size-4.5 text-brand-600" />} {tr(`الفني: ${r.technician.name}`, `Technician: ${r.technician.name}`)}{r.technician.identityVerified && <IdentityBadge />}{r.technician.ratingCount > 0 && <span className="inline-flex items-center gap-1 text-sm font-semibold text-amber-700"><Star className="size-3.5 fill-current" aria-hidden="true" />{formatNumber(r.technician.rating, locale)} <span className="font-normal text-slate-500">({formatNumber(r.technician.ratingCount, locale)})</span></span>}</p>}
                <div className="mt-4 flex flex-wrap gap-2">
                  {r.company.whatsapp && (
                    <Button href={whatsappHref(r.company.whatsapp, tr(`السلام عليكم، بخصوص طلبي ${r.ref} على فزعة`, `Hello, about my Fazaa request ${r.ref}`))} target="_blank" rel="noopener noreferrer" variant="whatsapp">
                      <MessageCircle className="size-4.5" /> {tr('واتساب', 'WhatsApp')}
                    </Button>
                  )}
                  {r.company.phone && <Button href={telHref(r.company.phone)} variant="secondary"><PhoneCall className="size-4.5" /> {tr('اتصال', 'Call')}</Button>}
                </div>
                {side === 'customer' && !['rejected', 'cancelled'].includes(r.status) && <ShareTracking r={r} onChange={(shareUrl) => qc.setQueryData(['request', ref], (old) => old && { ...old, request: { ...old.request, shareUrl } })} />}
              </>
            )}
          </section>

          <section className="panel p-5 sm:p-6" data-animate>
            <h3 className="mb-4 font-bold">{tr('سجل الطلب', 'History')}</h3>
            <ol className="relative space-y-4 ps-6 before:absolute before:inset-y-1.5 before:start-[7px] before:w-0.5 before:rounded-full before:bg-[var(--line)]">
              {[...r.events].reverse().map((e, i) => (
                <li key={i} className="timeline-item relative" style={{ '--i': i }}>
                  <span className={cx('absolute -start-6 top-1 size-4 rounded-full ring-4 ring-[var(--surface)]', i === 0 ? 'bg-brand-600' : 'bg-slate-300')} aria-hidden="true" />
                  <p className="text-[15px] font-semibold text-slate-900">{statusLabel(e.status, tr)}</p>
                  <p className="text-xs text-slate-500">{formatDateTime(e.createdAt, locale)}</p>
                  {e.note && <p className="mt-1 rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-700">{eventNote(e, tr, locale)}</p>}
                </li>
              ))}
            </ol>
          </section>
        </div>
      </div>

      {r.review && editingReview ? (
        <ReviewForm
          refCode={r.ref}
          existing={r.review}
          onCancel={() => setEditingReview(false)}
          onDone={() => {
            setEditingReview(false);
            qc.invalidateQueries({ queryKey: ['request', ref] });
            toast.success(tr('انحفظ تعديل تقييمك', 'Your review was updated'));
          }}
        />
      ) : r.review && (
        <section className="panel p-5 sm:p-6">
          <h3 className="mb-2 flex items-center gap-2 font-bold"><BadgeCheck className="size-5 text-emerald-600" /> {tr('التقييم', 'Review')}</h3>
          <Stars value={r.review.rating} size="size-5" />
          {r.review.comment && <p className="mt-2 leading-relaxed text-slate-700">{r.review.comment}</p>}
          <ReviewPhotos photos={r.review.photos} />
          {r.review.reply && <p className="mt-3 rounded-2xl bg-brand-50 p-3.5 text-[15px] ring-1 ring-brand-100"><span className="font-semibold">{tr('رد الشركة: ', 'Reply: ')}</span>{r.review.reply}</p>}
          {r.review.canEdit && (
            <Button variant="ghost" size="sm" className="mt-3" onClick={() => setEditingReview(true)}>
              {tr('الشركة صلّحت المشكلة؟ عدّل تقييمك', 'Did the company fix it? Edit your review')}
            </Button>
          )}
        </section>
      )}

      {action === 'accepted' && side === 'company' ? (
        <Modal
          open
          onClose={() => setAction(null)}
          title={tr('اقبل الطلب', 'Accept the request')}
          footer={
            <>
              <Button variant="secondary" onClick={() => setAction(null)}>{tr('رجوع', 'Back')}</Button>
              <Button loading={busy} onClick={runAction}>{appt.date ? tr('اقبل وحدد الموعد', 'Accept & set the visit') : tr('اقبل الطلب', 'Accept')}</Button>
            </>
          }
        >
          <div className="space-y-4">
            <p className="text-[15px] text-slate-700">{tr('حدد موعد الزيارة الحين (اختياري) — يوصل العميل على طول ويدخل تقويم مواعيدك.', 'Set the visit time now (optional) — the customer is notified and it goes into your calendar.')}</p>
            <AppointmentFields value={appt} onChange={setAppt} />
          </div>
        </Modal>
      ) : action && ['rejected', 'cancelled'].includes(action) ? (
        <Modal
          open
          onClose={() => setAction(null)}
          title={actionLabels[action][0]}
          footer={
            <>
              <Button variant="secondary" onClick={() => setAction(null)}>{tr('رجوع', 'Back')}</Button>
              <Button variant="danger" loading={busy} onClick={runAction} disabled={side === 'customer' && action === 'cancelled' && !cancelReason}>{tr('تأكيد', 'Confirm')}</Button>
            </>
          }
        >
          {side === 'customer' && action === 'cancelled' && (
            <div className="mb-4 space-y-3">
              {r.lateCancel && (
                <Alert tone="warning">{tr('باقي على موعدك أقل من 24 ساعة — الإلغاء الحين يعتبر "إلغاء متأخر"، و3 إلغاءات متأخرة توقف الحجز الفوري عن حسابك 30 يوم.', 'Your visit is less than 24 hours away — cancelling now counts as a late cancellation; 3 of them pause instant booking for 30 days.')}</Alert>
              )}
              <CancelReasons value={cancelReason} onChange={setCancelReason} />
            </div>
          )}
          <TextArea
            label={side === 'customer' && action === 'cancelled' ? tr('تفاصيل (اختياري)', 'Details (optional)') : tr('السبب (اختياري، يطلع للطرف الثاني)', 'Reason (optional, visible to the other party)')}
            rows={3}
            maxLength={500}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          {side === 'company' && <SavedReplyChips className="mt-2" onPick={(text) => setNote(text.slice(0, 500))} />}
        </Modal>
      ) : (
        <ConfirmModal
          open={!!action}
          onClose={() => setAction(null)}
          onConfirm={runAction}
          loading={busy}
          tone="primary"
          title={action ? actionLabels[action][0] : ''}
          message={
            action === 'accepted'
              ? tr('بعد القبول بيطلع لك رقم جوال العميل وعنوانه، وبيوصله إشعار بذلك.', "After accepting you'll see the customer's phone and address.")
              : action === 'completed'
                ? tr('بنطلب من العميل يقيّم الخدمة بعد تأكيد الإنجاز.', 'The customer will be asked to review.')
                : tr('تبي تحدّث حالة الطلب؟', 'Update the request status?')
          }
        />
      )}
      {rescheduleOpen && (
        <RescheduleModal
          r={r}
          onClose={() => setRescheduleOpen(false)}
          onSaved={(res, direct) => {
            qc.setQueryData(['request', ref], res);
            toast.success(direct ? tr('غيّرنا الموعد وبلّغنا الشركة', 'Time changed and the company was told') : tr('أرسلنا الموعد الجديد للشركة. بيوصلك ردها.', 'Sent to the company — you’ll get their answer.'));
          }}
        />
      )}
      {onWayOpen && <OnTheWayModal r={r} onClose={() => setOnWayOpen(false)} onSaved={(res) => { qc.setQueryData(['request', ref], res); toast.success(tr('بلّغنا العميل إنك في الطريق', 'The customer knows you’re on the way')); }} />}
      {apptOpen && <AppointmentModal r={r} onClose={() => setApptOpen(false)} onSaved={(res) => { qc.setQueryData(['request', ref], res); toast.success(tr('حفظنا الموعد وبلّغنا العميل', 'Saved and the customer was notified')); }} />}
    </div>
  );
}
