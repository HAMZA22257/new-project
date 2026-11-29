import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Pencil, Trash2, Tags, ImagePlus, Image as ImageIcon, Info, X } from 'lucide-react';
import Icon from '../../components/Icon.jsx';
import { Alert, Button, ConfirmModal, EmptyState, ErrorAlert, Modal, PageLoader, SelectField, TextArea, TextField, useForm, cx, Segmented } from '../../components/ui.jsx';
import { useI18n } from '../../lib/i18n.jsx';
import { useCatalog } from '../../lib/catalog.js';
import { useToast } from '../../lib/toast.jsx';
import { get, post, patch, del, upload } from '../../lib/api.js';
import { errorMessage, fieldMessage } from '../../lib/messages.js';
import { offeringPriceSummary, intl } from '../../lib/format.js';
import { usePageTitle } from '../../lib/usePageTitle.js';
import BeforeAfter, { splitGallery } from '../../components/BeforeAfter.jsx';
import { WarrantySetting } from '../../components/Warranty.jsx';
import { PlansEditor } from '../../components/MaintenancePlans.jsx';
import { OffersEditor } from '../../components/Offers.jsx';
import DealsEditor from '../../components/DealsEditor.jsx';

const emptyPrice = () => ({ label: '', priceType: 'fixed', min: '', max: '', unit: '', includes: '', instant: false });

function PriceLine({ value, onChange, onRemove, errors, index, canRemove }) {
  const { tr, locale } = useI18n();
  const pt = value.priceType;
  const err = (k) => errors?.[`prices.${index}.${k}`];
  return (
    <div className="rounded-xl border border-slate-200 p-3">
      <div className="grid gap-3 sm:grid-cols-[1.2fr_1fr]">
        <TextField label={tr('البند (اختياري)', 'Item (optional)')} placeholder={tr('مثلًا: سبليت 18 ألف', 'e.g. 18,000 BTU split unit')} maxLength={60} value={value.label} onChange={(e) => onChange({ label: e.target.value })} error={err('label')} />
        <SelectField label={tr('طريقة التسعير', 'Pricing')} value={pt} onChange={(e) => onChange({ priceType: e.target.value })}>
          <option value="fixed">{tr('سعر ثابت', 'Fixed price')}</option>
          <option value="from">{tr('يبدأ من', 'Starting from')}</option>
          <option value="range">{tr('نطاق سعري', 'Price range')}</option>
          <option value="quote">{tr('حسب المعاينة', 'After inspection')}</option>
        </SelectField>
        {pt !== 'quote' && (
          <TextField type="number" min="0" step="1" inputMode="decimal" required label={pt === 'range' ? tr('من (ريال)', 'Min (SAR)') : tr('السعر (ريال)', 'Price (SAR)')} value={value.min} onChange={(e) => onChange({ min: e.target.value })} error={err('min')} />
        )}
        {pt === 'range' && (
          <TextField type="number" min="0" step="1" inputMode="decimal" required label={tr('إلى (ريال)', 'Max (SAR)')} value={value.max} onChange={(e) => onChange({ max: e.target.value })} error={err('max')} />
        )}
        {pt !== 'quote' && (
          <TextField label={tr('الوحدة (اختياري)', 'Unit (optional)')} placeholder={tr('مثلًا: للمتر، للساعة', 'e.g. per m², per hour')} maxLength={30} value={value.unit} onChange={(e) => onChange({ unit: e.target.value })} error={err('unit')} />
        )}
        {(pt === 'fixed' || pt === 'from') && (
          <TextField
            className="sm:col-span-2"
            label={tr('وش تشمل الباقة؟ (اختياري)', 'What’s included? (optional)')}
            hint={tr('السعر الثابت يطلع للعميل كباقة يطلبها بضغطة.', 'Fixed prices show as packages customers can order in one tap.')}
            placeholder={tr('مثلًا: تنظيف الفلاتر والوحدة الخارجية وفحص الفريون', 'e.g. Filter & outdoor unit cleaning plus gas check')}
            maxLength={200}
            value={value.includes || ''}
            onChange={(e) => onChange({ includes: e.target.value })}
            error={err('includes')}
          />
        )}
        {pt === 'fixed' && (
          <label className="flex cursor-pointer items-start gap-3 rounded-2xl bg-accent-50 px-4 py-3 sm:col-span-2">
            <input type="checkbox" className="mt-1 size-4.5 accent-[var(--color-brand-600)]" checked={!!value.instant} onChange={(e) => onChange({ instant: e.target.checked })} />
            <span>
              <span className="block font-bold">⚡ {tr('حجز فوري', 'Instant booking')}</span>
              <span className="block text-sm text-slate-600">{tr('العميل يختار يوم وفترة فاضية من دوامك ويتأكد الحجز على طول — بدون ما تحتاج ترد.', 'Customers pick a free slot in your working hours and the booking is confirmed instantly — no reply needed.')}</span>
            </span>
          </label>
        )}
      </div>
      {canRemove && (
        <Button variant="ghost" size="sm" className="mt-2 text-red-600" onClick={onRemove}>
          <X className="size-4" /> {tr('احذف البند', 'Remove item')}
        </Button>
      )}
      {errors?.[`prices.${index}`] && <p className="mt-1 text-sm text-red-600">{fieldMessage(errors[`prices.${index}`], locale)}</p>}
    </div>
  );
}

