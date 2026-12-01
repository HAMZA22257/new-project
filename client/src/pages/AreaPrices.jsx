import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, MapPin, Search as SearchIcon } from 'lucide-react';
import CompanyCard from '../components/CompanyCard.jsx';
import PriceGuide, { AreaPriceLinks } from '../components/PriceGuide.jsx';
import { Button, PageLoader } from '../components/ui.jsx';
import NotFound from './NotFound.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useCatalog } from '../lib/catalog.js';
import { get, toQuery } from '../lib/api.js';
import { usePageTitle } from '../lib/usePageTitle.js';

/** "أسعار [خدمة] في حي [حي]، [مدينة]": من عروض الأسعار الحقيقية + الشركات اللي تخدم الحي */
export default function AreaPrices() {
  const params = useParams();
  const { tr, L, isRtl } = useI18n();
  const { serviceBySlug, cityBySlug, isLoading } = useCatalog();
  const service = serviceBySlug(params.service);
  const city = cityBySlug(params.city);
  const area = city?.areas?.find((a) => a.slug === params.area);
  usePageTitle(service && area ? tr(`أسعار ${L(service)} في حي ${L(area)}`, `${L(service)} prices in ${L(area)}`) : null);
  const query = { service: params.service, city: params.city, area: params.area };
  const { data } = useQuery({ queryKey: ['landing', { ...query, page: 1 }], queryFn: () => get(`/search${toQuery(query)}`), enabled: !!area });

  // أحياء المدينة تجي بطلب منفصل
  if (isLoading || (city?.areaCount && !city.areas.length)) return <PageLoader />;
  if (!service || !city || !area) return <NotFound />;
  const Sep = isRtl ? ChevronLeft : ChevronRight;
  const companies = (data?.results || []).slice(0, 6);
  return (
    <div className="container-page py-8 sm:py-10">
      <nav aria-label={tr('مسار الصفحة', 'Breadcrumb')} className="flex flex-wrap items-center gap-1.5 text-sm text-slate-500">
        <Link to="/services" className="hover:text-brand-700">{tr('الخدمات', 'Services')}</Link>
        <Sep className="size-3.5" aria-hidden="true" />
        <Link to={`/services/${service.slug}/${city.slug}`} className="hover:text-brand-700">{tr(`${L(service)} في ${L(city)}`, `${L(service)} in ${L(city)}`)}</Link>
        <Sep className="size-3.5" aria-hidden="true" />
        <span className="text-slate-700">{tr(`حي ${L(area)}`, L(area))}</span>
      </nav>
      <h1 className="mt-3 text-3xl font-extrabold sm:text-4xl">{tr(`أسعار ${L(service)} في حي ${L(area)}`, `${L(service)} prices in ${L(area)}`)}</h1>
      <p className="mt-2 flex items-center gap-1.5 text-slate-600"><MapPin className="size-4.5 text-brand-600" /> {L(city)}</p>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-6">
          <PriceGuide service={service} city={city} area={area} />
          <section className="panel p-5 sm:p-6">
            <h2 className="font-bold">{tr('وش يأثر على السعر؟', 'What affects the price?')}</h2>
            <ul className="mt-3 list-disc space-y-1.5 ps-5 text-[0.9375rem] text-slate-600">
              <li>{tr('حجم الشغل وعدد القطع أو الغرف.', 'The size of the job and number of units or rooms.')}</li>
              <li>{tr('القطع والمواد: من الشركة أو منك.', 'Parts and materials: supplied by the company or by you.')}</li>
              <li>{tr('الموعد: الطلب العاجل وآخر الليل أغلى غالبًا.', 'Timing: urgent and late-night jobs usually cost more.')}</li>
              <li>{tr('الضمان: الشركة اللي تضمن شغلها ممكن سعرها أعلى شوي بس أريح لك.', 'Guarantee: companies that guarantee their work may cost a bit more but save you trouble.')}</li>
            </ul>
          </section>
          {companies.length > 0 && (
            <section>
              <h2 className="text-xl font-bold">{tr(`شركات ${L(service)} تخدم حي ${L(area)}`, `${L(service)} companies serving ${L(area)}`)}</h2>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                {companies.map((c) => <CompanyCard key={c.id} company={c} comparable />)}
              </div>
            </section>
          )}
        </div>
        <aside className="space-y-4">
          <section className="panel p-5">
            <p className="font-bold">{tr('تبي سعر دقيق لبيتك؟', 'Want an exact price?')}</p>
            <p className="mt-1 text-[0.9375rem] text-slate-600">{tr('اطلب عروض أسعار من الشركات اللي تخدم حيك وقارن بينها — ببلاش.', 'Get quotes from companies serving your district and compare — free.')}</p>
            <Button to={`/services/${service.slug}/${city.slug}?area=${area.slug}`} className="mt-4 w-full"><SearchIcon className="size-4.5" /> {tr('شوف الشركات واطلب سعر', 'See companies & get quotes')}</Button>
          </section>
          <AreaPriceLinks service={service} city={city} current={area.slug} />
        </aside>
      </div>
    </div>
  );
}
