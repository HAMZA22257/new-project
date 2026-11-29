import { lazy, Suspense, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useSearchParams } from 'react-router-dom';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { SlidersHorizontal, SearchX, Scale, X, Sparkle, List, Map as MapIcon, MessageSquareQuote, ArrowUpDown, MapPin, Wrench, Navigation } from 'lucide-react';
import SearchBox from '../components/SearchBox.jsx';
import QuoteRequest from '../components/QuoteRequest.jsx';
import CompanyCard from '../components/CompanyCard.jsx';
import Icon from '../components/Icon.jsx';
import { Button, ErrorAlert, Pagination, Spinner, cx, Segmented } from '../components/ui.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useCatalog } from '../lib/catalog.js';
import { useSite } from '../lib/site.jsx';
import { get } from '../lib/api.js';
import { arCount, formatNumber, formatPrice } from '../lib/format.js';
import { usePageTitle } from '../lib/usePageTitle.js';
import { Picker } from '../components/Picker.jsx';
import { ServiceAlertButton } from '../components/ServiceAlerts.jsx';
import { CompareTray } from './Compare.jsx';
import { useMedia } from '../lib/useMedia.js';
import { trackStep } from '../lib/funnel.js';

const PRICE_BUCKETS = {
  lt100: { priceMax: 100 },
  '100-200': { priceMin: 100, priceMax: 200 },
  '200-500': { priceMin: 200, priceMax: 500 },
  gt500: { priceMin: 500 },
};
// مكتبة الخريطة تُحمّل فقط عند فتح عرض الخريطة (حتى يبقى البحث خفيفًا)
const CompaniesMap = lazy(() => import('../components/CompaniesMap.jsx'));
const FILTER_KEYS = ['type', 'area', 'priceMin', 'priceMax', 'rating', 'kind', 'instant', 'warranty', 'femaleTeam', 'verified', 'contactVerified', 'accepting', 'openNow', 'distance'];
const DEFAULT_QUICK = ['ac', 'plumbing', 'electricity', 'cleaning', 'towing', 'car-maintenance', 'moving', 'pest-control'];

function bucketFrom(params) {
  const min = params.get('priceMin');
  const max = params.get('priceMax');
  return Object.entries(PRICE_BUCKETS).find(([, v]) => String(v.priceMin ?? '') === (min ?? '') && String(v.priceMax ?? '') === (max ?? ''))?.[0] || '';
}

/** اختيار واحد من مجموعة — كشرائح تُضغط بسهولة على الجوال (بدل أزرار راديو صغيرة) */
function ChipGroup({ legend, options, value, onChange }) {
  return (
    <fieldset>
      <legend className="mb-2.5 text-[0.9375rem] font-bold text-ink-700">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)} className={cx('chip', value === o.value && 'chip-active')}>
            {o.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

/** مفتاح تشغيل/إيقاف بسطر واحد */
function Toggle({ label, checked, onChange }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 py-1.5 text-[0.9375rem] text-slate-800">
      {label}
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
      <span className="relative h-6 w-10 shrink-0 rounded-full bg-slate-200 transition peer-checked:bg-brand-600 peer-focus-visible:ring-4 peer-focus-visible:ring-brand-100 after:absolute after:top-0.5 after:size-5 after:rounded-full after:bg-white after:shadow after:transition-[left,right] after:content-[''] ltr:after:left-0.5 ltr:peer-checked:after:left-[18px] rtl:after:right-0.5 rtl:peer-checked:after:right-[18px]" aria-hidden="true" />
    </label>
  );
}

