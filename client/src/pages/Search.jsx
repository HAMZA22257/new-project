import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { SlidersHorizontal, SearchX, Scale, X, Sparkle } from 'lucide-react';
import SearchBox from '../components/SearchBox.jsx';
import CompanyCard from '../components/CompanyCard.jsx';
import { Button, Checkbox, EmptyState, ErrorAlert, Modal, Pagination, Spinner, cx } from '../components/ui.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useCatalog } from '../lib/catalog.js';
import { get } from '../lib/api.js';
import { formatNumber, formatPrice } from '../lib/format.js';
import { usePageTitle } from '../lib/usePageTitle.js';

const PRICE_BUCKETS = {
  lt100: { priceMax: 100 },
  '100-200': { priceMin: 100, priceMax: 200 },
  '200-500': { priceMin: 200, priceMax: 500 },
  gt500: { priceMin: 500 },
};
const FILTER_KEYS = ['type', 'area', 'priceMin', 'priceMax', 'rating', 'verified', 'contactVerified', 'accepting', 'openNow', 'distance'];

function bucketFrom(params) {
  const min = params.get('priceMin');
  const max = params.get('priceMax');
  return Object.entries(PRICE_BUCKETS).find(([, v]) => String(v.priceMin ?? '') === (min ?? '') && String(v.priceMax ?? '') === (max ?? ''))?.[0] || '';
}

