import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Tag, Trash2 } from 'lucide-react';
import { Avatar, Button, ErrorAlert, Modal, TextField, cx, useForm } from './ui.jsx';
import { Picker } from './Picker.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useCatalog } from '../lib/catalog.js';
import { useToast } from '../lib/toast.jsx';
import { del, get, patch, post } from '../lib/api.js';
import { errorMessage } from '../lib/messages.js';
import { formatDate, formatNumber, formatPrice } from '../lib/format.js';

/*
  عروض الشركات: خصم محدود المدة (نسبة أو سعر خاص) — يظهر في الرئيسية والبحث وصفحة الشركة.
*/
export function OfferBadge({ offer, className }) {
  const { tr, locale } = useI18n();
  if (!offer) return null;
  return (
    <span className={cx('inline-flex items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 text-xs font-bold text-rose-700 ring-1 ring-rose-100', className)} title={offer.title}>
      <Tag className="size-3.5" aria-hidden="true" /> {offer.percent ? tr(`خصم ${formatNumber(offer.percent, locale)}%`, `${offer.percent}% off`) : tr('عرض', 'Offer')}
    </span>
  );
}

export const offerText = (o, tr, locale) => (o.percent ? tr(`خصم ${formatNumber(o.percent, locale)}%`, `${o.percent}% off`) : tr(`بسعر ${formatPrice(o.price, locale)}`, `Only ${formatPrice(o.price, locale)}`));

