import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Menu, X, Bell, LogOut, User, LayoutDashboard, Languages, Building2, ShieldCheck, Store, ClipboardList, MessagesSquare, Moon, Sun, ChevronDown, Home, Wrench, Search, HelpCircle, Info, Mail, Lightbulb, Briefcase, Siren, BookOpen, HardHat, Calculator, Users, Gift, LifeBuoy, Heart } from 'lucide-react';
import Logo from './Logo.jsx';
import InstallApp from './InstallApp.jsx';
import { Button, cx } from './ui.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useAuth, useHideBusiness, homeFor } from '../lib/auth.jsx';
import { useTheme } from '../lib/theme.js';
import { UserAvatar } from './ProfileCard.jsx';

/*
  الهيدر: شريط واحد عائم —
    [الشعار] [الرئيسية] [الخدمات] [الشركات] [للشركات]   ( فزعة ماركت في المنتصف )   [الأسئلة الشائعة] [المزيد ▾ عن المنصة…] [أدوات الحساب]
  الشاشات الكبيرة (xl فأكبر): القائمة كاملة + مؤشر ينزلق بنعومة بين العناصر.
  الجوال والتابلت: الشعار، فزعة ماركت في المنتصف، وزر القائمة — حتى لا تتزاحم العناصر أو تتداخل.
*/
function useNav(customer, hideBusiness) {
  const { tr } = useI18n();
  const services = { to: '/services', label: tr('الخدمات', 'Services'), icon: Wrench };
  const companies = { to: '/search', label: tr('الشركات', 'Companies'), icon: Search };
  return {
    // العميل: طلباته أول شي، ثم الخدمات والشركات — بدون «للشركات» (الشعار يرجّعه للرئيسية)
    start: customer
      ? [{ to: '/account/requests', label: tr('طلباتي', 'My requests'), icon: ClipboardList }, services, companies]
      : [
          { to: '/', label: tr('الرئيسية', 'Home'), icon: Home, end: true },
          services,
          companies,
          ...(hideBusiness ? [] : [{ to: '/business', label: tr('للشركات', 'For businesses'), icon: Briefcase }]),
        ],
    // فزعة ماركت سوق بين المنشآت — العميل ما يشوفه (طلب المالك 2026-11-28)
    market: hideBusiness ? null : { to: '/market', label: tr('فزعة ماركت', 'Fazaa Market'), icon: Store },
    // الأسئلة الشائعة، وبجانبها "المزيد" وفيه: عن المنصة، كيف تعمل، تواصل معنا
    end: [{ to: '/faq', label: tr('الأسئلة الشائعة', 'FAQ'), icon: HelpCircle }],
    more: [
      { to: '/now', label: tr('فزعة الآن (طوارئ)', 'Fazaa Now (emergency)'), icon: Siren },
      { to: '/help', label: tr('مركز المساعدة', 'Help center'), icon: LifeBuoy },
      { to: '/deals', label: tr('عروض الحي', 'Neighborhood deals'), icon: Users },
      { to: '/gift', label: tr('أهدِ خدمة 🎁', 'Gift a service 🎁'), icon: Gift },
      { to: '/ask', label: tr('اسأل فني', 'Ask a pro'), icon: MessagesSquare },
      { to: '/price-calculator', label: tr('حاسبة السعر', 'Price calculator'), icon: Calculator },
      { to: '/tips', label: tr('نصائح فزعة', 'Fazaa tips'), icon: BookOpen },
      { to: '/about', label: tr('عن المنصة', 'About'), icon: Info },
      { to: '/how-it-works', label: tr('كيف تعمل فزعة؟', 'How it works'), icon: Lightbulb },
      { to: '/contact', label: tr('تواصل معنا', 'Contact'), icon: Mail },
    ],
  };
}

const isActivePath = (pathname, item) => (item.end ? pathname === item.to : pathname === item.to || pathname.startsWith(`${item.to}/`));

