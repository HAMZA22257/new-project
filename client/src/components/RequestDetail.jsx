import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { PhoneCall, MessageCircle, MapPin, Calendar, Clock, Lock, ArrowRight, ArrowLeft, BadgeCheck } from 'lucide-react';
import { Alert, Avatar, Button, ConfirmModal, ErrorAlert, Modal, PageLoader, StarInput, Stars, TextArea, useForm } from './ui.jsx';
import { RequestStatus, RequestSteps, statusLabel } from './Dashboard.jsx';
import NotFound from '../pages/NotFound.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useCatalog } from '../lib/catalog.js';
import { useToast } from '../lib/toast.jsx';
import { get, post } from '../lib/api.js';
import { errorMessage } from '../lib/messages.js';
import { displayPhone, formatDate, formatDateTime, telHref, whatsappHref } from '../lib/format.js';
import { usePageTitle } from '../lib/usePageTitle.js';

const TIME = { morning: ['صباحًا', 'Morning'], afternoon: ['بعد الظهر', 'Afternoon'], evening: ['مساءً', 'Evening'], any: ['أي وقت', 'Any time'] };

function ReviewForm({ refCode, onDone }) {
  const { tr } = useI18n();
  const f = useForm({ quality: 0, punctuality: 0, conduct: 0, value: 0, comment: '' });
  const complete = f.values.quality && f.values.punctuality && f.values.conduct && f.values.value;
  async function submit(e) {
    e.preventDefault();
    const ok = await f.submit((v) => post(`/requests/${refCode}/review`, v));
    if (ok) onDone();
  }
  return (
    <form onSubmit={submit} className="card space-y-5 border-accent-400/40 p-5">
      <div>
        <h2 className="text-lg font-bold">{tr('قيّم الخدمة', 'Rate the service')}</h2>
        <p className="text-sm text-slate-600">{tr('تقييمك يظهر للعامة مع اسمك الأول فقط، ويساعد غيرك على الاختيار.', 'Shown publicly with your first name only.')}</p>
      </div>
      <ErrorAlert error={f.error} />
      <div className="grid gap-4 sm:grid-cols-2">
        <StarInput label={tr('جودة الخدمة', 'Quality')} value={f.values.quality} onChange={f.set('quality')} />
        <StarInput label={tr('الالتزام بالموعد', 'Punctuality')} value={f.values.punctuality} onChange={f.set('punctuality')} />
        <StarInput label={tr('التعامل', 'Conduct')} value={f.values.conduct} onChange={f.set('conduct')} />
        <StarInput label={tr('السعر مقابل الخدمة', 'Value for money')} value={f.values.value} onChange={f.set('value')} />
      </div>
      <TextArea label={tr('تعليقك (اختياري)', 'Comment (optional)')} rows={3} maxLength={1500} value={f.values.comment} onChange={f.set('comment')} error={f.errors.comment} />
      <Button type="submit" loading={f.submitting} disabled={!complete}>{tr('نشر التقييم', 'Publish review')}</Button>
    </form>
  );
}

