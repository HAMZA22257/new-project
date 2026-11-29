import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { BadgeCheck, CalendarDays, CheckCircle2, MessageSquareQuote, Star, Trophy } from 'lucide-react';
import PageHero from '../components/PageHero.jsx';
import CompanyCard from '../components/CompanyCard.jsx';
import PriceGuide from '../components/PriceGuide.jsx';
import { Button, PageLoader, cx } from '../components/ui.jsx';
import NotFound from './NotFound.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { get } from '../lib/api.js';
import { formatDate, formatNumber } from '../lib/format.js';
import { usePageTitle } from '../lib/usePageTitle.js';

const monthName = (month, locale) => formatDate(month, locale, { day: undefined, month: 'long', year: 'numeric' });

/** "أفضل شركات سباكة في الرياض" — ترتيب ثابت لكل شهر حسب التقييمات الموثّقة والطلبات المنجزة */
export default function BestPage() {
  const { service: serviceSlug, city: citySlug } = useParams();
  const { tr, L, locale } = useI18n();
  const { data, isLoading, error } = useQuery({ queryKey: ['best', serviceSlug, citySlug], queryFn: () => get(`/best/${serviceSlug}/${citySlug}`), retry: false });
  usePageTitle(data ? tr(`أفضل شركات ${L(data.service)} في ${L(data.city)}`, `Best ${L(data.service)} companies in ${L(data.city)}`) : null);
  if (isLoading) return <PageLoader />;
  if (error || !data) return <NotFound />;
  const { service, city } = data;
  const how = [
    [Star, tr('التقييمات الموثّقة من عملاء خلّصوا طلبات حقيقية', 'Verified reviews from customers with completed jobs')],
    [CheckCircle2, tr('عدد الطلبات اللي أنجزتها الشركة على فزعة', 'Jobs completed through Fazaa')],
    [BadgeCheck, tr('توثيق السجل التجاري ورقم التواصل', 'Verified commercial registration and phone')],
  ];
  return (
    <>
      <PageHero
        title={tr(`أفضل شركات ${L(service)} في ${L(city)}`, `Best ${L(service)} companies in ${L(city)}`)}
        subtitle={tr(`ترتيب ${monthName(data.month, locale)} — يتحدث تلقائيًا أول كل شهر. ما فيه شركة تقدر تدفع عشان تطلع هنا.`, `${monthName(data.month, locale)} ranking — refreshed automatically each month. No company can pay to appear here.`)}
        aside={
          <span className="service-icon tone-1 hidden size-24! rounded-[30px]! sm:flex" aria-hidden="true">
            <Trophy className="size-11" strokeWidth={1.6} />
          </span>
        }
      >
        <div className="animate-rise mt-6 flex flex-wrap gap-2" style={{ '--delay': '140ms' }}>
          <Button to={`/services/${service.slug}/${city.slug}`}><MessageSquareQuote className="size-4.5" /> {tr('قارن واطلب عروض أسعار', 'Compare & request quotes')}</Button>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--surface)] px-3 py-2 text-sm text-slate-600 ring-1 ring-[var(--line)]">
            <CalendarDays className="size-4" /> {tr(`آخر تحديث: ${formatDate(data.updatedAt, locale)}`, `Updated ${formatDate(data.updatedAt, locale)}`)}
          </span>
        </div>
      </PageHero>
      <div className="container-page grid gap-8 py-10 lg:grid-cols-[minmax(0,1fr)_340px]">
        <ol className="space-y-4">
          {data.companies.map((c) => (
            <li key={c.id} className="relative ps-12">
              <span className={cx('absolute start-0 top-5 flex size-9 items-center justify-center rounded-full text-base font-extrabold tabular-nums', c.rank === 1 ? 'bg-[var(--sun)] text-ink-700' : c.rank <= 3 ? 'bg-brand-600 text-white' : 'bg-brand-50 text-brand-800')}>
                {formatNumber(c.rank, locale)}
              </span>
              <CompanyCard company={c} comparable />
            </li>
          ))}
        </ol>
        <aside className="space-y-5 lg:sticky lg:top-[calc(var(--header-h)+1rem)] lg:self-start">
          <section className="panel p-5">
            <h2 className="font-bold">{tr('كيف رتّبنا الشركات؟', 'How we rank')}</h2>
            <ul className="mt-3 space-y-2.5">
              {how.map(([IconC, text]) => (
                <li key={text} className="flex items-start gap-2.5 text-[0.9375rem] text-slate-700"><IconC className="mt-0.5 size-4.5 shrink-0 text-brand-600" /> {text}</li>
              ))}
            </ul>
          </section>
          <PriceGuide service={service} city={city} />
          <Link to={`/cities/${city.slug}`} className="link block text-center text-sm">{tr(`كل الخدمات في ${L(city)}`, `All services in ${L(city)}`)}</Link>
        </aside>
      </div>
    </>
  );
}
