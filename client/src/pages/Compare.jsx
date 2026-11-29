import { Link, useSearchParams } from 'react-router-dom';
import { useQueries } from '@tanstack/react-query';
import { BadgeCheck, CheckCircle2, Clock, MapPin, MessageCircle, PhoneCall, Scale, Search, Share2, Sparkle, Star, Trophy, X, XCircle } from 'lucide-react';
import PageHero from '../components/PageHero.jsx';
import { Avatar, Badge, Button, EmptyState, PageLoader, cx } from '../components/ui.jsx';
import { useCompare } from '../lib/compare.js';
import { useI18n } from '../lib/i18n.jsx';
import { useCatalog } from '../lib/catalog.js';
import { get } from '../lib/api.js';
import { arCount, formatNumber, formatPrice, telHref, whatsappHref } from '../lib/format.js';
import { usePageTitle } from '../lib/usePageTitle.js';
import { shareLink } from '../lib/share.js';
import { useToast } from '../lib/toast.jsx';

/** أقل سعر معروض عند الشركة (من أسعار خدماتها) */
function priceFrom(offerings) {
  const all = offerings.flatMap((o) => o.prices).map((p) => Number(p.min)).filter((n) => n > 0);
  return all.length ? Math.min(...all) : null;
}

const Yes = ({ ok }) =>
  ok ? <CheckCircle2 className="mx-auto size-5 text-emerald-600" aria-label="✓" /> : <XCircle className="mx-auto size-5 text-slate-300" aria-label="✗" />;

/** مقارنة الشركات جنب بعض: التقييم، السعر، الخبرة، التوثيق، والتواصل */
export default function ComparePage() {
  const { tr, L, locale } = useI18n();
  const { cityById } = useCatalog();
  const [params] = useSearchParams();
  const { items, remove } = useCompare();
  const toast = useToast();
  usePageTitle(tr('قارن الشركات', 'Compare companies'));
  const slugs = (params.get('c') || items.map((i) => i.slug).join(',')).split(',').filter(Boolean).slice(0, 3);
  const results = useQueries({ queries: slugs.map((slug) => ({ queryKey: ['company', slug], queryFn: () => get(`/companies/${slug}`) })) });
  const loading = results.some((r) => r.isLoading);
  const list = results.map((r) => r.data).filter(Boolean);

  if (!slugs.length) {
    return (
      <>
      <PageHero title={tr('قارن الشركات', 'Compare companies')} />
      <div className="container-page py-12">
        <EmptyState icon={Scale} title={tr('ما اخترت شركات للمقارنة', 'No companies to compare')} description={tr('من نتائج البحث اضغط "قارن" على شركتين أو ثلاث، وبعدين افتح المقارنة.', 'Tap “Compare” on two or three companies in the search results, then open the comparison.')} action={<Button to="/search"><Search className="size-4" /> {tr('دوّر على الشركات', 'Browse companies')}</Button>} />
      </div>
      </>
    );
  }
  if (loading) return <PageLoader />;

  const prices = list.map((d) => priceFrom(d.offerings));
  const known = prices.filter((p) => p != null);
  // "الأقل سعرًا" بس إذا فيه فرق فعلي بين الأسعار
  const cheapest = known.length > 1 && Math.min(...known) < Math.max(...known) ? Math.min(...known) : null;
  // "الأعلى تقييمًا" بس إذا وحدة متقدمة فعلًا (التقييم ثم عدد التقييمات)
  const score = (d) => (d.company.ratingCount > 0 ? d.company.rating * 1000 + d.company.ratingCount : -1);
  const top = list.length > 1 ? Math.max(...list.map(score)) : -1;
  const best = top > 0 && list.filter((d) => score(d) === top).length === 1 ? list.find((d) => score(d) === top).company.slug : null;

  const rows = [
    [tr('التقييم', 'Rating'), (d) => (d.company.ratingCount > 0 ? (
      <span className="inline-flex items-center gap-1 font-bold"><Star className="size-4 fill-accent-400 text-accent-400" />{formatNumber(d.company.rating, locale)} <span className="font-normal text-slate-500">({formatNumber(d.company.ratingCount, locale)})</span></span>
    ) : <span className="text-slate-500">{tr('ما فيه تقييمات', 'No reviews')}</span>)],
    [tr('السعر يبدأ من', 'Price from'), (d, i) => (prices[i] != null ? <span className={cx('font-bold', cheapest != null && prices[i] === cheapest && 'text-brand-700')}>{formatPrice(prices[i], locale)}</span> : <span className="text-slate-500">{tr('حسب الطلب', 'On request')}</span>)],
    [tr('الخبرة', 'Experience'), (d) => (d.company.yearsExperience ? tr(`${d.company.yearsExperience} ${arCount(d.company.yearsExperience, 'سنة', 'سنوات')}`, `${d.company.yearsExperience} yrs`) : <span className="text-slate-500">—</span>)],
    [tr('طلبات مكتملة عن طريق فزعة', 'Jobs completed on Fazaa'), (d) => formatNumber(d.company.completedCount || 0, locale)],
    [tr('السجل التجاري موثّق', 'CR verified'), (d) => <Yes ok={d.company.crVerified} />],
    [tr('رقم التواصل موثّق', 'Contact verified'), (d) => <Yes ok={d.company.contactVerified} />],
    [tr('فاتحين الحين', 'Open now'), (d) => <Yes ok={d.openNow} />],
    [tr('المدينة', 'City'), (d) => (cityById(d.company.cityId) ? L(cityById(d.company.cityId)) : '—')],
    [tr('عدد الخدمات', 'Services'), (d) => formatNumber(new Set(d.offerings.map((o) => o.serviceId)).size, locale)],
    [tr('صور الأعمال', 'Work photos'), (d) => formatNumber(d.gallery.length, locale)],
  ];

  return (
    <div>
      <PageHero title={tr('قارن الشركات', 'Compare companies')} subtitle={tr('التقييم والسعر والخبرة والتوثيق جنب بعض — واختر وأنت مرتاح.', 'Ratings, prices, experience and verification side by side.')} />
      <div className="container-page py-8">
        <div className="mb-4 flex justify-end">
          <Button variant="secondary" size="sm" onClick={async () => { const done = await shareLink({ title: tr('ساعدني أختار', 'Help me choose'), text: tr('وش رأيك؟ أي شركة أختار؟', 'Which company should I pick?'), url: `${window.location.origin}/compare?c=${list.map((d) => d.company.slug).join(',')}` }); if (done === 'copied') toast.success(tr('نسخنا رابط المقارنة', 'Comparison link copied')); }}>
            <Share2 className="size-4" /> {tr('شارك المقارنة', 'Share comparison')}
          </Button>
        </div>
        <div className="overflow-x-auto pb-2" tabIndex={0}>
          <div className="grid min-w-[620px] gap-3" style={{ gridTemplateColumns: `minmax(130px, 0.8fr) repeat(${list.length}, minmax(0, 1fr))` }}>
            <div />
            {list.map((d, i) => (
              <div key={d.company.slug} className={cx('panel relative flex flex-col items-center gap-2 p-4 text-center', d.company.slug === best && 'border-brand-300 ring-2 ring-brand-200')}>
                <button type="button" onClick={() => remove(d.company.slug)} className="absolute end-2 top-2 rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600" aria-label={tr('شيلها من المقارنة', 'Remove')}><X className="size-4" /></button>
                <Avatar src={d.company.logo} name={d.company.name} size="size-14" className="rounded-2xl" />
                <Link to={`/companies/${d.company.slug}`} className="font-bold hover:text-brand-700">{d.company.name}</Link>
                <div className="flex flex-wrap justify-center gap-1">
                  {d.company.slug === best && <Badge tone="brand" icon={Trophy}>{tr('الأعلى تقييمًا', 'Top rated')}</Badge>}
                  {prices[i] != null && cheapest != null && prices[i] === cheapest && <Badge tone="amber" icon={Sparkle}>{tr('الأقل سعرًا', 'Lowest price')}</Badge>}
                  {d.company.crVerified && <Badge tone="green" icon={BadgeCheck}>{tr('موثّقة', 'Verified')}</Badge>}
                </div>
              </div>
            ))}
            {rows.map(([label, cell]) => (
              <div key={label} className="contents">
                <div className="flex items-center rounded-2xl bg-slate-50 px-3 py-3 text-sm font-semibold text-slate-600">{label}</div>
                {list.map((d, i) => (
                  <div key={d.company.slug} className="flex items-center justify-center rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-3 py-3 text-center text-[0.9375rem]">{cell(d, i)}</div>
                ))}
              </div>
            ))}
            <div />
            {list.map((d) => (
              <div key={d.company.slug} className="flex flex-col gap-2">
                <Button to={`/companies/${d.company.slug}`}>{tr('افتح الصفحة', 'Open page')}</Button>
                <div className="flex gap-2">
                  {d.company.whatsapp && <Button variant="whatsapp" className="flex-1" href={whatsappHref(d.company.whatsapp)} target="_blank" rel="noopener noreferrer"><MessageCircle className="size-4" /></Button>}
                  {d.company.phone && <Button variant="secondary" className="flex-1" href={telHref(d.company.phone)}><PhoneCall className="size-4" /></Button>}
                </div>
              </div>
            ))}
          </div>
        </div>
        <p className="mt-4 flex items-center gap-2 text-sm text-slate-500"><Clock className="size-4" /> {tr('الأسعار تقديرية من صفحات الشركات، والسعر النهائي يتحدد حسب الشغل.', 'Prices are estimates from company pages; the final price depends on the job.')} <MapPin className="ms-2 size-4" /></p>
      </div>
    </div>
  );
}

