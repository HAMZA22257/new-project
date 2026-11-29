import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { LocateFixed, MapPin, MessageCircle, Navigation, PhoneCall, Siren, SearchX, Zap } from 'lucide-react';
import Icon from '../components/Icon.jsx';
import { Picker } from '../components/Picker.jsx';
import UrgentRequest from '../components/UrgentRequest.jsx';
import { Avatar, Button, EmptyState, PageLoader, Stars, cx } from '../components/ui.jsx';
import { trackEvent } from '../components/CompanyCard.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useCatalog } from '../lib/catalog.js';
import { useSite } from '../lib/site.jsx';
import { useMyLocation } from '../lib/geo.js';
import { get, toQuery } from '../lib/api.js';
import { formatNumber, telHref, whatsappHref } from '../lib/format.js';
import { usePageTitle } from '../lib/usePageTitle.js';

/** شركة في "فزعة الآن": الاتصال أولًا (أسرع شيء في الطوارئ)، ثم واتساب */
function NowCard({ company: c }) {
  const { tr, L, locale } = useI18n();
  const { cityById } = useCatalog();
  const { brandName } = useSite();
  const city = cityById(c.cityId);
  const phone = c.phone || c.whatsapp;
  return (
    <article className="panel flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:p-5">
      <div className="flex min-w-0 flex-1 items-center gap-3.5">
        <Avatar src={c.logo} name={c.name} />
        <div className="min-w-0">
          <h3 className="truncate text-lg font-bold">
            <Link to={`/companies/${c.slug}`} className="hover:text-brand-700">{c.name}</Link>
          </h3>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-600">
            {c.openNow && <span className="font-semibold text-emerald-700">{tr('فاتحين الحين', 'Open now')}</span>}
            {c.ratingCount > 0 && (
              <span className="flex items-center gap-1">
                <Stars value={c.rating} size="size-3.5" /> <span className="font-bold tabular-nums text-slate-900">{formatNumber(c.rating, locale)}</span>
              </span>
            )}
            {c.distanceKm != null ? (
              <span className="flex items-center gap-1"><Navigation className="size-3.5 text-slate-400" /> {c.distanceKm < 1 ? tr('قريب منك', 'Nearby') : <>{c.distanceApprox ? '≈ ' : ''}{formatNumber(c.distanceKm, locale)} {tr('كم', 'km')}</>}</span>
            ) : city && (
              <span className="flex items-center gap-1"><MapPin className="size-3.5 text-slate-400" /> {L(city)}</span>
            )}
          </p>
        </div>
      </div>
      <div className="flex gap-2">
        {phone && (
          <Button size="lg" href={telHref(phone)} onClick={() => trackEvent(c.slug, 'call')} className="flex-1 sm:flex-none">
            <PhoneCall className="size-5" /> {tr('اتصل الحين', 'Call now')}
          </Button>
        )}
        {c.whatsapp && (
          <Button
            size="lg"
            variant="whatsapp"
            href={whatsappHref(c.whatsapp, tr(`السلام عليكم ${c.name}، أحتاج فزعة الحين، لقيتكم عن طريق ${brandName}.`, `Hi ${c.name}, I need urgent help (via ${brandName}).`))}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => trackEvent(c.slug, 'whatsapp')}
            aria-label={tr('واتساب', 'WhatsApp')}
          >
            <MessageCircle className="size-5" />
          </Button>
        )}
      </div>
    </article>
  );
}