/** صفحة الشركة: العروض الشغّالة مع زر "اطلب بالعرض" */
export function OffersBanner({ offers, onOrder }) {
  const { tr, L, locale } = useI18n();
  const { serviceById } = useCatalog();
  if (!offers?.length) return null;
  return (
    <section className="panel overflow-hidden p-0" aria-label={tr('عروض الشركة', 'Company offers')}>
      <ul className="divide-y divide-[var(--line)]">
        {offers.map((o) => {
          const s = serviceById(o.serviceId);
          return (
            <li key={o.id} className="flex flex-wrap items-center gap-3 bg-rose-50/40 p-4">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-rose-100 text-rose-700"><Tag className="size-5" /></span>
              <div className="min-w-0 flex-1">
                <p className="font-bold">{o.title} <span className="text-rose-700">· {offerText(o, tr, locale)}</span></p>
                <p className="text-sm text-slate-600">
                  {s ? `${L(s)} · ` : ''}{tr(`لين ${formatDate(o.endsOn, locale)}`, `Until ${formatDate(o.endsOn, locale)}`)}
                  {o.remaining != null && ` · ${tr(`باقي ${formatNumber(o.remaining, locale)}`, `${o.remaining} left`)}`}
                </p>
                {o.details && <p className="mt-0.5 text-sm text-slate-600">{o.details}</p>}
              </div>
              {onOrder && <Button size="sm" onClick={() => onOrder(o)}>{tr('اطلب بالعرض', 'Order with offer')}</Button>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** الرئيسية: عروض الأسبوع */
export function OffersStrip() {
  const { tr, locale } = useI18n();
  const { data } = useQuery({ queryKey: ['offers-home'], queryFn: () => get('/offers'), staleTime: 5 * 60_000 });
  const offers = data?.offers || [];
  if (!offers.length) return null;
  return (
    <section className="container-page py-10" data-reveal>
      <h2 className="flex items-center gap-2 text-2xl font-extrabold"><Tag className="size-6 text-rose-600" /> {tr('عروض هالأسبوع', 'This week’s offers')}</h2>
      <div className="no-scrollbar -mx-4 mt-5 flex gap-3 overflow-x-auto px-4 pb-2">
        {offers.map((o) => (
          <Link key={o.id} to={`/companies/${o.company.slug}`} className="panel lift w-64 shrink-0 p-4 hover:border-rose-200">
            <div className="flex items-center gap-2">
              <Avatar src={o.company.logo} name={o.company.name} size="size-9" className="rounded-xl" />
              <span className="truncate text-sm font-semibold">{o.company.name}</span>
            </div>
            <p className="mt-3 font-bold">{o.title}</p>
            <p className="mt-1 text-lg font-extrabold text-rose-700">{offerText(o, tr, locale)}</p>
            <p className="mt-1 text-xs text-slate-500">{tr(`لين ${formatDate(o.endsOn, locale)}`, `Until ${formatDate(o.endsOn, locale)}`)}</p>
          </Link>
        ))}
      </div>
    </section>
  );
}

/** لوحة الشركة: إدارة العروض */
export function OffersEditor({ offerings }) {
  const { tr, L, locale } = useI18n();
  const { serviceById } = useCatalog();
  const qc = useQueryClient();
  const toast = useToast();
  const { data } = useQuery({ queryKey: ['my-offers'], queryFn: () => get('/company/offers') });
  const [adding, setAdding] = useState(false);
  const serviceIds = [...new Set(offerings.map((o) => o.serviceId))];
  if (!serviceIds.length) return null;
  const offers = data?.offers || [];
  const refresh = () => qc.invalidateQueries({ queryKey: ['my-offers'] });
  return (
    <section className="panel p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="flex items-center gap-2 font-bold"><Tag className="size-5 text-rose-600" /> {tr('عروضك', 'Your offers')}</h2>
          <p className="mt-1 text-sm text-slate-600">{tr(`عرض لفترة محدودة (لين 31 يوم) يطلع في الرئيسية والبحث بعلامة "عرض" — يجيب عملاء جدد في الأوقات الهادية. ${data ? tr(`تقدر تشغّل ${formatNumber(data.max, locale)} بنفس الوقت.`, '') : ''}`, `A limited-time offer (up to 31 days) shown on the home page and in search — brings new customers in quiet times.`)}</p>
        </div>
        {data && data.live < data.max && <Button variant="secondary" onClick={() => setAdding(true)}><Plus className="size-4.5" /> {tr('أضف عرض', 'Add offer')}</Button>}
      </div>
      {offers.length > 0 && (
        <ul className="mt-4 space-y-2">
          {offers.map((o) => {
            const s = serviceById(o.serviceId);
            return (
              <li key={o.id} className={cx('flex flex-wrap items-center gap-3 rounded-2xl px-4 py-3 ring-1 ring-[var(--line)]', o.live ? 'bg-rose-50/50' : 'bg-[var(--surface)] opacity-70')}>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{o.title} · <span className="text-rose-700">{offerText(o, tr, locale)}</span></p>
                  <p className="text-sm text-slate-600">{s ? `${L(s)} · ` : ''}{tr(`لين ${formatDate(o.endsOn, locale)} · انطلب ${formatNumber(o.used, locale)} مرة`, `Until ${formatDate(o.endsOn, locale)} · used ${o.used}`)}{!o.live && ` · ${tr('موقف', 'off')}`}</p>
                </div>
                <button type="button" className="link text-sm" onClick={async () => { try { await patch(`/company/offers/${o.id}`, { active: !o.active }); refresh(); } catch (err) { toast.error(errorMessage(err, locale)); } }}>{o.active ? tr('وقّف', 'Pause') : tr('شغّل', 'Resume')}</button>
                <button type="button" onClick={async () => { await del(`/company/offers/${o.id}`).catch(() => {}); refresh(); }} className="rounded-full p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600" aria-label={tr(`احذف ${o.title}`, `Delete ${o.title}`)}><Trash2 className="size-4.5" /></button>
              </li>
            );
          })}
        </ul>
      )}
      {adding && <OfferModal serviceIds={serviceIds} onClose={() => setAdding(false)} onSaved={() => { refresh(); setAdding(false); toast.success(tr('نزل عرضك 🎉', 'Offer is live 🎉')); }} />}
    </section>
  );
}

function OfferModal({ serviceIds, onClose, onSaved }) {
  const { tr, L } = useI18n();
  const { serviceById } = useCatalog();
  const in7 = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);
  const f = useForm({ serviceId: String(serviceIds[0]), title: '', details: '', kind: 'percent', value: '', endsOn: in7, maxUses: '' });
  async function save(e) {
    e.preventDefault();
    const v = f.values;
    const res = await f.submit(() =>
      post('/company/offers', {
        serviceId: Number(v.serviceId), title: v.title, details: v.details || undefined, endsOn: v.endsOn, maxUses: v.maxUses ? Number(v.maxUses) : undefined,
        ...(v.kind === 'percent' ? { discountPercent: Number(v.value) } : { offerPrice: Number(v.value) }),
      })
    );
    if (res?.offer) onSaved();
  }
  return (
    <Modal open onClose={onClose} title={tr('عرض جديد', 'New offer')}>
      <form onSubmit={save} className="space-y-4" noValidate>
        <ErrorAlert error={f.error} />
        <Picker label={tr('الخدمة', 'Service')} value={f.values.serviceId} onChange={f.set('serviceId')} options={serviceIds.map((id) => ({ value: String(id), label: serviceById(id) ? L(serviceById(id)) : String(id) }))} />
        <TextField label={tr('عنوان العرض', 'Offer title')} value={f.values.title} onChange={f.set('title')} maxLength={80} placeholder={tr('مثلًا: تنظيف مكيفات الصيف', 'e.g. Summer AC cleaning')} required />
        <div className="grid gap-4 sm:grid-cols-2">
          <Picker label={tr('نوع العرض', 'Offer type')} value={f.values.kind} onChange={f.set('kind')} options={[{ value: 'percent', label: tr('نسبة خصم', 'Percent off') }, { value: 'price', label: tr('سعر خاص', 'Special price') }]} />
          <TextField label={f.values.kind === 'percent' ? tr('نسبة الخصم (5–70%)', 'Discount (5–70%)') : tr('السعر الخاص (ريال)', 'Special price (SAR)')} type="number" inputMode="numeric" value={f.values.value} onChange={f.set('value')} required />
          <TextField label={tr('ينتهي في (لين 31 يوم)', 'Ends on (max 31 days)')} type="date" value={f.values.endsOn} onChange={f.set('endsOn')} />
          <TextField label={tr('عدد محدود؟ (اختياري)', 'Limited quantity? (optional)')} type="number" inputMode="numeric" min="1" value={f.values.maxUses} onChange={f.set('maxUses')} />
        </div>
        <TextField label={tr('تفاصيل (اختياري)', 'Details (optional)')} value={f.values.details} onChange={f.set('details')} maxLength={300} />
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>{tr('إلغاء', 'Cancel')}</Button>
          <Button type="submit" loading={f.submitting} disabled={!f.values.title.trim() || !(Number(f.values.value) > 0)}>{tr('انشر العرض', 'Publish offer')}</Button>
        </div>
      </form>
    </Modal>
  );
}