function Filters({ params, update, origin }) {
  const { tr, L, locale } = useI18n();
  const { services, cities, serviceBySlug, cityBySlug } = useCatalog();
  const service = serviceBySlug(params.get('service'));
  const city = cityBySlug(params.get('city'));
  const customBudget = params.get('priceMax') && !bucketFrom(params);

  return (
    <div className="space-y-6">
      <div className="grid gap-3">
        <div>
          <p className="mb-2 block text-[0.9375rem] font-bold text-ink-700">{tr('الخدمة', 'Service')}</p>
          <Picker
            label={tr('الخدمة', 'Service')}
            icon={Wrench}
            value={params.get('service') || ''}
            onChange={(v) => update({ service: v, type: '', q: '' })}
            allLabel={tr('كل الخدمات', 'All services')}
            searchable
            options={services.map((s) => ({ value: s.slug, label: L(s) }))}
          />
        </div>
        {service?.types.length > 0 && (
          <ChipGroup
            legend={tr('نوع الخدمة', 'Service type')}
            value={params.get('type') || ''}
            onChange={(v) => update({ type: v })}
            options={[{ value: '', label: tr('الكل', 'All') }, ...service.types.map((t) => ({ value: String(t.id), label: L(t) }))]}
          />
        )}
      </div>

      <div className="grid gap-3 border-t border-[var(--line)] pt-5">
        <div>
          <p className="mb-2 block text-[0.9375rem] font-bold text-ink-700">{tr('المدينة', 'City')}</p>
          <Picker
            label={tr('المدينة', 'City')}
            icon={MapPin}
            value={params.get('city') || ''}
            onChange={(v) => update({ city: v, area: '' })}
            allLabel={tr('كل المدن', 'All cities')}
            searchable
            options={cities.map((c) => ({ value: c.slug, label: L(c) }))}
          />
        </div>
        {city?.areas?.length > 0 && (
          <div>
            <p className="mb-2 block text-[0.9375rem] font-bold text-ink-700">{tr('الحي', 'District')}</p>
            <Picker
              label={tr('الحي', 'District')}
              icon={Navigation}
              value={params.get('area') || ''}
              onChange={(v) => update({ area: v })}
              allLabel={tr('كل الأحياء', 'All districts')}
              searchable
              options={city.areas.map((a) => ({ value: a.slug, label: L(a) }))}
            />
          </div>
        )}
        {origin ? (
          <ChipGroup
            legend={origin.source === 'device' ? tr('المسافة من موقعك', 'Distance from you') : tr('المسافة من مركز المنطقة المختارة', 'Distance from the chosen area')}
            value={params.get('distance') || ''}
            onChange={(v) => update({ distance: v })}
            options={[
              { value: '', label: tr('أي مسافة', 'Any') },
              { value: '5', label: tr('أقل من 5 كم', '< 5 km') },
              { value: '10', label: tr('أقل من 10 كم', '< 10 km') },
              { value: '25', label: tr('أقل من 25 كم', '< 25 km') },
            ]}
          />
        ) : (
          <p className="rounded-2xl bg-slate-50 p-3 text-sm leading-relaxed text-slate-600">
            {tr('عشان ترتب حسب المسافة اختر مدينة أو اضغط زر الموقع في مربع البحث.', 'To filter by distance, pick a city or tap the location button.')}
          </p>
        )}
      </div>

      <div className="space-y-5 border-t border-[var(--line)] pt-5">
        <ChipGroup
          legend={tr('السعر', 'Price')}
          value={customBudget ? 'custom' : bucketFrom(params)}
          onChange={(v) => v !== 'custom' && update({ priceMin: PRICE_BUCKETS[v]?.priceMin ?? '', priceMax: PRICE_BUCKETS[v]?.priceMax ?? '' })}
          options={[
            { value: '', label: tr('أي سعر', 'Any') },
            { value: 'lt100', label: tr('أقل من 100', 'Under 100') },
            { value: '100-200', label: '100 – 200' },
            { value: '200-500', label: '200 – 500' },
            { value: 'gt500', label: tr('أكثر من 500', 'Over 500') },
            ...(customBudget ? [{ value: 'custom', label: tr(`ميزانيتي: لين ${formatPrice(Number(params.get('priceMax')), locale)}`, `Up to ${formatPrice(Number(params.get('priceMax')), locale)}`) }] : []),
          ]}
        />
        <ChipGroup
          legend={tr('التقييم', 'Rating')}
          value={params.get('rating') || ''}
          onChange={(v) => update({ rating: v })}
          options={[
            { value: '', label: tr('أي تقييم', 'Any') },
            { value: '4', label: tr('4 نجوم فأعلى', '4★ & up') },
            { value: '3', label: tr('3 نجوم فأعلى', '3★ & up') },
          ]}
        />
      </div>

      <div className="border-t border-[var(--line)] pt-4">
        <p className="label">{tr('مين يقدّم الخدمة', 'Provided by')}</p>
        <Segmented
          value={params.get('kind') || ''}
          onChange={(v) => update({ kind: v })}
          options={[
            { value: '', label: tr('الكل', 'All') },
            { value: 'business', label: tr('شركات', 'Companies') },
            { value: 'individual', label: tr('فنيين مستقلين', 'Technicians') },
          ]}
        />
      </div>

      <fieldset className="border-t border-[var(--line)] pt-4">
        <legend className="sr-only">{tr('حالة الشركة', 'Company status')}</legend>
        <Toggle label={tr('حجز فوري (موعد متأكد على طول)', 'Instant booking')} checked={params.get('instant') === '1'} onChange={(on) => update({ instant: on ? '1' : '' })} />
        <Toggle label={tr('يضمن شغله (ضمان فزعة)', 'Guarantees the work')} checked={params.get('warranty') === '1'} onChange={(on) => update({ warranty: on ? '1' : '' })} />
        <Toggle label={tr('فريق نسائي (فنيات)', 'Female team')} checked={params.get('femaleTeam') === '1'} onChange={(on) => update({ femaleTeam: on ? '1' : '' })} />
        <Toggle label={tr('سجل تجاري موثّق', 'Verified CR')} checked={params.get('verified') === '1'} onChange={(on) => update({ verified: on ? '1' : '' })} />
        <Toggle label={tr('جوال/تواصل موثّق (يشمل الفنيين)', 'Verified contact (incl. technicians)')} checked={params.get('contactVerified') === '1'} onChange={(on) => update({ contactVerified: on ? '1' : '' })} />
        <Toggle label={tr('تستقبل الطلبات من المنصة', 'Accepting requests')} checked={params.get('accepting') === '1'} onChange={(on) => update({ accepting: on ? '1' : '' })} />
        <Toggle label={tr('فاتحين الحين', 'Open now')} checked={params.get('openNow') === '1'} onChange={(on) => update({ openNow: on ? '1' : '' })} />
      </fieldset>
    </div>
  );
}

