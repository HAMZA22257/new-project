import { Link } from 'react-router-dom';
import { useSite } from '../lib/site.jsx';
import { LOGO } from './logoArt.js';
import { cx } from './ui.jsx';

/*
  شعار فزعة (اختيار المالك): كلمة "فزعة" بخط Rubik العريض مائلة شوي للأمام، ونقطة الفاء صاعقة صفراء
  بحد نعناعي — "فزعة سريعة". مرسوم داخل الصفحة (مو صورة): حاد بأي مقاس، والكلمة تأخذ لون العناوين
  (غامقة في الوضع النهاري وفاتحة في الليلي).
*/
export function Wordmark({ className, title }) {
  return (
    <svg viewBox={LOGO.viewBox} className={cx('w-auto', className)} role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true}>
      <g transform={LOGO.skew}>
        <path d={LOGO.word} fill="currentColor" />
        <path d={LOGO.bolt} className="logo-bolt" fill="#ffc53d" stroke="#375534" strokeWidth="7" strokeLinejoin="round" />
      </g>
    </svg>
  );
}

/** صورة الشعار: المرفوع من لوحة الإدارة إن وُجد، وإلا شعار فزعة المرسوم */
export function LogoImage({ className = 'h-10' }) {
  const { brandName, branding } = useSite();
  if (branding?.logo) return <img src={branding.logo} alt={brandName} className={cx('w-auto object-contain', className)} />;
  return <Wordmark className={cx('text-[var(--heading)]', className)} title={brandName} />;
}

/** الشعار في الهيدر والفوتر */
// المقاس بالبكسل (وليس rem) حتى يبقى الشعار بنفس الحجم في العربية والإنجليزية
export default function Logo({ to = '/', className = 'h-[36px] sm:h-[40px]' }) {
  const { brandName, branding } = useSite();
  const custom = branding?.logo;
  return (
    <Link to={to} className="logo-link flex shrink-0 items-center gap-2.5" aria-label={brandName}>
      <LogoImage className={custom && !branding.logoHasName ? 'h-9 max-w-24' : className} />
      {custom && !branding.logoHasName && <span className="text-2xl font-bold text-[var(--heading)]">{brandName}</span>}
    </Link>
  );
}

