import { useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  LayoutTemplate, MapPin, BadgeCheck, MessageCircle, BarChart3, Store, FileCheck2, ListChecks, ShieldCheck, Inbox, Check, Minus, Eye, Bell, Wrench,
} from 'lucide-react';
import { Badge, Button } from '../components/ui.jsx';
import FaqItem from '../components/FaqItem.jsx';
import PaymentMethods from '../components/PaymentMethods.jsx';
import { CountUp } from '../components/Motion.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useAuth } from '../lib/auth.jsx';
import { useSite } from '../lib/site.jsx';
import { useCatalog } from '../lib/catalog.js';
import { get } from '../lib/api.js';
import { arCount, formatPrice } from '../lib/format.js';
import { usePageTitle } from '../lib/usePageTitle.js';

/** زر البداية: تسجيل شركة جديدة، أو لوحة الشركة لمن عنده حساب شركة */
function StartButton({ size = 'lg', variant = 'primary', className, label }) {
  const { tr } = useI18n();
  const { user } = useAuth();
  if (user?.role === 'company') return <Button size={size} variant={variant} className={className} to="/company/billing">{tr('افتح اشتراك شركتك', 'Open your subscription')}</Button>;
  return <Button size={size} variant={variant} className={className} to="/register?type=company">{label || tr('سجّل شركتك مجانًا', 'List your business for free')}</Button>;
}

/* معاينة توضيحية للوحة الشركة (ليست أرقامًا حقيقية) */
function DashboardPreview() {
  const { tr } = useI18n();
  const bars = [38, 52, 44, 70, 58, 86, 74];
  return (
    <div className="relative" aria-hidden="true">
      <div className="panel p-5 shadow-[var(--shadow-float)]">
        <div className="flex items-center gap-3">
          <span className="flex size-11 items-center justify-center rounded-full bg-brand-600 font-bold text-white">ش</span>
          <div className="flex-1">
            <p className="font-bold text-slate-900">{tr('شركتك', 'Your company')}</p>
            <p className="flex items-center gap-1 text-xs font-semibold text-emerald-700"><BadgeCheck className="size-3.5" /> {tr('سجل تجاري موثّق', 'CR verified')}</p>
          </div>
          <Badge tone="brand">Pro</Badge>
        </div>
        <div className="mt-5 grid grid-cols-3 gap-2">
          {[[Eye, tr('مشاهدات', 'Views')], [Inbox, tr('طلبات', 'Requests')], [MessageCircle, tr('رسائل', 'Messages')]].map(([IconC, label]) => (
            <div key={label} className="rounded-xl bg-slate-50 p-3">
              <IconC className="size-4 text-brand-600" />
              <p className="mt-2 text-xs font-semibold text-slate-600">{label}</p>
              <span className="mt-1.5 block h-1.5 w-3/4 rounded-full bg-brand-100" />
            </div>
          ))}
        </div>
        <div className="mt-4 rounded-xl border border-[var(--line)] p-3">
          <p className="text-xs font-semibold text-slate-500">{tr('زيارات صفحتك هذا الأسبوع', 'Page visits this week')}</p>
          <div className="mt-3 flex h-24 items-end gap-2">
            {bars.map((h, i) => (
              <span key={i} className="bar-grow flex-1 rounded-t-md bg-linear-to-t from-brand-600 to-brand-300" style={{ height: `${h}%`, '--i': i }} />
            ))}
          </div>
        </div>
      </div>
      <div className="animate-rise absolute -bottom-6 start-6 flex items-center gap-3 rounded-2xl bg-[var(--surface)] px-4 py-3 shadow-[var(--shadow-float)] ring-1 ring-[var(--line)]" style={{ '--delay': '900ms' }}>
        <span className="flex size-9 items-center justify-center rounded-full bg-accent-100 text-accent-800"><Bell className="size-4.5" /></span>
        <span>
          <span className="block text-sm font-bold text-slate-900">{tr('طلب خدمة جديد', 'New service request')}</span>
          <span className="block text-xs text-slate-500">{tr('عميل في حيّك يبي عرض سعر', 'A customer nearby wants a quote')}</span>
        </span>
      </div>
    </div>
  );
}

