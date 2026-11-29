import { Link } from 'react-router-dom';
import Icon from './Icon.jsx';
import { cx } from './ui.jsx';
import { useI18n } from '../lib/i18n.jsx';

/** بلاطة خدمة: أيقونة، اسم واضح، وأنواع الخدمة تحته (اختياري) — style يمرر --i لحركة الدخول بالتتابع */
export default function ServiceTile({ service, to, hint, className, style }) {
  const { L } = useI18n();
  return (
    <Link to={to} className={cx('service-tile spot outline-none', className)} style={style}>
      <span className={cx('service-icon', `tone-${(service.id || 0) % 5}`)}>
        <Icon name={service.icon} className="size-[22px]" strokeWidth={1.8} />
      </span>
      <span className="text-[0.9375rem] font-bold leading-snug text-slate-800">{L(service)}</span>
      {hint && <span className="-mt-1.5 line-clamp-2 text-[0.8125rem] leading-relaxed text-slate-500">{hint}</span>}
    </Link>
  );
}

/** شبكة البلاطات (متجاوبة) */
export function ServiceGrid({ children, className }) {
  return <div className={cx('service-grid grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4', className)}>{children}</div>;
}

/** أول نوعين من أنواع الخدمة كنص قصير تحت اسمها */
export function typesHint(service, L, tr) {
  return (service.types || []).slice(0, 2).map((x) => L(x)).join(tr('، ', ', '));
}
