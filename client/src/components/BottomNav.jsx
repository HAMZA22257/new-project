import { useEffect } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { Bell, CalendarDays, ClipboardList, HardHat, Home, LayoutDashboard, LogIn, Search, Siren, User, Wrench } from 'lucide-react';
import { cx } from './ui.jsx';
import { useAuth } from '../lib/auth.jsx';
import { useI18n } from '../lib/i18n.jsx';

// صفحات فيها أزرار ثابتة تحت (صفحة الشركة، المحادثات) أو لوحات لها تنقلها الخاص
const HIDDEN_ON = [/^\/admin/, /^\/companies\/./, /^\/s\//, /^\/company\/requests\/./, /^\/account\/requests\/./, /^\/team\/jobs\/./, /^\/market\/messages/, /^\/market\/seller/];

function linksFor(user, tr) {
  const home = { to: '/', end: true, icon: Home, label: tr('الرئيسية', 'Home') };
  const services = { to: '/services', icon: Wrench, label: tr('الخدمات', 'Services') };
  const notifications = { to: '/account/notifications', icon: Bell, label: tr('الإشعارات', 'Alerts'), badge: user?.unreadNotifications };
  const account = { to: '/account/profile', icon: User, label: tr('حسابي', 'Account') };
  if (!user) {
    return [
      home,
      services,
      { to: '/search', icon: Search, label: tr('الشركات', 'Companies') },
      { to: '/now', icon: Siren, label: tr('فزعة الآن', 'Fazaa Now') },
      { to: '/login', icon: LogIn, label: tr('دخول', 'Sign in') },
    ];
  }
  if (user.role === 'customer') {
    // قسمين بس: الخدمات والشركات، وطلباته وحسابه (الإشعارات من الجرس فوق، وعددها على «حسابي»)
    return [
      home,
      services,
      { to: '/search', icon: Search, label: tr('الشركات', 'Companies') },
      { to: '/account/requests', icon: ClipboardList, label: tr('طلباتي', 'Requests') },
      { ...account, to: '/account', end: true, badge: user.unreadNotifications },
    ];
  }
  if (user.role === 'company') {
    return [
      { to: '/company', end: true, icon: LayoutDashboard, label: tr('لوحتي', 'Dashboard') },
      { to: '/company/requests', icon: ClipboardList, label: tr('الطلبات', 'Requests') },
      { to: '/company/calendar', icon: CalendarDays, label: tr('المواعيد', 'Calendar') },
      notifications,
      account,
    ];
  }
  if (user.role === 'staff') return [{ to: '/team', end: true, icon: HardHat, label: tr('مهامي', 'My jobs') }, notifications, account];
  return [];
}

/** شريط التنقل السفلي في الجوال: نفس شكل الهيدر العائم، والباقي في قائمة الهيدر */
export default function BottomNav() {
  const { tr } = useI18n();
  const { user } = useAuth();
  const { pathname } = useLocation();
  const links = linksFor(user, tr);
  const show = links.length > 0 && !HIDDEN_ON.some((re) => re.test(pathname));

  // الأزرار العائمة والفوتر يرتفعون فوق الشريط (index.css: --nav-space)
  useEffect(() => {
    if (!show) return undefined;
    document.documentElement.dataset.bottomNav = '1';
    return () => delete document.documentElement.dataset.bottomNav;
  }, [show]);

  if (!show) return null;
  return (
    <nav className="bottom-nav md:hidden print:hidden" aria-label={tr('التنقل السريع', 'Quick navigation')}>
      {links.map(({ to, end, icon: Icon, label, badge }) => (
        <NavLink key={to} to={to} end={end} className={({ isActive }) => cx('bottom-nav-link', isActive ? 'bg-brand-50 text-brand-700' : 'text-slate-600')}>
          <span className="relative">
            <Icon className="size-[22px]" aria-hidden="true" />
            {badge > 0 && <span className="absolute -end-2 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[0.625rem] font-bold leading-none text-white">{badge > 99 ? '99+' : badge}</span>}
          </span>
          {label}
        </NavLink>
      ))}
    </nav>
  );
}
