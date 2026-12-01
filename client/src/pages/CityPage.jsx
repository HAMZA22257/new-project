import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Building2, ChevronLeft, MapPin, Search, Trophy } from 'lucide-react';
import PageHero from '../components/PageHero.jsx';
import CompanyCard from '../components/CompanyCard.jsx';
import Icon from '../components/Icon.jsx';
import SearchBox from '../components/SearchBox.jsx';
import { Button, PageLoader, cx } from '../components/ui.jsx';
import NotFound from './NotFound.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { normalize, useCatalog } from '../lib/catalog.js';
import { get } from '../lib/api.js';
import { arCount, formatNumber } from '../lib/format.js';
import { usePageTitle } from '../lib/usePageTitle.js';
import { useHideBusiness } from '../lib/auth.jsx';

/** صفحة المدينة: "خدمات الرياض" — كل التصنيفات والخدمات اللي فيها شركات، وأعلى الشركات تقييمًا */
export default function CityPage() {
  const { slug } = useParams();
  const { tr, L, locale } = useI18n();
  const customer = useHideBusiness();
  const { data, isLoading, error } = useQuery({ queryKey: ['city', slug], queryFn: () => get(`/cities/${slug}`) });
  usePageTitle(data ? tr(`خدمات ${L(data.city)}`, `Services in ${L(data.city)}`) : null);
  if (isLoading) return <PageLoader />;
  if (error?.status === 404 || !data) return <NotFound />;
  const { city } = data;
  const name = L(city);
  const services = data.categories.flatMap((c) => c.services);
  const popular = [...services].sort((a, b) => b.count - a.count).slice(0, 8);

  return (
    <>
      <PageHero
        title={tr(`خدمات ${name}`, `Services in ${name}`)}
        subtitle={tr(
          `${formatNumber(data.total, locale)} ${arCount(data.total, 'شركة موثّقة', 'شركات موثّقة')} في ${name} — صيانة وتكييف وسباكة وسيارات ونظافة وأكثر. قارن الأسعار والتقييمات واطلب على طول.`,
          `${data.total} verified companies in ${name} — compare prices and reviews and book right away.`
        )}
        aside={
          <span className="service-icon tone-0 hidden size-24! rounded-[30px]! sm:flex" aria-hidden="true">
            <MapPin className="size-11" strokeWidth={1.6} />
          </span>
        }
      >
        <div className="animate-rise mt-6 max-w-4xl" style={{ '--delay': '140ms' }}>
          <SearchBox initial={{ city: city.slug }} />
        </div>
      </PageHero>

      <div className="container-page space-y-12 py-10">
        {popular.length > 0 && (
          <section data-reveal>
            <h2 className="text-xl font-bold">{tr(`الأكثر طلبًا في ${name}`, `Most popular in ${name}`)}</h2>
            <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {popular.map((s, i) => (
                <li key={s.slug}>
                  <Link to={`/services/${s.slug}/${city.slug}`} className="panel spot group flex h-full items-center gap-3 p-4 transition hover:-translate-y-0.5 hover:border-brand-300">
                    <span className={cx('service-icon size-11!', `tone-${i % 5}`)}><Icon name={s.icon} className="size-5" /></span>
                    <span className="min-w-0">
                      <span className="block truncate font-bold">{L(s)}</span>
                      <span className="text-sm text-slate-500">{tr(`${formatNumber(s.count, locale)} ${arCount(s.count, 'شركة', 'شركات')}`, `${s.count} companies`)}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        {data.top.length > 0 && (
          <section data-reveal>
            <div className="flex flex-wrap items-end justify-between gap-3">
              <h2 className="text-xl font-bold">{tr(`أعلى الشركات تقييمًا في ${name}`, `Top-rated companies in ${name}`)}</h2>
              <Button variant="ghost" to={`/search?city=${city.slug}&sort=rating`}>{tr('كل الشركات', 'All companies')} <ChevronLeft className="size-4 ltr:rotate-180" /></Button>
            </div>
            <div className="reveal-items mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {data.top.map((c, i) => <div key={c.id} style={{ '--i': i % 3 }}><CompanyCard company={c} comparable /></div>)}
            </div>
          </section>
        )}

        {data.categories.length > 0 ? (
          <section data-reveal>
            <h2 className="text-xl font-bold">{tr(`كل الخدمات في ${name}`, `All services in ${name}`)}</h2>
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              {data.categories.map((cat) => (
                <div key={cat.slug} className="panel p-5">
                  <h3 className="flex items-center gap-2 font-bold"><Icon name={cat.icon} className="size-5 text-brand-600" /> {L(cat)}</h3>
                  <ul className="mt-3 flex flex-wrap gap-2">
                    {cat.services.map((s) => (
                      <li key={s.slug} className="flex items-center gap-1">
                        <Link to={`/services/${s.slug}/${city.slug}`} className="chip">
                          {L(s)} <span className="text-xs text-slate-500">({formatNumber(s.count, locale)})</span>
                        </Link>
                        {s.count >= 3 && (
                          <Link to={`/best/${s.slug}/${city.slug}`} className="rounded-full p-1.5 text-accent-600 transition hover:bg-accent-50" title={tr(`أفضل شركات ${L(s)} في ${name}`, `Best ${L(s)} companies in ${name}`)} aria-label={tr(`أفضل شركات ${L(s)} في ${name}`, `Best ${L(s)} companies in ${name}`)}>
                            <Trophy className="size-4" />
                          </Link>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </section>
        ) : (
          <section className="panel p-8 text-center">
            <Search className="mx-auto size-10 text-brand-600" />
            <h2 className="mt-3 text-xl font-bold">{tr(`ما فيه شركات في ${name} للحين`, `No companies in ${name} yet`)}</h2>
            {customer ? (
              <>
                <p className="mt-1 text-slate-600">{tr('الشركات تنضم لفزعة كل يوم. تقدر تشوف الخدمات وتطلب من مدينة قريبة.', 'New companies join Fazaa every day. Browse services in a nearby city meanwhile.')}</p>
                <Button className="mt-4" to="/services"><Search className="size-4.5" /> {tr('تصفّح الخدمات', 'Browse services')}</Button>
              </>
            ) : (
              <>
                <p className="mt-1 text-slate-600">{tr('عندك شركة هنا؟ سجّلها مجانًا وكن أول من يطلع للعملاء.', 'Own a business here? List it for free and be the first customers see.')}</p>
                <Button className="mt-4" to="/business"><Building2 className="size-4.5" /> {tr('سجّل شركتك', 'List your business')}</Button>
              </>
            )}
          </section>
        )}
      </div>
    </>
  );
}

/** كل المدن */
export function CitiesIndex() {
  const { tr, L } = useI18n();
  const { cities, isLoading } = useCatalog();
  const [q, setQ] = useState('');
  usePageTitle(tr('المدن', 'Cities'));
  if (isLoading) return <PageLoader />;
  const n = normalize(q);
  const shown = n ? cities.filter((c) => normalize(`${c.nameAr} ${c.nameEn} ${c.regionAr || ''}`).includes(n)) : cities;
  return (
    <>
      <PageHero title={tr('اختر مدينتك', 'Choose your city')} subtitle={tr('كل مدينة لها صفحة فيها خدماتها وشركاتها الموثّقة.', 'Each city has a page with its services and verified companies.')} />
      <div className="container-page py-10">
        <input type="search" className="input mb-5 max-w-md" value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr('ابحث باسم المدينة أو المنطقة…', 'Search by city or region…')} aria-label={tr('ابحث عن مدينتك', 'Search for your city')} />
        {!shown.length && <p className="text-slate-500">{tr('ما لقينا مدينة بهذا الاسم.', 'No city matches that name.')}</p>}
        <ul className="reveal-items grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {shown.map((c, i) => (
            <li key={c.id} style={{ '--i': i % 4 }}>
              <Link to={`/cities/${c.slug}`} className="panel spot flex items-center gap-3 p-4 transition hover:-translate-y-0.5 hover:border-brand-300">
                <span className={cx('service-icon size-10!', `tone-${i % 5}`)}><MapPin className="size-5" /></span>
                <span>
                  <span className="block font-bold">{L(c)}</span>
                  {c.regionAr && <span className="text-sm text-slate-500">{tr(c.regionAr, c.regionEn || c.regionAr)}</span>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
