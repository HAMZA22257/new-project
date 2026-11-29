import { lazy, Suspense, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Briefcase, Home, MapPin, Pencil, Plus, Trash2 } from 'lucide-react';
import { Button, Checkbox, ErrorAlert, Modal, Segmented, TextField, cx, useForm } from './ui.jsx';
import { Picker } from './Picker.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useAuth } from '../lib/auth.jsx';
import { useCatalog } from '../lib/catalog.js';
import { useToast } from '../lib/toast.jsx';
import { del, get, post, put } from '../lib/api.js';
import { mapsLink } from '../lib/maps.js';

// الخريطة (Leaflet) ما تتحمل إلا لما العميل يفتحها
const MapPicker = lazy(() => import('./MapPicker.jsx'));

const KIND_ICON = { home: Home, work: Briefcase, other: MapPin };

export function useAddresses() {
  const { user } = useAuth();
  return useQuery({ queryKey: ['addresses'], queryFn: () => get('/me/addresses'), enabled: user?.role === 'customer', staleTime: 60_000 });
}

/** وصف العنوان بسطر: "الرياض — العليا — شارع التحلية" */
export function useAddressLine() {
  const { L } = useI18n();
  const { cityById } = useCatalog();
  return (a) => {
    const city = cityById(a.cityId);
    const area = city?.areas?.find((x) => x.id === a.areaId);
    return [L(city), area ? L(area) : a.district, a.address, a.shortAddress].filter(Boolean).join(' — ');
  };
}

