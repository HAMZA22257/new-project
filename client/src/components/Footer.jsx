import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import Logo from './Logo.jsx';
import InstallApp from './InstallApp.jsx';
import PaymentMethods from './PaymentMethods.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useSite } from '../lib/site.jsx';
import { useHideBusiness, useIsCustomer } from '../lib/auth.jsx';
import { savedTextSize, setTextSize } from '../lib/textSize.js';

const SOCIALS = [
  ['x', 'X'],
  ['instagram', 'Instagram'],
  ['snapchat', 'Snapchat'],
  ['tiktok', 'TikTok'],
  ['linkedin', 'LinkedIn'],
];

// حساب العميل ولوحات الشركة والفني والإدارة: فوتر مختصر (طلب المالك 2026-10-31) — بدون /companies العامة
const APP_AREAS = /^\/(account|company|team|admin)(\/|$)/;

/** حجم الخط: أ / أ+ / أ++ (لكبار السن وضعاف النظر) */
function TextSize() {
  const { tr } = useI18n();
  const [size, setSize] = useState(savedTextSize);
  const pick = (s) => {
    setSize(s);
    setTextSize(s);
  };
  return (
    <div className="flex items-center gap-1" role="group" aria-label={tr('حجم الخط', 'Text size')}>
      <span className="me-1 text-xs">{tr('حجم الخط', 'Text size')}</span>
      {[['normal', 'أ', 'text-xs'], ['large', 'أ', 'text-sm'], ['xlarge', 'أ', 'text-base']].map(([k, label, cls]) => (
        <button key={k} type="button" onClick={() => pick(k)} aria-pressed={size === k} className={`flex size-8 items-center justify-center rounded-full font-bold ring-1 transition ${cls} ${size === k ? 'bg-white text-ink-700 ring-white' : 'text-white/80 ring-white/25 hover:ring-white/60'}`}>{label}</button>
      ))}
    </div>
  );
}

