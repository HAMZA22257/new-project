import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Pencil, Trash2, ChevronDown } from 'lucide-react';
import Icon, { ICON_NAMES } from '../../components/Icon.jsx';
import { Badge, Button, Checkbox, ConfirmModal, ErrorAlert, Modal, PageLoader, SelectField, TextField, useForm, cx } from '../../components/ui.jsx';
import { useI18n } from '../../lib/i18n.jsx';
import { useToast } from '../../lib/toast.jsx';
import { get, post, patch, del } from '../../lib/api.js';
import { errorMessage } from '../../lib/messages.js';
import { usePageTitle } from '../../lib/usePageTitle.js';
import { normalize } from '../../lib/catalog.js';

function useAdminCatalog() {
  return useQuery({ queryKey: ['admin-catalog'], queryFn: () => get('/admin/catalog') });
}

function useCatalogRefresh() {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: ['admin-catalog'] });
    qc.invalidateQueries({ queryKey: ['catalog'] });
  };
}

function IconPicker({ value, onChange }) {
  const { tr } = useI18n();
  return (
    <div>
      <p className="label">{tr('الأيقونة', 'Icon')}</p>
      <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto rounded-xl border border-slate-200 p-2">
        {ICON_NAMES.map((name) => (
          <button key={name} type="button" onClick={() => onChange(name)} title={name} className={cx('flex size-9 items-center justify-center rounded-lg', value === name ? 'bg-brand-600 text-white' : 'text-slate-600 hover:bg-slate-100')}>
            <Icon name={name} className="size-4.5" />
          </button>
        ))}
      </div>
    </div>
  );
}