function RadioGroup({ name, legend, options, value, onChange }) {
  return (
    <fieldset>
      <legend className="mb-2 font-bold text-ink-700">{legend}</legend>
      <div className="space-y-1.5">
        {options.map((o) => (
          <label key={o.value} className="flex cursor-pointer items-center gap-2.5 rounded-lg px-1 py-1 text-[15px] hover:bg-slate-50">
            <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} className="size-4.5 accent-brand-600" />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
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
      <div>
        <label htmlFor="f-service" className="mb-2 block font-bold text-ink-700">{tr('الخدمة', 'Service')}</label>
        <select id="f-service" className="input" value={params.get('service') || ''} onChange={(e) => update({ service: e.target.value, type: '', q: '' })}>
          <option value="">{tr('كل الخدمات', 'All services')}</option>
          {services.map((s) => (
            <option key={s.id} value={s.slug}>{L(s)}</option>
          ))}
        </select>
      </div>

      {service?.types.length > 0 && (
        <fieldset>
          <legend className="mb-2 font-bold text-ink-700">{tr('نوع الخدمة', 'Service type')}</legend>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => update({ type: '' })} className={cx('chip', !params.get('type') && 'chip-active')}>
              {tr('الكل', 'All')}
            </button>
            {service.types.map((t) => (
              <button key={t.id} type="button" onClick={() => update({ type: String(t.id) })} className={cx('chip', params.get('type') === String(t.id) && 'chip-active')}>
                {L(t)}
              </button>
            ))}
          </div>
        </fieldset>
      )}

      <div className="grid gap-3">
        <div>
          <label htmlFor="f-city" className="mb-2 block font-bold text-ink-700">{tr('المدينة', 'City')}</label>
          <select id="f-city" className="input" value={params.get('city') || ''} onChange={(e) => update({ city: e.target.value, area: '' })}>
            <option value="">{tr('كل المدن', 'All cities')}</option>
            {cities.map((c) => (
              <option key={c.id} value={c.slug}>{L(c)}</option>
            ))}
          </select>
        </div>
        {city?.areas?.length > 0 && (
          <div>
            <label htmlFor="f-area" className="mb-2 block font-bold text-ink-700">{tr('الحي', 'District')}</label>
            <select id="f-area" className="input" value={params.get('area') || ''} onChange={(e) => update({ area: e.target.value })}>
              <option value="">{tr('كل الأحياء', 'All districts')}</option>
              {city.areas.map((a) => (
                <option key={a.id} value={a.slug}>{L(a)}</option>
              ))}
            </select>
          </div>
        )}
      </div>

      <RadioGroup
        name="price"
        legend={tr('السعر', 'Price')}
        value={customBudget ? 'custom' : bucketFrom(params)}
        onChange={(v) => update({ priceMin: PRICE_BUCKETS[v]?.priceMin ?? '', priceMax: PRICE_BUCKETS[v]?.priceMax ?? '' })}
        options={[
          { value: '', label: tr('أي سعر', 'Any price') },
          { value: 'lt100', label: tr('أقل من 100 ريال', 'Under SAR 100') },
          { value: '100-200', label: tr('100 – 200 ريال', 'SAR 100–200') },
          { value: '200-500', label: tr('200 – 500 ريال', 'SAR 200–500') },
          { value: 'gt500', label: tr('أكثر من 500 ريال', 'Over SAR 500') },
          ...(customBudget ? [{ value: 'custom', label: tr(`ميزانيتي: حتى ${formatPrice(Number(params.get('priceMax')), locale)}`, `My budget: up to ${formatPrice(Number(params.get('priceMax')), locale)}`) }] : []),
        ]}
      />

      <RadioGroup
        name="rating"
        legend={tr('التقييم', 'Rating')}
        value={params.get('rating') || ''}
        onChange={(v) => update({ rating: v })}
        options={[
          { value: '', label: tr('أي تقييم', 'Any rating') },
          { value: '4', label: tr('4 نجوم فأعلى', '4 stars & up') },
          { value: '3', label: tr('3 نجوم فأعلى', '3 stars & up') },
        ]}
      />

      {origin ? (
        <RadioGroup
          name="distance"
          legend={origin.source === 'device' ? tr('المسافة من موقعك', 'Distance from you') : tr('المسافة من مركز المنطقة المختارة', 'Distance from the chosen area')}
          value={params.get('distance') || ''}
          onChange={(v) => update({ distance: v })}
          options={[
            { value: '', label: tr('أي مسافة', 'Any distance') },
            { value: '5', label: tr('أقل من 5 كم', 'Under 5 km') },
            { value: '10', label: tr('أقل من 10 كم', 'Under 10 km') },
            { value: '25', label: tr('أقل من 25 كم', 'Under 25 km') },
          ]}
        />
      ) : (
        <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-600">
          {tr('للفرز حسب المسافة اختر مدينة أو اضغط زر الموقع في مربع البحث.', 'To filter by distance, pick a city or tap the location button.')}
        </p>
      )}

      <fieldset className="space-y-3">
        <legend className="mb-2 font-bold text-ink-700">{tr('حالة الشركة', 'Company status')}</legend>
        <Checkbox label={tr('سجل تجاري موثّق', 'Verified CR')} checked={params.get('verified') === '1'} onChange={(e) => update({ verified: e.target.checked ? '1' : '' })} />
        <Checkbox label={tr('تواصل موثّق', 'Verified contact')} checked={params.get('contactVerified') === '1'} onChange={(e) => update({ contactVerified: e.target.checked ? '1' : '' })} />
        <Checkbox label={tr('تستقبل الطلبات عبر المنصة', 'Accepting requests')} checked={params.get('accepting') === '1'} onChange={(e) => update({ accepting: e.target.checked ? '1' : '' })} />
        <Checkbox label={tr('مفتوح الآن', 'Open now')} checked={params.get('openNow') === '1'} onChange={(e) => update({ openNow: e.target.checked ? '1' : '' })} />
      </fieldset>
    </div>
  );
}

export default function SearchPage() {
  const { tr, L, locale } = useI18n();
  const [params, setParams] = useSearchParams();
  const { serviceBySlug, cityBySlug, areaBySlug, isLoading: catalogLoading } = useCatalog();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const qs = params.toString();

  const { data, isLoading, isFetching, error } = useQuery({
    queryKey: ['search', qs],
    queryFn: () => get(`/search${qs ? `?${qs}` : ''}`),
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

  return (
    <div>
      <div className="border-b border-ink-100 bg-white">
        <div className="container-page py-4">
          {!catalogLoading && (
            <SearchBox
              key={qs}
              variant="compact"
              initial={{ q, service: params.get('service'), city: params.get('city'), area: params.get('area'), priceMax: params.get('priceMax') }}
            />
          )}
        </div>
      </div>

      <div className="container-page py-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl">{title}</h1>
            <p className="mt-1 flex items-center gap-2 text-slate-600" aria-live="polite">
              {data
                ? data.total > 0
                  ? tr(`وجدنا ${formatNumber(data.total, locale)} مقدم خدمة موثّق`, `We found ${data.total} verified providers`)
                  : tr('لا توجد نتائج مطابقة', 'No matching results')
                : ' '}
              {isFetching && <Spinner className="size-4" />}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="secondary" className="lg:hidden" onClick={() => setFiltersOpen(true)}>
              <SlidersHorizontal className="size-4.5" /> {tr('الفلاتر', 'Filters')}
              {activeFilters > 0 && <span className="rounded-full bg-brand-600 px-1.5 text-xs text-white">{activeFilters}</span>}
            </Button>
            <label htmlFor="sort" className="sr-only">{tr('ترتيب حسب', 'Sort by')}</label>
            <select id="sort" className="input w-auto" value={params.get('sort') || 'best'} onChange={(e) => update({ sort: e.target.value })}>
              <option value="best">{tr('الأنسب', 'Best match')}</option>
              <option value="rating">{tr('الأعلى تقييمًا', 'Best rated')}</option>
              <option value="price">{tr('الأقل سعرًا', 'Lowest price')}</option>
              <option value="nearest">{tr('الأقرب', 'Closest')}</option>
              <option value="experience">{tr('الأكثر خبرة', 'Most experienced')}</option>
              <option value="popular">{tr('الأكثر نشاطًا', 'Most active')}</option>
            </select>
          </div>
        </div>

        <p className="mt-3 flex items-center gap-2 text-sm text-slate-500">
          <Scale className="size-4" aria-hidden="true" />
          {tr('الترتيب لا يتأثر بأي مدفوعات من الشركات.', 'Ranking is never influenced by payments.')}
        </p>

        <div className="mt-6 grid gap-8 lg:grid-cols-[280px_1fr]">
          <aside className="hidden lg:block" aria-label={tr('الفلاتر', 'Filters')}>
            <div className="card sticky top-20 max-h-[calc(100dvh-6rem)] overflow-y-auto p-5">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="font-sans text-lg font-bold">{tr('الفلاتر', 'Filters')}</h2>
                {activeFilters > 0 && (
                  <button type="button" className="link text-sm" onClick={clearAll}>
                    {tr('مسح الكل', 'Clear all')}
                  </button>
                )}
              </div>
              <Filters params={params} update={update} origin={data?.origin} />
            </div>
          </aside>

          <section aria-label={tr('النتائج', 'Results')}>
            <ErrorAlert error={error} className="mb-4" />
            {data?.relaxed && (
              <p className="mb-4 rounded-xl bg-accent-50 px-4 py-3 text-[15px] text-accent-800">
                {tr('لم نجد تطابقًا لكل الكلمات، فعرضنا نتائج قريبة من بحثك.', 'No exact match for all words — showing close results.')}
              </p>
            )}
            {data?.featured?.length > 0 && (
              <div className="mb-6 rounded-2xl bg-accent-50/60 p-3 ring-1 ring-accent-100 sm:p-4">
                <p className="mb-3 flex items-center gap-1.5 text-sm font-semibold text-accent-800">
                  <Sparkle className="size-4 fill-accent-400 text-accent-500" aria-hidden="true" />
                  {tr('شركات مميزة (اشتراك Pro) — قسم منفصل عن الترتيب', 'Featured (Pro subscribers) — separate from ranking')}
                </p>
                <div className="grid gap-4 sm:grid-cols-2">
                  {data.featured.map((c) => <CompanyCard key={`f-${c.id}`} company={c} />)}
                </div>
              </div>
            )}
            {isLoading ? (
              <div className="grid gap-4 sm:grid-cols-2">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="card h-60 animate-pulse bg-slate-100" />
                ))}
              </div>
            ) : data?.results.length ? (
              <>
                <div className={cx('grid gap-4 sm:grid-cols-2', isFetching && 'opacity-70')}>
                  {data.results.map((c) => (
                    <CompanyCard key={c.id} company={c} />
                  ))}
                </div>
                <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onChange={(p) => { update({ page: String(p) }); window.scrollTo({ top: 0 }); }} />
              </>
            ) : (
              <EmptyState
                icon={SearchX}
                title={tr('لم نجد شركات مطابقة', 'No companies found')}
                description={tr('جرّب مدينة أو حيًا آخر، أو أزل بعض الفلاتر، أو ابحث بكلمة أعم.', 'Try another city or district, fewer filters, or a broader word.')}
                action={<Button variant="secondary" to="/services">{tr('تصفح كل الخدمات', 'Browse all services')}</Button>}
              />
            )}
          </section>
        </div>
      </div>

      <Modal
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        title={tr('الفلاتر', 'Filters')}
        footer={
          <>
            <Button variant="ghost" onClick={clearAll}>
              <X className="size-4" /> {tr('مسح الكل', 'Clear all')}
            </Button>
            <Button onClick={() => setFiltersOpen(false)}>
              {data ? tr(`عرض ${formatNumber(data.total, locale)} نتيجة`, `Show ${data.total} results`) : tr('عرض النتائج', 'Show results')}
            </Button>
          </>
        }
      >
        <Filters params={params} update={update} origin={data?.origin} />
      </Modal>
    </div>
  );
}