export default function Footer() {
  const { tr, isAr } = useI18n();
  const { brandName, branding, contact, registration, payments } = useSite();
  const { pathname } = useLocation();
  const customer = useIsCustomer();
  const hideBusiness = useHideBusiness();
  const year = new Date().getFullYear();
  if (APP_AREAS.test(pathname)) {
    const short = [
      ['/help', tr('مركز المساعدة', 'Help center')],
      ['/contact', tr('تواصل معنا', 'Contact us')],
      ['/terms', tr('الشروط والأحكام', 'Terms of use')],
      ['/privacy', tr('سياسة الخصوصية', 'Privacy policy')], ['/accessibility', tr('سهولة الوصول', 'Accessibility')], ['/status', tr('حالة الخدمة', 'Service status')],
    ];
    return (
      <footer className="deep relative mt-12">
        <div className="container-page flex flex-col gap-4 py-6 text-sm text-white/55 lg:flex-row lg:items-center lg:justify-between">
          <nav aria-label={tr('روابط الفوتر', 'Footer links')}>
            <ul className="flex flex-wrap gap-x-5 gap-y-2">
              {short.map(([to, label]) => (
                <li key={to}>
                  <Link to={to} className="text-white/70 transition hover:text-white">{label}</Link>
                </li>
              ))}
            </ul>
          </nav>
          <p>© {year} {brandName}</p>
          <TextSize />
        </div>
      </footer>
    );
  }
  const tagline = (isAr ? branding?.taglineAr : branding?.taglineEn) || tr('نسهّل عليك تلقى مقدم الخدمة المناسب وتقارن وتختار براحتك.', 'Find, compare and hire trusted service providers across Saudi Arabia.');
  const cols = [
    {
      title: brandName,
      links: [
        ['/about', tr('عن المنصة', 'About')],
        ['/how-it-works', tr('كيف تعمل فزعة؟', 'How it works')],
        ['/faq', tr('الأسئلة الشائعة', 'FAQ')],
        ['/contact', tr('تواصل معنا', 'Contact us')],
      ],
    },
    // العميل المسجّل: طلباته أول شي، وما يشوف عمود الشركات ولا «إنشاء حساب»
    customer && {
      title: tr('طلباتي وحسابي', 'My requests & account'),
      links: [
        ['/account/requests', tr('طلباتي', 'My requests')],
        ['/account/jobs', tr('شغلي المنشور', 'My posted jobs')],
        ['/account/favorites', tr('الشركات المحفوظة', 'Saved companies')],
        ['/account/history', tr('سجل الصيانة', 'Maintenance history')],
        ['/account/notifications', tr('الإشعارات', 'Notifications')],
        ['/account', tr('حسابي', 'My account')],
      ],
    },
    {
      title: customer ? tr('الخدمات والشركات', 'Services & companies') : tr('للعملاء', 'For customers'),
      links: [
        ['/services', tr('كل الخدمات', 'All services')],
        ['/search', tr('تصفح الشركات', 'Browse companies')],
        ['/cities', tr('الخدمات حسب المدينة', 'Services by city')],
        ['/now', tr('فزعة الآن (طوارئ)', 'Fazaa Now (emergency)')],
        ['/help', tr('مركز المساعدة', 'Help center')],
        ['/deals', tr('عروض الحي', 'Neighborhood deals')],
        ['/gift', tr('أهدِ خدمة', 'Gift a service')],
        ['/ask', tr('اسأل فني', 'Ask a pro')],
        ['/price-calculator', tr('حاسبة السعر', 'Price calculator')],
        ['/tips', tr('نصائح فزعة', 'Fazaa tips')],
        !customer && registration?.customers !== false && ['/register', tr('إنشاء حساب', 'Create account')],
      ].filter(Boolean),
    },
    !hideBusiness && {
      title: tr('للشركات', 'For businesses'),
      links: [
        ['/business', tr('فزعة للشركات والباقات', 'Fazaa for businesses & plans')],
        registration?.companies !== false && ['/register?type=company', tr('سجّل شركتك مجانًا', 'List your business for free')],
        ['/market', tr('فزعة ماركت', 'Fazaa Market')],
        ['/login', tr('دخول الشركات', 'Business sign in')],
      ].filter(Boolean),
    },
    {
      title: tr('قانوني', 'Legal'),
      links: [
        ['/terms', tr('الشروط والأحكام', 'Terms of use')],
        ['/privacy', tr('سياسة الخصوصية', 'Privacy policy')], ['/accessibility', tr('سهولة الوصول', 'Accessibility')], ['/status', tr('حالة الخدمة', 'Service status')],
      ],
    },
  ].filter(Boolean);
  const socials = SOCIALS.filter(([k]) => contact?.[k]);
  return (
    <footer className="deep relative mt-20 overflow-hidden">
      <div className="deep-lines" aria-hidden="true" />
      <div className="container-page relative">
        <div className="flex flex-col gap-6 border-b border-white/10 py-12 md:flex-row md:items-center md:justify-between">
          <div className="max-w-md">
            <Logo className="h-[34px]" />
            <p className="mt-4 text-white/70">{tagline}</p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-x-6 gap-y-10 py-12 lg:grid-cols-[repeat(4,1fr)_1.2fr]">
          {cols.map((c) => (
            <div key={c.title}>
              <h3 className="mb-4 text-sm font-bold text-white">{c.title}</h3>
              <ul className="space-y-2.5">
                {c.links.map(([to, label]) => (
                  <li key={to}>
                    <Link to={to} className="text-[0.9375rem] text-white/65 transition hover:text-white">{label}</Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <div>
            <InstallApp tone="dark" className="max-w-xs" />
            {socials.length > 0 && (
              <ul className="mt-5 flex flex-wrap gap-2 text-sm">
                {socials.map(([k, label]) => (
                  <li key={k}>
                    <a href={contact[k]} target="_blank" rel="noopener noreferrer" className="inline-flex rounded-full px-3 py-1 text-white/75 ring-1 ring-white/15 transition hover:bg-white/10 hover:text-white">{label}</a>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {(contact?.legalName || contact?.crNumber || contact?.vatNumber) && (
          // نظام التجارة الإلكترونية: اسم المنشأة وسجلها ورقمها الضريبي وعنوانها ظاهرة للمستهلك
          <p className="flex flex-wrap gap-x-5 gap-y-1 border-t border-white/10 pt-6 text-sm text-white/60">
            {contact.legalName && <span>{contact.legalName}</span>}
            {contact.crNumber && <span>{tr('سجل تجاري:', 'CR:')} <span dir="ltr" className="tabular-nums">{contact.crNumber}</span></span>}
            {contact.vatNumber && <span>{tr('الرقم الضريبي:', 'VAT no.:')} <span dir="ltr" className="tabular-nums">{contact.vatNumber}</span></span>}
            {(isAr ? contact.addressAr : contact.addressEn) && <span>{isAr ? contact.addressAr : contact.addressEn}</span>}
            {contact.ecomUrl && <a href={contact.ecomUrl} target="_blank" rel="noopener noreferrer" className="underline hover:text-white">{tr('موثّق في المركز السعودي للأعمال', 'Verified by Saudi Business Center')}</a>}
          </p>
        )}
        <div className="flex flex-col gap-4 border-t border-white/10 py-6 text-sm text-white/55 lg:flex-row lg:items-center lg:justify-between">
          <p>© {year} {brandName}. {tr('جميع الحقوق محفوظة.', 'All rights reserved.')} {tr('الترتيب بدرجة فزعة، ومشتركين Pro ياخذون دفعة صغيرة بس.', 'Rankings follow the Fazaa score; Pro adds only a small boost.')}</p>
          <TextSize />
          {(payments?.enabled || payments?.bank) && <PaymentMethods card={!!payments.enabled} bank={!!payments.bank} className="opacity-90" />}
        </div>
      </div>
    </footer>
  );
}
