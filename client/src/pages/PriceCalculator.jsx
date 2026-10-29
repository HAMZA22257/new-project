import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Calculator, Megaphone, Minus, Plus, Search } from 'lucide-react';
import PageHero from '../components/PageHero.jsx';
import { Button, PageLoader } from '../components/ui.jsx';
import { Picker } from '../components/Picker.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useCatalog } from '../lib/catalog.js';
import { get, toQuery } from '../lib/api.js';
import { formatNumber, formatPrice } from '../lib/format.js';
import { usePageTitle } from '../lib/usePageTitle.js';

/** حاسبة السعر: تقدير من أسعار حقيقية (عروض الشركات في آخر سنة، أو الأسعار المعلنة) × العدد */
export default function PriceCalculator() {
  const { tr, L, locale } = useI18n();
  usePageTitle(tr('حاسبة السعر', 'Price calculator'));
  const { services, cities, serviceById, cityById, isLoading } = useCatalog();
  const [serviceId, setServiceId] = useState('');
  const [typeId, setTypeId] = useState('');
  const [cityId, setCityId] = useState('');
  const [qty, setQty] = useState(1);
  const service = serviceById(serviceId);
  const city = cityById(cityId);
  const { data, isFetching } = useQuery({
    queryKey: ['price-guide', service?.slug, city?.slug],
    queryFn: () => get(`/price-guide${toQuery({ service: service.slug, city: city?.slug })}`),
    enabled: !!service,
  });
  if (isLoading) return <PageLoader />;
  const g = data?.guide;
  const t = g?.types?.find((x) => x.id === Number(typeId));
  const base = t || g;
  const scope = { city: tr(`في ${L(city || {})}`, `in ${L(city || {})}`), national: tr('في السعودية', 'in Saudi Arabia'), area: tr('في الحي', 'in the district') }[g?.scope];
  return (
    <>
      <PageHero title={tr('حاسبة السعر', 'Price calculator')} subtitle={tr('كم تكلّف الخدمة تقريبًا؟ تقدير من أسعار حقيقية قدّمتها الشركات في فزعة.', 'Roughly how much will it cost? An estimate from real prices companies quoted on Fazaa.')} />
      <div className="container-page grid gap-6 py-8 lg:grid-cols-[1fr_1fr]">
        <section className="panel space-y-4 p-5 sm:p-6">
          <Picker label={tr('الخدمة', 'Service')} value={serviceId} onChange={(v) => { setServiceId(v); setTypeId(''); }} placeholder={tr('اختر الخدمة', 'Choose a service')} options={services.map((s) => ({ value: String(s.id), label: L(s) }))} searchable />
          {service?.types?.length > 0 && <Picker label={tr('النوع', 'Type')} value={typeId} onChange={setTypeId} allLabel={tr('أي نوع', 'Any type')} options={service.types.map((x) => ({ value: String(x.id), label: L(x) }))} />}
          <Picker label={tr('المدينة', 'City')} value={cityId} onChange={setCityId} allLabel={tr('كل السعودية', 'All of Saudi Arabia')} options={cities.map((c) => ({ value: String(c.id), label: L(c) }))} searchable />
          <div>
            <p className="mb-1.5 text-sm font-semibold text-slate-700">{tr('العدد (أجهزة، غرف، زيارات...)', 'Quantity (units, rooms, visits...)')}</p>
            <div className="inline-flex items-center gap-3 rounded-full border border-[var(--line)] p-1">
              <button type="button" onClick={() => setQty((q) => Math.max(1, q - 1))} className="flex size-9 items-center justify-center rounded-full hover:bg-[var(--mist)]" aria-label={tr('أقل', 'Less')}><Minus className="size-4" /></button>
              <span className="w-8 text-center text-lg font-bold tabular-nums">{formatNumber(qty, locale)}</span>
              <button type="button" onClick={() => setQty((q) => Math.min(50, q + 1))} className="flex size-9 items-center justify-center rounded-full hover:bg-[var(--mist)]" aria-label={tr('أكثر', 'More')}><Plus className="size-4" /></button>
            </div>
          </div>
        </section>
        <section className="deep relative overflow-hidden rounded-[28px] p-6 sm:p-8">
          <div className="deep-lines" aria-hidden="true" />
          <div className="relative">
            <p className="flex items-center gap-2 font-bold text-white/85"><Calculator className="size-5" /> {tr('التقدير', 'Estimate')}</p>
            {!service ? (
              <p className="mt-4 text-white/75">{tr('اختر الخدمة عشان نحسب لك.', 'Choose a service to get an estimate.')}</p>
            ) : isFetching && !data ? (
              <p className="mt-4 text-white/75">{tr('نحسب...', 'Calculating...')}</p>
            ) : base ? (
              <>
                <p className="mt-3 text-4xl font-extrabold tabular-nums">{formatPrice(base.low * qty, locale)} – {formatPrice(base.high * qty, locale)}</p>
                <p className="mt-2 text-white/80">{tr(`الأغلب يدفعون حوالي ${formatPrice(base.median * qty, locale)} ${scope}`, `Most pay about ${formatPrice(base.median * qty, locale)} ${scope}`)}</p>
                <p className="mt-1 text-xs text-white/60">{g.source === 'quotes' ? tr(`من ${formatNumber(base.count || g.count, locale)} عرض سعر حقيقي في آخر سنة`, `From ${base.count || g.count} real quotes in the last year`) : tr('من الأسعار اللي تعلنها الشركات', 'From prices companies list')}</p>
                {typeId && !t && <p className="mt-2 text-xs text-white/60">{tr('ما عندنا أسعار كفاية لهالنوع بالذات — هذا سعر الخدمة بشكل عام.', 'Not enough data for this type — showing the general service price.')}</p>}
              </>
            ) : (
              <p className="mt-4 text-white/75">{tr('ما عندنا أسعار كفاية لهالخدمة للحين — انشر شغلك وتوصلك أسعار حقيقية.', 'Not enough price data yet — post your job to get real prices.')}</p>
            )}
            <p className="mt-4 text-xs text-white/60">{tr('السعر النهائي يعتمد على الحالة والمواد — هذا تقدير بس.', 'The final price depends on the job and materials — this is only an estimate.')}</p>
            {service && (
              <div className="mt-5 flex flex-wrap gap-2">
                <Button variant="white" to="/account/jobs?new=1"><Megaphone className="size-4.5" /> {tr('خذ أسعار حقيقية', 'Get real prices')}</Button>
                <Button variant="outline-light" to={`/services/${service.slug}${city ? `/${city.slug}` : ''}`}><Search className="size-4.5" /> {tr('شوف الشركات', 'See companies')}</Button>
              </div>
            )}
          </div>
        </section>
      </div>
    </>
  );
}
