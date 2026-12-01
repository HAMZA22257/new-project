import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarCheck, Home as HomeIcon, Plus, Trash2, Wrench } from 'lucide-react';
import { Button, EmptyState, ErrorAlert, Modal, PageLoader, TextField, cx, useForm } from '../../components/ui.jsx';
import { Picker } from '../../components/Picker.jsx';
import { useI18n } from '../../lib/i18n.jsx';
import { useToast } from '../../lib/toast.jsx';
import { del, get, post } from '../../lib/api.js';
import { errorMessage } from '../../lib/messages.js';
import { formatDate, formatNumber } from '../../lib/format.js';
import { usePageTitle } from '../../lib/usePageTitle.js';

/*
  "بيتي": أجهزتك وآخر صيانة لها — نذكّرك قبل موعدها بأسبوع، وتطلب الصيانة بضغطة.
*/
export const ASSET_KINDS = (tr) => ({
  ac: [tr('مكيف', 'AC'), 6],
  water_heater: [tr('سخان ماء', 'Water heater'), 12],
  car: [tr('سيارة', 'Car'), 6],
  appliance: [tr('جهاز منزلي (غسالة، ثلاجة…)', 'Home appliance'), 12],
  water_tank: [tr('خزان ماء', 'Water tank'), 6],
  water_filter: [tr('فلتر مياه', 'Water filter'), 6],
  pool: [tr('مسبح', 'Pool'), 1],
  pest: [tr('رش حشرات', 'Pest control'), 6],
  generator: [tr('مولد كهرباء', 'Generator'), 6],
  elevator: [tr('مصعد', 'Elevator'), 3],
  fire_safety: [tr('طفايات وإنذار حريق', 'Fire safety'), 12],
  other: [tr('شي ثاني', 'Other'), 12],
});

function dueText(a, tr, locale) {
  if (a.dueInDays == null) return [tr('سجّل آخر صيانة عشان نذكّرك', 'Add the last service date to get reminders'), 'text-slate-500'];
  if (a.dueInDays < 0) return [tr(`الصيانة متأخرة ${formatNumber(-a.dueInDays, locale)} يوم`, `Service overdue by ${-a.dueInDays} days`), 'text-rose-700 font-bold'];
  if (a.dueInDays <= 14) return [tr(`الصيانة بعد ${formatNumber(a.dueInDays, locale)} يوم`, `Service due in ${a.dueInDays} days`), 'text-amber-700 font-bold'];
  return [tr(`الصيانة الجاية ${formatDate(a.nextDueOn, locale)}`, `Next service ${formatDate(a.nextDueOn, locale)}`), 'text-slate-600'];
}

