import { useQuery } from '@tanstack/react-query';
import { Info, Wallet } from 'lucide-react';
import { cx } from './ui.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { get, toQuery } from '../lib/api.js';
import { formatNumber, formatPrice } from '../lib/format.js';

export function usePriceGuide(serviceSlug, citySlug) {
  return useQuery({
    queryKey: ['price-guide', serviceSlug, citySlug || ''],
    queryFn: () => get(`/price-guide${toQuery({ service: serviceSlug, city: citySlug })}`),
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
export default function PriceGuide({ service, city, className }) {
  const { tr, L, locale } = useI18n();
  const { data } = usePriceGuide(service?.slug, city?.slug);
  const g = data?.guide;
  if (!g) return null;
  const where = g.scope === 'city' && city ? L(city) : tr('السعودية', 'Saudi Arabia');
  return (
    <section className={cx('panel p-6 sm:p-7', className)} aria-labelledby="price-guide-title">
      <div className="flex items-start gap-3">
        <span className="service-icon tone-1 size-11!"><Wallet className="size-5.5" /></span>
        <div className="min-w-0 flex-1">
          <h2 id="price-guide-title" className="text-xl font-bold">{tr(`كم سعر ${L(service)} في ${where}؟`, `How much is ${L(service)} in ${where}?`)}</h2>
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
          ? tr(`محسوب من ${formatNumber(g.count, locale)} عرض سعر حقيقي على فزعة آخر 12 شهر${g.scope === 'national' && city ? ` (ما فيه بيانات كفاية في ${L(city)}، فهذا متوسط السعودية)` : ''}. السعر النهائي يختلف حسب الشغل.`, `Based on ${g.count} real quotes on Fazaa in the last 12 months. Final prices vary by job.`)
          : tr(`من الأسعار اللي معلنتها ${formatNumber(g.count, locale)} شركة على فزعة. السعر النهائي يختلف حسب الشغل.`, `From prices listed by companies on Fazaa. Final prices vary by job.`)}
      </p>
    </section>
  );
}
