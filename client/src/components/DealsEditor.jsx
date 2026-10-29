import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Users } from 'lucide-react';
import { Button, ErrorAlert, Modal, TextField, cx, useForm } from './ui.jsx';
import { Picker } from './Picker.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useCatalog } from '../lib/catalog.js';
import { useToast } from '../lib/toast.jsx';
import { get, post } from '../lib/api.js';
import { errorMessage } from '../lib/messages.js';
import { formatNumber, formatPrice } from '../lib/format.js';

const STATUS = { open: ['مفتوح', 'Open'], reached: ['اكتمل ✓', 'Unlocked ✓'], failed: ['ما اكتمل', 'Not reached'], cancelled: ['ملغي', 'Cancelled'] };

/** لوحة الشركة: "عروض الحي" (خصم جماعي لما يشترك عدد من الجيران) */
export default function DealsEditor({ offerings, cityId }) {
  const { tr, locale } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const { data } = useQuery({ queryKey: ['my-deals'], queryFn: () => get('/deals/company'), retry: false });
  const [adding, setAdding] = useState(false);
  const serviceIds = [...new Set(offerings.map((o) => o.serviceId))];
  if (!serviceIds.length || !data) return null;
  const openCount = data.deals.filter((d) => d.status === 'open').length;
  const refresh = () => qc.invalidateQueries({ queryKey: ['my-deals'] });
  return (
    <section className="panel p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="flex items-center gap-2 font-bold"><Users className="size-5 text-brand-600" /> {tr('عروض الحي', 'Neighborhood deals')}</h2>
          <p className="mt-1 text-sm text-slate-600">{tr('خصم جماعي لحي معيّن: لو اشترك العدد اللي تحدده قبل الموعد، تنفتح لك طلبات كلها بنفس المنطقة — مشوار واحد وكذا عميل.', 'A group discount for one district: when enough neighbors join in time, you get several requests in the same area — one trip, many customers.')}</p>
        </div>
        {openCount < data.max && <Button variant="secondary" onClick={() => setAdding(true)}><Plus className="size-4.5" /> {tr('افتح عرض حي', 'Open a deal')}</Button>}
      </div>
      {data.deals.length > 0 && (
        <ul className="mt-4 space-y-2">
          {data.deals.map((d) => (
            <li key={d.id} className={cx('flex flex-wrap items-center gap-3 rounded-2xl px-4 py-3 ring-1 ring-[var(--line)]', d.status === 'open' || d.status === 'reached' ? 'bg-brand-50/50' : 'opacity-70')}>
              <div className="min-w-0 flex-1">
                <Link to={`/deals/${d.id}`} className="font-semibold hover:underline">{d.title}</Link>
                <p className="text-sm text-slate-600">{tr(`${formatPrice(d.dealPrice, locale)} بدل ${formatPrice(d.basePrice, locale)} · ${formatNumber(d.joined, locale)} من ${formatNumber(d.minPeople, locale)} · ${STATUS[d.status][0]}`, `${formatPrice(d.dealPrice, locale)} instead of ${formatPrice(d.basePrice, locale)} · ${d.joined}/${d.minPeople} · ${STATUS[d.status][1]}`)}</p>
              </div>
              {d.status === 'open' && (
                <button type="button" className="link text-sm" onClick={async () => { try { await post(`/deals/${d.id}/cancel`); refresh(); } catch (err) { toast.error(errorMessage(err, locale)); } }}>{tr('ألغِ', 'Cancel')}</button>
              )}
            </li>
          ))}
        </ul>
      )}
      {adding && <DealModal serviceIds={serviceIds} cityId={cityId} onClose={() => setAdding(false)} onSaved={() => { refresh(); setAdding(false); toast.success(tr('انفتح عرض الحي 🎉 شارك رابطه مع عملائك', 'Deal is live 🎉 share its link')); }} />}
    </section>
  );
}

