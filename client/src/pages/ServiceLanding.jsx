import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { ArrowDownUp, BadgeCheck, BookOpen, Map as MapIcon, MapPin, MessageSquareQuote, SearchX, SlidersHorizontal, Star, Trophy, Wallet } from 'lucide-react';
import CompanyCard from '../components/CompanyCard.jsx';
import PageHero from '../components/PageHero.jsx';
import Icon from '../components/Icon.jsx';
import QuoteRequest from '../components/QuoteRequest.jsx';
import { Picker } from '../components/Picker.jsx';
import { CompareTray } from './Compare.jsx';
import { ServiceAlertButton } from '../components/ServiceAlerts.jsx';
import PriceGuide, { AreaPriceLinks } from '../components/PriceGuide.jsx';
import ServiceFaq from '../components/ServiceFaq.jsx';
import { Button, EmptyState, PageLoader, Pagination, cx } from '../components/ui.jsx';
import NotFound from './NotFound.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useCatalog } from '../lib/catalog.js';
import { get, toQuery } from '../lib/api.js';
import { arCount, formatNumber } from '../lib/format.js';
import { usePageTitle } from '../lib/usePageTitle.js';
import { useHideBusiness } from '../lib/auth.jsx';

/** صفحة "خدمة في مدينة" (مثل: سباكة في الرياض) — صفحة ثابتة الرابط لمحركات البحث، فيها الشركات وروابط المدن والخدمات القريبة */
export default function ServiceLanding() {
  const params = useParams();
  const { tr, L, locale } = useI18n();
  const { serviceBySlug, cityBySlug, cities, isLoading } = useCatalog();
  const customer = useHideBusiness();
  const navigate = useNavigate();
  const [page, setPage] = useState(1);
  // ?area= من صفحة أسعار الحي: يختار الحي مباشرة
  const [area, setArea] = useState(() => new URLSearchParams(window.location.search).get('area') || '');
  const [sort, setSort] = useState('best');
  const [quoteOpen, setQuoteOpen] = useState(false);
  const service = serviceBySlug(params.service);
  const city = params.city ? cityBySlug(params.city) : null;
  const where = city ? L(city) : tr('السعودية', 'Saudi Arabia');
  const title = service ? tr(`${L(service)} في ${where}`, `${L(service)} in ${where}`) : '';
  usePageTitle(title || null);

  const query = { service: params.service, city: params.city, area: params.city && area ? area : undefined, sort: sort === 'best' ? undefined : sort, page };
  const { data, isFetching } = useQuery({
    queryKey: ['landing', query],
    queryFn: () => get(`/search${toQuery(query)}`),
    enabled: !!service && (!params.city || !!city),
    placeholderData: keepPreviousData,
  });

  // نصايح عن نفس الخدمة (روابط بين المقالات وصفحات الخدمات)
  const { data: tipsData } = useQuery({
    queryKey: ['articles', 'service', params.service],
    queryFn: () => get(`/articles${toQuery({ service: params.service })}`),
    enabled: !!service,
    staleTime: 5 * 60_000,
  });

  if (isLoading) return <PageLoader />;
  if (!service || (params.city && !city)) return <NotFound />;

  const results = data?.results || [];
  const siblings = service.category.services.filter((s) => s.id !== service.id);
  const searchLink = `/search${toQuery({ service: service.slug, city: city?.slug })}`;
  const tips = [
    [BadgeCheck, tr('تأكد من شارة "سجل تجاري موثّق" في صفحة الشركة.', 'Look for the “CR verified” badge on the company page.')],
    [Star, tr('اقرأ التقييمات الموثّقة: كتبها عملاء خلّصوا طلبات حقيقية.', 'Read verified reviews — written by customers who completed real jobs.')],
    [Wallet, tr('الأسعار المعروضة تقريبية: اتفق على السعر النهائي قبل ما يبدأ الشغل.', 'Listed prices are estimates — agree on the final price before work starts.')],
    [MessageSquareQuote, tr('اطلب عروض أسعار من أكثر من شركة وقارن بينها.', 'Ask more than one company for a quote and compare.')],
  ];

  return (
    <>
      <PageHero
        aside={
          <span className={cx('service-icon hidden size-24! rounded-[30px]! sm:flex', `tone-${service.id % 5}`)} aria-hidden="true">
            <Icon name={service.icon} className="size-11" strokeWidth={1.6} />
          </span>
        }
        title={title}
        subtitle={tr(
          `قارن الشركات الموثّقة لخدمة ${L(service)} في ${where}: الأسعار والتقييمات وشارات التوثيق، وكلّمهم على طول.`,
          `Compare verified ${L(service)} companies in ${where}: prices, reviews and badges — then contact them directly.`
        )}
      >
        <div className="animate-rise mt-6 flex flex-wrap gap-2" style={{ '--delay': '140ms' }}>
          <Button onClick={() => setQuoteOpen(true)}>
            <MessageSquareQuote className="size-4.5" /> {tr('اطلب عروض أسعار', 'Request quotes')}
          </Button>
          <Button variant="secondary" to={searchLink}>
            <SlidersHorizontal className="size-4.5" /> {tr('فلاتر أكثر', 'More filters')}
          </Button>
          <ServiceAlertButton service={service} city={city} />
          {city && data?.total >= 3 && (
            <Button variant="ghost" to={`/best/${service.slug}/${city.slug}`}>
              <Trophy className="size-4.5 text-accent-600" /> {tr(`أفضل شركات ${L(service)} في ${L(city)}`, `Best ${L(service)} companies in ${L(city)}`)}
            </Button>
          )}
        </div>
        {service.types.length > 0 && (
          <ul className="animate-rise mt-5 flex flex-wrap gap-2" style={{ '--delay': '200ms' }}>
            {service.types.map((t) => (
              <li key={t.id}>
                <Link to={`/search${toQuery({ service: service.slug, type: t.id, city: city?.slug })}`} className="hero-chip">
                  {L(t)}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </PageHero>

      <div className="container-page py-10">
        {/* المدينة والحي والترتيب: نفس قوائم الموقع الجديدة */}
        <div className="mb-5 grid gap-2 sm:grid-cols-3">
          <Picker
            label={tr('المدينة', 'City')}
            icon={MapPin}
            value={city?.slug || ''}
            onChange={(v) => {
              setArea('');
              setPage(1);
              navigate(v ? `/services/${service.slug}/${v}` : `/services/${service.slug}`);
            }}
            allLabel={tr('كل المدن', 'All cities')}
            searchable
            options={cities.map((c) => ({ value: c.slug, label: L(c) }))}
          />
          <Picker
            label={tr('الحي', 'District')}
            icon={MapIcon}
            value={area}
            onChange={(v) => {
              setArea(v);
              setPage(1);
            }}
            disabled={!city?.areas?.length}
            allLabel={tr('كل الأحياء', 'All districts')}
            placeholder={city ? tr('كل الأحياء', 'All districts') : tr('الحي (اختر المدينة أول)', 'District (pick a city first)')}
            searchable
            options={(city?.areas || []).map((a) => ({ value: a.slug, label: L(a) }))}
          />
          <Picker
            label={tr('الترتيب', 'Sort')}
            icon={ArrowDownUp}
            value={sort}
            onChange={(v) => {
              setSort(v);
              setPage(1);
            }}
            options={[
              { value: 'best', label: tr('الأنسب', 'Best match') },
              { value: 'rating', label: tr('الأعلى تقييمًا', 'Top rated') },
              { value: 'price', label: tr('الأقل سعرًا', 'Lowest price') },
              { value: 'experience', label: tr('الأكثر خبرة', 'Most experienced') },
              { value: 'popular', label: tr('الأكثر طلبًا', 'Most popular') },
            ]}
          />
        </div>
        <p className="mb-5 text-slate-600" aria-live="polite">
          {data &&
            (data.total > 0
              ? tr(
                  `${formatNumber(data.total, locale)} ${arCount(data.total, 'شركة موثّقة تقدم', 'شركات موثّقة تقدم')} ${L(service)} في ${where}`,
                  `${data.total} verified ${data.total === 1 ? 'company offers' : 'companies offer'} ${L(service)} in ${where}`
                )
              : null)}
        </p>
        {results.length > 0 ? (
          <>
            <div className={cx('reveal-items grid gap-4 sm:grid-cols-2', isFetching && 'opacity-70')}>
              {results.map((c, i) => <div key={c.id} style={{ '--i': i % 2 }}><CompanyCard company={c} comparable /></div>)}
            </div>
            <Pagination page={page} pageSize={data.pageSize} total={data.total} onChange={setPage} />
          </>
        ) : (
          data && (
            <EmptyState
              icon={SearchX}
              title={tr(`ما فيه شركات ${L(service)} في ${where} للحين`, `No ${L(service)} companies in ${where} yet`)}
              description={
                customer
                  ? tr('جرّب مدينة ثانية، أو فعّل التنبيه ونخبرك أول ما تنضم شركة.', 'Try another city, or turn on the alert and we will tell you as soon as a company joins.')
                  : tr('جرّب مدينة ثانية، ولو عندك شركة في هذا المجال سجّلها مجانًا.', 'Try another city — or if you run a business in this field, list it for free.')
              }
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  {city && <Button variant="secondary" to={`/services/${service.slug}`}>{tr('كل المدن', 'All cities')}</Button>}
                  {customer ? <ServiceAlertButton service={service} city={city} /> : <Button to="/business">{tr('سجّل شركتك', 'List your business')}</Button>}
                </div>
              }
            />
          )
        )}

        <PriceGuide service={service} city={city} className="mt-12" />
        {city && <AreaPriceLinks service={service} city={city} className="mt-4" />}

        <ServiceFaq service={service} city={city} className="mt-12" />

        {tipsData?.articles?.length > 0 && (
          <section className="mt-10" data-reveal>
            <h2 className="flex items-center gap-2 text-xl font-bold"><BookOpen className="size-5 text-brand-600" /> {tr(`نصايح عن ${L(service)}`, `Tips about ${L(service)}`)}</h2>
            <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {tipsData.articles.slice(0, 3).map((a) => (
                <li key={a.id}>
                  <Link to={`/tips/${a.slug}`} className="panel spot block h-full p-5 transition hover:-translate-y-0.5 hover:border-brand-300">
                    <span className="block font-bold leading-snug">{tr(a.titleAr, a.titleEn || a.titleAr)}</span>
                    {a.excerptAr && <span className="mt-1.5 line-clamp-2 block text-sm text-slate-600">{tr(a.excerptAr, a.excerptEn || a.excerptAr)}</span>}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="mt-14 grid gap-8 lg:grid-cols-2" data-reveal>
          <div className="panel p-6 sm:p-7">
            <h2 className="text-xl font-bold">{tr(`كيف تختار شركة ${L(service)}؟`, `How to choose a ${L(service)} company`)}</h2>
            <ul className="mt-4 space-y-3">
              {tips.map(([IconC, text], i) => (
                <li key={text} className="flex items-start gap-3 text-slate-700">
                  <span className={cx('service-icon size-9! rounded-xl!', `tone-${i % 5}`)}><IconC className="size-4.5" aria-hidden="true" /></span>
                  <span className="pt-1.5">{text}</span>
                </li>
              ))}
            </ul>
          </div>
          {siblings.length > 0 && (
            <div className="panel p-6 sm:p-7">
              <h2 className="text-xl font-bold">{tr(`خدمات قريبة في ${where}`, `Related services in ${where}`)}</h2>
              <ul className="mt-4 flex flex-wrap gap-2">
                {siblings.map((s) => (
                  <li key={s.id}>
                    <Link to={`/services/${s.slug}${city ? `/${city.slug}` : ''}`} className="chip">
                      <Icon name={s.icon} className="size-4 text-brand-600" /> {L(s)}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        {city && (
          <p className="mt-10">
            <Link to={`/cities/${city.slug}`} className="link inline-flex items-center gap-1.5 font-semibold"><MapPin className="size-4" /> {tr(`كل الخدمات في ${L(city)}`, `All services in ${L(city)}`)}</Link>
          </p>
        )}

        <section className="mt-10" data-reveal>
          <h2 className="text-xl font-bold">{tr(`${L(service)} في مدن أخرى`, `${L(service)} in other cities`)}</h2>
          <ul className="mt-4 flex flex-wrap gap-2">
            {cities.filter((c) => c.id !== city?.id).slice(0, 24).map((c) => (
              <li key={c.id}>
                <Link to={`/services/${service.slug}/${c.slug}`} className="chip">{tr(`${L(service)} في ${L(c)}`, `${L(service)} in ${L(c)}`)}</Link>
              </li>
            ))}
          </ul>
        </section>
      </div>

      {quoteOpen && <QuoteRequest service={service} city={city} onClose={() => setQuoteOpen(false)} />}
      <CompareTray />
    </>
  );
}
