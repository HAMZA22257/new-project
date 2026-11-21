import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ShieldCheck, ShieldAlert, CalendarCheck2, CheckCircle2 } from 'lucide-react';
import { Alert, Button, ErrorAlert, Modal, Segmented, TextArea, TextField } from './ui.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useToast } from '../lib/toast.jsx';
import { get, patch, post } from '../lib/api.js';
import { errorMessage } from '../lib/messages.js';
import { formatDate, formatDateTime } from '../lib/format.js';

/*
  "ضمان فزعة": شارة في البطاقة وصفحة الشركة، وقسم في صفحة الطلب:
  العميل يطلب الضمان بضغطة ← الشركة تحدد زيارة مجانية أو تعتذر خلال 48 ساعة ← العميل يأكد إنها انحلت.
*/

const SLOT = { morning: ['الصبح', 'Morning'], afternoon: ['العصر', 'Afternoon'], evening: ['المسا', 'Evening'] };

function ClaimModal({ r, onClose, onUpdated }) {
  const { tr } = useI18n();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  async function submit() {
    setBusy(true);
    setError(null);
    try {
      onUpdated(await post(`/requests/${r.ref}/warranty`, { reason }));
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
      title={tr('اطلب الضمان', 'Claim the guarantee')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{tr('إلغاء', 'Cancel')}</Button>
          <Button onClick={submit} loading={busy} disabled={reason.trim().length < 5}>{tr('أرسل للشركة', 'Send to the company')}</Button>
        </>
      }
    >
      <p className="mb-3 text-slate-600">{tr('اكتب وش اللي رجع بالضبط. الشركة لازم ترد خلال 48 ساعة وتحدد زيارة مجانية.', 'Describe what came back. The company must reply within 48 hours with a free visit.')}</p>
      <TextArea label={tr('وش المشكلة؟', 'What’s wrong?')} rows={4} maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={tr('مثلًا: المكيف رجع يسرّب ماء من يومين', 'e.g. The AC started leaking again two days ago')} />
      <ErrorAlert error={error} className="mt-3" />
    </Modal>
  );
}

function RespondModal({ r, mode, onClose, onUpdated }) {
  const { tr } = useI18n();
  const today = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);
  const max = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
  const claim = r.warranty.claim;
  const [v, setV] = useState({ date: claim.visitDate || '', time: claim.visitTime || 'morning', note: mode === 'schedule' ? claim.companyNote || '' : '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const valid = mode === 'schedule' ? v.date >= today && v.date <= max : v.note.trim().length >= 5;
  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const body = mode === 'schedule' ? { action: 'schedule', date: v.date, time: v.time, note: v.note || undefined } : { action: 'decline', note: v.note };
      onUpdated(await post(`/requests/${r.ref}/warranty/respond`, body));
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
      title={mode === 'schedule' ? tr('حدد زيارة ضمان مجانية', 'Schedule a free guarantee visit') : tr('الاعتذار عن الضمان', 'Decline the guarantee')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{tr('إلغاء', 'Cancel')}</Button>
          <Button onClick={submit} loading={busy} disabled={!valid} variant={mode === 'schedule' ? 'primary' : 'danger'}>
            {mode === 'schedule' ? tr('أرسل الموعد للعميل', 'Send to the customer') : tr('أرسل الاعتذار', 'Send')}
          </Button>
        </>
      }
    >
      {mode === 'schedule' ? (
        <div className="space-y-3">
          <TextField type="date" label={tr('يوم الزيارة', 'Visit day')} min={today} max={max} value={v.date} onChange={(e) => setV({ ...v, date: e.target.value })} />
          <div>
            <p className="label">{tr('الوقت', 'Time')}</p>
            <Segmented value={v.time} onChange={(time) => setV({ ...v, time })} options={Object.entries(SLOT).map(([value, l]) => ({ value, label: tr(...l) }))} />
          </div>
          <TextArea label={tr('ملاحظة للعميل (اختياري)', 'Note for the customer (optional)')} rows={2} maxLength={500} value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} />
        </div>
      ) : (
        <>
          <Alert tone="warning" className="mb-3">{tr('العميل يشوف سببك. اعتذر بس لو المشكلة فعلًا مو من شغلك (مثلًا عطل جديد في قطعة ثانية).', 'The customer sees your reason. Only decline if the issue really isn’t from your work.')}</Alert>
          <TextArea label={tr('السبب', 'Reason')} rows={3} maxLength={500} value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} />
        </>
      )}
      <ErrorAlert error={error} className="mt-3" />
    </Modal>
  );
}

