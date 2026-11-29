import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Copy, Tag } from 'lucide-react';
import CompanyCard from '../components/CompanyCard.jsx';
import Icon from '../components/Icon.jsx';
import { Avatar, Button, PageLoader } from '../components/ui.jsx';
import NotFound from './NotFound.jsx';
import { offerText } from '../components/Offers.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useCatalog } from '../lib/catalog.js';
import { useToast } from '../lib/toast.jsx';
import { get } from '../lib/api.js';
import { usePageTitle } from '../lib/usePageTitle.js';

/** صفحة حملة موسمية (/c/اسم-الحملة): عنوان، كود خصم، خدمات الحملة، أفضل الشركات، والعروض الشغّالة */
export default function CampaignPage() {
  const { slug } = useParams();
  const { tr, L, locale } = useI18n();
  const toast = useToast();
  const { serviceById } = useCatalog();
  const { data, isLoading, error } = useQuery({ queryKey: ['campaign', slug], queryFn: () => get(`/campaigns/${slug}`), retry: false });
  usePageTitle(data?.page.title || tr('حملة', 'Campaign'));
  if (isLoading) return <PageLoader />;
  if (error || !data) return <NotFound />;
  const p = data.page;
  const services = p.serviceIds.map(serviceById).filter(Boolean);
  return (
    <>
      <section className="deep relative overflow-hidden">
        <div className="deep-lines" aria-hidden="true" />
        <div className="container-page relative py-12 sm:py-16">
          {p.emoji && <p className="text-5xl" aria-hidden="true">{p.emoji}</p>}
          <h1 className="mt-2 text-3xl font-extrabold sm:text-4xl">{p.title}</h1>
          {p.subtitle && <p className="mt-2 max-w-2xl text-lg text-white/80">{p.subtitle}</p>}
          {p.couponCode && (
            <div className="mt-5 inline-flex flex-wrap items-center gap-3 rounded-2xl bg-white/12 px-4 py-3 ring-1 ring-white/20">
              <Tag className="size-5 text-amber-300" />
              <span>{tr('كود الخصم:', 'Discount code:')}</span>
              <b dir="ltr" className="font-mono text-xl tracking-widest">{p.couponCode}</b>
              <button type="button" onClick={() => navigator.clipboard?.writeText(p.couponCode).then(() => toast.success(tr('نسخنا الكود — استخدمه وأنت تدفع عن طريق فزعة', 'Copied — use it when paying via Fazaa'))).catch(() => {})} className="inline-flex items-center gap-1 text-sm text-white/80 hover:text-white"><Copy className="size-4" /> {tr('انسخ', 'Copy')}</button>
            </div>
          )}
        </div>
      </section>
      <div className="container-page space-y-10 py-10">
        {p.body && <p className="max-w-3xl whitespace-pre-line text-[1.0625rem] leading-8 text-slate-700">{p.body}</p>}
        {services.length > 0 && (
          <section>
            <h2 className="text-2xl font-extrabold">{tr('خدمات الحملة', 'Campaign services')}</h2>
            <div className="mt-4 flex flex-wrap gap-2">
              {services.map((s) => (
                <Link key={s.id} to={`/services/${s.slug}`} className="panel lift flex items-center gap-2 px-4 py-3 font-semibold hover:border-brand-300">
                  <Icon name={s.icon} className="size-5 text-brand-600" /> {L(s)}
                </Link>
              ))}
            </div>
          </section>
        )}
        {data.offers.length > 0 && (
          <section>
            <h2 className="text-2xl font-extrabold">{tr('عروض شغّالة', 'Live offers')}</h2>
            <div className="no-scrollbar -mx-4 mt-4 flex gap-3 overflow-x-auto px-4 pb-2">
              {data.offers.map((o) => (
                <Link key={o.id} to={`/companies/${o.company.slug}`} className="panel lift w-64 shrink-0 p-4 hover:border-rose-200">
                  <div className="flex items-center gap-2"><Avatar src={o.company.logo} name={o.company.name} size="size-9" className="rounded-xl" /><span className="truncate text-sm font-semibold">{o.company.name}</span></div>
                  <p className="mt-3 font-bold">{o.title}</p>
                  <p className="mt-1 text-lg font-extrabold text-rose-700">{offerText(o, tr, locale)}</p>
                </Link>
              ))}
            </div>
          </section>
        )}
        {data.companies.length > 0 && (
          <section>
            <h2 className="text-2xl font-extrabold">{tr('أفضل الشركات', 'Top companies')}</h2>
            <div className="mt-4 grid gap-4 lg:grid-cols-2">{data.companies.map((c) => <CompanyCard key={c.id} company={c} />)}</div>
          </section>
        )}
        <div className="flex justify-center"><Button to={services[0] ? `/search?service=${services[0].slug}` : '/services'}>{tr('دوّر على شركة', 'Find a company')}</Button></div>
      </div>
    </>
  );
}
