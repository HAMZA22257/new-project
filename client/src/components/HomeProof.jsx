import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { BadgeCheck, CircleCheck, Star } from 'lucide-react';
import { Stars } from './ui.jsx';
import { CountUp } from './Motion.jsx';
import { get } from '../lib/api.js';
import { useI18n } from '../lib/i18n.jsx';

/** أرقام وآراء حقيقية من الموقع. الخادم ما يرجّعها إلا لما تكون كافية، وقبلها القسم ما يظهر */
export default function HomeProof() {
  const { tr, locale } = useI18n();
  const { data } = useQuery({ queryKey: ['home-proof'], queryFn: () => get('/home-proof'), staleTime: 10 * 60_000 });
  const stats = data?.stats;
  const reviews = data?.reviews || [];
  if (!stats && !reviews.length) return null;
  const numbers = stats
    ? [
        [BadgeCheck, stats.companies, tr('شركة موثّقة', 'verified companies')],
        [CircleCheck, stats.completed, tr('طلب مكتمل', 'completed requests')],
        stats.rating ? [Star, stats.rating, tr(`متوسط ${stats.ratings} تقييم`, `average of ${stats.ratings} reviews`)] : null,
      ].filter(Boolean)
    : [];
  return (
    <section className="container-page pb-4" aria-label={tr('فزعة بالأرقام', 'Fazaa in numbers')}>
      {numbers.length > 0 && (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {numbers.map(([Icon, value, label], i) => (
            <li key={label} className={`panel flex items-center gap-3 p-4 ${i === 2 ? 'max-sm:col-span-2' : ''}`}>
              <span className={`service-icon tone-${i}`}><Icon className="size-5" aria-hidden="true" /></span>
              <span className="min-w-0">
                <span className="block text-2xl font-extrabold leading-tight tabular-nums text-ink-700">
                  {Number.isInteger(value) ? <CountUp value={value} locale={locale} /> : value.toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}
                </span>
                <span className="block text-sm text-slate-600">{label}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
      {reviews.length > 0 && (
        <div className="mt-12">
          <h2 className="h-section">{tr('وش قالوا عن فزعة', 'What customers say')}</h2>
          <p className="lede mt-2">{tr('تقييمات من عملاء خلّصوا طلباتهم عن طريق فزعة.', 'Reviews from customers who completed their jobs through Fazaa.')}</p>
          <ul className="no-scrollbar -mx-4 mt-6 flex snap-x gap-3 overflow-x-auto px-4 pb-1 sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 lg:grid-cols-3">
            {reviews.slice(0, 3).map((r) => (
              <li key={r.id} className="panel flex w-[82%] shrink-0 snap-center flex-col p-5 sm:w-auto">
                <span className="text-amber-500"><Stars value={r.rating} /></span>
                <blockquote className="mt-3 flex-1 leading-relaxed text-slate-700">{r.comment}</blockquote>
                <p className="mt-4 text-sm text-slate-500">
                  <span className="font-bold text-slate-800">{r.customer}</span> · {tr(r.serviceAr, r.serviceEn || r.serviceAr)} ·{' '}
                  <Link to={`/companies/${r.companySlug}`} className="link">{r.company}</Link>
                </p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