function OfferingForm({ initial, onClose, onSaved }) {
  const { tr, L } = useI18n();
  const { categories, serviceById } = useCatalog();
  const f = useForm(
    initial
      ? {
          serviceId: String(initial.serviceId),
          serviceTypeId: initial.serviceTypeId ? String(initial.serviceTypeId) : '',
          title: initial.title,
          description: initial.description || '',
          duration: initial.duration || '',
          prices: initial.prices.map((p) => ({ label: p.label || '', priceType: p.priceType, min: p.min ?? '', max: p.max ?? '', unit: p.unit || '', includes: p.includes || '', instant: !!p.instant })),
        }
      : { serviceId: '', serviceTypeId: '', title: '', description: '', duration: '', prices: [emptyPrice()] }
  );
  const service = serviceById(f.values.serviceId);
  const setPrice = (i, patchObj) => f.setValues((s) => ({ ...s, prices: s.prices.map((p, j) => (j === i ? { ...p, ...patchObj } : p)) }));

  async function submit(e) {
    e.preventDefault();
    const v = f.values;
    const body = {
      serviceId: Number(v.serviceId) || 0,
      serviceTypeId: v.serviceTypeId ? Number(v.serviceTypeId) : null,
      title: v.title,
      description: v.description || null,
      duration: v.duration || null,
      prices: v.prices.map((p) => ({
        label: p.label || null,
        priceType: p.priceType,
        min: p.priceType === 'quote' || p.min === '' ? null : Number(p.min),
        max: p.priceType === 'range' && p.max !== '' ? Number(p.max) : null,
        unit: p.priceType === 'quote' ? null : p.unit || null,
        includes: ['fixed', 'from'].includes(p.priceType) ? p.includes?.trim() || null : null,
        instant: p.priceType === 'fixed' && !!p.instant,
      })),
    };
    const res = await f.submit(() => (initial ? patch(`/company/offerings/${initial.id}`, body) : post('/company/offerings', body)));
    if (res?.offerings) onSaved();
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={initial ? tr('عدّل الخدمة', 'Edit service') : tr('أضف خدمة', 'Add service')}
      size="max-w-2xl"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{tr('إلغاء', 'Cancel')}</Button>
          <Button type="submit" form="offering-form" loading={f.submitting}>{tr('احفظ', 'Save')}</Button>
        </>
      }
    >
      <form id="offering-form" onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
        <ErrorAlert error={f.error} className="sm:col-span-2" />
        <SelectField label={tr('التصنيف والخدمة', 'Service')} required value={f.values.serviceId} onChange={(e) => f.setValues((s) => ({ ...s, serviceId: e.target.value, serviceTypeId: '' }))} error={f.errors.serviceId}>
          <option value="">{tr('اختر الخدمة', 'Choose a service')}</option>
          {categories.map((cat) => (
            <optgroup key={cat.id} label={L(cat)}>
              {cat.services.map((s) => <option key={s.id} value={s.id}>{L(s)}</option>)}
            </optgroup>
          ))}
        </SelectField>
        <SelectField label={tr('نوع الخدمة', 'Type')} value={f.values.serviceTypeId} onChange={f.set('serviceTypeId')} error={f.errors.serviceTypeId} disabled={!service?.types.length}>
          <option value="">{tr('عام / غير محدد', 'General')}</option>
          {service?.types.map((t) => <option key={t.id} value={t.id}>{L(t)}</option>)}
        </SelectField>
        <TextField className="sm:col-span-2" label={tr('اسم الخدمة مثل ما يشوفه العميل', 'Title shown to customers')} required maxLength={100} placeholder={tr('مثلًا: تنظيف مكيف سبليت', 'e.g. Split AC cleaning')} value={f.values.title} onChange={f.set('title')} error={f.errors.title} />
        <TextArea className="sm:col-span-2" label={tr('وصف مختصر (اختياري)', 'Short description (optional)')} rows={2} maxLength={600} value={f.values.description} onChange={f.set('description')} error={f.errors.description} />
        <TextField label={tr('المدة التقريبية (اختياري)', 'Approx. duration (optional)')} maxLength={60} placeholder={tr('مثلًا: ساعة', 'e.g. 1 hour')} value={f.values.duration} onChange={f.set('duration')} error={f.errors.duration} />

        <fieldset className="space-y-3 sm:col-span-2">
          <legend className="label">{tr('الأسعار', 'Prices')}</legend>
          {f.values.prices.map((p, i) => (
            <PriceLine
              key={i}
              index={i}
              value={p}
              errors={f.errors}
              canRemove={f.values.prices.length > 1}
              onChange={(patchObj) => setPrice(i, patchObj)}
              onRemove={() => f.setValues((s) => ({ ...s, prices: s.prices.filter((_, j) => j !== i) }))}
            />
          ))}
          {f.values.prices.length < 10 && (
            <Button variant="secondary" size="sm" onClick={() => f.setValues((s) => ({ ...s, prices: [...s.prices, emptyPrice()] }))}>
              <Plus className="size-4" /> {tr('أضف بند سعر', 'Add price item')}
            </Button>
          )}
          <p className="text-sm text-slate-500">{tr('العملاء يشوفون تنبيه إن السعر النهائي ممكن يختلف حسب الشغل.', 'Customers see a note that the final price may vary depending on the job.')}</p>
        </fieldset>
      </form>
    </Modal>
  );
}