export function MyHome() {
  const { tr, locale } = useI18n();
  usePageTitle(tr('بيتي', 'My home'));
  const qc = useQueryClient();
  const toast = useToast();
  const { data, isLoading } = useQuery({ queryKey: ['my-assets'], queryFn: () => get('/me/assets') });
  const [adding, setAdding] = useState(false);
  if (isLoading) return <PageLoader />;
  const assets = data?.assets || [];
  const kinds = ASSET_KINDS(tr);
  const refresh = () => qc.invalidateQueries({ queryKey: ['my-assets'] });
  const serviced = async (a) => {
    try {
      await post(`/me/assets/${a.id}/serviced`);
      refresh();
      toast.success(tr('سجّلنا صيانة اليوم — بنذكّرك بالجاية', 'Logged today — we’ll remind you next time'));
    } catch (err) {
      toast.error(errorMessage(err, locale));
    }
  };
  return (
    <div className="space-y-5">
      <section className="panel flex flex-wrap items-center justify-between gap-4 p-5 sm:p-6">
        <div className="min-w-0 flex-1">
          <h2 className="flex items-center gap-2 text-xl font-bold"><HomeIcon className="size-6 text-brand-600" /> {tr('بيتي', 'My home')}</h2>
          <p className="mt-1 text-[0.9375rem] text-slate-600">{tr('سجّل أجهزتك وآخر صيانة لها، ونذكّرك قبل موعدها بأسبوع — وتطلب الصيانة بضغطة.', 'Add your appliances and last service; we remind you a week before it’s due — request service in one tap.')}</p>
        </div>
        <Button onClick={() => setAdding(true)}><Plus className="size-4.5" /> {tr('أضف جهاز', 'Add item')}</Button>
      </section>
      {assets.length ? (
        <ul className="grid gap-3 sm:grid-cols-2">
          {assets.map((a) => {
            const [text, cls] = dueText(a, tr, locale);
            return (
              <li key={a.id} className={cx('panel p-4', a.dueInDays != null && a.dueInDays <= 14 && 'ring-1 ring-amber-200')}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-bold">{a.label}</p>
                    <p className="text-sm text-slate-500">{kinds[a.kind]?.[0]}{a.brand && ` · ${a.brand}`} · {tr(`كل ${formatNumber(a.everyMonths, locale)} شهور`, `Every ${a.everyMonths} months`)}</p>
                  </div>
                  <button type="button" onClick={async () => { await del(`/me/assets/${a.id}`).catch(() => {}); refresh(); }} className="rounded-full p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600" aria-label={tr(`احذف ${a.label}`, `Delete ${a.label}`)}><Trash2 className="size-4" /></button>
                </div>
                <p className={cx('mt-2 text-sm', cls)}>{text}</p>
                {a.lastServiceOn && <p className="text-xs text-slate-500">{tr(`آخر صيانة ${formatDate(a.lastServiceOn, locale)}`, `Last service ${formatDate(a.lastServiceOn, locale)}`)}</p>}
                <div className="mt-3 flex flex-wrap gap-2">
                  {a.serviceSlug && <Button size="sm" to={`/services/${a.serviceSlug}`}><Wrench className="size-4" /> {tr('اطلب صيانة', 'Request service')}</Button>}
                  <Button size="sm" variant="secondary" onClick={() => serviced(a)}><CalendarCheck className="size-4" /> {tr('سوّيت الصيانة اليوم', 'Serviced today')}</Button>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState icon={HomeIcon} title={tr('أضف أول جهاز — مثلًا مكيف الصالة', 'Add your first item — e.g. the living room AC')} />
      )}
      {adding && <AssetModal onClose={() => setAdding(false)} onSaved={() => { refresh(); setAdding(false); }} />}
    </div>
  );
}

function AssetModal({ onClose, onSaved }) {
  const { tr } = useI18n();
  const kinds = ASSET_KINDS(tr);
  const f = useForm({ kind: 'ac', label: '', brand: '', everyMonths: '6', lastServiceOn: '' });
  async function save(e) {
    e.preventDefault();
    const v = f.values;
    const res = await f.submit(() => post('/me/assets', { kind: v.kind, label: v.label, brand: v.brand || undefined, everyMonths: Number(v.everyMonths), lastServiceOn: v.lastServiceOn || undefined }));
    if (res?.asset) onSaved();
  }
  return (
    <Modal open onClose={onClose} title={tr('أضف جهاز', 'Add item')}>
      <form onSubmit={save} className="space-y-4" noValidate>
        <ErrorAlert error={f.error} />
        <Picker label={tr('النوع', 'Type')} value={f.values.kind} onChange={(v) => f.setValues((s) => ({ ...s, kind: v, everyMonths: String(kinds[v][1]) }))} options={Object.entries(kinds).map(([k, [label]]) => ({ value: k, label }))} />
        <TextField label={tr('اسم تعرفه فيه', 'A name you know it by')} value={f.values.label} onChange={f.set('label')} maxLength={60} placeholder={tr('مثلًا: مكيف الصالة', 'e.g. Living room AC')} required />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label={tr('الماركة (اختياري)', 'Brand (optional)')} value={f.values.brand} onChange={f.set('brand')} maxLength={60} />
          <TextField label={tr('الصيانة كل كم شهر؟', 'Service every how many months?')} type="number" inputMode="numeric" min="1" max="36" value={f.values.everyMonths} onChange={f.set('everyMonths')} />
        </div>
        <TextField label={tr('تاريخ آخر صيانة (لو تذكره)', 'Last service date (if you know)')} type="date" max={new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10)} value={f.values.lastServiceOn} onChange={f.set('lastServiceOn')} />
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>{tr('إلغاء', 'Cancel')}</Button>
          <Button type="submit" loading={f.submitting} disabled={f.values.label.trim().length < 2}>{tr('احفظ', 'Save')}</Button>
        </div>
      </form>
    </Modal>
  );
}
