import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, XCircle } from 'lucide-react';
import PageHero from '../components/PageHero.jsx';
import { Button, PageLoader } from '../components/ui.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { get } from '../lib/api.js';
import { formatDateTime } from '../lib/format.js';
import { usePageTitle } from '../lib/usePageTitle.js';

/** سهولة الوصول: وش نسوي عشان الموقع يناسب الكل، وكيف تبلغنا */
export function Accessibility() {
  const { tr } = useI18n();
  usePageTitle(tr('سهولة الوصول', 'Accessibility'));
  const points = [
    tr('الموقع ينقرا بقارئ الشاشة (VoiceOver وTalkBack وNVDA)، وكل زر وصورة لها اسم واضح.', 'Works with screen readers (VoiceOver, TalkBack, NVDA); every button and image has a clear name.'),
    tr('تقدر تستخدمه كامل بلوحة المفاتيح، وفيه رابط «انتقل للمحتوى» أول الصفحة.', 'Fully usable by keyboard, with a “skip to content” link.'),
    tr('ألوان الكتابة واضحة على الخلفية في الوضع الفاتح والليلي، ونفحصها بأداة تلقائية.', 'Text colours meet contrast guidelines in light and dark mode, checked automatically.'),
    tr('تكبير الخط في جوالك أو متصفحك يكبّر الموقع بدون ما يخرب.', 'Enlarging text in your phone or browser scales the site without breaking it.'),
    tr('الموقع بالعربي والإنجليزي، ومساعد فزعة يفهم الكلام والصوت والصور.', 'Arabic and English, and the Fazaa assistant understands text, voice and photos.'),
  ];
  return (
    <>
      <PageHero title={tr('سهولة الوصول', 'Accessibility')} subtitle={tr('نبي فزعة تناسب الكل — وإذا شي ما ضبط معك، قول لنا.', 'Fazaa should work for everyone — tell us if something doesn’t.')} />
      <div className="container-page max-w-3xl space-y-6 py-10">
        <section className="panel p-6">
          <h2 className="text-lg font-bold">{tr('وش نسوي', 'What we do')}</h2>
          <ul className="mt-3 list-disc space-y-2 ps-5 text-[0.9375rem] text-slate-700">
            {points.map((p) => <li key={p}>{p}</li>)}
          </ul>
        </section>
        <section className="panel p-6">
          <h2 className="text-lg font-bold">{tr('لقيت مشكلة؟', 'Found a problem?')}</h2>
          <p className="mt-2 text-[0.9375rem] text-slate-700">{tr('اكتب لنا الصفحة ووش صار، ونرد عليك خلال يومي عمل ونصلحها بأسرع وقت.', 'Tell us the page and what happened — we reply within two working days.')}</p>
          <Button className="mt-4" to="/contact">{tr('تواصل معنا', 'Contact us')}</Button>
        </section>
      </div>
    </>
  );
}

/** حالة الخدمة: الموقع والدفع والإشعارات شغالة ولا لا */
export function ServiceStatus() {
  const { tr, locale } = useI18n();
  usePageTitle(tr('حالة الخدمة', 'Service status'));
  const { data, isLoading } = useQuery({ queryKey: ['status'], queryFn: () => get('/status'), refetchInterval: 60_000, retry: false });
  const names = { site: tr('الموقع', 'Website'), database: tr('البيانات والطلبات', 'Data & requests'), payments: tr('الدفع الإلكتروني', 'Online payments'), email: tr('الإيميلات', 'Emails'), assistant: tr('مساعد فزعة الذكي', 'Fazaa AI assistant') };
  const services = data?.services || {};
  const allOk = data && Object.values(services).every(Boolean);
  return (
    <>
      <PageHero title={tr('حالة الخدمة', 'Service status')} subtitle={tr('تتحدث كل دقيقة.', 'Refreshes every minute.')} />
      <div className="container-page max-w-2xl space-y-4 py-10">
        {isLoading ? (
          <PageLoader />
        ) : !data ? (
          <p className="panel p-5 font-semibold text-rose-700">{tr('ما قدرنا نوصل للخادم الحين — جرّب بعد شوي.', 'Can’t reach the server right now — try again shortly.')}</p>
        ) : (
          <>
            <p className={`panel p-5 text-lg font-bold ${allOk ? 'text-brand-800' : 'text-amber-800'}`}>{allOk ? tr('كل شي شغال ✓', 'All systems working ✓') : tr('فيه خدمة متوقفة أو ما تفعّلت للحين', 'Some services are down or not set up yet')}</p>
            <ul className="panel divide-y divide-[var(--line)]">
              {Object.entries(services).map(([k, ok]) => (
                <li key={k} className="flex items-center justify-between gap-3 px-5 py-3.5">
                  <span className="font-semibold">{names[k] || k}</span>
                  {ok ? <span className="inline-flex items-center gap-1.5 text-brand-700"><CheckCircle2 className="size-5" /> {tr('شغال', 'Working')}</span> : <span className="inline-flex items-center gap-1.5 text-amber-700"><XCircle className="size-5" /> {tr('متوقف', 'Unavailable')}</span>}
                </li>
              ))}
            </ul>
            <p className="text-sm text-slate-500">{tr(`آخر فحص: ${formatDateTime(data.checkedAt, locale)}`, `Last checked: ${formatDateTime(data.checkedAt, locale)}`)}</p>
          </>
        )}
      </div>
    </>
  );
}
