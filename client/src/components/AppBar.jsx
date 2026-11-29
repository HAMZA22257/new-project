import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, ArrowLeft, Bell, User } from 'lucide-react';
import { useI18n } from '../lib/i18n.jsx';
import { useAuth } from '../lib/auth.jsx';
import { useSite } from '../lib/site.jsx';
import Logo from './Logo.jsx';
import { HeaderSearch, LangButton, ThemeToggle } from './Header.jsx';
import { UserAvatar } from './ProfileCard.jsx';

/** اسم الصفحة من عنوانها (usePageTitle يكتب «الصفحة | فزعة») */
const pageTitle = (brand) => document.title.split(/\s[|—]\s/)[0].replace(brand, '').trim();

/**
 * الشريط العلوي في التطبيق المثبّت (بدل هيدر الموقع): مثل التطبيقات العادية —
 * الرئيسية: الشعار + خانة البحث + صورة الحساب، وباقي الصفحات: سهم رجوع + اسم الصفحة.
 */
export default function AppBar() {
  const { tr, isRtl } = useI18n();
  const { user } = useAuth();
  const { brandName } = useSite();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const home = pathname === '/';
  const [title, setTitle] = useState('');

  useEffect(() => {
    // العنوان يتحدّث بعد ما تحمّل الصفحة: نراقب وسم <title>
    const read = () => setTitle(pageTitle(brandName || 'فزعة'));
    read();
    const el = document.querySelector('title');
    const mo = el ? new MutationObserver(read) : null;
    mo?.observe(el, { childList: true, characterData: true, subtree: true });
    return () => mo?.disconnect();
  }, [pathname, brandName]);

  const Back = isRtl ? ArrowRight : ArrowLeft;
  const unread = user?.unreadNotifications || 0;
  const back = () => (window.history.length > 1 ? navigate(-1) : navigate('/'));

  return (
    <header className="site-header app-bar sticky top-0 z-30">
      <div className="flex h-full items-center gap-2.5 px-3">
        {home ? (
          <>
            <span className="flex shrink-0 items-center">
              <Logo className="h-8" />
            </span>
            <HeaderSearch />
            <span className="flex shrink-0 items-center">
              <LangButton />
              <ThemeToggle />
            </span>
            {user ? (
              <Link to="/account" className="relative shrink-0 rounded-full" aria-label={tr(`حسابي${unread ? ` (${unread})` : ''}`, `My account${unread ? ` (${unread})` : ''}`)}>
                <UserAvatar user={user} />
                {unread > 0 && <span className="absolute -end-0.5 -top-0.5 size-2.5 rounded-full bg-rose-600" aria-hidden="true" />}
              </Link>
            ) : (
              <Link to="/login" className="app-bar-btn shrink-0" aria-label={tr('دخول', 'Sign in')}>
                <User className="size-[22px]" />
              </Link>
            )}
          </>
        ) : (
          <>
            <button type="button" onClick={back} className="app-bar-btn" aria-label={tr('رجوع', 'Back')}>
              <Back className="size-6" />
            </button>
            {/* مو h1: الصفحة نفسها فيها عنوانها الرئيسي */}
            <span className="min-w-0 flex-1 truncate text-[1.0625rem] font-bold">{title}</span>
            {user && (
              <Link to="/account/notifications" className="app-bar-btn relative" aria-label={tr(`الإشعارات${unread ? ` (${unread})` : ''}`, `Notifications${unread ? ` (${unread})` : ''}`)}>
                <Bell className="size-[22px]" />
                {unread > 0 && <span className="absolute end-1 top-1 flex min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[0.625rem] font-bold text-white">{unread > 99 ? '99+' : unread}</span>}
              </Link>
            )}
          </>
        )}
      </div>
    </header>
  );
}
