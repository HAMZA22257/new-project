import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { Search, SlidersHorizontal, SearchX, X, BadgeCheck, CreditCard, PackageCheck, Scale, ArrowLeft, ArrowRight, Factory, Percent, Boxes } from 'lucide-react';
import Icon from '../../components/Icon.jsx';
import { Button, Checkbox, EmptyState, ErrorAlert, Modal, Pagination, Spinner, cx } from '../../components/ui.jsx';
import { ListingCard } from '../../components/market/MarketUI.jsx';
import { AlertButton } from '../../components/market/MarketAlerts.jsx';
import { useI18n } from '../../lib/i18n.jsx';
import { useAuth } from '../../lib/auth.jsx';
import { useCatalog } from '../../lib/catalog.js';
import { get, toQuery } from '../../lib/api.js';
import { formatNumber } from '../../lib/format.js';
import { useMarketMeta, unitLabel, conditionLabel } from '../../lib/market.js';
import { usePageTitle } from '../../lib/usePageTitle.js';

function MarketSearchBar({ initial = {}, compact }) {
  const { tr, L } = useI18n();
  const navigate = useNavigate();
  const { categories } = useMarketMeta();
  const { cities } = useCatalog();
  const [q, setQ] = useState(initial.q || '');
  const [category, setCategory] = useState(initial.category || '');
  const [city, setCity] = useState(initial.city || '');
  return (
    <form
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        navigate(`/market/search${toQuery({ q: q.trim(), category, city })}`);
      }}
      className={cx('grid gap-2 rounded-[22px] border border-[var(--line)] bg-[var(--surface)] p-2 shadow-[var(--shadow-lift)] sm:grid-cols-[1.6fr_1fr_1fr_auto]', compact && 'shadow-[var(--shadow-card)]')}
    >
      <label className="relative">
        <span className="sr-only">{tr('دوّر على مادة', 'Search materials')}</span>
        <Search className="pointer-events-none absolute inset-y-0 start-3 my-auto size-5 text-slate-400" aria-hidden="true" />
        <input className="input border-0 ps-10 focus:ring-0" value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr('مثلًا: حديد تسليح، ألمنيوم، أخشاب، بلاستيك...', 'e.g. rebar, aluminum, timber, plastic...')} maxLength={100} />
      </label>
      <label>
        <span className="sr-only">{tr('التصنيف', 'Category')}</span>
        <select className="input" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">{tr('كل التصنيفات', 'All categories')}</option>
          {categories.map((c) => (
            <optgroup key={c.id} label={L(c)}>
              <option value={c.slug}>{tr(`كل ${L(c)}`, `All ${L(c)}`)}</option>
              {c.children.map((ch) => (
                <option key={ch.id} value={ch.slug}>{L(ch)}</option>
              ))}
            </optgroup>
          ))}
        </select>
      </label>
      <label>
        <span className="sr-only">{tr('المدينة', 'City')}</span>
        <select className="input" value={city} onChange={(e) => setCity(e.target.value)}>
          <option value="">{tr('كل المدن', 'All cities')}</option>
          {cities.map((c) => (
            <option key={c.id} value={c.slug}>{L(c)}</option>
          ))}
        </select>
      </label>
      <Button type="submit" className="h-11">
        <Search className="size-4.5" /> {tr('دوّر', 'Search')}
      </Button>
    </form>
  );
}

