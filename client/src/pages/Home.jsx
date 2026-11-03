import { useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  BadgeCheck, Star, Scale, Search, MessageCircle, PhoneCall, Building2, LayoutGrid, Lightbulb, MapPin, Check, ChevronDown, History, Clock, Truck, Mic,
} from 'lucide-react';
import SearchBox from '../components/SearchBox.jsx';
import { CountUp } from '../components/Motion.jsx';
import CompanyCard from '../components/CompanyCard.jsx';
import Icon from '../components/Icon.jsx';
import ServiceTile, { ServiceGrid, typesHint } from '../components/ServiceTile.jsx';
import { Avatar, Button, cx } from '../components/ui.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useCatalog } from '../lib/catalog.js';
import { useSite, useContent } from '../lib/site.jsx';
import { get } from '../lib/api.js';
import { arCount, formatNumber, formatPrice, readTime } from '../lib/format.js';
import { usePageTitle } from '../lib/usePageTitle.js';
import { openAssistant } from '../lib/assistant.js';
import { useVoiceInput } from '../lib/voice.js';
import { OffersStrip } from '../components/Offers.jsx';
import { recentCompanies } from '../lib/share.js';
import { DealsStrip } from './Deals.jsx';

// نفس الترتيب الافتراضي في الخادم (HOME_SECTIONS) — الأقسام التي لم يحفظها المالك بعد تظهر في مكانها
const DEFAULT_SECTIONS = ['trust', 'categories', 'urgent', 'featured', 'how', 'cities', 'tips', 'companiesCta'];
const DEFAULT_QUICK = ['ac', 'plumbing', 'electricity', 'cleaning', 'towing', 'car-maintenance'];
// 13 = الكبيرة (2×2) + 12 صغيرة: صفوف كاملة في شبكة الأربعة أعمدة
const HOME_TILES = 13;

/*
  الواجهة (الشكل «د»): عنوان ضخم مائل زي الشعار، صندوق «اكتب مشكلتك» يفتح مساعد فزعة،
  وعلى شريحة صفراء مائلة ثلاث بطاقات تحكي رحلة الطلب: طلب ← أفضل سعر ← الفني في الطريق.
*/
function JourneyCards() {
  const { tr } = useI18n();
  return (
    <div className="journey" aria-hidden="true">
      <div className="jc jc-1" style={{ '--i': 0 }}>
        <span className="jc-tag jc-tag-mint"><Clock className="size-3.5" /> {tr('طلبك وصل لـ 3 شركات', 'Sent to 3 companies')}</span>
        <p>{tr('«المكيف السبليت ما يبرد ويطلع صوت، غرفتين»', '“The split AC isn’t cooling and it’s noisy, two rooms”')}</p>
      </div>
      <div className="jc jc-2" style={{ '--i': 1 }}>
        <span className="jc-tag jc-tag-sun"><Star className="size-3.5" /> {tr('أفضل سعر', 'Best price')}</span>
        <div className="jc-co">
          <span className="jc-av">{tr('ب', 'C')}</span>
          <div>
            <b>{tr('مؤسسة البرودة', 'Cool Air Co.')}</b>
            <span className="jc-meta">
              <span><BadgeCheck className="size-3.5" /> {tr('موثّقة', 'Verified')}</span>
              <span><Star className="size-3.5 fill-current text-accent-400" /> 4.9</span>
              <span>{tr('ترد خلال 15 دقيقة', 'Replies in 15 min')}</span>
            </span>
          </div>
        </div>
        <div className="jc-price">
          <b>{tr('250 ريال', 'SAR 250')}</b>
          <span className="jc-ok">{tr('أوافق على العرض', 'Approve quote')}</span>
        </div>
      </div>
      <div className="jc jc-3" style={{ '--i': 2 }}>
        <span className="jc-tag jc-tag-sun"><Truck className="size-3.5" /> {tr('الفني في الطريق', 'Technician on the way')}</span>
        <p>
          {tr('يوصل خلال 30 دقيقة تقريبًا — رمز الوصول:', 'Arriving in about 30 min — arrival code:')} <b className="tracking-[0.25em] tabular-nums">4821</b>
        </p>
      </div>
    </div>
  );
}

