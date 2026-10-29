import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Info, Wallet } from 'lucide-react';
import { cx } from './ui.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useCatalog } from '../lib/catalog.js';
import { get, toQuery } from '../lib/api.js';
import { formatNumber, formatPrice } from '../lib/format.js';

export function usePriceGuide(serviceSlug, citySlug, areaSlug) {
  return useQuery({
    queryKey: ['price-guide', serviceSlug, citySlug || '', areaSlug || ''],
    queryFn: () => get(`/price-guide${toQuery({ service: serviceSlug, city: citySlug, area: areaSlug })}`),
    enabled: !!serviceSlug,
    staleTime: 10 * 60_000,
  });
}

/** شريط السعر: من الربع الأدنى للربع الأعلى، ونقطة للسعر الأوسط */
function RangeBar({ low, high, median }) {
  const span = Math.max(1, high - low);
  const pos = Math.min(100, Math.max(0, ((median - low) / span) * 100));
  return (
    <div className="relative mt-3 h-3 rounded-full bg-linear-to-l from-brand-200 via-brand-400 to-brand-200 ltr:bg-linear-to-r" aria-hidden="true">
      <span className="absolute top-1/2 size-5 -translate-y-1/2 rounded-full bg-[var(--surface)] ring-4 ring-brand-600 rtl:translate-x-1/2 ltr:-translate-x-1/2" style={{ insetInlineStart: `${pos}%` }} />
    </div>
  );
}

/**
 * دليل الأسعار: "تنظيف مكيف في الرياض عادةً من 120 لـ 200 ريال" — من عروض أسعار حقيقية على فزعة.
 * service/city من الكتالوج.
 */
