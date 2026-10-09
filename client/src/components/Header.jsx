import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Menu, X, Bell, LogOut, User, LayoutDashboard, Languages, Building2, ShieldCheck, ChevronLeft, ChevronRight, Store, ClipboardList, MessagesSquare } from 'lucide-react';
import Logo, { SaduBand } from './Logo.jsx';
import { Button, cx } from './ui.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useAuth, homeFor } from '../lib/auth.jsx';

function useNavItems() {
  const { tr } = useI18n();
  return [
    { to: '/', label: tr('الرئيسية', 'Home'), end: true },
    { to: '/services', label: tr('الخدمات', 'Services') },
    { to: '/search', label: tr('الشركات', 'Companies') },
    { to: '/market', label: tr('صلّح Market', 'Sallah Market'), market: true },
    { to: '/how-it-works', label: tr('كيف يعمل؟', 'How it works') },
    { to: '/about', label: tr('عن المنصة', 'About') },
    { to: '/contact', label: tr('تواصل معنا', 'Contact') },
  ];
}

function UserMenu() {
  const { user, logout } = useAuth();
  const { tr } = useI18n();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const close = (e) => !ref.current?.contains(e.target) && setOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const items = [
    user.role === 'admin' && { to: '/admin', icon: ShieldCheck, label: tr('لوحة الإدارة', 'Admin panel') },
    user.role === 'company' && { to: homeFor(user), icon: Building2, label: tr('لوحة الشركة', 'Company dashboard') },
    user.role === 'company' && { to: '/market/seller', icon: Store, label: tr('لوحة البائع في Market', 'Market seller dashboard') },
    user.role !== 'admin' && { to: '/market/orders', icon: ClipboardList, label: tr('طلبات Market', 'Market orders') },
    user.role !== 'admin' && { to: '/market/messages', icon: MessagesSquare, label: tr('رسائل Market', 'Market messages') },
    user.role === 'admin' && { to: '/admin/market', icon: Store, label: tr('إدارة السوق', 'Market management') },
    { to: '/account', icon: LayoutDashboard, label: tr('حسابي', 'My account') },
    { to: '/account/profile', icon: User, label: tr('الملف الشخصي', 'Profile') },
  ].filter(Boolean);

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-2 rounded-xl px-2 py-1.5 hover:bg-slate-100"
        aria-expanded={open}
        aria-haspopup="menu"
      >
        <span className="flex size-9 items-center justify-center rounded-full bg-brand-100 font-bold text-brand-700">{user.name.slice(0, 1)}</span>
        <span className="hidden max-w-32 truncate text-sm font-semibold md:block">{user.name}</span>
      </button>
      {open && (
        <div role="menu" className="absolute end-0 top-full z-40 mt-2 w-60 overflow-hidden rounded-2xl border border-slate-200 bg-white py-2 shadow-lg">
          <div className="border-b border-slate-100 px-4 pb-2">
            <p className="truncate font-semibold">{user.name}</p>
            <p className="ltr truncate text-sm text-slate-500">{user.email}</p>
          </div>
          {items.map((it) => (
            <Link key={it.to} to={it.to} role="menuitem" onClick={() => setOpen(false)} className="flex items-center gap-3 px-4 py-2.5 text-[15px] hover:bg-slate-50">
              <it.icon className="size-4.5 text-slate-500" /> {it.label}
            </Link>
          ))}
          <button
            type="button"
            role="menuitem"
            onClick={async () => {
              setOpen(false);
              await logout();
              navigate('/');
            }}
            className="flex w-full items-center gap-3 border-t border-slate-100 px-4 py-2.5 text-[15px] text-red-600 hover:bg-red-50"
          >
            <LogOut className="size-4.5" /> {tr('تسجيل الخروج', 'Sign out')}
          </button>
        </div>
      )}
    </div>
  );
}

