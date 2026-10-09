import { Link } from 'react-router-dom';
import Logo, { SaduBand } from './Logo.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useSite } from '../lib/site.jsx';

const SOCIALS = [
  ['x', 'X'],
  ['instagram', 'Instagram'],
  ['snapchat', 'Snapchat'],
  ['tiktok', 'TikTok'],
  ['linkedin', 'LinkedIn'],
];

export default function Footer() {
  const { tr, isAr } = useI18n();
  const { brandName, branding, contact, registration } = useSite();
  const year = new Date().getFullYear();
  const tagline = (isAr ? branding?.taglineAr : branding?.taglineEn) || tr('نجعل العثور على مقدم الخدمة المناسب ومقارنته واختياره أسهل.', 'We make finding, comparing and choosing the right provider easier.');
  const cols = [
    {
      title: brandName,
      links: [
        ['/about', tr('عن المنصة', 'About')],
        ['/how-it-works', tr('كيف يعمل؟', 'How it works')],
        ['/contact', tr('تواصل معنا', 'Contact us')],
      ],
    },
    {
      title: tr('للعملاء', 'For customers'),
      links: [
        ['/services', tr('كل الخدمات', 'All services')],
        ['/search', tr('تصفح الشركات', 'Browse companies')],
        registration?.customers !== false && ['/register', tr('إنشاء حساب', 'Create account')],
      ].filter(Boolean),
    },
    {
      title: tr('للشركات', 'For businesses'),
      links: [
        registration?.companies !== false && ['/register?type=company', tr('سجّل شركتك مجانًا', 'List your company free')],
        ['/how-it-works#companies', tr('كيف تستقبل العملاء', 'How you get customers')],
        ['/login', tr('دخول الشركات', 'Business sign in')],
      ].filter(Boolean),
    },
    {
      title: tr('قانوني', 'Legal'),
      links: [
        ['/terms', tr('الشروط والأحكام', 'Terms of use')],
        ['/privacy', tr('سياسة الخصوصية', 'Privacy policy')],
      ],
    },
  ];
  const socials = SOCIALS.filter(([k]) => contact?.[k]);
  return (
    <footer className="mt-16 bg-white">
      <SaduBand />
      <div className="container-page grid gap-10 py-12 md:grid-cols-[1.4fr_repeat(4,1fr)]">
        <div>
          <Logo />
          <p className="mt-4 max-w-xs text-slate-600">{tagline}</p>
          {socials.length > 0 && (
            <ul className="mt-4 flex flex-wrap gap-3 text-sm">
              {socials.map(([k, label]) => (
                <li key={k}><a href={contact[k]} target="_blank" rel="noopener noreferrer" className="text-slate-600 hover:text-brand-700">{label}</a></li>
              ))}
            </ul>
          )}
        </div>
        {cols.map((c) => (
          <div key={c.title}>
            <h3 className="mb-3 text-sm font-bold">{c.title}</h3>
            <ul className="space-y-2">
              {c.links.map(([to, label]) => (
                <li key={to}>
                  <Link to={to} className="text-[15px] text-slate-600 hover:text-brand-700">{label}</Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-slate-100">
        <div className="container-page flex flex-col gap-2 py-5 text-sm text-slate-500 sm:flex-row sm:items-center sm:justify-between">
          <p>© {year} {brandName}. {tr('جميع الحقوق محفوظة.', 'All rights reserved.')}</p>
          <p>{tr('ترتيب النتائج لا يتأثر بأي مدفوعات.', 'Search ranking is never paid for.')}</p>
        </div>
      </div>
    </footer>
  );
}