export default function RequestDetail({ side }) {
  const { ref } = useParams();
  const { tr, L, locale, isAr } = useI18n();
  const { cityById } = useCatalog();
  const qc = useQueryClient();
  const toast = useToast();
  const { data, isLoading, error } = useQuery({ queryKey: ['request', ref], queryFn: () => get(`/requests/${ref}`) });
  const [action, setAction] = useState(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const Back = isAr ? ArrowRight : ArrowLeft;
  usePageTitle(tr(`الطلب ${ref}`, `Request ${ref}`));

  if (isLoading) return <PageLoader />;
  if (error?.status === 404) return <NotFound />;
  if (error) return <ErrorAlert error={error} />;
  const r = data.request;
  const city = cityById(r.cityId);
  const backTo = side === 'company' ? '/company/requests' : '/account/requests';

  async function runAction() {
    setBusy(true);
    try {
      const res = await post(`/requests/${r.ref}/status`, { status: action, note: note.trim() || null });
      qc.setQueryData(['request', ref], res);
      qc.invalidateQueries({ queryKey: ['requests'] });
      qc.invalidateQueries({ queryKey: ['me'] });
      toast.success(tr(`تم تحديث حالة الطلب: ${statusLabel(action, tr)}`, `Request updated: ${statusLabel(action, tr)}`));
      setAction(null);
      setNote('');
    } catch (err) {
      toast.error(errorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  }

  const actionLabels = {
    accepted: [tr('قبول الطلب', 'Accept'), 'primary'],
    rejected: [tr('رفض الطلب', 'Decline'), 'danger-soft'],
    in_progress: [tr('بدء التنفيذ', 'Start work'), 'primary'],
    completed: [tr('تم الإنجاز', 'Mark completed'), 'primary'],
    cancelled: [tr('إلغاء الطلب', 'Cancel request'), 'danger-soft'],
  };

  return (
    <div className="space-y-5">
      <Link to={backTo} className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-brand-700">
        <Back className="size-4" /> {tr('كل الطلبات', 'All requests')}
      </Link>

      <div className="card p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-sm text-slate-500">{tr('رقم الطلب', 'Request')} <bdi className="font-mono font-semibold text-slate-700">{r.ref}</bdi></p>
            <h2 className="mt-1 text-xl font-bold">
              {L(r.service)}
              {r.serviceType && <span className="text-slate-500"> · {L(r.serviceType)}</span>}
            </h2>
            <p className="text-sm text-slate-500">{formatDateTime(r.createdAt, locale)}</p>
          </div>
          <RequestStatus status={r.status} />
        </div>
        <div className="mt-6">
          <RequestSteps status={r.status} reviewed={!!r.review} />
        </div>
        {(r.status === 'rejected' || r.status === 'cancelled') && (
          <Alert tone="warning" className="mt-5">
            {r.status === 'rejected' ? tr('اعتذرت الشركة عن هذا الطلب.', 'The company declined this request.') : tr('تم إلغاء هذا الطلب.', 'This request was cancelled.')}
          </Alert>
        )}
        {r.allowedActions.length > 0 && (
          <div className="mt-6 flex flex-wrap gap-2 border-t border-slate-100 pt-5">
            {r.allowedActions.map((a) => (
              <Button key={a} variant={actionLabels[a][1]} onClick={() => setAction(a)}>{actionLabels[a][0]}</Button>
            ))}
          </div>
        )}
      </div>

      {r.canReview && <ReviewForm refCode={r.ref} onDone={() => { qc.invalidateQueries({ queryKey: ['request', ref] }); toast.success(tr('شكرًا! تم نشر تقييمك.', 'Thanks! Your review is live.')); }} />}

      <div className="grid gap-5 md:grid-cols-2">
        <section className="card p-5">
          <h3 className="mb-3 font-bold">{tr('تفاصيل الطلب', 'Details')}</h3>
          <p className="whitespace-pre-line text-slate-700">{r.details}</p>
          <div className="mt-4 space-y-2 text-[15px]">
            <div className="flex items-start gap-2">
              <MapPin className="mt-1 size-4 shrink-0 text-slate-400" />
              <span>
                {[L(city), r.district].filter(Boolean).join(' — ')}
                {r.address && <span className="block text-slate-600">{r.address}</span>}
                {r.contactHidden && <span className="block text-sm text-slate-500">{tr('العنوان التفصيلي يظهر بعد قبول الطلب', 'Full address shown after acceptance')}</span>}
              </span>
            </div>
            {r.preferredDate && (
              <div className="flex items-center gap-2"><Calendar className="size-4 text-slate-400" /><span>{formatDate(r.preferredDate, locale)}</span></div>
            )}
            <div className="flex items-center gap-2"><Clock className="size-4 text-slate-400" /><span>{tr(...TIME[r.preferredTime || 'any'])}</span></div>
          </div>
          {r.attachments.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-2">
              {r.attachments.map((src) => (
                <a key={src} href={src} target="_blank" rel="noopener noreferrer">
                  <img src={src} alt={tr('صورة مرفقة', 'Attachment')} className="size-24 rounded-xl object-cover ring-1 ring-slate-200" loading="lazy" />
                </a>
              ))}
            </div>
          )}
        </section>

        <section className="card p-5">
          {side === 'company' ? (
            <>
              <h3 className="mb-3 font-bold">{tr('العميل', 'Customer')}</h3>
              <p className="font-semibold">{r.customer?.name}</p>
              {r.contactPhone ? (
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button href={telHref(r.contactPhone)} variant="secondary"><PhoneCall className="size-4.5" /> <bdi dir="ltr">{displayPhone(r.contactPhone)}</bdi></Button>
                  <Button href={whatsappHref(r.contactPhone, tr(`مرحبًا، بخصوص طلبك ${r.ref} على صلّح`, `Hello, about your Sallah request ${r.ref}`))} target="_blank" rel="noopener noreferrer" variant="whatsapp">
                    <MessageCircle className="size-4.5" /> {tr('واتساب', 'WhatsApp')}
                  </Button>
                </div>
              ) : (
                <p className="mt-3 flex items-start gap-2 rounded-xl bg-slate-50 p-3 text-sm text-slate-600">
                  <Lock className="mt-0.5 size-4 shrink-0" />
                  {tr('لحماية خصوصية العميل، يظهر رقم الجوال والعنوان بعد قبولك للطلب.', "For privacy, the customer's phone and address appear after you accept.")}
                </p>
              )}
            </>
          ) : (
            <>
              <h3 className="mb-3 font-bold">{tr('الشركة', 'Company')}</h3>
              <Link to={`/companies/${r.company.slug}`} className="flex items-center gap-3 hover:text-brand-700">
                <Avatar src={r.company.logo} name={r.company.name} size="size-12" />
                <span className="font-semibold">{r.company.name}</span>
              </Link>
              <div className="mt-4 flex flex-wrap gap-2">
                {r.company.phone && <Button href={telHref(r.company.phone)} variant="secondary"><PhoneCall className="size-4.5" /> {tr('اتصال', 'Call')}</Button>}
                {r.company.whatsapp && (
                  <Button href={whatsappHref(r.company.whatsapp, tr(`مرحبًا، بخصوص طلبي ${r.ref} على صلّح`, `Hello, about my Sallah request ${r.ref}`))} target="_blank" rel="noopener noreferrer" variant="whatsapp">
                    <MessageCircle className="size-4.5" /> {tr('واتساب', 'WhatsApp')}
                  </Button>
                )}
              </div>
            </>
          )}
          <h3 className="mb-2 mt-6 font-bold">{tr('سجل الطلب', 'History')}</h3>
          <ol className="space-y-2 border-s-2 border-slate-200 ps-4">
            {r.events.map((e, i) => (
              <li key={i} className="text-sm">
                <span className="font-semibold">{statusLabel(e.status, tr)}</span>
                <span className="text-slate-500"> · {formatDateTime(e.createdAt, locale)}</span>
                {e.note && <p className="text-slate-700">{e.note}</p>}
              </li>
            ))}
          </ol>
        </section>
      </div>

      {r.review && (
        <section className="card p-5">
          <h3 className="mb-2 flex items-center gap-2 font-bold"><BadgeCheck className="size-5 text-emerald-600" /> {tr('التقييم', 'Review')}</h3>
          <Stars value={r.review.rating} size="size-5" />
          {r.review.comment && <p className="mt-2 text-slate-700">{r.review.comment}</p>}
          {r.review.reply && <p className="mt-3 rounded-xl bg-brand-50 p-3 text-[15px]"><span className="font-semibold">{tr('رد الشركة: ', 'Reply: ')}</span>{r.review.reply}</p>}
        </section>
      )}

      {action && ['rejected', 'cancelled'].includes(action) ? (
        <Modal
          open
          onClose={() => setAction(null)}
          title={actionLabels[action][0]}
          footer={
            <>
              <Button variant="secondary" onClick={() => setAction(null)}>{tr('رجوع', 'Back')}</Button>
              <Button variant="danger" loading={busy} onClick={runAction}>{tr('تأكيد', 'Confirm')}</Button>
            </>
          }
        >
          <TextArea label={tr('السبب (اختياري، يظهر للطرف الآخر)', 'Reason (optional, visible to the other party)')} rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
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
              ? tr('بعد القبول سيظهر لك رقم جوال العميل وعنوانه، وسيصله إشعار بذلك.', "After accepting you'll see the customer's phone and address.")
              : action === 'completed'
                ? tr('سيُطلب من العميل تقييم الخدمة بعد تأكيد الإنجاز.', 'The customer will be asked to review.')
                : tr('هل تريد تحديث حالة الطلب؟', 'Update the request status?')
          }
        />
      )}
    </div>
  );
}
