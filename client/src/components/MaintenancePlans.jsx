import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarClock, CalendarSync, Pause, Pencil, Play, Plus, Repeat, Trash2, X } from 'lucide-react';
import { Button, ConfirmModal, ErrorAlert, Modal, TextArea, TextField, cx, useForm } from './ui.jsx';
import { Picker } from './Picker.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useCatalog } from '../lib/catalog.js';
import { useToast } from '../lib/toast.jsx';
import { del, get, patch, post } from '../lib/api.js';
import { errorMessage } from '../lib/messages.js';
import { formatDate, formatNumber, formatPrice } from '../lib/format.js';

/*
  باقات الصيانة السنوية + الطلبات المتكررة:
    PlansEditor: الشركة تضيف باقاتها (عدد زيارات بالسنة بسعر واحد)
    PlanCards: الباقات في صفحة الشركة، والعميل يشترك بضغطة
    ScheduleBox: في صفحة الطلب — "كرّر الطلب تلقائيًا"، أو حالة التكرار/الباقة مع إيقاف ورجوع
*/
const VISITS = [2, 3, 4, 6, 12];
const everyLabel = (days, tr) =>
  ({
    14: tr('كل أسبوعين', 'Every 2 weeks'),
    30: tr('كل شهر', 'Every month'),
    60: tr('كل شهرين', 'Every 2 months'),
    90: tr('كل 3 شهور', 'Every 3 months'),
    180: tr('كل 6 شهور', 'Every 6 months'),
    365: tr('كل سنة', 'Every year'),
  })[days] || tr(`كل ${days} يوم`, `Every ${days} days`);

