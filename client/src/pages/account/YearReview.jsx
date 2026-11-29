import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CalendarHeart, PiggyBank, Share2, MessageCircle, Star, Wrench } from 'lucide-react';
import { Button, EmptyState, PageLoader } from '../../components/ui.jsx';
import Icon from '../../components/Icon.jsx';
import { useI18n } from '../../lib/i18n.jsx';
import { useToast } from '../../lib/toast.jsx';
import { get } from '../../lib/api.js';
import { formatNumber, formatPrice } from '../../lib/format.js';
import { shareLink } from '../../lib/share.js';
import { usePageTitle } from '../../lib/usePageTitle.js';

/** «سنتك مع فزعة»: ملخص السنة للعميل، ويقدر يشاركه */
export default function YearReview() {
  const { tr, L, locale } = useI18n();
  const toast = useToast();
  const thisYear = new Date(Date.now() + 3 * 3600_000).getUTCFullYear();
  const [year, setYear] = useState(thisYear);
  usePageTitle(tr('سنتك مع فزعة', 'Your year with Fazaa'));
  const { data, isLoading } = useQuery({ queryKey: ['year-review', year], queryFn: () => get(`/me/year?year=${year}`) });
  if (isLoading || !data) return <PageLoader />;
  const top = data.services[0];
  async function share() {
    const text = tr(
      `سنتي ${year} مع فزعة: ${data.completed} طلب خلص${data.saved ? `، ووفّرت ${formatPrice(data.saved, locale)}` : ''}${top ? `، وأكثر خدمة طلبتها ${L(top)}` : ''} 🙌`,
      `My ${year} with Fazaa: ${data.completed} jobs done${data.saved ? `, saved ${formatPrice(data.saved, locale)}` : ''}${top ? `, most booked: ${L(top)}` : ''} 🙌`
    );
    const done = await shareLink({ title: tr('سنتي مع فزعة', 'My year with Fazaa'), text, url: window.location.origin });
    if (done === 'copied') toast.success(tr('نسخنا الملخص', 'Summary copied'));
  }
  const stats = [
    [Wrench, tr('طلب خلص', 'jobs done'), formatNumber(data.completed, locale)],
    [PiggyBank, tr('وفّرت', 'saved'), formatPrice(data.saved, locale)],
    [MessageCircle, tr('نقطة كسبتها', 'points earned'), formatNumber(data.pointsEarned, locale)],
    [Star, tr('تقييم كتبته', 'reviews written'), formatNumber(data.reviews, locale)],
  ];
  return (
    <div className="space-y-5">
      <section className="panel overflow-hidden p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-2xl font-extrabold"><CalendarHeart className="size-7 text-brand-600" /> {tr(`سنتك ${year} مع فزعة`, `Your ${year} with Fazaa`)}</h2>
          <div className="flex gap-2">
            {[thisYear - 1, thisYear].map((y) => (
              <button key={y} type="button" onClick={() => setYear(y)} aria-pressed={year === y} className={year === y ? 'chip chip-active' : 'chip'}>{formatNumber(y, locale).replace(/[٬,]/g, '')}</button>
            ))}
          </div>
        </div>
        {data.completed ? (
          <>
            <ul className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {stats.map(([I, label, value]) => (
                <li key={label} className="rounded-2xl bg-[var(--mist)] p-4 ring-1 ring-[var(--line)]">
                  <I className="size-5 text-brand-600" aria-hidden="true" />
                  <p className="mt-2 text-2xl font-extrabold tabular-nums">{value}</p>
                  <p className="text-sm text-slate-600">{label}</p>
                </li>
              ))}
            </ul>
            <div className="mt-6 grid gap-4 sm:grid-cols-2">
              {data.services.length > 0 && (
                <div>
                  <p className="font-bold">{tr('أكثر خدماتك', 'Your top services')}</p>
                  <ul className="mt-2 space-y-1.5">
                    {data.services.map((s) => (
                      <li key={s.slug} className="flex items-center gap-2 text-[0.9375rem]"><Icon name={s.icon} className="size-5 text-brand-600" /> {L(s)} <span className="text-slate-500">× {formatNumber(s.count, locale)}</span></li>
                    ))}
                  </ul>
                </div>
              )}
              {data.companies.length > 0 && (
                <div>
                  <p className="font-bold">{tr('شركاتك المفضلة', 'Your favourite companies')}</p>
                  <ul className="mt-2 space-y-1.5">
                    {data.companies.map((c) => (
                      <li key={c.slug}><Link to={`/companies/${c.slug}`} className="link text-[0.9375rem]">{c.name}</Link> <span className="text-sm text-slate-500">× {formatNumber(c.count, locale)}</span></li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
            <Button className="mt-6" onClick={share}><Share2 className="size-4.5" /> {tr('شارك سنتك', 'Share your year')}</Button>
          </>
        ) : (
          <EmptyState className="mt-4" icon={CalendarHeart} title={tr('ما خلص لك طلب في هالسنة للحين', 'No completed jobs this year yet')} action={<Button to="/services">{tr('تصفّح الخدمات', 'Browse services')}</Button>} />
        )}
      </section>
    </div>
  );
}