export default function Now() {
  const { tr, L } = useI18n();
  const { services, cities, isLoading } = useCatalog();
  const [params, setParams] = useSearchParams();
  usePageTitle(tr('فزعة الآن: شركات فاتحة الحين وقريبة منك', 'Fazaa Now: help available near you'));

  const urgent = services.filter((s) => s.urgent);
  const service = urgent.find((s) => s.slug === params.get('service')) || urgent[0];
  const city = params.get('city') || '';
  const [anyTime, setAnyTime] = useState(false);
  const { coords, locating, error: locError, locate, clear } = useMyLocation();
  const [urgentOpen, setUrgentOpen] = useState(false);
  const set = (patch) => setParams((p) => {
    const next = new URLSearchParams(p);
    for (const [k, v] of Object.entries(patch)) (v ? next.set(k, v) : next.delete(k));
    return next;
  }, { replace: true });

  const query = service && {
    service: service.slug,
    city: coords ? undefined : city || undefined,
    lat: coords?.lat,
    lng: coords?.lng,
    sort: coords ? 'nearest' : 'best',
    openNow: !anyTime,
  };
  const { data, isFetching } = useQuery({
    queryKey: ['now', query],
    queryFn: () => get(`/search${toQuery(query)}`),
    enabled: !!service,
    placeholderData: (prev) => prev,
  });
  const results = data?.results || [];

  if (isLoading) return <PageLoader />;
  return (
    <>
      <section className="ember under-header">
        <div className="deep-lines" aria-hidden="true" />
        <div className="container-page relative py-10 sm:py-14">
          <p className="animate-rise inline-flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-1.5 text-sm font-semibold text-white ring-1 ring-white/15">
            <span className="relative flex size-2.5">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-[var(--sun)] opacity-75" />
              <span className="relative inline-flex size-2.5 rounded-full bg-[var(--sun)]" />
            </span>
            {tr('شركات فاتحة الحين', 'Open right now')}
          </p>
          <h1 className="animate-rise mt-4 flex items-center gap-3 text-4xl font-extrabold sm:text-5xl" style={{ '--delay': '60ms' }}>
            <Siren className="size-10 text-[var(--sun)] sm:size-12" aria-hidden="true" /> {tr('فزعة الآن', 'Fazaa Now')}
          </h1>
          <p className="animate-rise mt-3 max-w-xl text-lg text-white/75" style={{ '--delay': '120ms' }}>
            {tr('واقف في الطريق أو قافل على نفسك؟ هذي الشركات فاتحة الحين، والأقرب لك أول. اتصل على طول.', 'Stuck on the road or locked out? These companies are open right now, closest first. Call them directly.')}
          </p>
          <div className="animate-rise mt-6 flex flex-wrap items-center gap-2" style={{ '--delay': '180ms' }}>
            {service && (
              <Button size="lg" onClick={() => setUrgentOpen(true)} className="bg-coral-600! shadow-[0_14px_28px_-14px] shadow-coral-500 hover:bg-coral-700!">
                <Zap className="size-5" /> {tr('اطلب فزعة عاجلة', 'Send an urgent request')}
              </Button>
            )}
            <Button variant="white" onClick={coords ? clear : locate} loading={locating}>
              {!locating && <LocateFixed className="size-4.5" />} {coords ? tr('ألغِ موقعي', 'Stop using my location') : tr('الأقرب لموقعي', 'Closest to me')}
            </Button>
            {!coords && (
              <Picker
                className="w-56"
                triggerClassName="h-11! bg-[var(--surface)]!"
                label={tr('المدينة', 'City')}
                icon={MapPin}
                value={city}
                onChange={(v) => set({ city: v })}
                allLabel={tr('كل المدن', 'All cities')}
                searchable
                options={cities.map((c) => ({ value: c.slug, label: L(c) }))}
              />
            )}
          </div>
          {locError && <p className="mt-2 text-sm text-[var(--sun)]">{locError}</p>}
        </div>
      </section>

      <div>
        <nav className="container-page no-scrollbar flex gap-2 overflow-x-auto py-4" aria-label={tr('خدمات الطوارئ', 'Emergency services')}>
          {urgent.map((s) => (
            <button
              key={s.id}
              type="button"
              aria-pressed={s.id === service?.id}
              onClick={() => set({ service: s.slug })}
              className={cx('inline-flex shrink-0 items-center gap-2 rounded-full px-4 py-2.5 text-[0.9375rem] font-semibold transition', s.id === service?.id ? 'bg-coral-600 text-white shadow-[0_10px_20px_-12px] shadow-coral-500' : 'bg-[var(--surface)] text-slate-700 ring-1 ring-[var(--line)] hover:ring-coral-300')}
            >
              <Icon name={s.icon} className="size-5" /> {L(s)}
            </button>
          ))}
        </nav>
      </div>

      <div className="container-page max-w-4xl py-8">
        <div className={cx('space-y-3 transition-opacity', isFetching && 'opacity-60')} aria-live="polite">
          {results.length > 0 ? (
            results.map((c) => <NowCard key={c.id} company={c} />)
          ) : data && (
            <EmptyState
              icon={SearchX}
              title={anyTime ? tr('ما فيه شركات لهذي الخدمة هنا للحين', 'No companies for this service here yet') : tr('ما فيه شركات فاتحة الحين لهذي الخدمة', 'No company is open right now for this service')}
              description={anyTime ? tr('جرّب مدينة ثانية أو "كل المدن".', 'Try another city or "All cities".') : tr('اعرض كل الشركات حتى اللي مسكّرة الحين، وراسلهم.', 'Show all companies, including those closed now, and message them.')}
              action={!anyTime && <Button variant="secondary" onClick={() => setAnyTime(true)}>{tr('اعرض كل الشركات', 'Show all companies')}</Button>}
            />
          )}
        </div>
        {anyTime && results.length > 0 && (
          <p className="mt-4 text-sm text-slate-500">{tr('تشوف الحين كل الشركات، حتى اللي مسكّرة.', 'Showing all companies, including those closed now.')} <button type="button" className="link" onClick={() => setAnyTime(false)}>{tr('الفاتحة الحين بس', 'Open now only')}</button></p>
        )}
        <p className="mt-8 rounded-2xl bg-red-50 p-4 text-[0.9375rem] text-red-900">
          {tr('في الحالات الخطيرة (حادث، حريق، إصابة) اتصل على الطوارئ الموحّد', 'In a dangerous situation (accident, fire, injury), call the unified emergency number')} <a href="tel:911" className="font-bold underline underline-offset-4">911</a>.
        </p>
      </div>
      {urgentOpen && service && <UrgentRequest service={service} citySlug={city} coords={coords} onClose={() => setUrgentOpen(false)} />}
    </>
  );
}
