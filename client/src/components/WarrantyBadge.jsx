import { ShieldCheck } from 'lucide-react';
import { cx } from './ui.jsx';
import { useI18n } from '../lib/i18n.jsx';

/** شارة "ضمان فزعة" (ملف صغير لحاله عشان البطاقات ما تحمّل نوافذ الضمان) */
export default function WarrantyBadge({ days, className, large = false }) {
  const { tr } = useI18n();
  if (!days) return null;
  return (
    <span
      className={cx('inline-flex items-center gap-1 rounded-full bg-brand-50 font-bold text-brand-800 ring-1 ring-brand-200', large ? 'px-3 py-1 text-sm' : 'px-2 py-0.5 text-xs', className)}
      title={tr(`لو المشكلة رجعت خلال ${days} يوم، الشركة ترجع تصلحها مجانًا`, `If the problem returns within ${days} days, the company fixes it free`)}
    >
      <ShieldCheck className={large ? 'size-4' : 'size-3.5'} aria-hidden="true" /> {tr(`ضمان ${days} يوم`, `${days}-day guarantee`)}
    </span>
  );
}