/** شريط المقارنة العائم (في نتائج البحث) */
export function CompareTray() {
  const { tr } = useI18n();
  const { items, remove, clear } = useCompare();
  if (!items.length) return null;
  return (
    <div className="fab-lift fixed inset-x-0 bottom-4 z-40 flex justify-center px-4" role="region" aria-label={tr('المقارنة', 'Comparison')}>
      <div className="picker-pop flex max-w-full items-center gap-3 rounded-full border border-[var(--line)] bg-[var(--surface)] py-2 ps-2 pe-3 shadow-[var(--shadow-float)]">
        <div className="flex -space-x-2 rtl:space-x-reverse">
          {items.map((c) => (
            <button key={c.slug} type="button" onClick={() => remove(c.slug)} className="rounded-full ring-2 ring-[var(--surface)]" title={tr(`شيل ${c.name}`, `Remove ${c.name}`)} aria-label={tr(`شيل ${c.name} من المقارنة`, `Remove ${c.name} from comparison`)}>
              <Avatar src={c.logo} name={c.name} size="size-9" className="rounded-full" />
            </button>
          ))}
        </div>
        <Button size="sm" to={items.length >= 2 ? `/compare?c=${items.map((c) => c.slug).join(',')}` : undefined} disabled={items.length < 2}>
          <Scale className="size-4" /> {items.length < 2 ? tr('اختر شركة ثانية', 'Pick one more') : tr(`قارن (${items.length})`, `Compare (${items.length})`)}
        </Button>
        <button type="button" onClick={clear} className="rounded-full p-1.5 text-slate-500 hover:bg-slate-100" aria-label={tr('امسح المقارنة', 'Clear')}><X className="size-4" /></button>
      </div>
    </div>
  );
}