function DealModal({ serviceIds, cityId, onClose, onSaved }) {
  const { tr, L } = useI18n();
  const { serviceById, cities } = useCatalog();
  const f = useForm({ serviceId: String(serviceIds[0]), cityId: String(cityId || cities[0]?.id || ''), areaId: '', title: '', details: '', basePrice: '', discountPercent: '20', minPeople: '4', maxPeople: '15', days: '7' });
  const city = cities.find((c) => c.id === Number(f.values.cityId));
  async function save(e) {
    e.preventDefault();
    const v = f.values;
    const res = await f.submit(() =>
      post('/deals', {
        serviceId: Number(v.serviceId), cityId: Number(v.cityId), areaId: v.areaId ? Number(v.areaId) : undefined, title: v.title, details: v.details || undefined,
        basePrice: Number(v.basePrice), discountPercent: Number(v.discountPercent), minPeople: Number(v.minPeople), maxPeople: Number(v.maxPeople), days: Number(v.days),
      })
    );
    if (res?.deal) onSaved();
  }
  return (
    <Modal open onClose={onClose} title={tr('عرض حي جديد', 'New neighborhood deal')} size="max-w-2xl">
      <form onSubmit={save} className="grid gap-4 sm:grid-cols-2" noValidate>
        <ErrorAlert error={f.error} className="sm:col-span-2" />
        <Picker label={tr('الخدمة', 'Service')} value={f.values.serviceId} onChange={f.set('serviceId')} options={serviceIds.map((id) => ({ value: String(id), label: serviceById(id) ? L(serviceById(id)) : String(id) }))} />
        <TextField label={tr('عنوان العرض', 'Deal title')} value={f.values.title} onChange={f.set('title')} maxLength={80} placeholder={tr('مثلًا: تنظيف مكيفات الحي', 'e.g. AC cleaning for the district')} required />
        <Picker label={tr('المدينة', 'City')} value={f.values.cityId} onChange={(v) => f.setValues((s) => ({ ...s, cityId: v, areaId: '' }))} options={cities.map((c) => ({ value: String(c.id), label: L(c) }))} searchable />
        <Picker label={tr('الحي', 'District')} value={f.values.areaId} onChange={f.set('areaId')} allLabel={tr('كل المدينة', 'Whole city')} options={(city?.areas || []).map((a) => ({ value: String(a.id), label: L(a) }))} searchable />
        <TextField label={tr('السعر العادي للزيارة (ريال)', 'Normal price per visit (SAR)')} type="number" inputMode="numeric" min="1" value={f.values.basePrice} onChange={f.set('basePrice')} required />
        <TextField label={tr('الخصم (5–50%)', 'Discount (5–50%)')} type="number" inputMode="numeric" min="5" max="50" value={f.values.discountPercent} onChange={f.set('discountPercent')} />
        <TextField label={tr('أقل عدد جيران عشان يفتح', 'Minimum neighbors to unlock')} type="number" inputMode="numeric" min="2" max="20" value={f.values.minPeople} onChange={f.set('minPeople')} />
        <TextField label={tr('أكثر عدد تقدر تخدمه', 'Maximum you can serve')} type="number" inputMode="numeric" min="2" max="100" value={f.values.maxPeople} onChange={f.set('maxPeople')} />
        <TextField label={tr('مدة العرض (أيام، لين 14)', 'Duration (days, up to 14)')} type="number" inputMode="numeric" min="1" max="14" value={f.values.days} onChange={f.set('days')} />
        <TextField label={tr('تفاصيل (اختياري)', 'Details (optional)')} value={f.values.details} onChange={f.set('details')} maxLength={400} />
        <div className="flex justify-end gap-2 sm:col-span-2">
          <Button variant="ghost" onClick={onClose}>{tr('إلغاء', 'Cancel')}</Button>
          <Button type="submit" loading={f.submitting} disabled={!f.values.title.trim() || !(Number(f.values.basePrice) > 0)}>{tr('افتح العرض', 'Open deal')}</Button>
        </div>
      </form>
    </Modal>
  );
}