export default function PriceGuide({ service, city, area, className, headingLevel = 2 }) {
  const { tr, L, locale } = useI18n();
  const { data } = usePriceGuide(service?.slug, city?.slug, area?.slug);
  const g = data?.guide;
  if (!g) return null;
  const H = `h${headingLevel}`;
  const where = g.scope === 'area' && area ? tr(`حي ${L(area)}`, `${L(area)}`) : g.scope === 'city' && city ? L(city) : tr('السعودية', 'Saudi Arabia');
  // ما فيه بيانات كفاية في المكان المطلوب: نوضح إن هذا متوسط أوسع
  const wider = area && g.scope !== 'area' ? L(area) : city && g.scope === 'national' ? L(city) : null;
  return (
    <section className={cx('panel p-6 sm:p-7', className)} aria-labelledby="price-guide-title">
      <div className="flex items-start gap-3">
        <span className="service-icon tone-1 size-11!"><Wallet className="size-5.5" /></span>
        <div className="min-w-0 flex-1">
          <H id="price-guide-title" className="text-xl font-bold">{tr(`كم سعر ${L(service)} في ${where}؟`, `How much is ${L(service)} in ${where}?`)}</H>
          <p className="mt-1 text-slate-600">
            {tr('أغلب الأسعار بين', 'Most prices fall between')} <b className="text-2xl font-extrabold tabular-nums text-brand-800">{formatNumber(g.low, locale)}</b> {tr('و', 'and')}{' '}
            <b className="text-2xl font-extrabold tabular-nums text-brand-800">{formatPrice(g.high, locale)}</b>
          </p>
        </div>
      </div>
      <RangeBar low={g.low} high={g.high} median={g.median} />
      <div className="mt-2 flex justify-between text-xs text-slate-500 tabular-nums">
        <span>{formatPrice(g.low, locale)}</span>
        <span>{tr(`المتوسط ${formatPrice(g.median, locale)}`, `Typical ${formatPrice(g.median, locale)}`)}</span>
        <span>{formatPrice(g.high, locale)}</span>
      </div>
      {g.types?.length > 0 && (
        <ul className="mt-5 grid gap-2 sm:grid-cols-2">
          {g.types.map((t) => (
            <li key={t.id} className="flex items-center justify-between gap-3 rounded-2xl bg-[var(--mist)] px-4 py-3 ring-1 ring-[var(--line)]">
              <span className="font-semibold">{L(t)}</span>
              <span className="tabular-nums text-slate-700">{formatNumber(t.low, locale)} – {formatPrice(t.high, locale)}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-4 flex items-start gap-2 text-sm text-slate-500">
        <Info className="mt-0.5 size-4 shrink-0" />
        {g.source === 'quotes'
          ? tr(`محسوب من ${formatNumber(g.count, locale)} عرض سعر حقيقي على فزعة آخر 12 شهر${wider ? ` (ما فيه بيانات كفاية في ${wider}، فهذا متوسط ${g.scope === 'city' ? L(city) : 'السعودية'})` : ''}. السعر النهائي يختلف حسب الشغل.`, `Based on ${g.count} real quotes on Fazaa in the last 12 months. Final prices vary by job.`)
          : tr(`من الأسعار اللي معلنتها ${formatNumber(g.count, locale)} شركة على فزعة. السعر النهائي يختلف حسب الشغل.`, `From prices listed by companies on Fazaa. Final prices vary by job.`)}
      </p>
    </section>
  );
}

/** روابط "الأسعار حسب الحي" — الأحياء اللي لها عروض أسعار حقيقية كفاية بس */
export function AreaPriceLinks({ service, city, current, className }) {
  const { tr, L } = useI18n();
  const { data } = useQuery({
    queryKey: ['price-areas', service?.slug, city?.slug],
    queryFn: () => get(`/price-guide/areas${toQuery({ service: service.slug, city: city.slug })}`),
    enabled: !!service && !!city,
    staleTime: 10 * 60_000,
  });
  const areas = (data?.areas || []).filter((a) => a.slug !== current);
  if (!areas.length) return null;
  return (
    <section className={cx('panel p-5 sm:p-6', className)}>
      <h2 className="font-bold">{tr(`أسعار ${L(service)} حسب الحي في ${L(city)}`, `${L(service)} prices by district in ${L(city)}`)}</h2>
      <ul className="mt-3 flex flex-wrap gap-2">
        {areas.map((a) => (
          <li key={a.slug}>
            <Link to={`/prices/${service.slug}/${city.slug}/${a.slug}`} className="inline-flex rounded-full bg-[var(--mist)] px-3 py-1.5 text-sm font-semibold ring-1 ring-[var(--line)] transition hover:text-brand-700 hover:ring-brand-300">
              {tr(`حي ${L(a)}`, L(a))}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** للشركة وهي تكتب عرض السعر: "أغلب الشركات في مدينتك تاخد من X لـ Y" (من عروض حقيقية) */
export function QuotePriceHint({ r }) {
  const { tr, L, locale } = useI18n();
  const { cityById } = useCatalog();
  const city = cityById(r.cityId);
  const area = city?.areas?.find((a) => a.id === r.areaId);
  const { data } = usePriceGuide(r.service?.slug, city?.slug, area?.slug);
  const g = data?.guide;
  if (!g) return null;
  const where = g.scope === 'area' && area ? tr(`حي ${L(area)}`, L(area)) : g.scope === 'city' && city ? L(city) : tr('السعودية', 'Saudi Arabia');
  return (
    <p className="flex items-start gap-2 rounded-2xl bg-[var(--mist)] px-3 py-2.5 text-sm text-slate-700 ring-1 ring-[var(--line)]">
      <Wallet className="mt-0.5 size-4 shrink-0 text-brand-600" />
      <span>
        {tr(`أغلب الأسعار في ${where} بين ${formatNumber(g.low, locale)} و ${formatPrice(g.high, locale)} (المتوسط ${formatPrice(g.median, locale)}).`, `Most prices in ${where} are ${formatNumber(g.low, locale)}–${formatPrice(g.high, locale)} (typical ${formatPrice(g.median, locale)}).`)}{' '}
        <span className="text-slate-500">{tr('العرض الواضح والقريب من السوق ينقبل أسرع.', 'Clear prices close to the market get accepted faster.')}</span>
      </span>
    </p>
  );
}

/** للعميل: عرض السعر مقارنة بأسعار السوق الحقيقية — "ضمن السوق" / "أعلى من السوق" / "أقل من السوق" */
export function FairPrice({ amount, serviceSlug, cityId, areaId, className }) {
  const { tr, locale } = useI18n();
  const { cityById } = useCatalog();
  const city = cityById(cityId);
  const area = city?.areas?.find((a) => a.id === areaId);
  const { data } = usePriceGuide(serviceSlug, city?.slug, area?.slug);
  const g = data?.guide;
  const n = Number(amount);
  if (!g || !(n > 0)) return null;
  const level = n < g.low * 0.85 ? 'low' : n > g.high * 1.15 ? 'high' : 'fair';
  const look = {
    fair: ['bg-emerald-50 text-emerald-800 ring-emerald-100', tr('✓ ضمن سعر السوق', '✓ Within the market price')],
    high: ['bg-amber-50 text-amber-900 ring-amber-100', tr('أعلى من السوق — تقدر تقترح سعر', 'Above the market — you can suggest a price')],
    low: ['bg-sky-50 text-sky-900 ring-sky-100', tr('أقل من السوق — تأكد وش يشمل', 'Below the market — check what’s included')],
  }[level];
  return (
    <p className={cx('inline-flex flex-wrap items-center gap-x-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ring-1', look[0], className)} title={tr('من عروض أسعار حقيقية في فزعة', 'From real quotes on Fazaa')}>
      {look[1]}
      <span className="font-normal opacity-80">· {tr(`السوق ${formatNumber(g.low, locale)}–${formatPrice(g.high, locale)}`, `market ${formatNumber(g.low, locale)}–${formatPrice(g.high, locale)}`)}</span>
    </p>
  );
}