/** ما فيه نتايج: أقرب مدن فيها نفس الخدمة، خدمات قريبة في نفس المدينة، و"نبّهني" لما تنضم شركة */
function NoResults({ data, service, city, activeFilters, clearAll, update }) {
  const { tr, L, locale } = useI18n();
  const alt = data?.alternatives;
  const hasAlt = alt && (alt.cities.length > 0 || alt.services.length > 0);
  return (
    <div className="panel space-y-6 p-6 text-center sm:p-8">
      <div>
        <span className="mx-auto mb-3 flex size-14 items-center justify-center rounded-full bg-brand-50 text-brand-600"><SearchX className="size-7" /></span>
        <h2 className="text-xl font-bold">
          {service && city ? tr(`ما فيه شركات ${L(service)} في ${L(city)} للحين`, `No ${L(service)} companies in ${L(city)} yet`) : tr('ما لقينا شركات مطابقة', 'No companies found')}
        </h2>
        <p className="mx-auto mt-1 max-w-md text-slate-600">
          {hasAlt ? tr('بس لقينا لك بدائل قريبة:', 'But here are some close alternatives:') : tr('جرّب مدينة أو حي ثاني، أو شيل بعض الفلاتر، أو دوّر بكلمة أعم.', 'Try another city or district, remove a filter, or use a broader term.')}
        </p>
      </div>
      {alt?.cities.length > 0 && (
        <div>
          <p className="mb-2 text-sm font-bold text-slate-500">{tr(`${L(service)} في مدن قريبة`, `${L(service)} in nearby cities`)}</p>
          <div className="flex flex-wrap justify-center gap-2">
            {alt.cities.map((c) => (
              <button key={c.slug} type="button" onClick={() => update({ city: c.slug, area: '', distance: '' })} className="hero-chip">
                <MapPin className="size-4 text-brand-600" /> {L(c)}
                <span className="text-xs text-slate-500">
                  {tr(`${formatNumber(c.count, locale)} ${arCount(c.count, 'شركة', 'شركات')}`, `${c.count} companies`)}
                  {c.distanceKm != null && tr(` · ${formatNumber(c.distanceKm, locale)} كم`, ` · ${c.distanceKm} km`)}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
      {alt?.services.length > 0 && (
        <div>
          <p className="mb-2 text-sm font-bold text-slate-500">{tr(`خدمات قريبة منها في ${L(city)}`, `Related services in ${L(city)}`)}</p>
          <div className="flex flex-wrap justify-center gap-2">
            {alt.services.map((s) => (
              <button key={s.slug} type="button" onClick={() => update({ service: s.slug, type: '', q: '' })} className="hero-chip">
                <Icon name={s.icon} className="size-4 text-brand-600" /> {L(s)} <span className="text-xs text-slate-500">({formatNumber(s.count, locale)})</span>
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="flex flex-wrap justify-center gap-2 border-t border-[var(--line)] pt-5">
        {service && <ServiceAlertButton service={service} city={city} />}
        {activeFilters > 0 && <Button variant="secondary" onClick={clearAll}>{tr('امسح الفلاتر', 'Clear filters')}</Button>}
        <Button variant="ghost" to="/services">{tr('تصفح كل الخدمات', 'Browse all services')}</Button>
      </div>
    </div>
  );
}

/** لوحة سفلية للجوال (الفلاتر): تطلع من تحت، وزر النتائج ثابت أسفلها */
function BottomSheet({ open, onClose, title, children, footer }) {
  const { tr } = useI18n();
  useEffect(() => {
    if (!open) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const esc = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', esc);
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener('keydown', esc);
    };
  }, [open, onClose]);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label={title}>
      <button type="button" className="sheet-backdrop absolute inset-0 bg-black/40" onClick={onClose} aria-label={tr('إغلاق', 'Close')} />
      <div className="sheet-panel absolute inset-x-0 bottom-0 flex max-h-[88dvh] flex-col rounded-t-[28px] bg-[var(--surface)] shadow-2xl">
        <div className="flex items-center justify-between px-5 pb-2 pt-3">
          <span className="absolute start-1/2 top-2 h-1.5 w-12 -translate-x-1/2 rounded-full bg-slate-200 rtl:translate-x-1/2" aria-hidden="true" />
          <h2 className="mt-3 text-lg font-bold">{title}</h2>
          <button type="button" onClick={onClose} className="mt-3 rounded-full p-2 text-slate-500 hover:bg-slate-100" aria-label={tr('إغلاق', 'Close')}><X className="size-5" /></button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 pb-5">{children}</div>
        <div className="flex gap-2 border-t border-[var(--line)] px-5 pt-3 safe-bottom">{footer}</div>
      </div>
    </div>,
    document.body
  );
}

export default function SearchPage() {
  useEffect(() => trackStep('search'), []);
  const { tr, L, locale } = useI18n();
  const [params, setParams] = useSearchParams();
  const { home } = useSite();
  const { serviceBySlug, cityBySlug, areaBySlug, isLoading: catalogLoading } = useCatalog();
  const [filtersOpen, setFiltersOpen] = useState(false);
  // لوحة الفلاتر الجانبية للكمبيوتر بس — على الجوال الفلاتر في اللوحة السفلية (ما نبنيها مرتين)
  const wide = useMedia('(min-width: 1024px)');
  const [quoteOpen, setQuoteOpen] = useState(false);
  // طريقة العرض (قائمة/خريطة) لا تغير النتائج، فلا نعيد طلبها من الخادم عند التبديل
  const apiParams = new URLSearchParams(params);
  apiParams.delete('view');
  const apiQs = apiParams.toString();

  const { data, isLoading, isFetching, error } = useQuery({
    queryKey: ['search', apiQs],
    queryFn: () => get(`/search${apiQs ? `?${apiQs}` : ''}`),
    placeholderData: keepPreviousData,
  });

  function update(patch) {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v === '' || v == null) next.delete(k);
      else next.set(k, v);
    }
    if (!('page' in patch)) next.delete('page');
    setParams(next);
  }
  const clearAll = () => update(Object.fromEntries(FILTER_KEYS.map((k) => [k, ''])));

  const service = serviceBySlug(params.get('service'));
  const city = cityBySlug(params.get('city'));
  const area = areaBySlug(params.get('city'), params.get('area'));
  const place = area && city ? `${L(area)}، ${L(city)}` : city ? L(city) : null;
  const q = params.get('q');
  let title;
  if (service && place) title = tr(`${L(service)} في ${place}`, `${L(service)} in ${place}`);
  else if (service) title = tr(`شركات ${L(service)}`, `${L(service)} companies`);
  else if (q) title = tr(`نتائج البحث عن «${q}»`, `Results for “${q}”`);
  else if (place) title = tr(`الشركات في ${place}`, `Companies in ${place}`);
  else title = tr('كل الشركات', 'All companies');
  usePageTitle(title);

  const activeFilters = FILTER_KEYS.filter((k) => params.get(k)).length;
  const view = params.get('view') === 'map' ? 'map' : 'list';
  const quick = (home?.quickServices?.length ? home.quickServices : DEFAULT_QUICK).map((s) => serviceBySlug(s)).filter(Boolean);

  // الفلاتر المفعّلة كشرائح تنحذف بضغطة
  const typeName = service?.types.find((t) => String(t.id) === params.get('type'));
  const chips = [
    typeName && ['type', L(typeName), { type: '' }],
    area && ['area', L(area), { area: '' }],
    (params.get('priceMin') || params.get('priceMax')) && [
      'price',
      params.get('priceMin') && params.get('priceMax')
        ? `${formatPrice(Number(params.get('priceMin')), locale)} – ${formatPrice(Number(params.get('priceMax')), locale)}`
        : params.get('priceMax')
          ? tr(`لين ${formatPrice(Number(params.get('priceMax')), locale)}`, `Up to ${formatPrice(Number(params.get('priceMax')), locale)}`)
          : tr(`من ${formatPrice(Number(params.get('priceMin')), locale)}`, `From ${formatPrice(Number(params.get('priceMin')), locale)}`),
      { priceMin: '', priceMax: '' },
    ],
    params.get('rating') && ['rating', tr(`${params.get('rating')} نجوم فأعلى`, `${params.get('rating')}★ & up`), { rating: '' }],
    params.get('distance') && ['distance', tr(`أقل من ${params.get('distance')} كم`, `< ${params.get('distance')} km`), { distance: '' }],
    params.get('instant') && ['instant', tr('حجز فوري', 'Instant'), { instant: '' }],
    params.get('warranty') && ['warranty', tr('بضمان', 'Guarantee'), { warranty: '' }],
    params.get('femaleTeam') && ['femaleTeam', tr('فريق نسائي', 'Female team'), { femaleTeam: '' }],
    params.get('kind') && ['kind', params.get('kind') === 'individual' ? tr('فنيين مستقلين', 'Technicians') : tr('شركات', 'Companies'), { kind: '' }],
    params.get('verified') && ['verified', tr('سجل موثّق', 'Verified CR'), { verified: '' }],
    params.get('contactVerified') && ['contactVerified', tr('تواصل موثّق', 'Verified contact'), { contactVerified: '' }],
    params.get('accepting') && ['accepting', tr('تستقبل الطلبات', 'Accepting requests'), { accepting: '' }],
    params.get('openNow') && ['openNow', tr('فاتحين الحين', 'Open now'), { openNow: '' }],
  ].filter(Boolean);

  const resultsLabel = data ? tr(`اعرض ${formatNumber(data.total, locale)} ${arCount(data.total, 'نتيجة', 'نتائج')}`, `Show ${data.total} results`) : tr('اعرض النتائج', 'Show results');

  return (
    <div>
      {/* رأس الصفحة: العنوان وعدد النتائج ومربع البحث */}
      <div className="page-top under-header">
        <div className="street-grid" aria-hidden="true" />
        <div className="container-page relative pb-6 pt-6 sm:pb-8 sm:pt-8">
          <h1 className="animate-rise h-section">{title}</h1>
          <p className="animate-rise mt-1.5 flex items-center gap-2 text-slate-600" aria-live="polite" style={{ '--delay': '50ms' }}>
            {data
              ? data.total > 0
                ? tr(`لقينا ${formatNumber(data.total, locale)} ${arCount(data.total, 'مقدم خدمة موثّق', 'مقدمي خدمة موثّقين')}`, `We found ${data.total} verified providers`)
                : tr('ما فيه نتائج مطابقة', 'No matching results')
              : ' '}
            {isFetching && <Spinner className="size-4" />}
          </p>
          <div className="animate-rise mt-5" style={{ '--delay': '100ms' }}>
            {!catalogLoading && (
              <SearchBox
                slim
                key={apiQs}
                initial={{ q, service: params.get('service'), city: params.get('city'), area: params.get('area'), priceMax: params.get('priceMax') }}
              />
            )}
          </div>
          {!service && quick.length > 0 && (
            <div className="no-scrollbar -mx-4 mt-4 flex gap-2 overflow-x-auto px-4 pb-1">
              {quick.map((s) => (
                <button key={s.slug} type="button" onClick={() => update({ service: s.slug, q: '', type: '' })} className="hero-chip">
                  <Icon name={s.icon} className="size-4 text-brand-600" /> {L(s)}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="container-page py-6 sm:py-8">
        {/* شريط الأدوات: الفلاتر المفعّلة، الترتيب، طريقة العرض */}
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" className="lg:hidden" onClick={() => setFiltersOpen(true)}>
            <SlidersHorizontal className="size-4.5" /> {tr('الفلاتر', 'Filters')}
            {activeFilters > 0 && <span className="rounded-full bg-brand-600 px-1.5 text-xs text-white">{activeFilters}</span>}
          </Button>
          {chips.map(([key, label, patch]) => (
            <button key={key} type="button" onClick={() => update(patch)} className="animate-pop inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-3 py-1.5 text-sm font-semibold text-brand-800 ring-1 ring-brand-200 transition hover:bg-brand-100" aria-label={tr(`شيل فلتر ${label}`, `Remove filter ${label}`)}>
              {label} <X className="size-3.5" />
            </button>
          ))}
          {chips.length > 1 && <button type="button" className="link px-1 text-sm" onClick={clearAll}>{tr('مسح الكل', 'Clear all')}</button>}

          <div className="ms-auto flex flex-wrap items-center gap-2">
            {service && (
              <Button variant="soft" size="sm" onClick={() => setQuoteOpen(true)}>
                <MessageSquareQuote className="size-4" /> {tr('اطلب عروض أسعار', 'Request quotes')}
              </Button>
            )}
            <label className="relative inline-flex items-center">
              <span className="sr-only">{tr('ترتيب حسب', 'Sort by')}</span>
              <ArrowUpDown className="pointer-events-none absolute start-3 size-4 text-slate-400" aria-hidden="true" />
              <select className="h-9 appearance-none rounded-full border border-[var(--line)] bg-[var(--surface)] pe-4 ps-9 text-sm font-semibold text-slate-700 transition hover:border-brand-300 focus:outline-none focus:ring-4 focus:ring-brand-100" value={params.get('sort') || 'best'} onChange={(e) => update({ sort: e.target.value })}>
                <option value="best">{tr('الأنسب', 'Best match')}</option>
                <option value="score">{tr('الأعلى درجة فزعة', 'Highest Fazaa score')}</option>
                <option value="rating">{tr('الأعلى تقييمًا', 'Best rated')}</option>
                <option value="price">{tr('الأقل سعرًا', 'Lowest price')}</option>
                <option value="nearest">{tr('الأقرب', 'Closest')}</option>
                <option value="experience">{tr('الأكثر خبرة', 'Most experienced')}</option>
                <option value="popular">{tr('الأكثر نشاطًا', 'Most active')}</option>
              </select>
            </label>
            {/* قائمة / خريطة (محفوظ في الرابط حتى يمكن مشاركته) */}
            <div className="seg" role="group" aria-label={tr('طريقة العرض', 'View')}>
              {[
                ['list', tr('قائمة', 'List'), List],
                ['map', tr('خريطة', 'Map'), MapIcon],
              ].map(([key, label, IconC]) => (
                <button key={key} type="button" aria-pressed={view === key} onClick={() => update({ view: key === 'map' ? 'map' : '', page: params.get('page') || '' })} className={cx('flex items-center gap-1.5 py-1.5! text-sm!', view === key && 'bg-[var(--surface)] shadow-sm')}>
                  <IconC className="size-4" aria-hidden="true" /> {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <p className="mt-3 flex items-center gap-2 text-sm text-slate-500">
          <Scale className="size-4" aria-hidden="true" />
          {tr('الترتيب بدرجة فزعة (التقييمات والالتزام وسرعة الرد)، ومشتركين Pro ياخذون دفعة صغيرة بس.', 'Ranked by Fazaa score (ratings, reliability, reply speed); Pro members get only a small boost.')}
        </p>

        <div className="mt-6 grid gap-8 lg:grid-cols-[290px_minmax(0,1fr)]">
          <aside className="hidden lg:block" aria-label={tr('الفلاتر', 'Filters')}>
            <div className="panel sticky top-[calc(var(--header-h)+1rem)] max-h-[calc(100dvh-var(--header-h)-2rem)] overflow-y-auto p-5 shadow-[var(--shadow-card)]">
              <div className="mb-5 flex items-center justify-between">
                <h2 className="flex items-center gap-2 font-sans text-lg font-bold"><SlidersHorizontal className="size-4.5 text-brand-600" /> {tr('الفلاتر', 'Filters')}</h2>
                {activeFilters > 0 && (
                  <button type="button" className="link text-sm" onClick={clearAll}>
                    {tr('مسح الكل', 'Clear all')}
                  </button>
                )}
              </div>
              {wide && <Filters params={params} update={update} origin={data?.origin} />}
            </div>
          </aside>

          <section aria-label={tr('النتائج', 'Results')}>
            <ErrorAlert error={error} className="mb-4" />
            {data?.fuzzy && (
              <p className="mb-4 rounded-2xl bg-accent-50 px-4 py-3 text-[0.9375rem] text-accent-800">
                {tr(`ما لقينا «${params.get('q')}» بالضبط — يمكن قصدك وحدة من هذي النتايج القريبة:`, `No exact match for “${params.get('q')}” — maybe you meant one of these:`)}
              </p>
            )}
            {data?.relaxed && !data?.fuzzy && (
              <p className="mb-4 rounded-2xl bg-accent-50 px-4 py-3 text-[0.9375rem] text-accent-800">
                {tr('ما لقينا شي يطابق كل الكلمات، فطلّعنا لك نتايج قريبة من بحثك.', 'No exact match for every word — here are the closest results.')}
              </p>
            )}
            {view === 'map' && data && (
              <div className="mb-6">
                <Suspense fallback={<div className="h-[380px] animate-pulse rounded-[22px] bg-slate-100 sm:h-[440px]" />}>
                  <CompaniesMap companies={[...(data.featured || []), ...data.results]} />
                </Suspense>
                <p className="mt-2 text-xs text-slate-500">
                  {tr('الدبوس المتقطع = موقع تقريبي (وسط المدينة) لشركة ما حددت موقعها. الخريطة تعرض شركات هذي الصفحة بس.', 'Dashed pins show an approximate location (city center) for companies without a set address. The map shows companies on this page only.')}
                </p>
              </div>
            )}
            {data?.featured?.length > 0 && (
              <div className="mb-6 rounded-[24px] bg-accent-50/70 p-3 ring-1 ring-accent-100 sm:p-4">
                <p className="mb-3 flex items-center gap-1.5 px-1 text-sm font-semibold text-accent-800">
                  <Sparkle className="size-4 fill-accent-400 text-accent-500" aria-hidden="true" />
                  {tr('شركات مميزة (اشتراك Pro) — قسم منفصل عن الترتيب', 'Featured (Pro members) — not part of the rankings')}
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  {data.featured.map((c) => <CompanyCard key={`f-${c.id}`} company={c} />)}
                </div>
              </div>
            )}
            {isLoading ? (
              <div className="grid gap-4 sm:grid-cols-2">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="panel h-56 animate-pulse bg-slate-100" />
                ))}
              </div>
            ) : data?.results.length ? (
              <>
                <div className={cx('reveal-items grid gap-4 sm:grid-cols-2', isFetching && 'opacity-70 transition-opacity')}>
                  {data.results.map((c, i) => (
                    <div key={c.id} style={{ '--i': i % 2 }}>
                      <CompanyCard company={c} comparable />
                    </div>
                  ))}
                </div>
                <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onChange={(p) => { update({ page: String(p) }); window.scrollTo({ top: 0 }); }} />
              </>
            ) : (
              <NoResults data={data} service={service} city={city} activeFilters={activeFilters} clearAll={clearAll} update={update} />
            )}
          </section>
        </div>
      </div>

      <BottomSheet
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        title={tr('الفلاتر', 'Filters')}
        footer={
          <>
            <Button variant="ghost" onClick={clearAll} disabled={!activeFilters}>
              <X className="size-4" /> {tr('مسح الكل', 'Clear all')}
            </Button>
            <Button className="flex-1" onClick={() => setFiltersOpen(false)}>{resultsLabel}</Button>
          </>
        }
      >
        <Filters params={params} update={update} origin={data?.origin} />
      </BottomSheet>
      <CompareTray />
      {quoteOpen && service && <QuoteRequest service={service} city={city} onClose={() => setQuoteOpen(false)} />}
    </div>
  );
}