// ——— الصفحة الرئيسية للسوق ———
export function MarketHome() {
  const { tr, L, isRtl, locale } = useI18n();
  const { user } = useAuth();
  const { categories, meta } = useMarketMeta();
  usePageTitle(tr('فزعة ماركت: سوق الفائض والمواد بين المنشآت', 'Fazaa Market: B2B surplus and materials'));
  const latest = useQuery({ queryKey: ['market-latest'], queryFn: () => get('/market/listings?sort=newest') });
  const Arrow = isRtl ? ArrowLeft : ArrowRight;
  const steps = [
    { icon: Search, t: tr('دوّر وقارن', 'Search & compare'), d: tr('مواد فائضة ومخزون غير مستخدم من منشآت موثّقة، بالكمية والمواصفات والسعر للوحدة.', 'Surplus materials and unused stock from verified businesses, with quantities, specs and unit prices.') },
    { icon: PackageCheck, t: tr('اطلب والبائع يأكد', 'Request & get confirmed'), d: tr('حدد الكمية وطريقة الاستلام، والبائع يأكد التوفر والسعر النهائي داخل المنصة.', 'Choose a quantity and pickup or delivery — the seller confirms availability and the final price on Fazaa.') },
    { icon: CreditCard, t: tr('ادفع عن طريق فزعة', 'Pay through Fazaa'), d: tr('الدفع عن طريق بوابة دفع سعودية، ومبلغ البائع ما يتحوّل إلا بعد تأكيد الاستلام.', 'Pay via a Saudi payment gateway; the seller is paid only after receipt is confirmed.') },
    { icon: Scale, t: tr('نزاعات بقرار محايد', 'Fair disputes'), d: tr('فيه مشكلة في الكمية أو الجودة؟ افتح نزاع وارفع أدلتك، والإدارة تقرر الاسترداد.', 'Problem with quantity or quality? Open a dispute with evidence and our team will decide on a refund.') },
  ];

  const facts = [
    { icon: BadgeCheck, k: tr('البائعين', 'Sellers'), v: tr('منشآت موثّقة بسجل تجاري بس', 'CR-verified businesses only') },
    { icon: Percent, k: tr('العمولة', 'Commission'), v: tr(`${formatNumber(meta?.commissionPercent ?? 7, locale)}% على الصفقات المكتملة بس`, `${meta?.commissionPercent ?? 7}% on completed deals only`) },
    { icon: CreditCard, k: tr('الدفع', 'Payment'), v: tr('عن طريق بوابة سعودية — يتحوّل للبائع بعد الاستلام', 'Saudi gateway — the seller is paid after delivery') },
    { icon: Scale, k: tr('النزاعات', 'Disputes'), v: tr('قرار محايد من إدارة فزعة', 'Neutral decision by the Fazaa team') },
  ];

  return (
    <div>
      <section className="market-hero relative overflow-hidden">
        <div className="market-grid absolute inset-0" aria-hidden="true" />
        <Boxes className="pointer-events-none absolute -bottom-10 -end-8 size-72 text-[var(--market)] opacity-[0.06]" strokeWidth={1} aria-hidden="true" />
        <div className="container-page relative grid gap-10 py-12 sm:py-16 lg:grid-cols-[1.55fr_1fr] lg:items-center">
          <div>
            <p className="animate-rise inline-flex items-center gap-2 rounded-full border border-[color-mix(in_oklab,var(--market-glow)_40%,transparent)] bg-[var(--surface)] px-3.5 py-1 text-sm font-semibold text-brand-700">
              <Boxes className="size-4" aria-hidden="true" /> {tr('سوق المنشآت · B2B', 'B2B marketplace')}
            </p>
            <h1 className="animate-rise h-display mt-4 max-w-3xl" style={{ '--delay': '70ms' }}>
              {tr('فائض منشأة، ', 'One business’s surplus, ')}
              <span className="text-brand-600">{tr('ومادة خام لمنشأة ثانية.', 'another’s raw material.')}</span>
            </h1>
            <p className="animate-rise mt-4 max-w-2xl text-lg text-slate-600" style={{ '--delay': '140ms' }}>
              {tr(
                'فزعة ماركت سوق بين المنشآت تبيع وتشتري فيه المعادن ومواد البناء والبلاستيك والأخشاب والفائض الصناعي — بدفع آمن عن طريق المنصة ونزاعات تحكم فيها الإدارة.',
                'Fazaa Market is a B2B marketplace for metals, construction materials, plastics, timber and industrial surplus — with payment through the platform and admin-handled disputes.'
              )}
            </p>
            <div className="animate-rise mt-8 max-w-4xl" style={{ '--delay': '210ms' }}>
              <MarketSearchBar />
            </div>
            <div className="animate-rise mt-5 flex flex-wrap gap-2" style={{ '--delay': '260ms' }}>
              {categories.slice(0, 6).map((c) => (
                <Link key={c.id} to={`/market/search?category=${c.slug}`} className="hero-chip">
                  <Icon name={c.icon} className="size-4" /> {L(c)}
                </Link>
              ))}
            </div>
          </div>
          {/* لوحة الشروط بشكل بطاقة بيانات */}
          <div className="animate-rise overflow-hidden rounded-[26px] border border-[var(--line)] bg-[var(--surface)] shadow-[var(--shadow-lift)]" style={{ '--delay': '280ms' }}>
            <div className="market-stripe h-1.5" aria-hidden="true" />
            {facts.map((f) => (
              <div key={f.k} className="flex items-start gap-3 border-b border-[var(--line)] px-5 py-4 last:border-0">
                <span className="market-icon size-10 rounded-xl!"><f.icon className="size-5" aria-hidden="true" /></span>
                <dl>
                  <dt className="text-xs font-semibold text-slate-500">{f.k}</dt>
                  <dd className="mt-0.5 font-semibold text-ink-700">{f.v}</dd>
                </dl>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="container-page py-10" data-reveal>
        <div className="mb-5 flex items-end justify-between gap-3">
          <h2 className="text-2xl">{tr('التصنيفات', 'Categories')}</h2>
          <Link to="/market/categories" className="link text-sm">{tr('كل التصنيفات', 'All categories')}</Link>
        </div>
        <div className="reveal-items grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {categories.map((c, i) => (
            <Link key={c.id} to={`/market/search?category=${c.slug}`} style={{ '--i': i % 4 }} className="lift group relative flex items-center gap-3 overflow-hidden rounded-[22px] border border-[var(--line)] bg-[var(--surface)] p-4 hover:border-[var(--market-glow)]">
              <span className="market-icon size-11">
                <Icon name={c.icon} className="size-5.5" />
              </span>
              <span className="min-w-0">
                <span className="block truncate font-bold text-ink-700">{L(c)}</span>
                {c.children.length > 0 && <span className="block truncate text-xs text-slate-500">{c.children.map((ch) => L(ch)).join(tr('، ', ', '))}</span>}
              </span>
              <span className="absolute end-2 top-1.5 font-mono text-[0.625rem] font-semibold text-slate-500" aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>
            </Link>
          ))}
        </div>
      </section>

      <section className="border-y border-[var(--line)] bg-[color-mix(in_oklab,var(--market-glow)_5%,var(--color-canvas))]">
        <div className="container-page py-10" data-reveal>
          <div className="mb-5 flex items-end justify-between gap-3">
            <h2 className="flex items-center gap-2.5 text-2xl">
              <span className="relative flex size-2.5" aria-hidden="true">
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-[var(--market-glow)] opacity-60" />
                <span className="relative inline-flex size-2.5 rounded-full bg-[var(--market-glow)]" />
              </span>
              {tr('أحدث الإعلانات', 'Latest listings')}
            </h2>
            <Button variant="secondary" size="sm" to="/market/search?sort=newest">{tr('شوف الكل', 'View all')} <Arrow className="size-4" /></Button>
          </div>
          <ErrorAlert error={latest.error} />
          {latest.isLoading ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-80 animate-pulse rounded-[22px] bg-slate-100" />)}</div>
          ) : latest.data?.results.length ? (
            <div className="reveal-items grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{latest.data.results.slice(0, 8).map((l) => <ListingCard key={l.id} listing={l} />)}</div>
          ) : (
            <EmptyState
              icon={Factory}
              title={tr('ما فيه إعلانات منشورة للحين', 'No listings yet')}
              description={tr('كن أول منشأة تعرض فائضها في فزعة ماركت.', 'Be the first business to list its surplus on Fazaa Market.')}
              action={user?.role === 'company' ? <Button to="/market/seller/listings/new">{tr('أضف إعلان', 'Add a listing')}</Button> : null}
            />
          )}
        </div>
      </section>

      <section className="container-page py-12" data-reveal>
        <h2 className="text-2xl">{tr('كيف تمشي الصفقة في فزعة ماركت؟', 'How a Fazaa Market deal works')}</h2>
        {/* خط سير الصفقة: محطات مرقمة على خط واحد */}
        <ol className="reveal-items relative mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          <span className="absolute inset-x-6 top-6 hidden h-0.5 bg-[repeating-linear-gradient(90deg,var(--market-glow)_0_12px,transparent_12px_20px)] lg:block" aria-hidden="true" />
          {steps.map((s, i) => (
            <li key={s.t} className="group relative" style={{ '--i': i }}>
              <span className="market-icon relative size-12 ring-4 ring-[var(--color-canvas)]">
                <s.icon className="size-5.5" aria-hidden="true" />
                <span className="absolute -top-2 -end-2 rounded-full bg-[var(--market-glow)] px-1.5 font-mono text-[0.625rem] font-bold text-[#221a11]">{String(i + 1).padStart(2, '0')}</span>
              </span>
              <h3 className="mt-4 font-bold">{s.t}</h3>
              <p className="mt-1 text-sm text-slate-600">{s.d}</p>
            </li>
          ))}
        </ol>
        <p className="mt-6 text-sm text-slate-500">
          {tr(
            'فزعة تستلم المبلغ من المشتري وتحوّل مبلغ البائع بعد ما يكتمل الطلب. هذي خدمة تحصيل وتسوية عن طريق المنصة، ومو حساب ضمان (Escrow) مرخّص.',
            'Fazaa collects the payment from the buyer and pays the seller after the order completes. This is platform collection and settlement, not a licensed escrow account.'
          )}
        </p>
      </section>

      {/* عرض «بِع فائضك» للمنشآت والزوار — العميل ما يشوف شي يخص الشركات */}
      {['company', 'staff', 'admin'].includes(user?.role) && (
      <section className="container-page pb-14" data-reveal>
        <div className="deep relative overflow-hidden rounded-[28px] p-6 sm:p-10">
          <div className="market-stripe absolute inset-x-0 top-0 h-1.5" aria-hidden="true" />
          <div className="deep-lines" aria-hidden="true" />
          <div className="relative grid gap-6 lg:grid-cols-[1.4fr_1fr] lg:items-center">
            <div>
              <h2 className="text-2xl sm:text-3xl">{tr('عندك فائض مواد أو مخزون راكد؟', 'Sitting on surplus materials or idle stock?')}</h2>
              <p className="mt-2 text-white/80">
                {tr('اعرضه لمنشآت تدوّر عليه الحين. الإعلان مجاني، والعمولة بس على الصفقات المكتملة.', 'Put it in front of businesses that need it now. Listing is free — you only pay commission on completed deals.')}
              </p>
              <div className="mt-5 flex flex-wrap gap-2">
                {user?.role === 'company' ? (
                  <Button variant="white" to="/market/seller/listings/new">{tr('أضف إعلانك', 'Add your listing')}</Button>
                ) : (
                  <Button variant="white" to="/register?type=company">{tr('سجّل منشأتك', 'Register your business')}</Button>
                )}
              </div>
            </div>
            <div className="rounded-2xl bg-white/10 p-5 ring-1 ring-white/15">
              <p className="flex items-center gap-2 font-bold"><Percent className="size-5 text-accent-400" aria-hidden="true" /> {tr('عمولة واضحة', 'Simple, transparent commission')}</p>
              <p className="mt-2 text-sm text-white/80">
                {tr(
                  `عمولة فزعة ${formatNumber(meta?.commissionPercent ?? 7, locale)}% من قيمة البضاعة في الصفقة المكتملة. مثلًا: بيع بقيمة 1,000 ريال ← العمولة ${formatNumber((meta?.commissionPercent ?? 7) * 10, locale)} ريال.`,
                  `Fazaa charges ${meta?.commissionPercent ?? 7}% of the goods value on completed deals. Example: a SAR 1,000 sale → SAR ${(meta?.commissionPercent ?? 7) * 10} commission.`
                )}
              </p>
            </div>
          </div>
        </div>
      </section>
      )}
    </div>
  );
}