/** قسم الضمان في صفحة الطلب (للعميل والشركة) */
export function WarrantyBox({ r, side, onUpdated }) {
  const { tr, locale } = useI18n();
  const toast = useToast();
  const [modal, setModal] = useState(null);
  const [busy, setBusy] = useState(false);
  const w = r.warranty;
  const claim = w.claim;
  const done = (res, msg) => {
    onUpdated(res);
    if (msg) toast.success(msg);
  };
  async function resolve() {
    setBusy(true);
    try {
      done(await post(`/requests/${r.ref}/warranty/resolve`), tr('الحمد لله! قفلنا طلب الضمان', 'Great! Guarantee claim closed'));
    } catch (err) {
      toast.error(errorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  }
  const findOther = r.service?.slug && (
    <Button variant="secondary" size="sm" to={`/search?service=${r.service.slug}`}>{tr('دوّر على شركة ثانية', 'Find another company')}</Button>
  );
  const until = w.until && formatDate(w.until, locale);
  let body;
  if (!claim) {
    body = w.canClaim ? (
      <div className="flex flex-wrap items-center gap-3">
        <p className="min-w-0 flex-1 basis-56 text-slate-700">
          {side === 'customer'
            ? tr(`شغلك عليه ضمان ${w.days} يوم لين ${until}. المشكلة رجعت؟ الشركة ترجع تصلحها مجانًا.`, `Your job has a ${w.days}-day guarantee until ${until}. Problem back? The company fixes it free.`)
            : tr(`عليه ضمان ${w.days} يوم لين ${until}.`, `${w.days}-day guarantee until ${until}.`)}
        </p>
        {side === 'customer' && <Button size="sm" onClick={() => setModal('claim')}>{tr('المشكلة رجعت — اطلب الضمان', 'Problem’s back — claim')}</Button>}
      </div>
    ) : (
      <p className="text-slate-600">{w.until && new Date(w.until) > new Date() ? tr(`عليه ضمان ${w.days} يوم لين ${until}.`, `${w.days}-day guarantee until ${until}.`) : tr(`انتهى الضمان في ${until}.`, `The guarantee ended on ${until}.`)}</p>
    );
  } else if (claim.status === 'open') {
    body =
      side === 'customer' ? (
        <p className="text-slate-700">{tr(`أرسلنا طلب الضمان للشركة — لازم ترد قبل ${formatDateTime(claim.respondBy, locale)}.`, `Claim sent — the company must reply before ${formatDateTime(claim.respondBy, locale)}.`)}</p>
      ) : (
        <div className="space-y-3">
          <Alert tone="warning" title={tr('العميل طلب الضمان', 'The customer claimed the guarantee')}>
            «{claim.reason}» — {tr(`رد قبل ${formatDateTime(claim.respondBy, locale)} وإلا تنحسب عليك في درجة فزعة.`, `Reply before ${formatDateTime(claim.respondBy, locale)} or it counts against your Fazaa score.`)}
          </Alert>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => setModal('schedule')}><CalendarCheck2 className="size-4" /> {tr('حدد زيارة مجانية', 'Schedule a free visit')}</Button>
            <Button size="sm" variant="secondary" onClick={() => setModal('decline')}>{tr('اعتذر', 'Decline')}</Button>
          </div>
        </div>
      );
  } else if (claim.status === 'scheduled') {
    body = (
      <div className="space-y-3">
        <p className="flex items-center gap-2 font-semibold text-slate-800">
          <CalendarCheck2 className="size-4.5 text-brand-600" />
          {tr(`زيارة ضمان مجانية يوم ${formatDate(claim.visitDate, locale)} ${SLOT[claim.visitTime]?.[0] || ''}`, `Free guarantee visit on ${formatDate(claim.visitDate, locale)} (${SLOT[claim.visitTime]?.[1] || ''})`)}
        </p>
        {claim.companyNote && <p className="text-slate-600">«{claim.companyNote}»</p>}
        {side === 'customer' ? (
          <Button size="sm" onClick={resolve} loading={busy}><CheckCircle2 className="size-4" /> {tr('انحلت المشكلة', 'It’s fixed')}</Button>
        ) : (
          <Button size="sm" variant="secondary" onClick={() => setModal('schedule')}>{tr('غيّر الموعد', 'Change the visit')}</Button>
        )}
      </div>
    );
  } else if (claim.status === 'declined') {
    body = (
      <div className="space-y-3">
        <p className="text-slate-700">{side === 'customer' ? tr('الشركة اعتذرت عن الضمان:', 'The company declined:') : tr('اعتذرت عن الضمان:', 'You declined:')} «{claim.companyNote}»</p>
        {side === 'customer' && findOther}
      </div>
    );
  } else if (claim.status === 'resolved') {
    body = <p className="flex items-center gap-2 font-semibold text-brand-700"><CheckCircle2 className="size-4.5" /> {tr('انحلت مشكلة الضمان', 'Guarantee issue resolved')}</p>;
  } else {
    body = (
      <div className="space-y-3">
        <p className="flex items-center gap-2 text-red-700">
          <ShieldAlert className="size-4.5" />
          {side === 'customer' ? tr('الشركة ما ردّت خلال 48 ساعة — انحسبت عليها في درجة فزعة.', 'The company didn’t reply within 48 hours — it counts against its Fazaa score.') : tr('ما رديت على طلب الضمان خلال 48 ساعة.', 'You didn’t reply within 48 hours.')}
        </p>
        {side === 'customer' && findOther}
      </div>
    );
  }
  return (
    <section className="panel p-5 sm:p-6">
      <h2 className="mb-3 flex items-center gap-2 text-lg font-bold">
        <ShieldCheck className="size-5 text-brand-600" /> {tr('ضمان فزعة', 'Fazaa guarantee')}
      </h2>
      {body}
      {modal === 'claim' && <ClaimModal r={r} onClose={() => setModal(null)} onUpdated={(res) => done(res, tr('أرسلنا طلب الضمان للشركة', 'Claim sent to the company'))} />}
      {(modal === 'schedule' || modal === 'decline') && <RespondModal r={r} mode={modal} onClose={() => setModal(null)} onUpdated={(res) => done(res, tr('انرسل للعميل', 'Sent to the customer'))} />}
    </section>
  );
}

/** إعداد الشركة: كم يوم تضمن شغلك */
export function WarrantySetting() {
  const { tr, locale } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const { data } = useQuery({ queryKey: ['my-company'], queryFn: () => get('/company') });
  const value = data?.company?.warrantyDays ?? 0;
  async function change(v) {
    try {
      await patch('/company', { warrantyDays: Number(v) });
      qc.invalidateQueries({ queryKey: ['my-company'] });
      toast.success(Number(v) ? tr('تمام! الشارة تطلع في بطاقتك وصفحتك', 'Saved — the badge now shows on your profile') : tr('انحفظ', 'Saved'));
    } catch (err) {
      toast.error(errorMessage(err, locale));
    }
  }
  return (
    <section className="panel p-4 sm:p-5">
      <div className="flex flex-wrap items-start gap-4">
        <ShieldCheck className="mt-0.5 size-7 shrink-0 text-brand-600" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="font-bold">{tr('ضمان فزعة على شغلك', 'Fazaa guarantee on your work')}</p>
          <p className="text-sm text-slate-600">
            {tr(
              'العملاء يختارون اللي يضمن شغله أكثر. لو المشكلة رجعت خلال المدة، العميل يطلب الضمان من صفحة الطلب وترد خلال 48 ساعة بزيارة مجانية.',
              'Customers prefer companies that guarantee their work. If the problem returns within the period, the customer claims it and you reply within 48 hours with a free visit.'
            )}
          </p>
        </div>
      </div>
      <Segmented
        className="mt-3"
        value={String(value)}
        onChange={change}
        options={[0, 7, 14, 30, 60, 90].map((d) => ({ value: String(d), label: d ? tr(`${d} يوم`, `${d} days`) : tr('بدون', 'None') }))}
      />
      {value > 0 && (
        <p className="mt-2 text-sm text-slate-500">
          {tr('الطلبات اللي تخلص من الحين عليها الضمان. ', 'Jobs completed from now on are covered. ')}
          <Link to="/fazaa-score" className="font-semibold text-brand-700 hover:underline">{tr('تجاهل طلب ضمان ينزّل درجة فزعة', 'Ignoring a claim lowers your Fazaa score')}</Link>
        </p>
      )}
    </section>
  );
}
