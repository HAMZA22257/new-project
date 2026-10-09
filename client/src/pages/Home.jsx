import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { BadgeCheck, Star, Scale, Search, SlidersHorizontal, MessageCircle, ThumbsUp, Building2, ArrowLeft, ArrowRight } from 'lucide-react';
import SearchBox from '../components/SearchBox.jsx';
import CompanyCard from '../components/CompanyCard.jsx';
import Icon from '../components/Icon.jsx';
import { Button, cx } from '../components/ui.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useCatalog } from '../lib/catalog.js';
import { useSite, useContent } from '../lib/site.jsx';
import { get } from '../lib/api.js';
import { tone } from '../lib/palette.js';
import { usePageTitle } from '../lib/usePageTitle.js';

const DEFAULT_SECTIONS = ['trust', 'categories', 'featured', 'how', 'companiesCta'];

function Hero() {
  const { L } = useI18n();
  const t = useContent();
  const { home } = useSite();
  const { serviceBySlug } = useCatalog();
  const quick = (home?.quickServices?.length ? home.quickServices : ['ac', 'plumbing', 'electricity', 'cleaning', 'towing', 'car-maintenance'])
    .map((slug) => serviceBySlug(slug))
    .filter(Boolean);
  const badge = t('heroBadge', 'شركات موثّقة بسجل تجاري', 'Companies verified by commercial registration');

  return (
    <section className="hero-bg relative">
      <div className="container-page py-12 sm:py-16 lg:py-20">
        <div className="max-w-3xl">
          {badge && (
            <p className="inline-flex items-center gap-2 rounded-full bg-white px-3.5 py-1.5 text-sm font-semibold text-brand-800 ring-1 ring-brand-100">
              <BadgeCheck className="size-4 text-brand-600" aria-hidden="true" /> {badge}
            </p>
          )}
          <h1 className="mt-5 text-4xl sm:text-5xl lg:text-6xl">
            {t('heroTitle', 'محتاج خدمة؟', 'Need a service?')}
            <span className="mt-1 block">{t('heroHighlight', 'خلّ البحث على صلّح.', 'Let Sallah handle the search.')}</span>
          </h1>
          <p className="mt-5 max-w-2xl text-lg text-slate-600 sm:text-xl">
            {t('heroSubtitle', 'ابحث عن الشركات ومقدمي الخدمات في مدينتك وحيّك، قارن الأسعار والتقييمات وشارات التحقق، واختر الأنسب لك.', 'Find companies in your city and district, compare prices, reviews and verification badges, and choose what suits you.')}
          </p>
        </div>
        <div className="animate-rise mt-8">
          <SearchBox />
        </div>
        {quick.length > 0 && (
          <ul className="mt-5 flex flex-wrap items-center gap-2" aria-label={L({ nameAr: 'الأكثر طلبًا', nameEn: 'Popular' })}>
            {quick.map((s, i) => {
              const tn = tone(i);
              return (
                <li key={s.slug}>
                  <Link to={`/search?service=${s.slug}`} className={cx('inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-sm font-medium text-slate-700 ring-1 ring-slate-200 transition hover:ring-brand-300', tn.border)}>
                    <Icon name={s.icon} className={cx('size-4', tn.icon)} /> {L(s)}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}

function Trust() {
  const { tr } = useI18n();
  const items = [
    [BadgeCheck, tr('سجل تجاري متحقق منه', 'Verified commercial registration'), tr('لا تظهر شركة للعامة قبل أن يراجع فريقنا سجلها التجاري. ونوضح بالضبط ما تم التحقق منه.', 'No company goes live before we review its commercial registration — and we show exactly what was verified.'), 'text-brand-700 bg-brand-50'],
    [Star, tr('تقييمات من طلبات حقيقية', 'Reviews from real requests'), tr('لا يقيّم إلا عميل أنجز طلبًا عبر المنصة، ومرة واحدة لكل طلب.', 'Only customers with a completed request can review — once per request.'), 'text-accent-600 bg-accent-50'],
    [Scale, tr('ترتيب عادل', 'Fair ranking'), tr('الترتيب لا يُشترى. الشركات المميزة تظهر في قسم منفصل وعليها علامة واضحة.', "Ranking can't be bought. Featured companies appear in a separate, clearly labeled section."), 'text-ink-700 bg-ink-50'],
  ];
  return (
    <section className="border-y border-ink-100 bg-white">
      <div className="container-page grid gap-6 py-8 sm:grid-cols-3">
        {items.map(([IconC, title, text, cls]) => (
          <div key={title} className="flex items-start gap-3.5">
            <span className={`flex size-11 shrink-0 items-center justify-center rounded-xl ${cls}`}>
              <IconC className="size-5.5" aria-hidden="true" />
            </span>
            <div>
              <h3 className="font-bold">{title}</h3>
              <p className="text-[15px] text-slate-600">{text}</p>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function Categories() {
  const { tr, L, isAr } = useI18n();
  const { categories } = useCatalog();
  const Arrow = isAr ? ArrowLeft : ArrowRight;
  return (
    <section className="container-page py-14">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl sm:text-3xl">{tr('ماذا تحتاج اليوم؟', 'What do you need today?')}</h2>
          <p className="mt-1 text-slate-600">{tr('اختر الخدمة وسنعرض لك الشركات المناسبة في مدينتك.', "Pick a service and we'll show matching companies in your city.")}</p>
        </div>
        <Button variant="secondary" to="/services">
          {tr('كل الخدمات', 'All services')} <Arrow className="size-4" />
        </Button>
      </div>
      <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
        {categories.map((cat, ci) => {
          const tn = tone(ci);
          return (
            <div key={cat.id} className="card relative overflow-hidden p-5">
              <span className={cx('absolute inset-y-0 start-0 w-1', tn.solid)} aria-hidden="true" />
              <div className="mb-4 flex items-center gap-3">
                <span className={cx('flex size-11 items-center justify-center rounded-xl text-white', tn.solid)}>
                  <Icon name={cat.icon} className="size-5.5" />
                </span>
                <h3 className="text-lg font-bold">{L(cat)}</h3>
              </div>
              <div className="flex flex-wrap gap-2">
                {cat.services.map((s) => (
                  <Link key={s.id} to={`/search?service=${s.slug}`} className={cx('inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium transition hover:brightness-95', tn.soft, tn.text)}>
                    <Icon name={s.icon} className="size-4" /> {L(s)}
                  </Link>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function Featured() {
  const { tr } = useI18n();
  const { features } = useSite();
  const { data } = useQuery({ queryKey: ['home-featured'], queryFn: () => get('/search'), enabled: features?.featuredListings !== false, staleTime: 5 * 60_000 });
  const list = data?.featured || [];
  if (!list.length) return null;
  return (
    <section className="container-page pb-14">
      <div className="mb-6">
        <h2 className="text-2xl sm:text-3xl">{tr('شركات مميزة', 'Featured companies')}</h2>
        <p className="mt-1 text-sm text-slate-500">{tr('تظهر هنا شركات مشتركة في باقة Pro بالتناوب. هذا القسم منفصل عن نتائج البحث ولا يؤثر على ترتيبها.', 'Pro subscribers rotate here. This section is separate from search results and does not affect ranking.')}</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {list.map((c) => <CompanyCard key={c.id} company={c} />)}
      </div>
    </section>
  );
}

function How() {
  const { tr, isAr } = useI18n();
  const { brandName } = useSite();
  const steps = [
    { icon: Search, title: tr('ابحث', 'Search'), text: tr('اكتب الخدمة واختر مدينتك وحيّك.', 'Type the service and pick your city and district.'), t: tone(0) },
    { icon: SlidersHorizontal, title: tr('قارن', 'Compare'), text: tr('قارن الأسعار والتقييمات وشارات التحقق.', 'Compare prices, ratings and verification badges.'), t: tone(3) },
    { icon: MessageCircle, title: tr('تواصل أو اطلب', 'Contact or request'), text: tr('اتصل مباشرة، راسل عبر واتساب، أو أرسل طلبًا.', 'Call, message on WhatsApp, or send a request.'), t: tone(1) },
    { icon: ThumbsUp, title: tr('قيّم تجربتك', 'Rate it'), text: tr('تقييمك يساعد غيرك على الاختيار الصحيح.', 'Your review helps others choose well.'), t: tone(2) },
  ];
  return (
    <section className="bg-white py-14">
      <div className="container-page">
        <h2 className="text-center text-2xl sm:text-3xl">{isAr ? `كيف يعمل ${brandName}؟` : `How ${brandName} works`}</h2>
        <p className="mx-auto mt-2 max-w-xl text-center text-slate-600">{tr('البحث والمقارنة بدون تسجيل. التسجيل فقط عند الطلب أو الحفظ أو التقييم.', 'Search and compare without an account. Sign up only to request, save or review.')}</p>
        <ol className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map((s, i) => (
            <li key={s.title} className={cx('relative rounded-2xl p-5 ring-1', s.t.soft, s.t.ring)}>
              <span className={cx('absolute -top-3 start-5 rounded-full px-2.5 text-sm font-bold text-white', s.t.solid)}>{i + 1}</span>
              <s.icon className={cx('size-7', s.t.icon)} aria-hidden="true" />
              <h3 className="mt-3 text-lg font-bold">{s.title}</h3>
              <p className="mt-1 text-slate-600">{s.text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function CompaniesCta() {
  const { tr } = useI18n();
  const t = useContent();
  const { registration } = useSite();
  if (registration && !registration.companies) return null;
  return (
    <section className="container-page py-14">
      <div className="soft-bg overflow-hidden rounded-3xl p-8 ring-1 ring-ink-100 sm:p-12">
        <div className="grid items-center gap-8 md:grid-cols-[1.5fr_1fr]">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full bg-coral-50 px-3 py-1 text-sm font-semibold text-coral-700">
              <Building2 className="size-4" aria-hidden="true" /> {tr('لأصحاب الشركات ومقدمي الخدمات', 'For businesses')}
            </p>
            <h2 className="mt-4 text-2xl sm:text-3xl">{t('ctaTitle', 'عملاؤك يبحثون عنك الآن. خلّهم يلقونك.', 'Customers are searching right now. Let them find you.')}</h2>
            <p className="mt-3 text-slate-600">
              {t('ctaText', 'سجّل شركتك برقم السجل التجاري، أضف خدماتك وأسعارك، واستقبل الطلبات والاتصالات مباشرة. التسجيل مجاني.', 'Register with your CR number, add your services and prices, and receive requests and calls directly. Free to join.')}
            </p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row md:flex-col">
            <Button size="lg" to="/register?type=company">{tr('سجّل شركتك مجانًا', 'List your company free')}</Button>
            <Button size="lg" variant="secondary" to="/how-it-works#companies">{tr('كيف يعمل للشركات؟', 'How it works for businesses')}</Button>
          </div>
        </div>
      </div>
    </section>
  );
}

const SECTIONS = { trust: Trust, categories: Categories, featured: Featured, how: How, companiesCta: CompaniesCta };

export default function Home() {
  const { home } = useSite();
  usePageTitle(null);
  const order = home?.sections?.length ? home.sections.filter((s) => s.enabled).map((s) => s.key) : DEFAULT_SECTIONS;
  return (
    <>
      <Hero />
      {order.map((key) => {
        const Section = SECTIONS[key];
        return Section ? <Section key={key} /> : null;
      })}
    </>
  );
}
