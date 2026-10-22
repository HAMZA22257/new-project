import { Link } from 'react-router-dom';
import { useSite } from '../lib/site.jsx';
import { LOGO, MARK } from './logoArt.js';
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
        <path d={LOGO.bolt} className="logo-bolt" fill="#ffc53d" stroke="#12b76a" strokeWidth="7" strokeLinejoin="round" />
      </g>
    </svg>
  );
}

/** العلامة المربعة: الفاء والصاعقة على النعناعي (للأماكن الضيقة) */
export function LogoMark({ className = 'size-9' }) {
  const { x1, x2, y1, y2 } = MARK.box;
  const side = Math.max(x2 - x1, y2 - y1) * 1.5;
  const cx0 = (x1 + x2) / 2;
  const cy0 = (y1 + y2) / 2;
  return (
    <svg viewBox={`${cx0 - side / 2} ${cy0 - side / 2} ${side} ${side}`} className={cx('shrink-0 rounded-[26%] bg-linear-to-br from-[#3ddc97] to-[#12b76a]', className)} aria-hidden="true">
      <path d={MARK.fa} fill="#fff" />
      <path d={MARK.bolt} fill="#ffc53d" stroke="#fff" strokeWidth="5" strokeLinejoin="round" />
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

/** خط فاصل رفيع */
export function SaduBand({ className }) {
  return <div className={cx('block h-px w-full bg-slate-200', className)} aria-hidden="true" />;
}