/** أيام ما تستقبل فيها حجز فوري (عيد، مشغول) — بدون ما تقفل الشركة كلها */
function BlockedDays({ dates, onSave }) {
  const { tr, locale } = useI18n();
  const [pick, setPick] = useState('');
  const today = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);
  const fmt = (d) => intl('DateTimeFormat', locale === 'ar' ? 'ar-SA-u-ca-gregory-nu-latn' : 'en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Asia/Riyadh' }).format(new Date(`${d}T12:00:00+03:00`));
  return (
    <div className="w-full">
      <p className="text-sm font-semibold">{tr('أيام بدون حجز فوري (إجازة أو مشغول):', 'Days without instant booking (off or busy):')}</p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {dates.map((d) => (
          <span key={d} className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-3 py-1 text-sm">
            {fmt(d)}
            <button type="button" onClick={() => onSave(dates.filter((x) => x !== d))} className="rounded-full p-0.5 hover:bg-slate-200" aria-label={tr('شيل اليوم', 'Remove day')}>
              <X className="size-3.5" />
            </button>
          </span>
        ))}
        <input type="date" className="input w-auto" min={today} value={pick} onChange={(e) => setPick(e.target.value)} aria-label={tr('اختر يوم', 'Pick a day')} />
        <Button size="sm" variant="secondary" disabled={!pick || dates.includes(pick)} onClick={() => { onSave([...dates, pick]); setPick(''); }}>
          {tr('أضف اليوم', 'Add day')}
        </Button>
      </div>
    </div>
  );
}