function AddressForm({ initial, onClose, onSaved }) {
  const { tr, L } = useI18n();
  const { cities } = useCatalog();
  const f = useForm({
    label: initial?.label || '',
    kind: initial?.kind || 'home',
    cityId: initial?.cityId ? String(initial.cityId) : '',
    areaId: initial?.areaId ? String(initial.areaId) : '',
    district: initial?.district || '',
    address: initial?.address || '',
    shortAddress: initial?.shortAddress || '',
    spot: initial?.lat != null ? { lat: initial.lat, lng: initial.lng } : null,
  });
  const [mapOpen, setMapOpen] = useState(initial?.lat != null);
  const city = cities.find((c) => c.id === Number(f.values.cityId));
  // الخريطة تبدأ من الحي المختار، وإلا من المدينة
  const place = [city?.areas?.find((a) => a.id === Number(f.values.areaId)), city].find((p) => p?.lat != null);
  const spotCenter = place ? { lat: Number(place.lat), lng: Number(place.lng) } : null;
  const kinds = [
    { value: 'home', label: tr('البيت', 'Home') },
    { value: 'work', label: tr('الشغل', 'Work') },
    { value: 'other', label: tr('ثاني', 'Other') },
  ];
  async function submit(e) {
    e.preventDefault();
    const res = await f.submit((v) => {
      const body = {
        label: v.label.trim() || kinds.find((k) => k.value === v.kind).label,
        kind: v.kind,
        cityId: Number(v.cityId),
        areaId: v.areaId ? Number(v.areaId) : null,
        district: v.areaId ? null : v.district.trim() || null,
        address: v.address.trim() || null,
        shortAddress: v.shortAddress.trim() || null,
        lat: v.spot?.lat ?? null,
        lng: v.spot?.lng ?? null,
      };
      return initial?.id ? put(`/me/addresses/${initial.id}`, body) : post('/me/addresses', body);
    });
    if (res?.addresses) onSaved(res);
  }
  return (
    <Modal
      open
      onClose={onClose}
      title={initial?.id ? tr('عدّل العنوان', 'Edit address') : tr('عنوان جديد', 'New address')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{tr('إلغاء', 'Cancel')}</Button>
          <Button type="submit" form="address-form" loading={f.submitting} disabled={!f.values.cityId}>{tr('احفظ', 'Save')}</Button>
        </>
      }
    >
      <form id="address-form" onSubmit={submit} className="space-y-4" noValidate>
        <ErrorAlert error={f.error} />
        <Segmented options={kinds} value={f.values.kind} onChange={(kind) => f.setValues((s) => ({ ...s, kind }))} />
        <TextField label={tr('اسم العنوان (اختياري)', 'Name (optional)')} placeholder={tr('مثلًا: بيت أهلي', 'e.g. My parents’ house')} maxLength={40} value={f.values.label} onChange={f.set('label')} error={f.errors.label} />
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <p className="label">{tr('المدينة', 'City')}</p>
            <Picker label={tr('المدينة', 'City')} searchable placeholder={tr('اختر المدينة', 'Choose a city')} value={f.values.cityId} onChange={(v) => f.setValues((s) => ({ ...s, cityId: v, areaId: '' }))} options={cities.map((c) => ({ value: String(c.id), label: L(c) }))} />
          </div>
          {city?.areas?.length ? (
            <div>
              <p className="label">{tr('الحي', 'District')}</p>
              <Picker label={tr('الحي', 'District')} searchable placeholder={tr('اختر الحي', 'Choose a district')} value={f.values.areaId} onChange={(v) => f.setValues((s) => ({ ...s, areaId: v }))} options={city.areas.map((a) => ({ value: String(a.id), label: L(a) }))} />
            </div>
          ) : (
            <TextField label={tr('الحي', 'District')} maxLength={80} value={f.values.district} onChange={f.set('district')} error={f.errors.district} />
          )}
        </div>
        <TextField label={tr('العنوان التفصيلي', 'Detailed address')} hint={tr('ما يطلع لأي شركة إلا بعد ما تقبل طلبك.', 'Shown to a company only after it accepts your request.')} maxLength={300} value={f.values.address} onChange={f.set('address')} error={f.errors.address} />
        <TextField label={tr('العنوان الوطني المختصر (اختياري)', 'Short national address (optional)')} hint={tr('4 حروف و4 أرقام مثل RRRD2929 — تلقاه في تطبيق سبل أو توكلنا. يسهّل على الفني يوصلك.', '4 letters and 4 digits like RRRD2929, from the SPL or Tawakkalna app.')} dir="ltr" maxLength={10} autoComplete="off" value={f.values.shortAddress} onChange={f.set('shortAddress')} error={f.errors.shortAddress} />
        {/* آخر شي: تحديد المكان على الخريطة (اختياري) */}
        <div className="space-y-3">
          <p className="label">{tr('الموقع على الخريطة (اختياري)', 'Location on the map (optional)')}</p>
          {mapOpen ? (
            <Suspense fallback={<div className="h-64 rounded-2xl bg-[var(--mist)]" />}>
              <MapPicker value={f.values.spot} center={spotCenter} onChange={(spot) => f.setValues((s) => ({ ...s, spot }))} />
            </Suspense>
          ) : (
            <Button variant="soft" size="sm" onClick={() => setMapOpen(true)}><MapPin className="size-4" /> {tr('حدد الموقع على الخريطة', 'Pick on the map')}</Button>
          )}
        </div>
      </form>
    </Modal>
  );
}