export default function Header() {
  const { tr, locale, setLocale, isAr } = useI18n();
  const { user } = useAuth();
  const nav = useNavItems();
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();
  const Chevron = isAr ? ChevronLeft : ChevronRight;

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  const langButton = (
    <button
      type="button"
      onClick={() => setLocale(locale === 'ar' ? 'en' : 'ar')}
      className="flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100"
      aria-label={tr('تغيير اللغة إلى الإنجليزية', 'Switch language to Arabic')}
    >
      <Languages className="size-4.5" />
      {locale === 'ar' ? 'EN' : 'ع'}
    </button>
  );

  return (
    <header className="sticky top-0 z-30 bg-white/90 backdrop-blur">
      <div className="container-page flex h-16 items-center gap-4">
        <Logo />
        <nav className="ms-4 hidden items-center gap-1 lg:flex" aria-label={tr('القائمة الرئيسية', 'Main menu')}>
          {nav.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              end={n.end}
              className={({ isActive }) =>
                n.market
                  ? cx('flex items-center gap-1.5 rounded-lg px-3 py-2 text-[15px] font-semibold transition', isActive ? 'bg-ink-700 text-white' : 'bg-ink-50 text-ink-700 hover:bg-ink-100')
                  : cx('rounded-lg px-3 py-2 text-[15px] font-medium transition', isActive ? 'bg-brand-50 text-brand-800' : 'text-slate-700 hover:bg-stone-100')
              }
            >
              {n.market && <Store className="size-4" aria-hidden="true" />}
              {n.label}
            </NavLink>
          ))}
        </nav>

        <div className="ms-auto flex items-center gap-1.5">
          <span className="hidden sm:block">{langButton}</span>
          {user ? (
            <>
              {/* زر ظاهر لحساب المالك بدل إخفاء لوحة الإدارة داخل قائمة الحساب */}
              {user.role === 'admin' && (
                <Button size="sm" variant="dark" to="/admin" className="hidden sm:inline-flex">
                  <ShieldCheck className="size-4" /> {tr('لوحة الإدارة', 'Admin panel')}
                </Button>
              )}
              <Link to="/account/notifications" className="relative rounded-lg p-2 text-slate-600 hover:bg-slate-100" aria-label={tr('الإشعارات', 'Notifications')}>
                <Bell className="size-5.5" />
                {user.unreadNotifications > 0 && (
                  <span className="absolute -top-0.5 end-0 flex min-w-5 items-center justify-center rounded-full bg-red-500 px-1 text-[11px] font-bold text-white">
                    {user.unreadNotifications > 9 ? '9+' : user.unreadNotifications}
                  </span>
                )}
              </Link>
              <UserMenu />
            </>
          ) : (
            <div className="hidden items-center gap-2 sm:flex">
              <Button variant="ghost" to="/login">{tr('تسجيل الدخول', 'Sign in')}</Button>
              <Button to="/register?type=company">{tr('سجّل شركتك', 'List your company')}</Button>
            </div>
          )}
          <button
            type="button"
            className="rounded-lg p-2 text-slate-700 hover:bg-slate-100 lg:hidden"
            onClick={() => setMobileOpen((o) => !o)}
            aria-expanded={mobileOpen}
            aria-label={tr('القائمة', 'Menu')}
          >
            {mobileOpen ? <X className="size-6" /> : <Menu className="size-6" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="border-t border-slate-200 bg-white lg:hidden">
          <nav className="container-page flex flex-col py-2" aria-label={tr('القائمة الرئيسية', 'Main menu')}>
            {nav.map((n) => (
              <NavLink
                key={n.to}
                to={n.to}
                end={n.end}
                className={({ isActive }) =>
                  cx('flex items-center justify-between rounded-xl px-3 py-3 text-base font-medium', n.market ? 'bg-ink-700 text-white' : isActive ? 'bg-brand-50 text-brand-700' : 'text-slate-800')
                }
              >
                <span className="flex items-center gap-2">{n.market && <Store className="size-4.5" aria-hidden="true" />}{n.label}</span>
                <Chevron className="size-4 text-slate-400" />
              </NavLink>
            ))}
            {user?.role === 'admin' && (
              <Link to="/admin" className="mt-1 flex items-center justify-between rounded-xl bg-slate-900 px-3 py-3 text-base font-semibold text-white">
                <span className="flex items-center gap-2"><ShieldCheck className="size-4.5" aria-hidden="true" />{tr('لوحة الإدارة', 'Admin panel')}</span>
                <Chevron className="size-4 text-white/60" />
              </Link>
            )}
            <div className="mt-2 flex items-center justify-between border-t border-slate-100 pt-3">
              {langButton}
              {!user && (
                <div className="flex gap-2">
                  <Button variant="secondary" size="sm" to="/login">{tr('تسجيل الدخول', 'Sign in')}</Button>
                  <Button size="sm" to="/register?type=company">{tr('سجّل شركتك', 'List your company')}</Button>
                </div>
              )}
            </div>
          </nav>
        </div>
      )}
      <SaduBand className="h-1.5" />
    </header>
  );
}