/** «اكتب مشكلتك»: يفتح مساعد فزعة بالرسالة (يفهم المشكلة ويطلّع أفضل الشركات) — والمايك يكتب كلامك */
function AskBar() {
  const { tr, locale } = useI18n();
  const [text, setText] = useState('');
  const voice = useVoiceInput({ lang: locale === 'en' ? 'en-US' : 'ar-SA', onText: setText, onEnd: (said) => said && openAssistant(said) });
  const submit = (e) => {
    e.preventDefault();
    openAssistant(text.trim());
  };
  return (
    <form onSubmit={submit} className="ask-bar animate-rise" style={{ '--delay': '320ms' }} role="search">
      <label className="min-w-0 flex-1">
        <span className="sr-only">{tr('اكتب مشكلتك', 'Describe your problem')}</span>
        <input
          value={text}
          onChange={(e) => setText(e.target.value.slice(0, 300))}
          placeholder={tr('اكتب مشكلتك… مثلًا: المكيف يقطر موية في الصالة', 'Describe it… e.g. the AC is dripping in the living room')}
          className="ask-input"
          enterKeyHint="send"
        />
      </label>
      <button
        type="button"
        onClick={() => (voice.supported ? (voice.listening ? voice.stop() : voice.start()) : openAssistant())}
        className={cx('ask-mic', voice.listening && 'is-on')}
        aria-label={voice.listening ? tr('وقّف التسجيل', 'Stop') : tr('قلها بصوتك', 'Say it')}
      >
        <Mic className="size-5" aria-hidden="true" />
      </button>
      <button type="submit" className="ask-go">
        {tr('فزّعوا لي', 'Get help')}
      </button>
    </form>
  );
}