/** مفتاح شهري/سنوي بمؤشر منزلق */
function PeriodToggle({ value, onChange, savePct }) {
  const { tr } = useI18n();
  const refs = useRef({});
  const [thumb, setThumb] = useState(null);
  useLayoutEffect(() => {
    const el = refs.current[value];
    if (el) setThumb({ left: el.offsetLeft, width: el.offsetWidth });
  }, [value, savePct]);
  const opts = [
    ['monthly', tr('شهري', 'Monthly')],
    ['yearly', savePct > 0 ? tr(`سنوي — وفّر ${savePct}%`, `Yearly — save ${savePct}%`) : tr('سنوي', 'Yearly')],
  ];
  return (
    <div className="seg" role="group" aria-label={tr('مدة الاشتراك', 'Billing period')}>
      {thumb && <span className="seg-thumb" style={{ insetInlineStart: 'auto', left: thumb.left, width: thumb.width }} aria-hidden="true" />}
      {opts.map(([key, label]) => (
        <button key={key} ref={(el) => (refs.current[key] = el)} type="button" aria-pressed={value === key} onClick={() => onChange(key)}>
          {label}
        </button>
      ))}
    </div>
  );
}

function Plans() {
  const { tr, L, locale } = useI18n();
  const { payments } = useSite();
  const { data } = useQuery({ queryKey: ['plans'], queryFn: () => get('/plans'), staleTime: 5 * 60_000 });
  const plans = (data?.plans || []).filter((p) => p.isActive !== false);
  const [period, setPeriod] = useState('yearly');
  if (!plans.length) return null;
  const free = plans.find((p) => p.tier === 'free');
  const monthly = plans.find((p) => p.billingPeriod === 'monthly');
  const yearly = plans.find((p) => p.billingPeriod === 'yearly');
  const pro = (period === 'yearly' ? yearly : monthly) || monthly || yearly;
  const savings = monthly && yearly ? Math.round(monthly.price * 12 - yearly.price) : 0;
  const savePct = savings > 0 ? Math.round((savings / (monthly.price * 12)) * 100) : 0;
  const lim = (v, unit) => (v == null ? tr('بلا حدود', 'Unlimited') : `${v} ${unit}`);

  const rows = [
    [tr('صفحة شركة كاملة وظهور في البحث', 'Full company page & search listing'), true, true],
    [tr('شارات التحقق (السجل التجاري ورقم التواصل)', 'Verification badges (CR & contact)'), true, true],
    [tr('صور معرض الأعمال', 'Portfolio photos'), lim(free?.limits.photos, tr('صور', 'photos')), lim(pro?.limits.photos, '')],
    [tr('الخدمات والأسعار', 'Services & prices'), lim(free?.limits.services, tr('خدمات', 'services')), lim(pro?.limits.services, '')],
    [tr('طلبات السوق الجديدة', 'New job-board posts'), tr('بعد نص ساعة', 'After 30 minutes'), tr('أول ما تنزل', 'Right away')],
    [tr('عروض سوق الطلبات', 'Job-board offers'), tr('10 بالشهر', '10 a month'), tr('بلا حدود', 'Unlimited')],
    [tr('ترتيب أقوى في البحث وشارة Pro', 'Stronger search ranking & Pro badge'), false, true],
    [tr('الظهور في قسم "شركات مميزة"', 'A spot in Featured companies'), !!free?.features.featured, !!pro?.features.featured],
    [tr('فريق الفنيين', 'Technicians'), free?.features.teamMembers ?? 1, tr(`لين ${pro?.features.teamMembers ?? 15}`, `Up to ${pro?.features.teamMembers ?? 15}`)],
    [tr('سجل عملائك والرد التلقائي', 'Customer list & auto-reply'), !!free?.features.crm, !!pro?.features.crm],
    [tr('أكواد خصم خاصة لعملائك', 'Your own discount codes for customers'), false, true],
    [tr('Excel شهري للمحاسب', 'Monthly Excel for your accountant'), false, true],
    [tr('كتابة بالذكاء الاصطناعي', 'AI drafts'), tr('10 باليوم', '10 a day'), tr('40 باليوم', '40 a day')],
    [tr('روابط موقعك وحساباتك الاجتماعية', 'Website & social links'), !!free?.features.websiteLink, !!pro?.features.websiteLink],
    [tr('الإحصائيات', 'Analytics'), tr(`آخر ${free?.features.analyticsDays || 30} يومًا`, `${free?.features.analyticsDays || 30} days`), tr(`آخر ${pro?.features.analyticsDays || 365} يومًا`, `${pro?.features.analyticsDays || 365} days`)],
    [tr('عمولة (بس لو العميل دفع عن طريق فزعة)', 'Commission (only when the customer pays through Fazaa)'), `${data?.serviceCommission?.regularPercent ?? 7}%`, `${data?.serviceCommission?.proPercent ?? 3}%`],
  ];
  const cell = (v) =>
    v === true ? <Check className="mx-auto size-5 text-brand-600" aria-label={tr('متاح', 'Included')} /> : v === false ? <Minus className="mx-auto size-5 text-slate-300" aria-label={tr('غير متاح', 'Not included')} /> : <span className="font-semibold text-slate-800">{v}</span>;

  return (
    <section id="plans" className="container-page scroll-mt-28 py-20" data-reveal>
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <h2 className="h-section">{tr('الباقات والأسعار', 'Plans & pricing')}</h2>
          <p className="lede mt-2">{tr('ابدأ مجانًا، وانتقل لـ Pro لما تبي ظهور أكبر. الطلبات اللي يدفعها العميل لك مباشرة بدون أي عمولة — العمولة بس على اللي يندفع عن طريق فزعة.', 'Start free, move to Pro when you want more visibility. No commission on jobs paid to you directly — only on payments made through Fazaa.')}</p>
        </div>
        {monthly && yearly && <PeriodToggle value={period} onChange={setPeriod} savePct={savePct} />}
      </div>

      <div className="mt-10 grid gap-5 lg:grid-cols-2">
        {free && (
          <article className="panel flex flex-col p-7">
            <h3 className="text-xl font-bold">{L(free)}</h3>
            <p className="mt-1 text-[0.9375rem] text-slate-600">{L(free, 'description')}</p>
            <p className="mt-6 text-5xl font-extrabold text-ink-700">{tr('مجانًا', 'Free')}</p>
            <p className="mt-1 text-sm text-slate-500">{tr('بدون مدة ولا التزام', 'No term, no commitment')}</p>
            <div className="mt-auto pt-8"><StartButton variant="secondary" size="lg" className="w-full" label={tr('ابدأ مجانًا', 'Start free')} /></div>
          </article>
        )}
        {pro && (
          <article className="plan-pro flex flex-col rounded-[28px] p-7">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xl font-bold">{L(pro)}</h3>
              {period === 'yearly' && savings > 0 && <Badge tone="green">{tr(`وفّر ${formatPrice(savings, locale)}`, `Save ${formatPrice(savings, locale)}`)}</Badge>}
            </div>
            <p className="mt-1 text-[0.9375rem] text-slate-600">{L(pro, 'description')}</p>
            <p className="mt-6 flex items-baseline gap-2 text-5xl font-extrabold text-ink-700 tabular-nums">
              <span key={pro.code} className="price-roll">{formatPrice(pro.price, locale)}</span>
              <span className="text-base font-medium text-slate-500">{pro.billingPeriod === 'yearly' ? tr('/ سنة', '/ year') : tr('/ شهر', '/ month')}</span>
            </p>
            <p className="mt-1 text-sm text-slate-500">
              {pro.billingPeriod === 'yearly'
                ? tr(`يعادل ${formatPrice(Math.round(pro.price / 12), locale)} شهريًا — دفعة واحدة في السنة`, `About ${formatPrice(Math.round(pro.price / 12), locale)} a month — one payment a year`)
                : tr('تدفع شهر بشهر، بدون خصم تلقائي', 'Pay month by month — nothing is charged automatically')}
              {' '}{tr('· السعر نهائي شامل ضريبة القيمة المضافة', '· Final price, VAT included')}
            </p>
            <div className="mt-auto pt-8"><StartButton size="lg" className="w-full" label={tr('ابدأ بباقة Pro', 'Start with Pro')} /></div>
          </article>
        )}
      </div>

      {/* مقارنة المزايا */}
      <div className="panel mt-6 overflow-x-auto" tabIndex={0}>
        <table className="w-full min-w-[560px] text-[0.9375rem]">
          <caption className="sr-only">{tr('مقارنة الباقات', 'Plan comparison')}</caption>
          <thead>
            <tr className="border-b border-[var(--line)] text-sm text-slate-500">
              <th scope="col" className="px-6 py-4 text-start font-semibold">{tr('الميزة', 'Feature')}</th>
              <th scope="col" className="w-40 px-4 py-4 text-center font-semibold">{free ? L(free) : tr('المجانية', 'Free')}</th>
              <th scope="col" className="w-40 px-4 py-4 text-center font-bold text-brand-700">Pro</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--line)]">
            {rows.map(([label, a, b]) => (
              <tr key={label}>
                <th scope="row" className="px-6 py-3.5 text-start font-medium text-slate-700">{label}</th>
                <td className="px-4 py-3.5 text-center">{cell(a)}</td>
                <td className="bg-brand-50/40 px-4 py-3.5 text-center">{cell(b)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-6 flex flex-col gap-4 rounded-[22px] bg-[var(--mist)] p-5 sm:flex-row sm:items-center sm:justify-between">
        <p className="flex items-center gap-2 font-semibold text-slate-800">
          <ShieldCheck className="size-5 text-brand-600" aria-hidden="true" />
          {tr('ادفع بالطريقة اللي تناسبك — وما نحفظ أي بيانات بطاقات.', 'Pay the way that suits you — we never store card details.')}
        </p>
        {payments?.enabled || payments?.bank ? (
          <PaymentMethods card={!!payments.enabled} bank={!!payments.bank} />
        ) : (
          <Link to="/contact" className="link text-[0.9375rem]">{tr('الدفع الإلكتروني قيد التفعيل — كلّمنا عشان تشترك', 'Online payment is being set up — contact us to subscribe')}</Link>
        )}
      </div>
    </section>
  );
}

export default function Business() {
  const { tr, isAr, locale } = useI18n();
  const { faq, registration } = useSite();
  const { services, cities } = useCatalog();
  usePageTitle(tr('للشركات ومقدمي الخدمات', 'For businesses'));
  const { data: plansData } = useQuery({ queryKey: ['plans'], queryFn: () => get('/plans'), staleTime: 5 * 60_000 });
  const commissionPercent = plansData?.serviceCommission?.regularPercent ?? 7;

  const benefits = [
    [LayoutTemplate, tr('صفحة احترافية لشركتك', 'A professional page'), tr('شعارك وخدماتك وأسعارك وصور شغلك وأوقات الدوام في صفحة وحدة تشاركها مع عملائك.', 'Your logo, services, prices, photos and hours on one page you can share with customers.')],
    [MapPin, tr('عملاء من مدينتك وحيّك', 'Customers near you'), tr('تطلع للي يدوّر على خدمتك في المدن والأحياء اللي تخدمها.', 'You show up for people searching for your service in the cities and districts you cover.')],
    [BadgeCheck, tr('شارات توثيق تبني الثقة', 'Trust badges'), tr('سجلك التجاري الموثّق (أو جوالك وهويتك لو فني مستقل) يطلع كشارة واضحة في صفحتك.', 'Your verified CR (or your phone and ID as an independent technician) shows as a clear badge on your page.')],
    [MessageCircle, tr('طلبات ومحادثة في مكان واحد', 'Requests and chat in one place'), tr('طلبات الخدمة وعروض الأسعار والمحادثة مع العميل كلها داخل فزعة، والمبلغ ينحفظ لين يخلص الشغل ثم يتحول لحسابك.', 'Requests, quotes and customer chat all happen inside Fazaa; the payment is held until the job is done, then sent to you.')],
    [BarChart3, tr('إحصائيات واضحة', 'Clear analytics'), tr('اعرف كم شخص شاف صفحتك وكم طلب وصلك.', 'See how many people viewed your page and how many requests you got.')],
    [Store, tr('بِع فائضك في فزعة ماركت', 'Sell surplus on Fazaa Market'), tr('للمنشآت اللي عندها سجل تجاري: اعرض الفائض عندك من مواد ومعدات لمنشآت ثانية، والدفع آمن عن طريق المنصة.', 'For businesses with a CR: list surplus materials and equipment for other businesses, with secure payment through the platform.')],
  ];
  const steps = [
    [FileCheck2, tr('سجّل حسابك', 'Sign up'), tr('منشأة: أدخل رقم السجل التجاري. فني مستقل: وثّق رقم جوالك.', 'Business: enter your CR number. Independent technician: verify your phone number.')],
    [ListChecks, tr('أكمل ملفك', 'Complete your profile'), tr('أضف الشعار والخدمات والأسعار ومناطق الخدمة والصور.', 'Add your logo, services, prices, service areas and photos.')],
    [ShieldCheck, tr('التوثيق والنشر', 'Verify & go live'), tr('أول ما يتوثّق سجلك (أو جوالك) ويكتمل ملفك، تطلع في نتائج البحث تلقائيًا.', 'Once your CR (or phone) is verified and your profile is complete, you appear in search automatically.')],
    [Inbox, tr('استقبل العملاء', 'Get customers'), tr('اتصالات وواتساب وطلبات خدمة، وتتابع كل شي من لوحة شركتك.', 'Calls, WhatsApp and requests, all tracked from your dashboard.')],
  ];
  const questions = (faq?.items || [])
    .filter((it) => it.audience === 'companies')
    .map((it) => ({ q: isAr ? it.qAr : it.qEn || it.qAr, a: isAr ? it.aAr : it.aEn || it.aAr }))
    .filter((it) => it.q && it.a)
    .slice(0, 5);
  const closed = registration?.companies === false;
  const { user } = useAuth();
  // مين يقدر يسجّل: نفس الشروط اللي يفرضها الخادم (companies.js / market.js)
  const paths = [
    {
      icon: Store,
      title: tr('منشأة بسجل تجاري', 'Business with a CR'),
      items: [
        tr('رقم السجل التجاري — نتحقق منه من وزارة التجارة، واسم المنشأة لازم يطابقه.', 'Your CR number — checked with the Ministry of Commerce; the business name must match it.'),
        tr('شارة «سجل تجاري موثّق» في صفحتك.', 'A “CR verified” badge on your page.'),
        tr('تقدر تبيع وتشتري في فزعة ماركت.', 'You can buy and sell on Fazaa Market.'),
      ],
      cta: { to: '/register?type=company', label: tr('سجّل منشأتك', 'List your business') },
    },
    {
      icon: Wrench,
      title: tr('فني مستقل بدون سجل', 'Independent technician, no CR'),
      items: [
        tr('ما تحتاج سجل تجاري — توثّق رقم جوالك برمز يوصلك.', 'No CR needed — you verify your phone with a code.'),
        tr('رقم وثيقة العمل الحر اختياري، وتوثيق هويتك يعطيك شارة إضافية.', 'A freelance document number is optional; verifying your ID adds an extra badge.'),
        tr('تستقبل الطلبات وتقدّم عروض أسعار مثل الشركات، بشارة «فني مستقل».', 'You get requests and send quotes like companies, with an “Independent technician” badge.'),
        tr('البيع في فزعة ماركت للمنشآت بس — الشراء متاح لك.', 'Selling on Fazaa Market is for businesses only — you can still buy.'),
      ],
      cta: { to: '/tech-register', label: tr('سجّل كفني مستقل', 'Join as a technician') },
    },
  ];

  return (
    <>
      <section className="hero under-header">
        <div className="street-grid absolute inset-0" aria-hidden="true" />
        <div className="container-page relative grid items-center gap-14 pb-20 pt-10 sm:pt-14 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] lg:pb-24 lg:pt-16">
          <div>
            <p className="animate-rise inline-flex items-center gap-2 text-[0.9375rem] font-bold text-brand-700">
              <Store className="size-5" aria-hidden="true" /> {tr('فزعة للشركات ومقدمي الخدمات', 'Fazaa for businesses')}
            </p>
            <h1 className="h-display mt-4">
              <span className="line-mask"><span style={{ '--l': 0 }}>{tr('عملاؤك يدوّرون عليك.', 'Customers are looking for you.')}</span></span>
              <span className="line-mask"><span style={{ '--l': 1 }}>{tr('خلّهم يلقونك على فزعة.', 'Let them find you on Fazaa.')}</span></span>
            </h1>
            <p className="animate-rise lede mt-5 sm:text-lg" style={{ '--delay': '240ms' }}>
              {tr('سجّل منشأتك أو اشتغل كفني مستقل بدون سجل — مجانًا. اعرض خدماتك وأسعارك، وتجيك الطلبات من عملاء في مدينتك.', 'List your business, or join as an independent technician with no CR — for free. Show your services and prices and get requests from customers in your city.')}
            </p>
            {!closed && (
              <div className="animate-rise mt-8 flex flex-wrap gap-3" style={{ '--delay': '320ms' }}>
                <StartButton />
                <Button size="lg" variant="secondary" href="#plans">{tr('شوف الباقات', 'See plans')}</Button>
              </div>
            )}
            {services.length > 0 && (
              <dl className="animate-rise mt-10 grid max-w-lg grid-cols-3" style={{ '--delay': '400ms' }}>
                {[
                  [services.length, tr(arCount(services.length, 'خدمة تقدر تعرضها', 'خدمات تقدر تعرضها'), 'services to list')],
                  [cities.length, tr(arCount(cities.length, 'مدينة في المملكة', 'مدن في المملكة'), 'cities')],
                  [`${commissionPercent}%`, tr('عمولة بس لو الدفع عن طريق فزعة', 'commission, only when paid through Fazaa')],
                ].map(([n, label]) => (
                  <div key={label} className="border-[var(--line)] px-4 first:ps-0 not-first:border-s">
                    <dt className="sr-only">{label}</dt>
                    <dd className="text-3xl font-extrabold text-ink-700">{typeof n === 'number' ? <CountUp value={n} locale={locale} /> : n}</dd>
                    <dd className="text-sm text-slate-500">{label}</dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
          <div className="animate-rise hidden lg:block" style={{ '--delay': '160ms' }}>
            <DashboardPreview />
          </div>
        </div>
      </section>

      <section id="who-can-join" className="container-page scroll-mt-28 pt-20" data-reveal>
        <h2 className="h-section">{tr('مين يقدر يسجّل؟', 'Who can join?')}</h2>
        <p className="lede mt-3 max-w-2xl">{tr('عندك سجل تجاري أو تشتغل لحالك — الاثنين يستقبلون طلبات على فزعة.', 'Whether you have a CR or work on your own, you can get requests on Fazaa.')}</p>
        <div className="mt-8 grid gap-4 md:grid-cols-2">
          {paths.map(({ icon: IconC, title, items, cta }) => (
            <article key={title} className="flex flex-col rounded-[22px] border border-[var(--line)] bg-[var(--surface)] p-6">
              <h3 className="flex items-center gap-3 text-lg font-bold">
                <span className="service-icon"><IconC className="size-[22px]" aria-hidden="true" /></span> {title}
              </h3>
              <ul className="mt-5 flex-1 space-y-2.5">
                {items.map((it) => (
                  <li key={it} className="flex gap-2 text-slate-600">
                    <Check className="mt-1 size-4 shrink-0 text-brand-600" aria-hidden="true" /> {it}
                  </li>
                ))}
              </ul>
              {!closed && !user && <Button className="mt-6 self-start" variant="secondary" to={cta.to}>{cta.label}</Button>}
            </article>
          ))}
        </div>
        <p className="mt-4 text-sm text-slate-500">{tr('في الحالتين: التواصل والدفع داخل فزعة، والمبلغ ينحفظ لين يخلص الشغل ثم يتحول لحسابك.', 'Either way, chat and payment stay inside Fazaa; the payment is held until the job is done, then sent to you.')}</p>
      </section>

      <section className="container-page py-20" data-reveal>
        <h2 className="h-section">{tr('ليش تسجّل في فزعة؟', 'Why list on Fazaa?')}</h2>
        <div className="reveal-items mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {benefits.map(([IconC, t, text], i) => (
            <article key={t} className="spot relative isolate rounded-[22px] border border-[var(--line)] bg-[var(--surface)] p-6 transition hover:-translate-y-1 hover:border-brand-300 hover:shadow-[var(--shadow-lift)]" style={{ '--i': i % 3 }}>
              <span className="service-icon"><IconC className="size-[22px]" aria-hidden="true" /></span>
              <h3 className="mt-5 text-lg font-bold">{t}</h3>
              <p className="mt-1.5 text-slate-600">{text}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="border-y border-[var(--line)] bg-[var(--surface)] py-20" data-reveal>
        <div className="container-page">
          <h2 className="h-section">{tr('تبدأ في 4 خطوات', 'Get started in 4 steps')}</h2>
          <div className="steps-track mt-12 hidden lg:block" aria-hidden="true"><span /></div>
          <ol className="mt-6 grid gap-10 sm:grid-cols-2 lg:grid-cols-4">
            {steps.map(([IconC, t, text], i) => (
              <li key={t}>
                <span className="flex size-10 items-center justify-center rounded-full bg-brand-600 text-base font-bold text-white tabular-nums ring-4 ring-brand-50">{i + 1}</span>
                <h3 className="mt-4 flex items-center gap-2 text-lg font-bold">
                  <IconC className="size-5 text-brand-600" aria-hidden="true" /> {t}
                </h3>
                <p className="mt-1 text-slate-600">{text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <Plans />

      {questions.length > 0 && (
        <section className="container-page max-w-3xl pb-4" data-reveal>
          <h2 className="h-section">{tr('أسئلة الشركات', 'Questions from businesses')}</h2>
          <div className="mt-6 space-y-3">
            {questions.map((it, i) => <FaqItem key={it.q} q={it.q} a={it.a} defaultOpen={i === 0} />)}
          </div>
          <Link to="/faq" className="link mt-4 inline-block">{tr('كل الأسئلة الشائعة', 'All FAQs')}</Link>
        </section>
      )}

      {!closed && (
        <section className="container-page pt-14" data-reveal>
          <div className="deep relative overflow-hidden rounded-[32px] px-6 py-14 text-center sm:px-12">
            <div className="deep-lines" aria-hidden="true" />
            <div className="relative">
              <h2 className="h-section">{tr('جاهز تستقبل عملاء جدد؟', 'Ready for new customers?')}</h2>
              <p className="mx-auto mt-3 max-w-lg text-white/75">{tr('التسجيل مجاني وما ياخذ إلا دقايق.', 'Signing up is free and takes minutes.')}</p>
              <div className="mt-7 flex justify-center">
                <StartButton variant="white" />
              </div>
            </div>
          </div>
        </section>
      )}
    </>
  );
}