const WIDE = '(min-width: 1280px)';
/** الشاشة عريضة (xl)؟ — يتحدث لو تغيّر عرض النافذة */
function useWide() {
  const [wide, setWide] = useState(() => typeof window !== 'undefined' && window.matchMedia(WIDE).matches);
  useEffect(() => {
    const mq = window.matchMedia(WIDE);
    const on = () => setWide(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return wide;
}

/** موضع العنصر داخل صف الهيدر بدون تأثير الحركات (transform) — حتى لا يقفز المؤشر أثناء حركة الدخول */
function offsetWithin(el, container) {
  let x = 0;
  let y = 0;
  let node = el;
  while (node && node !== container) {
    x += node.offsetLeft;
    y += node.offsetTop;
    node = node.offsetParent;
  }
  return node === container ? { x, y, w: el.offsetWidth, h: el.offsetHeight } : null;
}

/** يغلق القائمة المنسدلة عند الضغط خارجها أو Escape */
function useDismiss(open, setOpen) {
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => !ref.current?.contains(e.target) && setOpen(false);
    const esc = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open, setOpen]);
  return ref;
}

export function ThemeToggle({ className }) {
  const { isDark, toggle } = useTheme();
  const { tr } = useI18n();
  const label = isDark ? tr('الوضع النهاري', 'Light mode') : tr('الوضع الليلي', 'Dark mode');
  return (
    <button type="button" onClick={toggle} className={cx('header-tool relative', className)} aria-label={label} title={label}>
      <Sun className={cx('absolute size-[18px] transition duration-500', isDark ? 'rotate-0 scale-100 opacity-100' : '-rotate-90 scale-50 opacity-0')} />
      <Moon className={cx('absolute size-[18px] transition duration-500', isDark ? 'rotate-90 scale-50 opacity-0' : 'rotate-0 scale-100 opacity-100')} />
    </button>
  );
}

const LANGS = [
  ['ar', 'عربي'],
  ['en', 'English'],
  ['ur', 'اردو'],
];
export function LangButton() {
  const { tr, locale, setLocale } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <div className="relative" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setOpen(false)} onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}>
      <button type="button" onClick={() => setOpen((v) => !v)} className="header-tool text-sm font-semibold" aria-haspopup="menu" aria-expanded={open} aria-label={tr('غيّر اللغة', 'Change language')}>
        <Languages className="size-[18px]" />
        {{ ar: 'ع', en: 'EN', ur: 'اردو' }[locale]}
      </button>
      {open && (
        <div role="menu" className="absolute end-0 top-full z-50 mt-2 min-w-36 rounded-2xl bg-[var(--surface)] p-1.5 shadow-[var(--shadow-card)] ring-1 ring-[var(--line)]">
          {LANGS.map(([code, label]) => (
            <button
              key={code}
              type="button"
              role="menuitemradio"
              aria-checked={locale === code}
              lang={code}
              onClick={() => { setLocale(code); setOpen(false); }}
              className={cx('block w-full rounded-xl px-3 py-2 text-start text-[0.9375rem] font-semibold hover:bg-[var(--mist)]', locale === code && 'text-brand-700')}
            >
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function UserMenu() {
  const { user, logout } = useAuth();
  const { tr } = useI18n();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const ref = useDismiss(open, setOpen);

  const items = [
    user.role === 'admin' && { to: '/admin', icon: ShieldCheck, label: tr('لوحة الإدارة', 'Admin panel') },
    user.role === 'company' && { to: homeFor(user), icon: Building2, label: tr('لوحة الشركة', 'Company dashboard') },
    user.role === 'company' && { to: '/market/seller', icon: Store, label: tr('لوحة البائع في الماركت', 'Market seller dashboard') },
    user.role === 'staff' && { to: '/team', icon: HardHat, label: tr('مهامي', 'My jobs') },
    !['admin', 'staff', 'customer'].includes(user.role) && { to: '/market/orders', icon: ClipboardList, label: tr('طلبات الماركت', 'Market orders') },
    !['admin', 'staff', 'customer'].includes(user.role) && { to: '/market/messages', icon: MessagesSquare, label: tr('رسائل الماركت', 'Market messages') },
    user.role === 'admin' && { to: '/admin/market', icon: Store, label: tr('إدارة الماركت', 'Market management') },
    // "حسابي" (طلباتي والمحفوظة) للعملاء فقط — حساب الشركة له لوحة الشركة
    user.role === 'customer' && { to: '/account', icon: LayoutDashboard, label: tr('حسابي', 'My account') },
    { to: '/account/notifications', icon: Bell, label: tr('الإشعارات', 'Notifications'), badge: user.unreadNotifications },
    { to: '/account/profile', icon: User, label: user.role === 'customer' ? tr('الملف الشخصي', 'Profile') : tr('إعدادات الحساب', 'Account settings') },
  ].filter(Boolean);

  return (
    <div className="relative" ref={ref}>
      <button type="button" onClick={() => setOpen((o) => !o)} className="flex items-center rounded-full p-0.5 transition hover:bg-slate-100" aria-expanded={open} aria-haspopup="menu" aria-label={tr('قائمة الحساب', 'Account menu')}>
        <UserAvatar user={user} />
      </button>
      {open && (
        <div role="menu" className="animate-pop absolute end-0 top-full z-40 mt-3 w-64 overflow-hidden rounded-2xl border border-slate-200 bg-white py-2 shadow-xl">
          <div className="border-b border-slate-100 px-4 pb-2">
            <p className="truncate font-semibold text-slate-900">{user.name}</p>
            <p className="ltr truncate text-sm text-slate-500">{user.email}</p>
          </div>
          {items.map((it, i) => (
            <Link key={it.to} to={it.to} role="menuitem" onClick={() => setOpen(false)} className="menu-item flex items-center gap-3 px-4 py-2.5 text-[0.9375rem] transition hover:bg-slate-50" style={{ '--i': i }}>
              <it.icon className="size-4.5 text-slate-500" /> <span className="flex-1">{it.label}</span>
              {it.badge > 0 && <span className="rounded-full bg-red-600 px-1.5 text-xs font-bold text-white">{it.badge > 9 ? '9+' : it.badge}</span>}
            </Link>
          ))}
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              navigate('/');
              logout();
            }}
            className="flex w-full items-center gap-3 border-t border-slate-100 px-4 py-2.5 text-[0.9375rem] text-red-600 transition hover:bg-red-50"
          >
            <LogOut className="size-4.5" /> {tr('تسجيل الخروج', 'Sign out')}
          </button>
        </div>
      )}
    </div>
  );
}

/** قائمة "المزيد": الأسئلة الشائعة، عن المنصة، تواصل (وكيف يعمل في الشاشات الأصغر) */
function MoreMenu({ items, setRef, active, onPick }) {
  const { tr } = useI18n();
  const [open, setOpen] = useState(false);
  const ref = useDismiss(open, setOpen);
  const { pathname } = useLocation();
  useEffect(() => setOpen(false), [pathname]);
  return (
    <div className="relative" ref={ref}>
      <button ref={setRef} type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="menu" className={cx('nav-pill', active && 'nav-pill-active')}>
        {tr('المزيد', 'More')} <ChevronDown className={cx('size-4 transition duration-300', open && 'rotate-180')} aria-hidden="true" />
      </button>
      {open && (
        <div role="menu" className="animate-pop absolute end-0 top-full z-40 mt-3 w-56 overflow-hidden rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl">
          {items.map((it, i) => (
            <NavLink
              key={it.to}
              to={it.to}
              role="menuitem"
              onClick={onPick}
              style={{ '--i': i }}
              className={({ isActive }) => cx('menu-item flex items-center gap-3 rounded-xl px-3 py-2.5 text-[0.9375rem] transition', isActive ? 'bg-brand-50 font-semibold text-brand-800' : 'hover:bg-slate-50')}
            >
              <it.icon className="size-4.5 text-slate-500" aria-hidden="true" /> {it.label}
            </NavLink>
          ))}
        </div>
      )}
    </div>
  );
}

/** خلية في قائمة الجوال */
function MenuCell({ item, idx, market }) {
  return (
    <NavLink
      to={item.to}
      end={item.end}
      style={{ '--i': idx }}
      className={({ isActive }) =>
        cx(
          'menu-item flex items-center gap-2.5 rounded-xl px-3 py-3 text-[0.9375rem] font-semibold transition',
          market ? 'col-span-2 justify-center bg-[color-mix(in_oklab,var(--market-glow)_20%,white)] text-[color-mix(in_oklab,var(--market)_72%,black)] dark:bg-[#161b1f] dark:text-white' : isActive ? 'bg-brand-600 text-white' : 'bg-slate-50 text-slate-800 hover:bg-slate-100'
        )
      }
    >
      <item.icon className={cx('size-[18px] shrink-0', market && 'text-[var(--market)] dark:text-[var(--market-glow)]')} aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate">{item.label}</span>
      {item.badge > 0 && <span className="rounded-full bg-red-600 px-1.5 text-xs font-bold text-white">{item.badge > 9 ? '9+' : item.badge}</span>}
    </NavLink>
  );
}

/** قائمة الجوال للعميل: قسمين واضحين — «طلباتي وحسابي» و«الخدمات والشركات» — والباقي روابط صغيرة تحت */
function CustomerMobileMenu() {
  const { tr } = useI18n();
  const { user } = useAuth();
  const mine = [
    { to: '/account/requests', label: tr('طلباتي', 'My requests'), icon: ClipboardList },
    { to: '/account', label: tr('حسابي', 'My account'), icon: LayoutDashboard, end: true },
    { to: '/account/favorites', label: tr('شركاتي', 'My companies'), icon: Heart },
    { to: '/account/notifications', label: tr('الإشعارات', 'Notifications'), icon: Bell, badge: user.unreadNotifications },
  ];
  const find = [
    { to: '/services', label: tr('الخدمات', 'Services'), icon: Wrench },
    { to: '/search', label: tr('الشركات', 'Companies'), icon: Search },
    { to: '/now', label: tr('فزعة الآن', 'Fazaa Now'), icon: Siren },
    { to: '/deals', label: tr('عروض الحي', 'Neighborhood deals'), icon: Users },
    { to: '/ask', label: tr('اسأل فني', 'Ask a pro'), icon: MessagesSquare },
    { to: '/price-calculator', label: tr('حاسبة السعر', 'Price calculator'), icon: Calculator },
  ];
  const small = [
    ['/faq', tr('الأسئلة الشائعة', 'FAQ')],
    ['/help', tr('مركز المساعدة', 'Help center')],
    ['/gift', tr('أهدِ خدمة', 'Gift a service')],
    ['/tips', tr('نصائح فزعة', 'Fazaa tips')],
    ['/about', tr('عن المنصة', 'About')],
  ];
  let idx = 0;
  const group = (id, title, items) => (
    <section aria-labelledby={id} className="col-span-2 grid grid-cols-2 gap-2">
      <p id={id} className="col-span-2 px-1 pt-1 text-xs font-bold tracking-wide text-slate-500">{title}</p>
      {items.map((it) => <MenuCell key={it.to} item={it} idx={idx++} />)}
    </section>
  );
  return (
    <>
      {group('menu-mine', tr('طلباتي وحسابي', 'My requests & account'), mine)}
      {group('menu-find', tr('الخدمات والشركات', 'Services & companies'), find)}
      <p className="col-span-2 flex flex-wrap gap-x-4 gap-y-1.5 px-1 pt-1 text-sm">
        {small.map(([to, label]) => <Link key={to} to={to} className="link text-slate-600">{label}</Link>)}
      </p>
    </>
  );
}

/** بحث سريع في منتصف هيدر العميل (مكان فزعة ماركت اللي ما يشوفه) */
export function HeaderSearch() {
  const { tr } = useI18n();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  return (
    <form
      role="search"
      className="header-search relative w-[26vw] max-w-[26rem] sm:w-[28vw] xl:w-[15vw] 2xl:w-[18vw]"
      onSubmit={(e) => {
        e.preventDefault();
        navigate(q.trim() ? `/search?q=${encodeURIComponent(q.trim())}` : '/search');
        setQ('');
      }}
    >
      <Search className="pointer-events-none absolute start-3 top-1/2 size-[1.125rem] -translate-y-1/2 text-slate-500" aria-hidden="true" />
      <input value={q} onChange={(e) => setQ(e.target.value)} type="search" enterKeyHint="search" maxLength={80} aria-label={tr('ابحث عن خدمة أو شركة', 'Search for a service or company')} placeholder={tr('ابحث', 'Search')} className="h-10 w-full rounded-full bg-[var(--mist)] pe-3 ps-10 text-[0.9375rem] text-slate-900 ring-1 ring-[var(--line)] placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-brand-500" />
    </form>
  );
}

export default function Header() {
  const { tr, locale } = useI18n();
  const { user } = useAuth();
  const customer = user?.role === 'customer';
  const hideBusiness = useHideBusiness();
  const nav = useNav(customer, hideBusiness);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const { pathname } = useLocation();

  // مؤشر الصفحة الحالية: يُوضع مباشرة أول مرة، ثم ينزلق بنعومة عند كل تنقل
  const rowRef = useRef(null);
  const refs = useRef({});
  const [indicator, setIndicator] = useState(null);
  const activePill = [...nav.start, ...nav.end].find((it) => isActivePath(pathname, it))?.to || null;
  const inMore = nav.more.some((it) => isActivePath(pathname, it));

  // snap = يقفز لمكانه الجديد بدون انزلاق (تغيير اللغة، تغيير المقاس، اكتمال تحميل الخط)
  const measure = useCallback(
    (snap = false) => {
      const row = rowRef.current;
      let key = activePill;
      let el = key && refs.current[key];
      // الصفحة الحالية من صفحات "المزيد" ← المؤشر على زر "المزيد"
      if (!el && inMore) {
        key = 'more';
        el = refs.current.more;
      }
      const pos = row && el && el.offsetParent !== null ? offsetWithin(el, row) : null;
      setIndicator((prev) => {
        if (!pos) return prev ? { ...prev, visible: false } : null;
        const same = prev?.visible && prev.key === key && prev.x === pos.x && prev.y === pos.y && prev.w === pos.w && prev.h === pos.h;
        return same ? prev : { key, ...pos, visible: true, glide: !snap && !!prev?.visible };
      });
    },
    [activePill, inMore]
  );

  const wide = useWide();

  // عند تغيير اللغة ينقلب الهيدر كله (يمين ↔ يسار): المؤشر يقفز لمكان الصفحة الحالية مباشرة بدل أن يبقى في مكانه القديم
  const lastLocale = useRef(locale);
  useLayoutEffect(() => {
    const switched = lastLocale.current !== locale;
    lastLocale.current = locale;
    if (wide) measure(switched);
  }, [measure, locale, wide]);

  // أي تغيير في مقاسات الهيدر وعناصره (خط اللغة الأخرى يكتمل تحميله، تغيير حجم النافذة، تسجيل الدخول) يعيد القياس
  useEffect(() => {
    if (!wide) return undefined;
    // كذا تغيير في نفس اللحظة = قياس واحد في الإطار الجاي
    let frame = 0;
    const snap = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        measure(true);
      });
    };
    window.addEventListener('resize', snap);
    document.fonts?.ready.then(snap);
    let ro;
    if (typeof ResizeObserver !== 'undefined' && rowRef.current) {
      ro = new ResizeObserver(snap);
      ro.observe(rowRef.current);
      // كل عناصر الهيدر: تغيّر عرض أي منها (مثل حرف "ع" لما يكتمل تحميل خطه) يحرك الروابط بجانبه
      for (const el of rowRef.current.querySelectorAll(':scope > div > *')) ro.observe(el);
      for (const el of Object.values(refs.current)) if (el) ro.observe(el);
    }
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', snap);
      ro?.disconnect();
    };
  }, [measure, locale, user, wide]);

  // "نزل شوي؟": علامة صغيرة مخفية أعلى الصفحة — لما تطلع من الشاشة يعني المستخدم نزل.
  // بدون مستمع تمرير (كان يجبر المتصفح يعيد حساب الصفحة كلها مع كل حركة إصبع)
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return undefined;
    const mark = document.createElement('div');
    mark.setAttribute('aria-hidden', 'true');
    mark.style.cssText = 'position:absolute;top:0;left:0;width:1px;height:9px;pointer-events:none;visibility:hidden';
    document.body.prepend(mark);
    const io = new IntersectionObserver(([e]) => setScrolled(!e.isIntersecting));
    io.observe(mark);
    return () => {
      io.disconnect();
      mark.remove();
    };
  }, []);

  useEffect(() => setMobileOpen(false), [pathname]);

  const setRef = (key) => (el) => {
    refs.current[key] = el;
  };
  // يبدأ المؤشر الانزلاق لحظة الضغط (قبل أن تكتمل الصفحة الجديدة) — إحساس فوري وسلس
  const glideTo = (key) => () => {
    const el = refs.current[key];
    const pos = rowRef.current && el ? offsetWithin(el, rowRef.current) : null;
    if (pos) setIndicator({ key, ...pos, visible: true, glide: true });
  };
  const marketActive = !!nav.market && isActivePath(pathname, nav.market);
  let i = 0; // ترتيب ظهور العناصر في المقدمة: الشعار، الرئيسية، الخدمات، الشركات، فزعة ماركت، ثم الباقي

  return (
    <header className={cx('site-header sticky top-0 z-30', scrolled && 'is-scrolled')}>
      <div className="mx-auto w-full max-w-[1400px] px-3 pt-2 sm:px-5 sm:pt-2.5">
        <div ref={rowRef} className={cx('header-bar', !nav.market && 'has-search', customer && 'is-customer')}>
          {indicator && (
            <span
              className={cx('nav-indicator pointer-events-none absolute hidden xl:block', !indicator.glide && 'no-glide')}
              style={{
                left: 0,
                top: '50%',
                transform: `translate(${indicator.x}px, -50%)`,
                width: indicator.w,
                height: indicator.h,
                opacity: indicator.visible ? 1 : 0,
              }}
              aria-hidden="true"
            />
          )}

          {/* البداية: الشعار + الرئيسية، الخدمات، الشركات، عن المنصة */}
          <div className="flex min-w-0 items-center gap-1">
            <span className="intro-item flex shrink-0 items-center px-1.5" style={{ '--i': i++ }}>
              <Logo />
            </span>
            <nav className="hidden items-center gap-0.5 xl:flex 2xl:gap-1" aria-label={tr('القائمة الرئيسية', 'Main menu')}>
              {nav.start.map((n) => (
                <NavLink key={n.to} ref={setRef(n.to)} to={n.to} end={n.end} onClick={glideTo(n.to)} style={{ '--i': i++ }} className={({ isActive }) => cx('intro-item nav-pill', isActive && 'nav-pill-active')}>
                  {n.label}
                </NavLink>
              ))}
            </nav>
          </div>

          {/* المنتصف: فزعة ماركت */}
          {nav.market ? (
            <NavLink to={nav.market.to} style={{ '--i': i++ }} className={cx('intro-item market-pill', marketActive && 'market-pill-active')}>  
              <span className="market-pill-icon"><nav.market.icon className="size-4" aria-hidden="true" /></span>  
              <span className="hidden sm:inline">{nav.market.label}</span>  
              <span className="sm:hidden">{tr('الماركت', 'Market')}</span>  
            </NavLink>
          ) : (
            <HeaderSearch />
          )}

          {/* النهاية: الأسئلة الشائعة والمزيد، ثم اللغة والوضع الليلي والحساب */}
          <div className="flex min-w-0 items-center justify-end gap-1">
            <nav className="hidden items-center gap-0.5 xl:flex 2xl:gap-1" aria-label={tr('روابط إضافية', 'More links')}>
              {nav.end.map((n) => (
                <NavLink key={n.to} ref={setRef(n.to)} to={n.to} onClick={glideTo(n.to)} style={{ '--i': i++ }} className={({ isActive }) => cx('intro-item nav-pill', isActive && 'nav-pill-active')}>
                  {n.label}
                </NavLink>
              ))}
              <span className="intro-item" style={{ '--i': i++ }}>
                <MoreMenu items={nav.more} setRef={setRef('more')} onPick={glideTo('more')} active={indicator?.key === 'more' && indicator.visible} />
              </span>
            </nav>
            <span className="mx-1 hidden h-6 w-px bg-slate-200 xl:block" aria-hidden="true" />

            <div className="intro-item flex items-center" style={{ '--i': i++ }}>
              <span className="flex items-center">
                <LangButton />
                <ThemeToggle />
              </span>
              {user && (
                <Link to="/account/notifications" className={'header-tool relative hidden sm:flex'} aria-label={tr('الإشعارات', 'Notifications')}>
                  <Bell className="size-5" />
                  {user.unreadNotifications > 0 && (
                    <span className="absolute top-0.5 end-0.5 flex min-w-5 items-center justify-center rounded-full bg-red-600 px-1 text-[0.6875rem] font-bold text-white">
                      {user.unreadNotifications > 9 ? '9+' : user.unreadNotifications}
                    </span>
                  )}
                </Link>
              )}
              {user && <UserMenu />}
            </div>

            {/* على الشاشات المتوسطة لوحة الإدارة موجودة في قائمة الحساب — الزر يظهر من 1536 فأكبر */}
            {user?.role === 'admin' && (
              <Button size="sm" variant="dark" to="/admin" className="intro-item hidden h-10 2xl:inline-flex" style={{ '--i': i++ }}>
                <ShieldCheck className="size-4" /> {tr('لوحة الإدارة', 'Admin panel')}
              </Button>
            )}
            {!user && (
              <div className="intro-item hidden items-center gap-1 xl:flex" style={{ '--i': i++ }}>
                <Link to="/login" className="nav-pill">{tr('دخول', 'Sign in')}</Link>
                <Button to="/register" className="h-10 px-4">{tr('إنشاء حساب', 'Sign up')}</Button>
              </div>
            )}

            <button
              type="button"
              className="intro-item header-tool shrink-0 text-slate-700 xl:hidden"
              style={{ '--i': i++ }}
              onClick={() => setMobileOpen((o) => !o)}
              aria-expanded={mobileOpen}
              aria-label={tr('القائمة', 'Menu')}
            >
              {mobileOpen ? <X className="size-5" /> : <Menu className="size-5" />}
            </button>
          </div>
        </div>
      </div>

      {/* قائمة الجوال والتابلت: تظهر تحت الشريط فوق المحتوى */}
      {mobileOpen && (
        <div className="mobile-menu px-3 pt-2 sm:px-5 xl:hidden">
          <nav className="mx-auto grid max-w-lg grid-cols-2 gap-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-xl" aria-label={tr('القائمة الرئيسية', 'Main menu')}>
            {customer ? (
              <CustomerMobileMenu />
            ) : (
              [...nav.start, nav.market, ...nav.end, ...nav.more].filter(Boolean).map((n, idx) => <MenuCell key={n.to} item={n} idx={idx} market={n === nav.market} />)
            )}
            {user?.role === 'admin' && (
              <Link to="/admin" className="menu-item col-span-2 flex items-center justify-center gap-2 rounded-xl bg-ink-900 px-3 py-3 font-semibold text-white" style={{ '--i': 9 }}>
                <ShieldCheck className="size-[18px]" aria-hidden="true" />
                {tr('لوحة الإدارة', 'Admin panel')}
              </Link>
            )}
            <div className="col-span-2 mt-1 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
              <span className="flex items-center gap-1">
                <LangButton />
                <ThemeToggle />
                <InstallApp compact />
              </span>
              {!user && (
                <div className="flex gap-2">
                  <Button variant="secondary" size="sm" to="/login">{tr('دخول', 'Sign in')}</Button>
                  <Button size="sm" to="/register">{tr('إنشاء حساب', 'Sign up')}</Button>
                </div>
              )}
            </div>
            {/* في التطبيق المثبّت الفوتر مخفي: الروابط القانونية هنا */}
            <p className="col-span-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-600">
              <Link to="/terms" className="link">{tr('الشروط والأحكام', 'Terms of use')}</Link>
              <Link to="/privacy" className="link">{tr('سياسة الخصوصية', 'Privacy policy')}</Link>
              <Link to="/contact" className="link">{tr('تواصل معنا', 'Contact us')}</Link>
            </p>
          </nav>
        </div>
      )}
    </header>
  );
}