/** الباقات في صفحة الشركة العامة */
export function PlanCards({ plans, onSubscribe }) {
  const { tr, locale } = useI18n();
  const { serviceById } = useCatalog();
  const { L } = useI18n();
  return (
    <section id="plans" className="panel scroll-mt-36 p-5 sm:p-7" data-reveal>
      <h2 className="flex items-center gap-2 text-xl font-bold"><CalendarSync className="size-5.5 text-brand-600" /> {tr('باقات الصيانة السنوية', 'Annual maintenance plans')}</h2>
      <p className="mt-1 text-[0.9375rem] text-slate-600">{tr('اشترك مرة وحدة، والزيارات تنطلب لك تلقائيًا على مدار السنة.', 'Subscribe once — visits are booked for you automatically through the year.')}</p>
      <ul className="mt-5 grid gap-3 sm:grid-cols-2">
        {plans.map((p) => {
          const svc = serviceById(p.serviceId);
          return (
            <li key={p.id} className="flex flex-col rounded-[22px] bg-[var(--mist)] p-4 ring-1 ring-[var(--line)]">
              <p className="text-sm text-slate-500">{svc ? L(svc) : ''}</p>
              <p className="mt-0.5 text-lg font-bold">{p.title}</p>
              <p className="mt-1 text-[0.9375rem] text-slate-700">{tr(`${formatNumber(p.visits, locale)} زيارات في السنة — زيارة كل ${formatNumber(Math.round(12 / p.visits), locale)} شهور تقريبًا`, `${p.visits} visits a year`)}</p>
              {p.notes && <p className="mt-1.5 text-sm text-slate-600">{p.notes}</p>}
              <div className="mt-auto flex items-end justify-between gap-3 pt-4">
                <p>
                  <b className="text-2xl font-extrabold tabular-nums text-brand-800">{formatPrice(p.price, locale)}</b>
                  <span className="block text-xs text-slate-500">{tr(`يعني ${formatPrice(Math.round(p.price / p.visits), locale)} للزيارة`, `${formatPrice(Math.round(p.price / p.visits), locale)} per visit`)}</span>
                </p>
                {onSubscribe && <Button onClick={() => onSubscribe(p)}>{tr('اشترك', 'Subscribe')}</Button>}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** الشركة: إدارة باقاتها (في صفحة الخدمات والأسعار) */
export function PlansEditor({ offerings }) {
  const { tr, L, locale } = useI18n();
  const { serviceById } = useCatalog();
  const qc = useQueryClient();
  const toast = useToast();
  const { data } = useQuery({ queryKey: ['my-plans'], queryFn: () => get('/company/plans') });
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const plans = data?.plans || [];
  const serviceIds = [...new Set(offerings.map((o) => o.serviceId))];
  if (!serviceIds.length) return null;
  const refresh = () => qc.invalidateQueries({ queryKey: ['my-plans'] });

  return (
    <section className="panel p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="flex items-center gap-2 font-bold"><CalendarSync className="size-5 text-brand-600" /> {tr('باقات الصيانة السنوية', 'Annual maintenance plans')}</h2>
          <p className="mt-1 text-sm text-slate-600">{tr('مثل: "صيانة مكيفات — 4 زيارات بالسنة". العميل يشترك مرة، والزيارات توصلك كطلبات تلقائيًا في وقتها.', 'E.g. "AC maintenance — 4 visits a year". Customers subscribe once and each visit arrives as a request on time.')}</p>
        </div>
        {plans.length < 10 && <Button variant="secondary" onClick={() => setEditing('new')}><Plus className="size-4.5" /> {tr('أضف باقة', 'Add plan')}</Button>}
      </div>
      {plans.length > 0 && (
        <ul className="mt-4 space-y-2">
          {plans.map((p) => {
            const svc = serviceById(p.serviceId);
            return (
              <li key={p.id} className={cx('flex flex-wrap items-center gap-3 rounded-2xl px-4 py-3 ring-1 ring-[var(--line)]', p.active ? 'bg-[var(--mist)]' : 'bg-[var(--surface)] opacity-70')}>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{p.title} {!p.active && <span className="text-xs text-slate-500">({tr('موقفة', 'paused')})</span>}</p>
                  <p className="text-sm text-slate-600">
                    {svc ? `${L(svc)} · ` : ''}{tr(`${formatNumber(p.visits, locale)} زيارات`, `${p.visits} visits`)} · {formatPrice(p.price, locale)}
                    {p.subscribers > 0 && ` · ${tr(`${formatNumber(p.subscribers, locale)} مشترك`, `${p.subscribers} subscribers`)}`}
                  </p>
                </div>
                <button type="button" onClick={() => setEditing(p)} className="rounded-full p-2 text-slate-500 hover:bg-[var(--mist)] hover:text-brand-700" aria-label={tr(`عدّل ${p.title}`, `Edit ${p.title}`)}><Pencil className="size-4.5" /></button>
                <button type="button" onClick={() => setDeleting(p)} className="rounded-full p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600" aria-label={tr(`احذف ${p.title}`, `Delete ${p.title}`)}><Trash2 className="size-4.5" /></button>
              </li>
            );
          })}
        </ul>
      )}
      {editing && <PlanModal plan={editing === 'new' ? null : editing} serviceIds={serviceIds} onClose={() => setEditing(null)} onSaved={() => { refresh(); setEditing(null); }} />}
      <ConfirmModal
        open={!!deleting}
        onClose={() => setDeleting(null)}
        title={tr('تحذف الباقة؟', 'Delete this plan?')}
        message={tr('المشتركين الحاليين تكمّل زياراتهم عادي، بس ما يقدر أحد جديد يشترك.', 'Current subscribers keep their visits; nobody new can subscribe.')}
        confirmLabel={tr('احذف', 'Delete')}
        onConfirm={async () => {
          try {
            await del(`/company/plans/${deleting.id}`);
            refresh();
            setDeleting(null);
          } catch (err) {
            toast.error(errorMessage(err, locale));
          }
        }}
      />
    </section>
  );
}

function PlanModal({ plan, serviceIds, onClose, onSaved }) {
  const { tr, L, locale } = useI18n();
  const { serviceById } = useCatalog();
  const f = useForm({
    serviceId: String(plan?.serviceId || serviceIds[0] || ''),
    title: plan?.title || '',
    visits: String(plan?.visits || 4),
    price: plan ? String(plan.price) : '',
    notes: plan?.notes || '',
    active: plan ? plan.active : true,
  });
  async function save(e) {
    e.preventDefault();
    const body = { serviceId: Number(f.values.serviceId), title: f.values.title, visits: Number(f.values.visits), price: Number(f.values.price), notes: f.values.notes, active: f.values.active };
    const res = await f.submit(() => (plan ? patch(`/company/plans/${plan.id}`, body) : post('/company/plans', body)));
    if (res?.plan) onSaved();
  }
  const perVisit = Number(f.values.price) > 0 ? Math.round(Number(f.values.price) / Number(f.values.visits)) : null;
  return (
    <Modal open onClose={onClose} title={plan ? tr('عدّل الباقة', 'Edit plan') : tr('باقة صيانة جديدة', 'New maintenance plan')}>
      <form onSubmit={save} className="space-y-4">
        <ErrorAlert error={f.error} />
        <Picker label={tr('الخدمة', 'Service')} value={f.values.serviceId} onChange={f.set('serviceId')} options={serviceIds.map((id) => ({ value: String(id), label: serviceById(id) ? L(serviceById(id)) : String(id) }))} />
        <TextField label={tr('اسم الباقة', 'Plan name')} value={f.values.title} onChange={f.set('title')} error={f.errors.title && tr('اكتب اسم من 3 حروف أو أكثر', 'At least 3 characters')} placeholder={tr('مثل: صيانة مكيفات سنوية', 'e.g. Yearly AC maintenance')} required maxLength={120} />
        <Picker label={tr('عدد الزيارات في السنة', 'Visits a year')} value={f.values.visits} onChange={f.set('visits')} options={VISITS.map((v) => ({ value: String(v), label: tr(`${formatNumber(v, locale)} زيارات (كل ${formatNumber(Math.round(12 / v), locale)} شهور تقريبًا)`, `${v} visits (about every ${Math.round(12 / v)} months)`) }))} />
        <TextField label={tr('سعر الباقة كاملة (ريال)', 'Full plan price (SAR)')} type="number" inputMode="decimal" min="1" max="100000" value={f.values.price} onChange={f.set('price')} error={f.errors.price && tr('اكتب سعر صحيح', 'Enter a valid price')} hint={perVisit ? tr(`يعني ${formatPrice(perVisit, locale)} للزيارة`, `${formatPrice(perVisit, locale)} per visit`) : undefined} required />
        <TextArea label={tr('وش تشمل؟ (اختياري)', "What's included? (optional)")} rows={3} maxLength={500} value={f.values.notes} onChange={f.set('notes')} />
        <label className="flex items-center gap-2 text-[0.9375rem]">
          <input type="checkbox" checked={f.values.active} onChange={f.set('active')} className="size-4.5 accent-brand-600" />
          {tr('الباقة ظاهرة للعملاء', 'Visible to customers')}
        </label>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>{tr('إلغاء', 'Cancel')}</Button>
          <Button type="submit" loading={f.submitting}>{tr('احفظ', 'Save')}</Button>
        </div>
      </form>
    </Modal>
  );
}

/** صفحة الطلب: كرّر الطلب تلقائيًا، أو حالة التكرار / الباقة */
export function ScheduleBox({ r }) {
  const { tr, locale } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const s = r.schedule;
  const refresh = () => qc.invalidateQueries({ queryKey: ['request', r.ref] });
  if (!s && !r.canSchedule) return null;

  async function setStatus(status) {
    setBusy(true);
    try {
      await patch(`/requests/schedules/${s.id}`, { status });
      refresh();
      toast.success(status === 'ended' ? tr('وقّفنا التكرار', 'Schedule stopped') : status === 'paused' ? tr('وقّفنا التكرار مؤقتًا', 'Schedule paused') : tr('رجع التكرار', 'Schedule resumed'));
    } catch (err) {
      toast.error(errorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  }

  if (!s) {
    return (
      <>
        <button type="button" onClick={() => setOpen(true)} className="link mt-4 inline-flex items-center gap-1.5 text-[0.9375rem]">
          <Repeat className="size-4.5" /> {tr('كرّر الطلب تلقائيًا مع نفس الشركة', 'Repeat this request automatically')}
        </button>
        {open && <ScheduleModal r={r} onClose={() => setOpen(false)} onSaved={() => { refresh(); setOpen(false); toast.success(tr('تمام! بنطلبها لك تلقائيًا في وقتها', 'Done! We will book it for you automatically')); }} />}
      </>
    );
  }
  const what = s.fromPlan
    ? tr(`باقة ${s.label || ''}: ${formatNumber(s.visitsMade, locale)} من ${formatNumber(s.visitsTotal, locale)} زيارات`, `Plan ${s.label || ''}: ${s.visitsMade} of ${s.visitsTotal} visits`)
    : tr(`طلب متكرر — ${everyLabel(s.everyDays, tr)}`, `Recurring — ${everyLabel(s.everyDays, tr).toLowerCase()}`);
  return (
    <div className="mt-4 rounded-2xl bg-brand-50 p-3 text-[0.9375rem] ring-1 ring-brand-100">
      <p className="flex flex-wrap items-center gap-2">
        <CalendarSync className="size-4.5 text-brand-700" />
        <span className="font-bold text-brand-900">{what}</span>
        {s.status === 'paused' && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800">{tr('موقف مؤقتًا', 'Paused')}</span>}
        {s.status === 'ended' && <span className="rounded-full bg-slate-200 px-2 py-0.5 text-xs font-bold text-slate-700">{tr('انتهى', 'Ended')}</span>}
      </p>
      {s.nextDate && s.status === 'active' && (
        <p className="mt-1 flex items-center gap-1.5 text-sm text-slate-600"><CalendarClock className="size-4" /> {tr(`الزيارة الجاية: ${formatDate(s.nextDate, locale)} (تنطلب قبلها بـ 3 أيام)`, `Next visit: ${formatDate(s.nextDate, locale)} (requested 3 days before)`)}</p>
      )}
      {s.canManage && (
        <div className="mt-2 flex flex-wrap gap-3 text-sm">
          {s.status === 'active' ? (
            <button type="button" disabled={busy} onClick={() => setStatus('paused')} className="link inline-flex items-center gap-1"><Pause className="size-4" /> {tr('وقّف مؤقتًا', 'Pause')}</button>
          ) : (
            <button type="button" disabled={busy} onClick={() => setStatus('active')} className="link inline-flex items-center gap-1"><Play className="size-4 rtl:-scale-x-100" /> {tr('رجّع التكرار', 'Resume')}</button>
          )}
          <button type="button" disabled={busy} onClick={() => setStatus('ended')} className="inline-flex items-center gap-1 text-rose-600 hover:underline"><X className="size-4" /> {tr('وقّف نهائيًا', 'Stop')}</button>
        </div>
      )}
    </div>
  );
}

function ScheduleModal({ r, onClose, onSaved }) {
  const { tr } = useI18n();
  const [every, setEvery] = useState('90');
  const [time, setTime] = useState(r.preferredTime || 'any');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  async function save() {
    setBusy(true);
    setError(null);
    try {
      await post(`/requests/${r.ref}/schedule`, { everyDays: Number(every), preferredTime: time });
      onSaved();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal open onClose={onClose} title={tr('كرّر الطلب تلقائيًا', 'Repeat automatically')}>
      <div className="space-y-4">
        <p className="text-[0.9375rem] text-slate-600">{tr(`بنرسل نفس الطلب لـ ${r.company?.name || 'الشركة'} بنفس العنوان والتفاصيل في كل موعد، ويوصلك إشعار. تقدر توقفه متى ما بغيت.`, `We'll send the same request to ${r.company?.name || 'the company'} with the same address and details each time, and notify you. Stop anytime.`)}</p>
        <ErrorAlert error={error} />
        <Picker label={tr('كل قد إيش؟', 'How often?')} value={every} onChange={setEvery} options={[14, 30, 60, 90, 180, 365].map((d) => ({ value: String(d), label: everyLabel(d, tr) }))} />
        <Picker
          label={tr('الوقت المناسب', 'Preferred time')}
          value={time}
          onChange={setTime}
          options={[
            { value: 'any', label: tr('أي وقت', 'Any time') },
            { value: 'morning', label: tr('الصبح', 'Morning') },
            { value: 'afternoon', label: tr('العصر', 'Afternoon') },
            { value: 'evening', label: tr('المسا', 'Evening') },
          ]}
        />
        <p className="text-sm text-slate-500">{tr(`أول زيارة بعد ${everyLabel(Number(every), tr).replace('كل ', '')} من اليوم.`, `First visit in ${everyLabel(Number(every), tr).toLowerCase().replace('every ', '')}.`)}</p>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>{tr('إلغاء', 'Cancel')}</Button>
          <Button onClick={save} loading={busy}><Repeat className="size-4.5" /> {tr('شغّل التكرار', 'Start')}</Button>
        </div>
      </div>
    </Modal>
  );
}
