import { useId } from 'react';
import { Link } from 'react-router-dom';
import { useSite } from '../lib/site.jsx';
import { cx } from './ui.jsx';

/** شعار صلّح: علامة صح داخل مربع بخط سدو صغير في الأسفل — الألوان من إعدادات المظهر */
export function LogoMark({ className = 'size-9' }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <rect width="64" height="64" rx="16" className="fill-brand-600" />
      <path d="M17 31.5l9.5 9.5L47 20.5" fill="none" stroke="#fff" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M10 56 L16 49 L22 56 L28 49 L34 56 L40 49 L46 56 L52 49 L54 51.5 L54 56 Z" className="fill-accent-400" />
    </svg>
  );
}

/** الشعار: الشعار المرفوع من لوحة الإدارة إن وُجد، وإلا الشعار الافتراضي */
export default function Logo({ to = '/' }) {
  const { brandName, branding } = useSite();
  const custom = branding?.logo;
  return (
    <Link to={to} className="flex items-center gap-2.5" aria-label={brandName}>
      {custom ? (
        <img src={custom} alt={branding.logoHasName ? brandName : ''} className={cx('w-auto object-contain', branding.logoHasName ? 'h-10 max-w-44' : 'h-9 max-w-24')} />
      ) : (
        <LogoMark className="size-9" />
      )}
      {!(custom && branding.logoHasName) && <span className="text-2xl font-bold text-ink-700">{brandName}</span>}
    </Link>
  );
}

/**
 * شريط السدو: نقشة النسيج البدوي (مثلثات وأشكال معينات) — العنصر البصري المميز للموقع.
 * يُستخدم باعتدال: أسفل الترويسة ورأس صفحة الشركة فقط.
 */
export function SaduBand({ className }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg className={cx('block h-2.5 w-full', className)} aria-hidden="true" preserveAspectRatio="none">
      <defs>
        <pattern id={`sadu-${id}`} width="20" height="10" patternUnits="userSpaceOnUse">
          <rect width="20" height="10" className="fill-ink-700" />
          <path d="M0 10 L5 2 L10 10 Z M10 10 L15 2 L20 10 Z" className="fill-coral-500" />
          <path d="M5 6 L6.4 7.6 L5 9.2 L3.6 7.6 Z M15 6 L16.4 7.6 L15 9.2 L13.6 7.6 Z" fill="#f6efe2" />
          <circle cx="10" cy="3" r="1.1" className="fill-accent-400" />
          <circle cx="0" cy="3" r="1.1" className="fill-accent-400" />
          <circle cx="20" cy="3" r="1.1" className="fill-accent-400" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#sadu-${id})`} />
    </svg>
  );
}