/** نموذج عام للتصنيف / الخدمة / نوع الخدمة / المدينة */
function EntityModal({ kind, initial, categories, onClose, onSaved }) {
  const { tr, L } = useI18n();
  const f = useForm({
    slug: '',
    nameAr: '',
    nameEn: '',
    icon: 'wrench',
    keywords: '',
    categoryId: categories?.[0]?.id ? String(categories[0].id) : '',
    regionAr: '',
    regionEn: '',
    lat: '',
    lng: '',
    sortOrder: 0,
    isActive: true,
    isUrgent: false,
    ...initial?.values,
  });
  const v = f.values;
  const titles = {
    category: tr('تصنيف', 'Category'),
    service: tr('خدمة', 'Service'),
    type: tr('نوع خدمة', 'Service type'),
    city: tr('مدينة', 'City'),
    area: tr('حي', 'District'),
  };

  async function submit(e) {
    e.preventDefault();
    const base = { nameAr: v.nameAr, nameEn: v.nameEn, sortOrder: Number(v.sortOrder) || 0, isActive: v.isActive };
    let body;
    let url;
    if (kind === 'category') {
      body = { ...base, slug: v.slug, icon: v.icon };
      url = initial?.id ? `/admin/categories/${initial.id}` : '/admin/categories';
    } else if (kind === 'service') {
      body = { ...base, slug: v.slug, icon: v.icon, keywords: v.keywords, categoryId: Number(v.categoryId), isUrgent: !!v.isUrgent };
      url = initial?.id ? `/admin/services/${initial.id}` : '/admin/services';
    } else if (kind === 'type') {
      body = base;
      url = initial?.id ? `/admin/types/${initial.id}` : `/admin/services/${initial.serviceId}/types`;
    } else if (kind === 'area') {
      body = { ...base, slug: v.slug, lat: v.lat === '' ? null : Number(v.lat), lng: v.lng === '' ? null : Number(v.lng) };
      url = initial?.id ? `/admin/areas/${initial.id}` : `/admin/cities/${initial.cityId}/areas`;
    } else {
      body = { ...base, slug: v.slug, regionAr: v.regionAr || null, regionEn: v.regionEn || null, lat: v.lat === '' ? null : Number(v.lat), lng: v.lng === '' ? null : Number(v.lng) };
      url = initial?.id ? `/admin/cities/${initial.id}` : '/admin/cities';
    }
    const res = await f.submit(() => (initial?.id ? patch(url, body) : post(url, body)));
    if (res?.ok) onSaved();
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`${initial?.id ? tr('عدّل', 'Edit') : tr('إضافة', 'Add')} ${titles[kind]}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{tr('إلغاء', 'Cancel')}</Button>
          <Button type="submit" form="entity-form" loading={f.submitting}>{tr('احفظ', 'Save')}</Button>
        </>
      }
    >
      <form id="entity-form" onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
        <ErrorAlert error={f.error} className="sm:col-span-2" />
        <TextField label={tr('الاسم بالعربية', 'Arabic name')} required value={v.nameAr} onChange={f.set('nameAr')} error={f.errors.nameAr} maxLength={60} />
        <TextField label={tr('الاسم بالإنجليزية', 'English name')} required dir="ltr" value={v.nameEn} onChange={f.set('nameEn')} error={f.errors.nameEn} maxLength={60} />
        {kind !== 'type' && (
          <TextField label={tr('المعرّف في الرابط (slug)', 'URL slug')} required dir="ltr" placeholder="air-conditioning" value={v.slug} onChange={f.set('slug')} error={f.errors.slug} maxLength={50} hint={tr('حروف إنجليزية صغيرة وأرقام وشرطة', 'lowercase letters, numbers, dashes')} />
        )}
        {kind === 'service' && (
          <SelectField label={tr('التصنيف', 'Category')} value={v.categoryId} onChange={f.set('categoryId')}>
            {categories.map((c) => <option key={c.id} value={c.id}>{L(c)}</option>)}
          </SelectField>
        )}
        {kind === 'service' && (
          <Checkbox
            className="sm:col-span-2"
            label={tr('خدمة طوارئ', 'Emergency service')}
            description={tr('تطلع في صفحة "فزعة الآن" مع الشركات الفاتحة حاليًا (مثل السطحة وفتح الأقفال)', 'Shown on the "Fazaa Now" page with companies open right now (e.g. towing, locksmith)')}
            checked={!!v.isUrgent}
            onChange={f.set('isUrgent')}
          />
        )}
        {kind === 'service' && (
          <TextField className="sm:col-span-2" label={tr('كلمات مفتاحية للبحث', 'Search keywords')} value={v.keywords} onChange={f.set('keywords')} error={f.errors.keywords} maxLength={500} hint={tr('كلمات يكتبها الناس لما يدوّرون على هذي الخدمة، بينها مسافات (مثلًا: مكيف سبليت فريون)', 'Words people type to find this service')} />
        )}
        {kind === 'city' && (
          <>
            <TextField label={tr('المنطقة بالعربية', 'Region (AR)')} value={v.regionAr} onChange={f.set('regionAr')} maxLength={60} />
            <TextField label={tr('المنطقة بالإنجليزية', 'Region (EN)')} dir="ltr" value={v.regionEn} onChange={f.set('regionEn')} maxLength={60} />
          </>
        )}
        {(kind === 'city' || kind === 'area') && (
          <>
            <TextField label={tr('خط العرض (اختياري)', 'Latitude (optional)')} type="number" step="0.0001" dir="ltr" value={v.lat} onChange={f.set('lat')} error={f.errors.lat} />
            <TextField label={tr('خط الطول (اختياري)', 'Longitude (optional)')} type="number" step="0.0001" dir="ltr" value={v.lng} onChange={f.set('lng')} error={f.errors.lng} />
          </>
        )}
        <TextField label={tr('الترتيب', 'Sort order')} type="number" min="0" value={v.sortOrder} onChange={f.set('sortOrder')} />
        <div className="flex items-end pb-2">
          <Checkbox label={tr('مفعّل (ظاهر للمستخدمين)', 'Active (visible)')} checked={v.isActive} onChange={f.set('isActive')} />
        </div>
        {(kind === 'category' || kind === 'service') && (
          <div className="sm:col-span-2">
            <IconPicker value={v.icon} onChange={(name) => f.setValues((s) => ({ ...s, icon: name }))} />
          </div>
        )}
      </form>
    </Modal>
  );
}

function useDelete() {
  const { tr, locale } = useI18n();
  const toast = useToast();
  const refresh = useCatalogRefresh();
  const [target, setTarget] = useState(null);
  const [busy, setBusy] = useState(false);
  const modal = (
    <ConfirmModal
      open={!!target}
      onClose={() => setTarget(null)}
      title={tr('تأكيد الحذف', 'Confirm delete')}
      message={tr(`تحذف "${target?.label}"؟ إذا كان مستخدم فالأفضل توقّفه بدل ما تحذفه.`, `Delete "${target?.label}"? If in use, deactivate instead.`)}
      confirmLabel={tr('احذف', 'Delete')}
      loading={busy}
      onConfirm={async () => {
        setBusy(true);
        try {
          await del(target.url);
          refresh();
          setTarget(null);
          toast.success(tr('انحذف', 'Deleted'));
        } catch (err) {
          toast.error(errorMessage(err, locale));
        } finally {
          setBusy(false);
        }
      }}
    />
  );
  return [setTarget, modal];
}

export function AdminCatalog() {
  const { tr, L } = useI18n();
  usePageTitle(tr('التصنيفات والخدمات', 'Categories & services'));
  const { data, isLoading, error } = useAdminCatalog();
  const refresh = useCatalogRefresh();
  const toast = useToast();
  const [modal, setModal] = useState(null);
  const [open, setOpen] = useState(() => new Set());
  const [askDelete, deleteModal] = useDelete();

  if (isLoading) return <PageLoader />;
  if (error) return <ErrorAlert error={error} />;

  const toggle = (id) => setOpen((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const vals = (o) => ({ slug: o.slug, nameAr: o.nameAr, nameEn: o.nameEn, icon: o.icon || 'wrench', keywords: o.keywords || '', sortOrder: o.sortOrder, isActive: o.isActive, isUrgent: !!o.isUrgent });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-600">{tr('التعديلات تطلع على طول في الموقع. الخدمة المستخدمة ما تنحذف — وقّفها بدالها.', 'Changes go live immediately. Services in use cannot be deleted — deactivate them.')}</p>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => setModal({ kind: 'service' })}><Plus className="size-4.5" /> {tr('خدمة', 'Service')}</Button>
          <Button onClick={() => setModal({ kind: 'category' })}><Plus className="size-4.5" /> {tr('تصنيف', 'Category')}</Button>
        </div>
      </div>

      {data.categories.map((cat) => (
        <section key={cat.id} className="card overflow-hidden">
          <div className="flex items-center gap-3 px-4 py-3 sm:px-5">
            <span className="flex size-10 items-center justify-center rounded-xl bg-brand-600 text-white"><Icon name={cat.icon} /></span>
            <div className="min-w-0 flex-1">
              <p className="font-bold">{L(cat)} {!cat.isActive && <Badge tone="slate">{tr('موقوف', 'Inactive')}</Badge>}</p>
              <p className="text-sm text-slate-500" dir="ltr">{cat.slug} · {cat.services.length}</p>
            </div>
            <Button variant="ghost" size="icon" onClick={() => setModal({ kind: 'category', initial: { id: cat.id, values: vals(cat) } })} aria-label={tr('عدّل', 'Edit')}><Pencil className="size-4.5" /></Button>
            <Button variant="ghost" size="icon" onClick={() => askDelete({ url: `/admin/categories/${cat.id}`, label: L(cat) })} aria-label={tr('احذف', 'Delete')}><Trash2 className="size-4.5 text-red-600" /></Button>
          </div>
          <ul className="divide-y divide-slate-100 border-t border-slate-100">
            {cat.services.map((s) => (
              <li key={s.id}>
                <div className="flex items-center gap-3 px-4 py-2.5 sm:px-5">
                  <button type="button" onClick={() => toggle(s.id)} className="flex min-w-0 flex-1 items-center gap-3 text-start" aria-expanded={open.has(s.id)}>
                    <ChevronDown className={cx('size-4 shrink-0 text-slate-400 transition', open.has(s.id) && 'rotate-180')} />
                    <Icon name={s.icon} className="size-4.5 shrink-0 text-brand-600" />
                    <span className="min-w-0">
                      <span className="font-medium">{L(s)}</span> {!s.isActive && <Badge tone="slate">{tr('موقوفة', 'Inactive')}</Badge>}
                      {s.isUrgent && <Badge tone="red">{tr('طوارئ', 'Emergency')}</Badge>}
                      <span className="block text-xs text-slate-500">{tr(`${s.companies} شركة · ${s.requests} طلب · ${s.types.length} نوع`, `${s.companies} companies · ${s.requests} requests · ${s.types.length} types`)}</span>
                    </span>
                  </button>
                  <Button variant="ghost" size="sm" onClick={async () => {
                    try {
                      await patch(`/admin/services/${s.id}`, { ...vals(s), categoryId: cat.id, isActive: !s.isActive });
                      refresh();
                    } catch (err) { toast.error(errorMessage(err)); }
                  }}>{s.isActive ? tr('وقّف', 'Deactivate') : tr('فعّل', 'Activate')}</Button>
                  <Button variant="ghost" size="icon" onClick={() => setModal({ kind: 'service', initial: { id: s.id, values: { ...vals(s), categoryId: String(cat.id) } } })} aria-label={tr('عدّل', 'Edit')}><Pencil className="size-4" /></Button>
                  <Button variant="ghost" size="icon" onClick={() => askDelete({ url: `/admin/services/${s.id}`, label: L(s) })} aria-label={tr('احذف', 'Delete')}><Trash2 className="size-4 text-red-600" /></Button>
                </div>
                {open.has(s.id) && (
                  <div className="bg-slate-50 px-4 py-3 sm:px-12">
                    <div className="flex flex-wrap items-center gap-2">
                      {s.types.map((t) => (
                        <span key={t.id} className={cx('chip gap-1 pe-1', !t.isActive && 'opacity-50')}>
                          {L(t)}
                          <button type="button" className="rounded p-0.5 hover:bg-slate-200" onClick={() => setModal({ kind: 'type', initial: { id: t.id, values: { nameAr: t.nameAr, nameEn: t.nameEn, sortOrder: t.sortOrder, isActive: t.isActive } } })} aria-label={tr('عدّل', 'Edit')}><Pencil className="size-3.5" /></button>
                          <button type="button" className="rounded p-0.5 text-red-600 hover:bg-red-50" onClick={() => askDelete({ url: `/admin/types/${t.id}`, label: L(t) })} aria-label={tr('احذف', 'Delete')}><Trash2 className="size-3.5" /></button>
                        </span>
                      ))}
                      <Button variant="soft" size="sm" onClick={() => setModal({ kind: 'type', initial: { serviceId: s.id } })}><Plus className="size-4" /> {tr('نوع جديد', 'New type')}</Button>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}

      {modal && (
        <EntityModal
          kind={modal.kind}
          initial={modal.initial}
          categories={data.categories}
          onClose={() => setModal(null)}
          onSaved={() => { setModal(null); refresh(); toast.success(tr('انحفظ', 'Saved')); }}
        />
      )}
      {deleteModal}
    </div>
  );
}

export function AdminCities() {
  const { tr, L } = useI18n();
  usePageTitle(tr('المدن', 'Cities'));
  const { data, isLoading, error } = useAdminCatalog();
  const refresh = useCatalogRefresh();
  const toast = useToast();
  const [modal, setModal] = useState(null);
  const [areaModal, setAreaModal] = useState(null);
  const [openCity, setOpenCity] = useState(null);
  const [q, setQ] = useState('');
  const [areaQ, setAreaQ] = useState('');
  const [askDelete, deleteModal] = useDelete();
  if (isLoading) return <PageLoader />;
  if (error) return <ErrorAlert error={error} />;
  const city = data.cities.find((c) => c.id === openCity);
  const matches = (x, term) => normalize(`${x.nameAr} ${x.nameEn} ${x.slug} ${x.regionAr || ''}`).includes(normalize(term));
  const shownCities = data.cities.filter((c) => matches(c, q));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <input type="search" className="input max-w-sm" value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr('ابحث عن مدينة أو منطقة…', 'Search cities or regions…')} aria-label={tr('ابحث في المدن', 'Search cities')} />
        <span className="text-sm text-slate-500">{tr(`${shownCities.length} من ${data.cities.length}`, `${shownCities.length} of ${data.cities.length}`)}</span>
        <Button onClick={() => setModal({})}><Plus className="size-4.5" /> {tr('أضف مدينة', 'Add city')}</Button>
      </div>
      {city && (
        <section className="card p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-bold">{tr(`أحياء ${L(city)}`, `${L(city)} districts`)}</h3>
            <div className="flex gap-2">
              <Button size="sm" onClick={() => setAreaModal({ cityId: city.id })}><Plus className="size-4" /> {tr('أضف حي', 'Add district')}</Button>
              <Button size="sm" variant="ghost" onClick={() => setOpenCity(null)}>{tr('إغلاق', 'Close')}</Button>
            </div>
          </div>
          {city.areas.length === 0 ? (
            <p className="mt-3 text-slate-500">{tr('ما فيه أحياء لهذي المدينة للحين.', 'No districts for this city yet.')}</p>
          ) : (
            <>
            <input type="search" className="input mt-4 max-w-sm" value={areaQ} onChange={(e) => setAreaQ(e.target.value)} placeholder={tr('ابحث عن حي…', 'Search districts…')} aria-label={tr('ابحث عن حي', 'Search districts')} />
            <ul className="mt-4 flex flex-wrap gap-2">
              {city.areas.filter((a) => matches(a, areaQ)).map((a) => (
                <li key={a.id} className={cx('chip gap-1 pe-1', !a.isActive && 'opacity-50')}>
                  {L(a)}
                  <button type="button" className="rounded p-0.5 hover:bg-slate-200" onClick={() => setAreaModal({ id: a.id, cityId: city.id, values: { slug: a.slug, nameAr: a.nameAr, nameEn: a.nameEn, lat: a.lat ?? '', lng: a.lng ?? '', sortOrder: a.sortOrder, isActive: a.isActive } })} aria-label={tr('عدّل', 'Edit')}><Pencil className="size-3.5" /></button>
                  <button type="button" className="rounded p-0.5 text-red-600 hover:bg-red-50" onClick={() => askDelete({ url: `/admin/areas/${a.id}`, label: L(a) })} aria-label={tr('احذف', 'Delete')}><Trash2 className="size-3.5" /></button>
                </li>
              ))}
            </ul>
            </>
          )}
        </section>
      )}
      <div className="card overflow-x-auto" tabIndex={0}>
        <table className="w-full min-w-[560px] text-[0.9375rem]">
          <thead className="bg-slate-50 text-sm text-slate-600">
            <tr>
              <th className="px-4 py-3 text-start font-semibold">{tr('المدينة', 'City')}</th>
              <th className="px-4 py-3 text-start font-semibold">{tr('المنطقة', 'Region')}</th>
              <th className="px-4 py-3 text-start font-semibold">{tr('الشركات', 'Companies')}</th>
              <th className="px-4 py-3 text-start font-semibold">{tr('الأحياء', 'Districts')}</th>
              <th className="px-4 py-3 text-start font-semibold">{tr('الحالة', 'Status')}</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {shownCities.map((c) => (
              <tr key={c.id}>
                <td className="px-4 py-2.5 font-medium">{L(c)} <span className="text-sm text-slate-500" dir="ltr">({c.slug})</span></td>
                <td className="px-4 py-2.5 text-slate-600">{L(c, 'region')}</td>
                <td className="px-4 py-2.5 tabular-nums">{c.companies}</td>
                <td className="px-4 py-2.5">
                  <button type="button" className="link text-sm" onClick={() => { setOpenCity(c.id); setAreaQ(''); }}>{tr(`${c.areas.length} حي`, `${c.areas.length} districts`)}</button>
                </td>
                <td className="px-4 py-2.5">{c.isActive ? <Badge tone="green">{tr('مفعّلة', 'Active')}</Badge> : <Badge>{tr('موقوفة', 'Inactive')}</Badge>}</td>
                <td className="px-4 py-2.5 text-end">
                  <Button variant="ghost" size="icon" onClick={() => setModal({ id: c.id, values: { slug: c.slug, nameAr: c.nameAr, nameEn: c.nameEn, regionAr: c.regionAr || '', regionEn: c.regionEn || '', lat: c.lat ?? '', lng: c.lng ?? '', sortOrder: c.sortOrder, isActive: c.isActive } })} aria-label={tr('عدّل', 'Edit')}><Pencil className="size-4" /></Button>
                  <Button variant="ghost" size="icon" onClick={() => askDelete({ url: `/admin/cities/${c.id}`, label: L(c) })} aria-label={tr('احذف', 'Delete')}><Trash2 className="size-4 text-red-600" /></Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {modal && <EntityModal kind="city" initial={modal.id ? modal : null} onClose={() => setModal(null)} onSaved={() => { setModal(null); refresh(); toast.success(tr('انحفظ', 'Saved')); }} />}
      {areaModal && <EntityModal kind="area" initial={areaModal} onClose={() => setAreaModal(null)} onSaved={() => { setAreaModal(null); refresh(); toast.success(tr('انحفظ', 'Saved')); }} />}
      {deleteModal}
    </div>
  );
}