function Hero() {
  const { L, tr } = useI18n();
  const t = useContent();
  const { home } = useSite();
  const { serviceBySlug } = useCatalog();
  const [picker, setPicker] = useState(false);
  const quick = (home?.quickServices?.length ? home.quickServices : DEFAULT_QUICK).map((slug) => serviceBySlug(slug)).filter(Boolean);
  const title = t('heroTitle', 'خرب شي؟', 'Something broke?');
  const highlight = t('heroHighlight', 'نفزع لك الحين.', 'Help is on the way.');

  return (
    <section className="hero hero-d under-header">
      <div className="hero-slab hidden lg:block" aria-hidden="true" />
      <div className="container-page relative pb-14 pt-8 sm:pb-16 sm:pt-12 lg:pb-20 lg:pt-12">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:items-center lg:gap-6">
          <div>
            <h1 className="h-slant">
              <span className="line-mask"><span style={{ '--l': 0 }}>{title}</span></span>
              <span className="line-mask"><span className="text-brand-700" style={{ '--l': 1 }}>{highlight}</span></span>
            </h1>
            <p className="animate-rise lede mt-5 max-w-xl sm:text-lg" style={{ '--delay': '240ms' }}>
              {t('heroSubtitle', 'اكتب المشكلة بكلامك ويوصل طلبك لأفضل الشركات الموثّقة في حيّك. توصلك أسعارهم، توافق بضغطة، ويجيك الفني في موعدك.', 'Describe the problem in your own words and it reaches the best verified companies near you. Get their prices, approve with one tap, and the technician comes on time.')}
            </p>
            <AskBar />
            {quick.length > 0 && (
              <ul className="animate-rise mt-5 flex flex-wrap gap-2" style={{ '--delay': '400ms' }} aria-label={tr('الأكثر طلبًا', 'Popular')}>
                {quick.map((s) => (
                  <li key={s.slug}>
                    <Link to={`/services/${s.slug}`} className="pill-outline">
                      <Icon name={s.icon} className="size-4" /> {L(s)}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            <button type="button" onClick={() => setPicker((v) => !v)} aria-expanded={picker} className="animate-rise mt-4 inline-flex items-center gap-1.5 text-[15px] font-semibold text-brand-700 hover:underline" style={{ '--delay': '480ms' }}>
              <Search className="size-4" aria-hidden="true" />
              {tr('تبي تختار الخدمة والحي بنفسك؟', 'Prefer to pick the service and area yourself?')}
              <ChevronDown className={cx('size-4 transition', picker && 'rotate-180')} aria-hidden="true" />
            </button>
            {picker && (
              <div className="mt-4">
                <SearchBox />
              </div>
            )}
          </div>
          <JourneyCards />
        </div>
      </div>
    </section>
  );
}

function Trust() {
  const { tr } = useI18n();
  const items = [
    [BadgeCheck, tr('سجل تجاري متحقق منه', 'Verified businesses'), tr('ما تطلع أي شركة للناس قبل ما نراجع سجلها التجاري، ونوضح لك بالضبط وش تحققنا منه.', 'Every company is checked against its commercial registration before it goes live, and we show exactly what we verified.')],
    [Star, tr('تقييمات من طلبات حقيقية', 'Genuine reviews'), tr('ما يقيّم إلا عميل خلّص طلبه عن طريق المنصة، ومرة وحدة لكل طلب.', 'Only customers who completed a job through Fazaa can leave a review, once per job.')],
    [Scale, tr('ترتيب عادل', 'Fair rankings'), tr('الترتيب بدرجة فزعة من بيانات حقيقية. مشتركين Pro ياخذون دفعة صغيرة وعليهم علامة واضحة.', 'Rankings follow the Fazaa score, built from real data. Pro members get a small, clearly labeled boost.')],
  ];
  return (
    <section className="container-page py-8 sm:py-10">
      <div className="reveal-items grid gap-3 sm:grid-cols-3">
        {items.map(([IconC, title, text], i) => (
          <div key={title} style={{ '--i': i }} className="flex items-start gap-4 rounded-[28px] border border-[var(--line)] bg-[var(--surface)] p-5 sm:p-6">
            <span className={cx('service-icon', `tone-${[0, 1, 2][i]}`)}>
              <IconC className="size-5" aria-hidden="true" />
            </span>
            <div>
              <h3 className="font-bold">{title}</h3>
              <p className="mt-1 text-[15px] leading-relaxed text-slate-600">{text}</p>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

/** خدمات متنوعة من كل الأقسام بالتناوب (لتبويب "الكل") */
function mixed(categories, limit) {
  const out = [];
  for (let round = 0; out.length < limit; round++) {
    let added = false;
    for (const c of categories) {
      if (c.services[round] && out.length < limit) {
        out.push(c.services[round]);
        added = true;
      }
    }
    if (!added) break;
  }
  return out;
}

function Categories() {
  const { tr, L, locale } = useI18n();
  const { categories, services: all } = useCatalog();
  const [active, setActive] = useState('all');
  const btns = useRef({});
  const [ind, setInd] = useState(null);

  useLayoutEffect(() => {
    const el = btns.current[active];
    if (el) setInd({ y: el.offsetTop, h: el.offsetHeight });
  }, [active, categories.length]);

  const list = active === 'all' ? mixed(categories, all.length) : categories.find((c) => c.id === active)?.services || [];
  const shown = list.length > HOME_TILES ? list.slice(0, HOME_TILES - 1) : list;
  const hidden = list.length - shown.length;
  const tabs = [{ id: 'all', label: tr('كل الأقسام', 'All categories'), icon: 'grid', count: all.length }, ...categories.map((c) => ({ id: c.id, label: L(c), icon: c.icon, count: c.services.length }))];

  return (
    <section className="container-page py-20" data-reveal>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="h-section">{tr('وش تحتاج اليوم؟', 'What do you need today?')}</h2>
          <p className="lede mt-2">
            {all.length > 0 && (
              <>
                <span className="font-bold text-brand-700">
                  <CountUp value={all.length} locale={locale} /> {tr(arCount(all.length, 'خدمة', 'خدمات'), 'services')} {tr('في', 'in')}{' '}
                  <CountUp value={categories.length} locale={locale} /> {tr(arCount(categories.length, 'قسم', 'أقسام'), 'categories')}.
                </span>{' '}
              </>
            )}
            {tr('اختر الخدمة، ونطلع لك الشركات المناسبة في مدينتك.', 'Pick a service and we’ll show you the right companies in your city.')}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" to="/services">{tr('تصفح كل الخدمات', 'Browse all services')}</Button>
          <Button variant="soft" to="/account/jobs?new=1">{tr('أو انشر شغلك وخذ عروض من الكل', 'Or post your job and get offers')}</Button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[250px_minmax(0,1fr)] lg:gap-8">
        {/* الجوال: شرائح أفقية */}
        <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 lg:hidden" role="group" aria-label={tr('تصفية حسب القسم', 'Filter by category')}>
          {tabs.map((tb) => (
            <button key={tb.id} type="button" onClick={() => setActive(tb.id)} aria-pressed={active === tb.id} className={cx('hero-chip', active === tb.id && 'border-brand-600! bg-brand-600! text-white!')}>
              <Icon name={tb.icon} className="size-4" /> {tb.label}
            </button>
          ))}
        </div>
        {/* الشاشات الكبيرة: قائمة جانبية بمؤشر ينزلق */}
        <div className="relative hidden self-start rounded-[22px] bg-[var(--mist)] p-2 lg:block" role="group" aria-label={tr('تصفية حسب القسم', 'Filter by category')}>
          {ind && <span className="cat-indicator" style={{ transform: `translateY(${ind.y}px)`, height: ind.h, top: 0 }} aria-hidden="true" />}
          {tabs.map((tb) => (
            <button key={tb.id} ref={(el) => (btns.current[tb.id] = el)} type="button" onClick={() => setActive(tb.id)} aria-pressed={active === tb.id} className="cat-btn">
              <Icon name={tb.icon} className={cx('size-[18px] shrink-0', active === tb.id ? 'text-brand-600' : 'text-slate-400')} />
              <span className="flex-1">{tb.label}</span>
              <span className="text-xs font-semibold tabular-nums text-slate-500">{tb.count}</span>
            </button>
          ))}
        </div>

        <ServiceGrid key={active} className="content-start bento-big">
          {shown.map((s, i) => (
            <ServiceTile key={s.id} service={s} to={`/services/${s.slug}`} hint={typesHint(s, L, tr)} className="tile-in" style={{ '--i': i }} />
          ))}
          {hidden > 0 && (
            <Link to="/services" className="service-tile spot tile-in justify-center" style={{ '--i': shown.length }}>
              <span className="service-icon"><LayoutGrid className="size-[22px]" aria-hidden="true" /></span>
              <span className="text-[15px] font-bold text-brand-700">{tr('كل الخدمات', 'All services')}</span>
              <span className="-mt-1.5 text-[13px] text-slate-500">{tr(`+${hidden} ${arCount(hidden, 'خدمة أخرى', 'خدمات أخرى')}`, `+${hidden} more`)}</span>
            </Link>
          )}
        </ServiceGrid>
      </div>
    </section>
  );
}

function Urgent() {
  const { tr, L } = useI18n();
  const { services } = useCatalog();
  const urgent = services.filter((s) => s.urgent);
  if (!urgent.length) return null;
  return (
    <section className="container-page" data-reveal>
      <div className="ember rounded-[28px] px-6 py-9 sm:px-10 sm:py-12">
        <div className="relative grid items-center gap-8 lg:grid-cols-[1fr_1.15fr] lg:gap-12">
          <div>
            <p className="inline-flex items-center gap-2.5 font-bold text-white/90">
              <span className="live-dot" aria-hidden="true" /> {tr('فزعة الآن', 'Fazaa Now')}
            </p>
            <h2 className="h-section mt-3">{tr('موقف مستعجل؟ لا تدوّر كثير.', 'Stuck? Skip the searching.')}</h2>
            <p className="mt-3 max-w-md text-white/80">
              {tr('سطحة، أقفال، بنشر، وايت ماء وغيرها — شركات تخدم الحالات المستعجلة في مدينتك، وتتصل فيها على طول.', 'Towing, locksmiths, tires, water tankers and more — companies that handle urgent calls in your city, one tap away.')}
            </p>
            <Button variant="white" size="lg" to="/now" className="mt-6 text-coral-700!">{tr('افتح فزعة الآن', 'Open Fazaa Now')}</Button>
          </div>
          <ul className="reveal-items flex flex-wrap gap-2.5">
            {urgent.map((s, i) => (
              <li key={s.id} style={{ '--i': i % 4 }}>
                <Link to={`/now?service=${s.slug}`} className="inline-flex items-center gap-2.5 rounded-full bg-white/12 px-4 py-2.5 text-[15px] font-bold text-white ring-1 ring-white/25 backdrop-blur-sm transition hover:-translate-y-0.5 hover:bg-white/20">
                  <span className="flex size-8 items-center justify-center rounded-full bg-white/15"><Icon name={s.icon} className="size-4.5" /></span>
                  {L(s)}
                </Link>
              </li>
            ))}
          </ul>
        </div>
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
    <section className="container-page pt-20" data-reveal>
      <div className="mb-7">
        <h2 className="h-section">{tr('شركات مميزة', 'Featured companies')}</h2>
        <p className="lede mt-2 text-[15px]">{tr('شركات مشتركة في باقة Pro تطلع هنا بالتناوب، وعليها علامة واضحة.', 'Pro members take turns appearing here, clearly labeled.')}</p>
      </div>
      <div className="reveal-items grid gap-4 sm:grid-cols-2">
        {list.map((c, i) => <div key={c.id} style={{ '--i': i % 2 }}><CompanyCard company={c} /></div>)}
      </div>
    </section>
  );
}

/* رسوم صغيرة توضح كل خطوة (توضيحية فقط) */
function StepArt({ step }) {
  const { tr } = useI18n();
  if (step === 0) {
    return (
      <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-3">
        <div className="flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2.5 text-[15px] font-semibold text-slate-800">
          <Search className="size-4 text-slate-400" aria-hidden="true" />
          <span className="caret"><span className="type-in">{tr('صيانة مكيفات', 'AC repair')}</span></span>
        </div>
        <div className="mt-2.5 flex gap-1.5">
          {[56, 40, 64].map((w) => <span key={w} className="h-6 rounded-full bg-brand-50" style={{ width: w }} />)}
        </div>
      </div>
    );
  }
  if (step === 1) {
    return (
      <div className="space-y-2 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-3">
        {[0.9, 0.7].map((w, i) => (
          <div key={w} className="flex items-center gap-2.5 rounded-xl bg-slate-50 p-2.5">
            <span className="size-8 shrink-0 rounded-full bg-brand-100" />
            <span className="flex-1 space-y-1.5">
              <span className="block h-2 rounded-full bg-slate-200" style={{ width: `${w * 100}%` }} />
              <span className="flex gap-0.5 text-accent-500">{[0, 1, 2, 3, 4].map((s) => <Star key={s} className={cx('size-3', s < 5 - i && 'fill-current')} aria-hidden="true" />)}</span>
            </span>
            <BadgeCheck className="size-5 text-emerald-600" aria-hidden="true" />
          </div>
        ))}
      </div>
    );
  }
  return (
    <div className="flex gap-2 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-3">
      <span className="flex flex-1 items-center justify-center gap-1.5 rounded-full bg-whatsapp py-2.5 text-sm font-bold text-white"><MessageCircle className="size-4" aria-hidden="true" /> {tr('واتساب', 'WhatsApp')}</span>
      <span className="flex flex-1 items-center justify-center gap-1.5 rounded-full bg-brand-50 py-2.5 text-sm font-bold text-brand-800"><PhoneCall className="size-4" aria-hidden="true" /> {tr('اتصال', 'Call')}</span>
    </div>
  );
}

function How() {
  const { tr, isAr } = useI18n();
  const { brandName } = useSite();
  // خطوات متتالية فعلًا، لذلك مرقّمة
  const steps = [
    [tr('دوّر', 'Search'), tr('اكتب الخدمة واختر مدينتك وحيّك.', 'Tell us what you need and where you are.')],
    [tr('قارن', 'Compare'), tr('الأسعار والتقييمات وشارات التوثيق كلها في مكان واحد.', 'Prices, ratings and verification badges side by side.')],
    [tr('كلّمهم أو اطلب', 'Get in touch'), tr('اتصل على طول، أو راسلهم واتساب، أو أرسل طلب.', 'Call, message on WhatsApp, or send a request.')],
  ];
  return (
    <section className="mt-20 border-y border-[var(--line)] bg-[var(--surface)] py-20" data-reveal>
      <div className="container-page">
        <h2 className="h-section">{isAr ? `كيف تشتغل ${brandName}؟` : `How ${brandName} works`}</h2>
        <p className="lede mt-2">{tr('تدوّر وتقارن بدون تسجيل. تحتاج حساب بس لما تطلب أو تحفظ شركة.', 'Search and compare without an account. You only need one to send a request or save a company.')}</p>
        <div className="steps-track mt-12 hidden sm:block" aria-hidden="true"><span /></div>
        <ol className="mt-6 grid gap-10 sm:grid-cols-3 sm:gap-8">
          {steps.map(([title, text], i) => (
            <li key={title}>
              <span className="flex size-10 items-center justify-center rounded-full bg-brand-600 text-base font-bold text-white tabular-nums ring-4 ring-brand-50">{i + 1}</span>
              <h3 className="mt-4 text-lg font-bold">{title}</h3>
              <p className="mt-1 text-slate-600">{text}</p>
              <div className="mt-5" aria-hidden="true"><StepArt step={i} /></div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function Cities() {
  const { tr, L, locale } = useI18n();
  const { cities } = useCatalog();
  const [all, setAll] = useState(false);
  if (!cities.length) return null;
  const shown = all ? cities : cities.slice(0, 12);
  return (
    <section className="container-page pt-20" data-reveal>
      <div className="grid gap-10 lg:grid-cols-[0.75fr_1.25fr] lg:gap-14">
        <div>
          <h2 className="h-section">{tr('في مدينتك', 'In your city')}</h2>
          <p className="lede mt-2">
            {tr(`نغطي ${cities.length} ${arCount(cities.length, 'مدينة', 'مدن')} في المملكة، وتقدر تحدد حيّك عشان تشوف الأقرب لك.`, `We cover ${cities.length} cities across Saudi Arabia — pick your district to see the closest companies.`)}
          </p>
          <p className="mt-6 text-5xl font-extrabold text-brand-700"><CountUp value={cities.length} locale={locale} /></p>
          <p className="text-sm text-slate-500">{tr('مدينة ومحافظة', 'cities and governorates')}</p>
        </div>
        <div>
          <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {shown.map((c, i) => (
              <li key={c.id} className={i >= 12 ? 'tile-in' : undefined} style={{ '--i': i - 12 }}>
                <Link to={`/search?city=${c.slug}`} className="spot group relative isolate flex h-full items-center justify-between gap-2 rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3 transition hover:-translate-y-0.5 hover:border-brand-300">
                  <span className="min-w-0">
                    <span className="block truncate font-bold text-slate-800">{L(c)}</span>
                    {L(c, 'region') && <span className="block truncate text-xs text-slate-500">{L(c, 'region')}</span>}
                  </span>
                  <MapPin className="size-4 shrink-0 text-slate-300 transition group-hover:text-brand-600" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
          {cities.length > 12 && (
            <button type="button" onClick={() => setAll((v) => !v)} aria-expanded={all} className="link mt-4 inline-flex items-center gap-1 text-[15px]">
              {all ? tr('عرض أقل', 'Show fewer') : tr(`كل المدن (${cities.length})`, `All cities (${cities.length})`)}
              <ChevronDown className={cx('size-4 transition', all && 'rotate-180')} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

function Tips() {
  const { tr, L, isAr } = useI18n();
  const { data } = useQuery({ queryKey: ['home-tips'], queryFn: () => get('/articles'), staleTime: 10 * 60_000 });
  const list = data?.articles.slice(0, 3) || [];
  if (!list.length) return null;
  return (
    <section className="container-page pt-20" data-reveal>
      <div className="mb-7 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="h-section">{tr('نصائح فزعة', 'Fazaa tips')}</h2>
          <p className="lede mt-2">{tr('نصائح قصيرة تفيدك قبل ما تطلب الخدمة.', 'Short tips that help before you book.')}</p>
        </div>
        <Link to="/tips" className="link font-semibold">{tr('كل النصائح', 'All tips')}</Link>
      </div>
      <ul className="reveal-items grid gap-4 md:grid-cols-3">
        {list.map((a, i) => (
          <li key={a.id} style={{ '--i': i }}>
            <Link to={`/tips/${a.slug}`} className="spot group relative isolate flex h-full flex-col gap-4 rounded-[22px] border border-[var(--line)] bg-[var(--surface)] p-5 transition hover:-translate-y-1 hover:border-brand-300 hover:shadow-[var(--shadow-lift)]">
              <span className="service-icon">
                {a.service ? <Icon name={a.service.icon} className="size-[22px]" /> : <Lightbulb className="size-[22px]" />}
              </span>
              <span className="block text-[17px] font-bold leading-snug group-hover:text-brand-700">{L(a, 'title')}</span>
              <span className="mt-auto text-sm text-slate-500">{readTime(a.readMinutes, isAr)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function CompaniesCta() {
  const { tr, L, locale } = useI18n();
  const t = useContent();
  const { registration } = useSite();
  const { data } = useQuery({ queryKey: ['plans'], queryFn: () => get('/plans'), staleTime: 5 * 60_000 });
  if (registration && !registration.companies) return null;
  const plans = (data?.plans || []).filter((p) => p.isActive !== false && p.tier === 'pro');
  const monthly = plans.find((p) => p.billingPeriod === 'monthly');
  const yearly = plans.find((p) => p.billingPeriod === 'yearly');
  return (
    <section className="container-page pt-20" data-reveal>
      <div className="deep relative overflow-hidden rounded-[32px] px-6 py-12 sm:px-12 sm:py-16">
        <div className="deep-lines" aria-hidden="true" />
        <div className="relative grid items-center gap-10 lg:grid-cols-[1.2fr_0.8fr] lg:gap-16">
          <div>
            <p className="inline-flex items-center gap-2 text-sm font-bold text-[var(--sun)]">
              <Building2 className="size-4" aria-hidden="true" /> {tr('لأصحاب الشركات ومقدمي الخدمات', 'For businesses')}
            </p>
            <h2 className="h-section mt-3">{t('ctaTitle', 'عملاؤك يدوّرون عليك الحين. خلّهم يلقونك.', 'Customers are looking for you. Make sure they find you.')}</h2>
            <p className="mt-3 max-w-xl text-white/75">
              {t('ctaText', 'سجّل شركتك برقم السجل التجاري، أضف خدماتك وأسعارك، وتجيك الطلبات والاتصالات على طول. التسجيل مجاني.', 'Sign up with your CR number, list your services and prices, and start receiving calls and requests directly. It’s free to join.')}
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Button size="lg" variant="white" to="/register?type=company">{tr('سجّل شركتك مجانًا', 'List your business for free')}</Button>
              <Button size="lg" variant="outline-light" to="/business">{tr('الباقات والأسعار', 'Plans & pricing')}</Button>
            </div>
          </div>
          {monthly && (
            <div className="rounded-[24px] bg-white/[0.06] p-6 ring-1 ring-white/15 backdrop-blur-sm">
              <p className="text-sm font-semibold text-white/70">{L(monthly)}</p>
              <p className="mt-2 text-4xl font-extrabold tabular-nums">
                {formatPrice(monthly.price, locale)}
                <span className="ms-1.5 text-base font-medium text-white/60">{tr('/ شهر', '/ month')}</span>
              </p>
              {yearly && <p className="mt-1 text-sm text-white/65">{tr(`أو ${formatPrice(yearly.price, locale)} للسنة كاملة`, `or ${formatPrice(yearly.price, locale)} for the whole year`)}</p>}
              <ul className="mt-5 space-y-2 text-[15px] text-white/85">
                {[tr('تطلع في قسم الشركات المميزة', 'A spot in Featured companies'), tr('صور أعمال وخدمات بلا حدود', 'Unlimited photos & services'), tr('روابط موقعك وحساباتك', 'Your website & social links')].map((x) => (
                  <li key={x} className="flex items-center gap-2"><Check className="size-4 shrink-0 text-[var(--sun)]" aria-hidden="true" /> {x}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

/** "شفتها مؤخرًا": آخر الشركات اللي فتحها الزائر (من جهازه) — يرجع لها بضغطة */
function RecentlyViewed() {
  const { tr, locale } = useI18n();
  const [list] = useState(recentCompanies);
  if (list.length < 2) return null;
  return (
    <section className="container-page pt-10" data-reveal>
      <h2 className="flex items-center gap-2 text-xl font-extrabold"><History className="size-5 text-brand-600" /> {tr('شفتها مؤخرًا', 'Recently viewed')}</h2>
      <div className="no-scrollbar -mx-4 mt-4 flex gap-3 overflow-x-auto px-4 pb-2">
        {list.map((c) => (
          <Link key={c.slug} to={`/companies/${c.slug}`} className="panel lift flex w-56 shrink-0 items-center gap-3 p-3 hover:border-brand-300">
            <Avatar src={c.logo} name={c.name} size="size-10" className="rounded-xl" />
            <span className="min-w-0">
              <span className="block truncate text-sm font-bold">{c.name}</span>
              {c.ratingCount > 0 && <span className="inline-flex items-center gap-1 text-xs text-slate-500"><Star className="size-3.5 fill-accent-400 text-accent-400" /> {formatNumber(c.rating, locale)}</span>}
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}

// عروض الأسبوع تطلع قبل الشركات المميزة
const FeaturedWithOffers = () => (
  <>
    <RecentlyViewed />
    <DealsStrip />
    <OffersStrip />
    <Featured />
  </>
);
const SECTIONS = { trust: Trust, categories: Categories, urgent: Urgent, featured: FeaturedWithOffers, how: How, cities: Cities, tips: Tips, companiesCta: CompaniesCta };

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