/** إدارة العناوين المحفوظة (صفحة الملف الشخصي) */
export function AddressBook() {
  const { tr } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const line = useAddressLine();
  const { data } = useAddresses();
  const [editing, setEditing] = useState(null);
  const list = data?.addresses || [];
  async function remove(a) {
    const res = await del(`/me/addresses/${a.id}`);
    qc.setQueryData(['addresses'], res);
    toast.success(tr('انحذف العنوان', 'Address removed'));
  }
  return (
    <section className="panel space-y-4 p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">{tr('عناويني', 'My addresses')}</h2>
          <p className="text-sm text-slate-600">{tr('احفظ عنوان البيت والشغل، وطلبك الجاي يخلص في ثواني.', 'Save home and work so your next request takes seconds.')}</p>
        </div>
        {list.length < 10 && <Button variant="secondary" size="sm" onClick={() => setEditing({})}><Plus className="size-4" /> {tr('عنوان جديد', 'Add address')}</Button>}
      </div>
      {list.length ? (
        <ul className="grid gap-2.5 sm:grid-cols-2">
          {list.map((a) => {
            const IconC = KIND_ICON[a.kind] || MapPin;
            return (
              <li key={a.id} className="flex items-start gap-3 rounded-[20px] bg-[var(--mist)] p-3.5 ring-1 ring-[var(--line)]">
                <span className="service-icon tone-0 size-10!"><IconC className="size-5" /></span>
                <div className="min-w-0 flex-1">
                  <p className="font-bold">{a.label}</p>
                  <p className="text-sm text-slate-600">{line(a)}</p>
                  {a.lat != null && <a href={mapsLink(a)} target="_blank" rel="noopener noreferrer" className="link text-sm">{tr('الموقع في خرائط جوجل', 'Open in Google Maps')}</a>}
                </div>
                <button type="button" onClick={() => setEditing(a)} className="rounded-full p-2 text-slate-500 hover:bg-[var(--surface)] hover:text-brand-700" aria-label={tr('عدّل', 'Edit')}><Pencil className="size-4" /></button>
                <button type="button" onClick={() => remove(a)} className="rounded-full p-2 text-slate-500 hover:bg-[var(--surface)] hover:text-rose-600" aria-label={tr('احذف', 'Delete')}><Trash2 className="size-4" /></button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="rounded-[20px] bg-[var(--mist)] p-4 text-sm text-slate-600">{tr('ما حفظت أي عنوان للحين.', 'No saved addresses yet.')}</p>
      )}
      {editing && (
        <AddressForm
          initial={editing}
          onClose={() => setEditing(null)}
          onSaved={(res) => {
            qc.setQueryData(['addresses'], res);
            setEditing(null);
            toast.success(tr('انحفظ العنوان', 'Address saved'));
          }}
        />
      )}
    </section>
  );
}

/**
 * عناويني داخل نموذج الطلب: ضغطة على العنوان تعبّي المدينة والحي والعنوان.
 * allowedCityIds (اختياري) = المدن اللي تخدمها الشركة فقط.
 */
export function AddressChips({ onPick, selectedId, allowedCityIds, className }) {
  const { tr } = useI18n();
  const { data } = useAddresses();
  const line = useAddressLine();
  const list = (data?.addresses || []).filter((a) => !allowedCityIds || allowedCityIds.includes(a.cityId));
  if (!list.length) return null;
  return (
    <div className={cx('sm:col-span-2', className)}>
      <p className="label">{tr('عناويني', 'My addresses')}</p>
      <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        {list.map((a) => {
          const IconC = KIND_ICON[a.kind] || MapPin;
          const on = selectedId === a.id;
          return (
            <button
              key={a.id}
              type="button"
              onClick={() => onPick(a)}
              aria-pressed={on}
              title={line(a)}
              className={cx('flex shrink-0 items-center gap-2 rounded-full px-3.5 py-2 text-sm font-semibold ring-1 transition', on ? 'bg-brand-600 text-white ring-brand-600' : 'bg-[var(--surface)] text-slate-700 ring-[var(--line)] hover:ring-brand-300')}
            >
              <IconC className="size-4" /> {a.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** بعد إرسال الطلب: "احفظ هذا العنوان" (لو العنوان جديد) */
export function SaveAddressOption({ checked, onChange, className }) {
  const { tr } = useI18n();
  const { data } = useAddresses();
  if (!data || data.addresses.length >= 10) return null;
  return <Checkbox className={cx('sm:col-span-2', className)} checked={checked} onChange={(e) => onChange(e.target.checked)} label={tr('احفظ هذا العنوان لطلباتي الجاية', 'Save this address for next time')} />;
}

/** يحفظ عنوان الطلب في دفتر العناوين (بهدوء — فشله ما يأثر على الطلب) */
export async function saveRequestAddress(qc, v) {
  if (!v.cityId) return;
  try {
    const res = await post('/me/addresses', {
      label: 'البيت',
      kind: 'home',
      cityId: Number(v.cityId),
      areaId: v.areaId ? Number(v.areaId) : null,
      district: v.areaId ? null : v.district?.trim() || null,
      address: v.address?.trim() || null,
    });
    qc.setQueryData(['addresses'], res);
  } catch {
    // ما يهم
  }
}