// ——— التصنيفات ———
export function MarketCategories() {
  const { tr, L } = useI18n();
  const { categories, isLoading } = useMarketMeta();
  usePageTitle(tr('تصنيفات فزعة ماركت', 'Fazaa Market categories'));
  return (
    <div className="container-page py-8">
      <h1 className="text-2xl sm:text-3xl">{tr('تصنيفات المواد', 'Material categories')}</h1>
      {isLoading ? <Spinner /> : (
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {categories.map((c) => (
            <div key={c.id} className="lift rounded-[22px] border border-[var(--line)] bg-[var(--surface)] p-5 hover:border-[var(--market-glow)]">
              <Link to={`/market/search?category=${c.slug}`} className="group flex items-center gap-3">
                <span className="market-icon size-11"><Icon name={c.icon} className="size-5.5" /></span>
                <span className="text-lg font-bold text-ink-700 hover:text-brand-700">{L(c)}</span>
              </Link>
              {(c.descriptionAr || c.descriptionEn) && <p className="mt-2 text-sm text-slate-600">{L(c, 'description')}</p>}
              {c.children.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {c.children.map((ch) => (
                    <Link key={ch.id} to={`/market/search?category=${ch.slug}`} className="chip">{L(ch)}</Link>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ——— البحث والفلاتر ———
const FILTER_KEYS = ['category', 'city', 'condition', 'unit', 'priceMin', 'priceMax', 'minQty', 'verified', 'available', 'delivery', 'negotiable'];

function Filters({ params, update }) {
  const { tr, L } = useI18n();
  const { categories, meta } = useMarketMeta();
  const { cities } = useCatalog();
  const [priceMin, setPriceMin] = useState(params.get('priceMin') || '');
  const [priceMax, setPriceMax] = useState(params.get('priceMax') || '');
  const [minQty, setMinQty] = useState(params.get('minQty') || '');
  return (
    <div className="space-y-5">
      <div>
        <label htmlFor="mf-cat" className="mb-2 block font-bold text-ink-700">{tr('التصنيف ونوع المادة', 'Category & material')}</label>
        <select id="mf-cat" className="input" value={params.get('category') || ''} onChange={(e) => update({ category: e.target.value })}>
          <option value="">{tr('كل التصنيفات', 'All categories')}</option>
          {categories.map((c) => (
            <optgroup key={c.id} label={L(c)}>
              <option value={c.slug}>{tr(`كل ${L(c)}`, `All ${L(c)}`)}</option>
              {c.children.map((ch) => <option key={ch.id} value={ch.slug}>{L(ch)}</option>)}
            </optgroup>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="mf-city" className="mb-2 block font-bold text-ink-700">{tr('المدينة', 'City')}</label>
        <select id="mf-city" className="input" value={params.get('city') || ''} onChange={(e) => update({ city: e.target.value })}>
          <option value="">{tr('كل المدن', 'All cities')}</option>
          {cities.map((c) => <option key={c.id} value={c.slug}>{L(c)}</option>)}
        </select>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="mf-cond" className="mb-2 block font-bold text-ink-700">{tr('الحالة', 'Condition')}</label>
          <select id="mf-cond" className="input" value={params.get('condition') || ''} onChange={(e) => update({ condition: e.target.value })}>
            <option value="">{tr('الكل', 'Any')}</option>
            {(meta?.conditions || []).map((c) => <option key={c} value={c}>{conditionLabel(c, tr)}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="mf-unit" className="mb-2 block font-bold text-ink-700">{tr('الوحدة', 'Unit')}</label>
          <select id="mf-unit" className="input" value={params.get('unit') || ''} onChange={(e) => update({ unit: e.target.value })}>
            <option value="">{tr('الكل', 'Any')}</option>
            {(meta?.units || []).map((u) => <option key={u} value={u}>{unitLabel(u, tr)}</option>)}
          </select>
        </div>
      </div>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          update({ priceMin, priceMax, minQty });
        }}
      >
        <fieldset>
          <legend className="mb-2 font-bold text-ink-700">{tr('سعر الوحدة (ريال)', 'Unit price (SAR)')}</legend>
          <div className="grid grid-cols-2 gap-2">
            <input className="input" inputMode="decimal" type="number" min="0" step="any" placeholder={tr('من', 'Min')} value={priceMin} onChange={(e) => setPriceMin(e.target.value)} aria-label={tr('أقل سعر', 'Min price')} />
            <input className="input" inputMode="decimal" type="number" min="0" step="any" placeholder={tr('إلى', 'Max')} value={priceMax} onChange={(e) => setPriceMax(e.target.value)} aria-label={tr('أعلى سعر', 'Max price')} />
          </div>
        </fieldset>
        <div>
          <label htmlFor="mf-qty" className="mb-2 block font-bold text-ink-700">{tr('أحتاج كمية ما تقل عن', 'I need at least')}</label>
          <input id="mf-qty" className="input" inputMode="decimal" type="number" min="0" step="any" value={minQty} onChange={(e) => setMinQty(e.target.value)} />
        </div>
        <Button type="submit" variant="soft" size="sm" className="w-full">{tr('طبّق السعر والكمية', 'Apply')}</Button>
      </form>
      <fieldset>
        <legend className="mb-2 font-bold text-ink-700">{tr('الاستلام', 'Fulfillment')}</legend>
        <div className="flex flex-wrap gap-2">
          {[['', tr('الكل', 'Any')], ['delivery', tr('فيه توصيل', 'Delivery')], ['pickup', tr('استلام من الموقع', 'Pickup')]].map(([v, label]) => (
            <button key={v} type="button" onClick={() => update({ delivery: v })} className={cx('chip', (params.get('delivery') || '') === v && 'chip-active')}>{label}</button>
          ))}
        </div>
      </fieldset>
      <fieldset className="space-y-3">
        <legend className="mb-2 font-bold text-ink-700">{tr('خيارات', 'Options')}</legend>
        <Checkbox label={tr('بائع بسجل تجاري موثّق', 'CR-verified seller')} checked={params.get('verified') === '1'} onChange={(e) => update({ verified: e.target.checked ? '1' : '' })} />
        <Checkbox label={tr('متاح الحين', 'Available now')} checked={params.get('available') === '1'} onChange={(e) => update({ available: e.target.checked ? '1' : '' })} />
        <Checkbox label={tr('السعر قابل للتفاوض', 'Negotiable price')} checked={params.get('negotiable') === '1'} onChange={(e) => update({ negotiable: e.target.checked ? '1' : '' })} />
      </fieldset>
    </div>
  );
}

export function MarketSearch() {
  const { tr, L, locale } = useI18n();
  const [params, setParams] = useSearchParams();
  const [open, setOpen] = useState(false);
  const { categoryBySlug } = useMarketMeta();
  const qs = params.toString();
  const { data, isLoading, isFetching, error } = useQuery({
    queryKey: ['market-search', qs],
    queryFn: () => get(`/market/listings${qs ? `?${qs}` : ''}`),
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
  const active = FILTER_KEYS.filter((k) => params.get(k)).length;
  const cat = categoryBySlug(params.get('category'));
  const q = params.get('q');
  const title = q ? tr(`نتائج «${q}»`, `Results for “${q}”`) : cat ? L(cat) : tr('كل المواد المعروضة', 'All listings');
  usePageTitle(`${title} — ${tr('فزعة ماركت', 'Fazaa Market')}`);

  function locate() {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => update({ lat: pos.coords.latitude.toFixed(4), lng: pos.coords.longitude.toFixed(4), sort: 'nearest' }),
      () => update({ sort: 'nearest' }),
      { timeout: 8000 }
    );
  }

  return (
    <div>
      <div className="market-hero relative overflow-hidden">
        <div className="market-grid absolute inset-0" aria-hidden="true" />
        <div className="container-page relative py-5">
          <MarketSearchBar key={qs} compact initial={{ q, category: params.get('category'), city: params.get('city') }} />
        </div>
      </div>
      <div className="container-page py-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl">{title}</h1>
            <p className="mt-1 flex items-center gap-2 text-slate-600" aria-live="polite">
              {data ? (data.total ? tr(`${formatNumber(data.total, locale)} إعلان من منشآت موثّقة`, `${data.total} listings from verified businesses`) : tr('ما فيه نتائج مطابقة', 'No matching results')) : ' '}
              {isFetching && <Spinner className="size-4" />}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <AlertButton key={qs} params={params} />
            <Button variant="secondary" className="lg:hidden" onClick={() => setOpen(true)}>
              <SlidersHorizontal className="size-4.5" /> {tr('الفلاتر', 'Filters')}
              {active > 0 && <span className="rounded-full bg-brand-600 px-1.5 text-xs text-white">{active}</span>}
            </Button>
            <label htmlFor="msort" className="sr-only">{tr('ترتيب حسب', 'Sort by')}</label>
            <select
              id="msort"
              className="input w-auto"
              value={params.get('sort') || 'relevant'}
              onChange={(e) => (e.target.value === 'nearest' && !params.get('city') && !params.get('lat') ? locate() : update({ sort: e.target.value }))}
            >
              <option value="relevant">{tr('الأكثر صلة', 'Most relevant')}</option>
              <option value="newest">{tr('الأحدث', 'Newest')}</option>
              <option value="price_asc">{tr('الأقل سعرًا', 'Lowest price')}</option>
              <option value="price_desc">{tr('الأعلى سعرًا', 'Highest price')}</option>
              <option value="nearest">{tr('الأقرب', 'Closest')}</option>
            </select>
          </div>
        </div>
        <div className="mt-6 grid gap-8 lg:grid-cols-[280px_1fr]">
          <aside className="hidden lg:block" aria-label={tr('الفلاتر', 'Filters')}>
            <div className="panel sticky top-24 max-h-[calc(100dvh-7rem)] overflow-y-auto p-5">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="font-sans text-lg font-bold">{tr('الفلاتر', 'Filters')}</h2>
                {active > 0 && <button type="button" className="link text-sm" onClick={clearAll}>{tr('مسح الكل', 'Clear all')}</button>}
              </div>
              <Filters key={qs} params={params} update={update} />
            </div>
          </aside>
          <section aria-label={tr('النتائج', 'Results')}>
            <ErrorAlert error={error} className="mb-4" />
            {isLoading ? (
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 6 }).map((_, i) => <div key={i} className="h-80 animate-pulse rounded-[22px] bg-slate-100" />)}</div>
            ) : data?.results.length ? (
              <>
                <div className={cx('reveal-items grid gap-4 sm:grid-cols-2 xl:grid-cols-3', isFetching && 'opacity-70')}>
                  {data.results.map((l) => <ListingCard key={l.id} listing={l} />)}
                </div>
                <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onChange={(p) => { update({ page: String(p) }); window.scrollTo({ top: 0 }); }} />
              </>
            ) : (
              <EmptyState
                icon={SearchX}
                title={tr('ما فيه مواد مطابقة', 'No matching materials')}
                description={tr('جرّب تصنيف أعم أو مدينة ثانية أو شيل بعض الفلاتر.', 'Try a broader category, another city, or fewer filters.')}
                action={active > 0 ? <Button variant="secondary" onClick={clearAll}>{tr('امسح الفلاتر', 'Clear filters')}</Button> : null}
              />
            )}
          </section>
        </div>
      </div>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={tr('الفلاتر', 'Filters')}
        footer={
          <>
            <Button variant="ghost" onClick={clearAll}><X className="size-4" /> {tr('مسح الكل', 'Clear all')}</Button>
            <Button onClick={() => setOpen(false)}>{data ? tr(`اعرض ${formatNumber(data.total, locale)} نتيجة`, `Show ${data.total} results`) : tr('اعرض النتائج', 'Show results')}</Button>
          </>
        }
      >
        <Filters key={qs} params={params} update={update} />
      </Modal>
    </div>
  );
}