/** تذكير: عندك أسعار ثابتة ومو مفعّل الحجز الفوري */
function InstantHint({ onEdit }) {
  const { tr } = useI18n();
  return (
    <section className="flex flex-wrap items-center gap-3 rounded-[22px] bg-accent-50 p-4 ring-1 ring-[color-mix(in_oklab,var(--sun)_40%,transparent)]">
      <span className="text-2xl" aria-hidden="true">⚡</span>
      <p className="min-w-0 flex-1 text-[0.9375rem]">
        <b>{tr('فعّل الحجز الفوري', 'Turn on instant booking')}</b> — {tr('عندك أسعار ثابتة: علّم عليها "حجز فوري" والعملاء يحجزون موعد متأكد بدون ما تحتاج ترد.', 'You have fixed prices: mark them “Instant booking” and customers book confirmed visits without you replying.')}
      </p>
      <Button size="sm" onClick={onEdit}>{tr('فعّله', 'Turn on')}</Button>
    </section>
  );
}

/** كم حجز فوري تستقبل الشركة في نفس الفترة (حسب عدد الفنيين) */
function InstantCapacity() {
  const { tr, locale } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const { data } = useQuery({ queryKey: ['my-company'], queryFn: () => get('/company') });
  const value = data?.company?.instantCapacity ?? 1;
  const change = (v) => save({ instantCapacity: Number(v) });
  async function save(body) {
    try {
      await patch('/company', body);
      qc.invalidateQueries({ queryKey: ['my-company'] });
      toast.success(tr('انحفظ', 'Saved'));
    } catch (err) {
      toast.error(errorMessage(err, locale));
    }
  }
  return (
    <section className="panel flex flex-wrap items-center gap-4 p-4 sm:p-5">
      <span className="text-2xl" aria-hidden="true">⚡</span>
      <div className="min-w-0 flex-1">
        <p className="font-bold">{tr('الحجز الفوري شغّال', 'Instant booking is on')}</p>
        <p className="text-sm text-slate-600">{tr('كم حجز تقدر تستقبل في نفس الفترة (الصبح، العصر، المسا)؟ حسب عدد فنيينك.', 'How many bookings can you take in the same slot (morning, afternoon, evening)? Depends on your team size.')}</p>
      </div>
      <BlockedDays dates={data?.company?.instantBlockedDates || []} onSave={(v) => save({ instantBlockedDates: v })} />
      <label className="flex items-center gap-2 text-sm font-semibold" title={tr('يندفع عن طريق فزعة وقت الحجز — لو العميل ألغى متأخر يصير لك', 'Paid through Fazaa at booking — yours if the customer cancels late')}>
        {tr('العربون:', 'Deposit:')}
        <select className="input w-24" value={data?.company?.instantDepositPercent ?? 0} onChange={(e) => save({ instantDepositPercent: Number(e.target.value) })}>
          {[0, 10, 20, 30, 50].map((n) => <option key={n} value={n}>{n ? `${n}%` : tr('بدون', 'None')}</option>)}
        </select>
      </label>
      <label className="flex items-center gap-2 text-sm font-semibold">
        {tr('في الفترة:', 'Per slot:')}
        <select className="input w-20" value={value} onChange={(e) => change(e.target.value)}>
          {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
      </label>
    </section>
  );
}

export function Offerings() {
  const { tr, L, locale } = useI18n();
  const { serviceById } = useCatalog();
  const qc = useQueryClient();
  const toast = useToast();
  usePageTitle(tr('الخدمات والأسعار', 'Services & prices'));
  const { data, isLoading } = useQuery({ queryKey: ['my-offerings'], queryFn: () => get('/company/offerings') });
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [busy, setBusy] = useState(false);

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['my-offerings'] });
    qc.invalidateQueries({ queryKey: ['my-company'] });
  };

  const { data: mine } = useQuery({ queryKey: ['my-company'], queryFn: () => get('/company') });
  if (isLoading) return <PageLoader />;
  const list = data?.offerings || [];
  const hasInstant = list.some((o) => o.prices.some((p) => p.instant));
  const firstFixed = list.find((o) => o.prices.some((p) => p.priceType === 'fixed'));

  return (
    <div className="space-y-4">
      <WarrantySetting />
      <PlansEditor offerings={list} />
      <OffersEditor offerings={list} />
      <DealsEditor offerings={list} cityId={mine?.company?.cityId} />
      {hasInstant && <InstantCapacity />}
      {!hasInstant && firstFixed && <InstantHint onEdit={() => setEditing(firstFixed)} />}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="flex items-center gap-2 text-sm text-slate-600"><Info className="size-4" /> {tr('أضف كل خدمة تقدمها مع سعرها، هذا اللي يدوّر عليه العملاء.', 'Add each service with its price — that is what customers look for.')}</p>
        <Button onClick={() => setEditing('new')}><Plus className="size-4.5" /> {tr('أضف خدمة', 'Add service')}</Button>
      </div>
      {list.length === 0 ? (
        <EmptyState icon={Tags} title={tr('ما أضفت أي خدمة للحين', 'No services yet')} description={tr('الخدمات والأسعار مطلوبة عشان ترسل ملفك للمراجعة. الشركة اللي ما تقدم أي خدمة ما تطلع للعملاء في البحث.', 'Services are required to submit for review. A company with no services is not shown to customers.')} action={<Button onClick={() => setEditing('new')}>{tr('أضف أول خدمة', 'Add first service')}</Button>} />
      ) : (
        <ul className="card divide-y divide-slate-100 overflow-hidden">
          {list.map((o) => {
            const svc = serviceById(o.serviceId);
            const type = svc?.types.find((t) => t.id === o.serviceTypeId);
            return (
              <li key={o.id} className="flex items-center gap-3 px-4 py-3.5 sm:px-5">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600"><Icon name={svc?.icon} className="size-5" /></span>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{o.title}</p>
                  <p className="text-sm text-slate-500">
                    {[L(svc), type && L(type), o.duration].filter(Boolean).join(tr('، ', ', '))}
                    {o.prices.length > 1 && ` (${tr(`${o.prices.length} بنود أسعار`, `${o.prices.length} price items`)})`}
                  </p>
                </div>
                <span className="whitespace-nowrap font-bold">{offeringPriceSummary(o, locale)}</span>
                <Button variant="ghost" size="icon" onClick={() => setEditing(o)} aria-label={tr('عدّل', 'Edit')}><Pencil className="size-4.5" /></Button>
                <Button variant="ghost" size="icon" onClick={() => setDeleting(o)} aria-label={tr('احذف', 'Delete')}><Trash2 className="size-4.5 text-red-600" /></Button>
              </li>
            );
          })}
        </ul>
      )}
      {editing && (
        <OfferingForm
          initial={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            refresh();
            toast.success(tr('انحفظت الخدمة', 'Service saved'));
          }}
        />
      )}
      <ConfirmModal
        open={!!deleting}
        onClose={() => setDeleting(null)}
        title={tr('احذف الخدمة', 'Delete service')}
        message={
          list.length === 1
            ? tr(`تبي تحذف "${deleting?.title}"؟ هذي آخر خدمة عندك، وإذا حذفتها صفحة شركتك بتختفي من البحث لين تضيف خدمة جديدة.`, `Delete "${deleting?.title}"? It is your last service — your page will be hidden from search until you add one.`)
            : tr(`تبي تحذف "${deleting?.title}"؟`, `Delete "${deleting?.title}"?`)
        }
        confirmLabel={tr('احذف', 'Delete')}
        loading={busy}
        onConfirm={async () => {
          setBusy(true);
          try {
            await del(`/company/offerings/${deleting.id}`);
            refresh();
            setDeleting(null);
          } catch (err) {
            toast.error(errorMessage(err, locale));
          } finally {
            setBusy(false);
          }
        }}
      />
    </div>
  );
}

