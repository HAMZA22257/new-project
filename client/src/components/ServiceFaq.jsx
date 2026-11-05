import { useQuery } from '@tanstack/react-query';
import { ChevronDown, HelpCircle } from 'lucide-react';
import { useI18n } from '../lib/i18n.jsx';
import { get, toQuery } from '../lib/api.js';

/**
 * أسئلة وأجوبة صفحة الخدمة: تتكتب تلقائيًا من الأسعار وعدد الشركات الحقيقي،
 * ونفس النص يروح لجوجل (يطلع تحت نتيجة البحث كأسئلة قابلة للفتح).
 */
export default function ServiceFaq({ service, city, className }) {
  const { tr, L, isAr } = useI18n();
  const { data } = useQuery({
    queryKey: ['service-faq', service.slug, city?.slug || ''],
    queryFn: () => get(`/service-faq${toQuery({ service: service.slug, city: city?.slug })}`),
    staleTime: 10 * 60_000,
  });
  const items = data?.items || [];
  if (!items.length) return null;
  const where = city ? L(city) : tr('السعودية', 'Saudi Arabia');
  return (
    <section className={className} data-reveal>
      <h2 className="flex items-center gap-2 text-xl font-bold">
        <HelpCircle className="size-5 text-brand-600" /> {tr(`أسئلة عن ${L(service)} في ${where}`, `Questions about ${L(service)} in ${where}`)}
      </h2>
      <div className="mt-4 divide-y divide-[var(--line)] overflow-hidden rounded-[24px] bg-[var(--surface)] ring-1 ring-[var(--line)]">
        {items.map((x, i) => (
          <details key={x.qAr} className="faq-item group" open={i === 0}>
            <summary className="flex cursor-pointer list-none items-center gap-3 px-5 py-4 font-bold marker:hidden hover:bg-[var(--mist)]">
              <span className="flex-1">{isAr ? x.qAr : x.qEn}</span>
              <ChevronDown className="size-5 shrink-0 text-slate-500 transition group-open:rotate-180" aria-hidden="true" />
            </summary>
            <p className="px-5 pb-4 leading-relaxed text-slate-700">{isAr ? x.aAr : x.aEn}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