export function Gallery() {
  const { tr, locale } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  usePageTitle(tr('معرض الأعمال', 'Portfolio'));
  const { data, isLoading } = useQuery({ queryKey: ['my-gallery'], queryFn: () => get('/company/gallery') });
  const [files, setFiles] = useState([]);
  const [kind, setKind] = useState('work');
  // "قبل وبعد": صورتين (قبل ثم بعد) يطلعون للعميل كمقارنة بسحبة صباع
  const [mode, setMode] = useState('photos');
  const [pair, setPair] = useState({ before: null, after: null });
  const [caption, setCaption] = useState('');
  const [uploading, setUploading] = useState(false);
  const [deleting, setDeleting] = useState(null);

  async function send() {
    if (mode === 'pair' ? !(pair.before && pair.after) : !files.length) return;
    setUploading(true);
    try {
      const form = new FormData();
      if (mode === 'pair') {
        form.append('photos', pair.before);
        form.append('photos', pair.after);
        form.append('caption', caption);
        await upload('/company/gallery/pair', form);
        setPair({ before: null, after: null });
      } else {
        files.forEach((file) => form.append('photos', file));
        form.append('kind', kind);
        form.append('caption', caption);
        await upload('/company/gallery', form);
      }
      setFiles([]);
      setCaption('');
      qc.invalidateQueries({ queryKey: ['my-gallery'] });
      qc.invalidateQueries({ queryKey: ['company-billing'] });
      toast.success(tr('انضافت الصور', 'Photos added'));
    } catch (err) {
      toast.error(err.code === 'plan_limit_photos'
        ? tr(`وصلت لحد باقتك (${err.data?.max} صور). اشترك في Pro وخذ صور بلا حدود.`, `You reached your plan limit (${err.data?.max} photos). Upgrade to Pro for unlimited photos.`)
        : errorMessage(err, locale));
    } finally {
      setUploading(false);
    }
  }

  if (isLoading) return <PageLoader />;
  const gallery = data?.gallery || [];
  const limit = data?.limit;
  const remaining = limit != null ? Math.max(0, limit - gallery.length) : null;
  const full = remaining === 0;

  return (
    <div className="space-y-6">
      <section className="card space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-sans text-lg font-bold">{tr('أضف صور', 'Add photos')}</h2>
          {limit != null && (
            <span className="text-sm text-slate-600">
              {data.plan === 'pro' ? tr(`${gallery.length} صورة`, `${gallery.length} photos`) : tr(`${gallery.length} من ${limit} صور (الباقة المجانية)`, `${gallery.length} of ${limit} photos (free plan)`)}
            </span>
          )}
        </div>
        {full ? (
          <Alert tone="info" action={<Button size="sm" to="/company/billing">{tr('رقِّ لـ Pro', 'Upgrade to Pro')}</Button>}>
            {tr('وصلت للحد الأقصى من صور الباقة المجانية. احذف صورة أو اشترك في Pro وأضف صور بلا حدود.', 'You reached the free plan photo limit. Delete a photo or upgrade to Pro for unlimited photos.')}
          </Alert>
        ) : (
          <>
            <p className="text-sm text-slate-600">{tr('استخدم صور من شغلك بس — الصور المنسوخة من غيرك ممكن توقّف حسابك. نشيل بيانات الموقع المخفية من الصور تلقائيًا.', 'Only use photos of your own work. We strip hidden location data automatically.')}</p>
            <Segmented
              value={mode}
              onChange={setMode}
              options={[
                { value: 'photos', label: tr('صور أعمال', 'Work photos') },
                ...(remaining == null || remaining >= 2 ? [{ value: 'pair', label: tr('قبل وبعد', 'Before & after') }] : []),
              ]}
            />
            {mode === 'pair' ? (
              <div className="grid grid-cols-2 gap-3">
                {['before', 'after'].map((k) => (
                  <label key={k} className={cx('relative flex aspect-[4/3] cursor-pointer flex-col items-center justify-center gap-2 overflow-hidden rounded-2xl border-2 border-dashed text-slate-500 transition hover:border-brand-400 hover:text-brand-600', pair[k] ? 'border-brand-300' : 'border-slate-300')}>
                    {pair[k] ? (
                      <img src={URL.createObjectURL(pair[k])} alt="" className="absolute inset-0 size-full object-cover" />
                    ) : (
                      <ImagePlus className="size-8" />
                    )}
                    <span className={cx('relative rounded-full px-3 py-1 text-sm font-bold', pair[k] ? 'bg-black/55 text-white' : '')}>{k === 'before' ? tr('صورة قبل', 'Before photo') : tr('صورة بعد', 'After photo')}</span>
                    <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => setPair((p) => ({ ...p, [k]: e.target.files?.[0] || null }))} />
                  </label>
                ))}
              </div>
            ) : (
              <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 px-4 py-8 text-slate-500 hover:border-brand-400 hover:text-brand-600">
                <ImagePlus className="size-8" />
                <span className="font-medium">{files.length ? tr(`${files.length} صورة مختارة`, `${files.length} selected`) : tr('اختر الصور', 'Choose photos')}</span>
                <input type="file" multiple accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => setFiles(Array.from(e.target.files || []).slice(0, Math.min(6, remaining ?? 6)))} />
              </label>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              {mode === 'photos' && (
                <SelectField label={tr('نوع الصور', 'Photo type')} value={kind} onChange={(e) => setKind(e.target.value)}>
                  <option value="work">{tr('أعمال', 'Work')}</option>
                  <option value="before">{tr('قبل', 'Before')}</option>
                  <option value="after">{tr('بعد', 'After')}</option>
                </SelectField>
              )}
              <TextField label={tr('وصف قصير (اختياري)', 'Caption (optional)')} maxLength={120} value={caption} onChange={(e) => setCaption(e.target.value)} />
            </div>
            <Button onClick={send} loading={uploading} disabled={mode === 'pair' ? !(pair.before && pair.after) : !files.length}>{tr('ارفع الصور', 'Upload')}</Button>
          </>
        )}
      </section>

      {splitGallery(gallery).pairs.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2">
          {splitGallery(gallery).pairs.map((p) => (
            <div key={p.id} className="relative">
              <BeforeAfter before={p.before.url} after={p.after.url} caption={p.caption} />
              <button type="button" onClick={() => setDeleting(p.after)} className="absolute end-2 top-12 rounded-full bg-white/90 p-2 text-red-600 shadow hover:bg-white" aria-label={tr('احذف صورة "بعد"', 'Delete the after photo')}>
                <Trash2 className="size-4" />
              </button>
            </div>
          ))}
        </div>
      )}
      {gallery.length === 0 ? (
        <EmptyState icon={ImageIcon} title={tr('ما فيه صور للحين', 'No photos yet')} description={tr('صور شغلك تزيد ثقة العملاء فيك مرة.', 'Photos of your work build trust.')} />
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {gallery.map((g, i) => (
            <figure key={g.id} className={cx('group relative overflow-hidden rounded-xl bg-slate-100', limit != null && data.plan !== 'pro' && i >= limit && 'opacity-50')}>
              <img src={g.url} alt={g.caption || ''} className="aspect-square w-full object-cover" loading="lazy" />
              <figcaption className="flex items-center justify-between gap-2 bg-white p-2 text-sm">
                <span className={cx('truncate', !g.caption && 'text-slate-500')}>
                  {g.kind !== 'work' && <span className="me-1 font-semibold">{g.kind === 'before' ? tr('قبل:', 'Before:') : tr('بعد:', 'After:')}</span>}
                  {g.caption || tr('بدون وصف', 'No caption')}
                </span>
                <button type="button" onClick={() => setDeleting(g)} className="rounded-lg p-1.5 text-red-600 hover:bg-red-50" aria-label={tr('احذف الصورة', 'Delete photo')}>
                  <Trash2 className="size-4" />
                </button>
              </figcaption>
            </figure>
          ))}
        </div>
      )}
      <ConfirmModal
        open={!!deleting}
        onClose={() => setDeleting(null)}
        title={tr('احذف الصورة', 'Delete photo')}
        message={tr('الصورة بتنحذف نهائيًا.', 'The photo will be deleted permanently.')}
        confirmLabel={tr('احذف', 'Delete')}
        onConfirm={async () => {
          await del(`/company/gallery/${deleting.id}`).catch((err) => toast.error(errorMessage(err, locale)));
          setDeleting(null);
          qc.invalidateQueries({ queryKey: ['my-gallery'] });
        }}
      />
    </div>
  );
}
