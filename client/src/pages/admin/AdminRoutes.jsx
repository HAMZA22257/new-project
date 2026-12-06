import { Suspense, useState } from 'react';
import { Link, Routes, Route } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { UserCog, LayoutDashboard, Building2, Users, Tags, MapPin, Flag, Star, ClipboardList, Mail, History, ShieldAlert, MessageSquareWarning, TrendingUp, TrendingDown, Palette, CreditCard, PlugZap, Wallet, Store, BookOpen, AlertOctagon, DatabaseBackup, Gauge, TicketPercent } from 'lucide-react';

import { BarChart, DashboardShell } from '../../components/Dashboard.jsx';
import { Alert, Button, ErrorAlert, PageLoader, StatCard, cx } from '../../components/ui.jsx';
// كل قسم من لوحة الإدارة يتحمّل لوحده لما تفتحه (بدل ملف واحد كبير) — يفتح أسرع
// صفحات الإدارة: تتحمّل بالدور في الخلفية، والتنقل بينها فوري (lib/lazyPage.jsx)
const loadAdminSite = () => import('./AdminSite.jsx');
const loadAdminMarket = () => import('./AdminMarket.jsx');
const loadAdminBilling = () => import('./AdminBilling.jsx');
const loadAdminCoupons = () => import('./AdminCoupons.jsx');
const loadAdminFraud = () => import('./AdminFraud.jsx');
const loadChatWatch = () => import('./AdminChatWatch.jsx');
const loadRequestDetail = () => import('../../components/RequestDetail.jsx');
const loadAdminSystem = () => import('./AdminSystem.jsx');
const named = (loader, name) => page(loader, name);
const loadArticles = () => import('./AdminArticles.jsx');
const loadCompanies = () => import('./AdminCompanies.jsx');
const loadCatalog = () => import('./AdminCatalog.jsx');
const loadLists = () => import('./AdminLists.jsx');
const AdminArticles = named(loadArticles, 'AdminArticles');
const AdminArticle = named(loadArticles, 'AdminArticle');
const AdminSite = page(loadAdminSite);
const AdminMarket = page(loadAdminMarket);
const AdminBilling = page(loadAdminBilling);
const AdminCoupons = page(loadAdminCoupons);
const AdminFraud = page(loadAdminFraud);
const AdminChatWatch = page(loadChatWatch);
const AdminRequestDetail = page(loadRequestDetail);
const AdminSystem = page(loadAdminSystem);
const loadOps = () => import('./AdminOps.jsx');
const AdminErrors = named(loadOps, 'AdminErrors');
const AdminBackups = named(loadOps, 'AdminBackups');
const AdminPerformance = named(loadOps, 'AdminPerformance');
const WeeklyInsights = named(loadOps, 'WeeklyInsights');
const FunnelCard = named(loadOps, 'FunnelCard');
const CoverageCard = named(loadOps, 'CoverageCard');
const AdminAssistants = page(() => import('./AdminAssistants.jsx'));
const IdentityQueue = named(loadOps, 'IdentityQueue');
const CrDisputeQueue = named(loadOps, 'CrDisputeQueue');
const AdminCompanies = named(loadCompanies, 'AdminCompanies');
const AdminCompany = named(loadCompanies, 'AdminCompany');
const AdminCatalog = named(loadCatalog, 'AdminCatalog');
const AdminCities = named(loadCatalog, 'AdminCities');
const AdminUsers = named(loadLists, 'AdminUsers');
const AdminUser = named(loadLists, 'AdminUser');
const AdminReports = named(loadLists, 'AdminReports');
const AdminReviews = named(loadLists, 'AdminReviews');
const AdminRequests = named(loadLists, 'AdminRequests');
const AdminMessages = named(loadLists, 'AdminMessages');
const AdminAudit = named(loadLists, 'AdminAudit');
import NotFound from '../NotFound.jsx';
import { useI18n } from '../../lib/i18n.jsx';
import { useAuth } from '../../lib/auth.jsx';
import { useSite } from '../../lib/site.jsx';
import { get } from '../../lib/api.js';
import { formatDateTime, formatNumber, formatPrice } from '../../lib/format.js';
import { usePageTitle } from '../../lib/usePageTitle.js';
import { page, usePreload } from '../../lib/lazyPage.jsx';

function Growth({ label, g }) {
  const { tr, locale } = useI18n();
  const change = (cur, prev) => (prev === 0 ? (cur > 0 ? 100 : 0) : Math.round(((cur - prev) / prev) * 100));
  const rows = [
    [tr('اليوم', 'Today'), g.today, null],
    [tr('هذا الأسبوع', 'This week'), g.week, change(g.week, g.prevWeek)],
    [tr('هذا الشهر', 'This month'), g.month, change(g.month, g.prevMonth)],
  ];
  return (
    <div className="card p-5">
      <h3 className="font-bold">{label}</h3>
      <dl className="mt-3 space-y-2">
        {rows.map(([name, value, pct]) => (
          <div key={name} className="flex items-center justify-between text-[0.9375rem]">
            <dt className="text-slate-600">{name}</dt>
            <dd className="flex items-center gap-2 font-bold tabular-nums">
              {formatNumber(value, locale)}
              {pct != null && (
                <span className={cx('flex items-center gap-0.5 text-xs font-semibold', pct >= 0 ? 'text-emerald-700' : 'text-red-600')} dir="ltr">
                  {pct >= 0 ? <TrendingUp className="size-3.5" /> : <TrendingDown className="size-3.5" />}
                  {pct > 0 ? '+' : ''}{pct}%
                </span>
              )}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** بحث موحد في لوحة الإدارة: أي مستخدم أو شركة أو طلب من مكان واحد */
function AdminSearch() {
  const { tr } = useI18n();
  const [q, setQ] = useState('');
  const term = q.trim();
  const { data } = useQuery({ queryKey: ['admin-search', term], queryFn: () => get(`/admin/search?q=${encodeURIComponent(term)}`), enabled: term.length >= 2, staleTime: 30_000 });
  const rows = data ? [
    ...data.requests.map((r) => ({ key: `r${r.ref}`, to: `/admin/requests/${r.ref}`, label: r.ref, hint: tr('طلب', 'Request') })),
    ...data.companies.map((c) => ({ key: `c${c.id}`, to: `/admin/companies/${c.id}`, label: c.name, hint: tr('شركة', 'Company') })),
    ...data.users.map((u) => ({ key: `u${u.id}`, to: `/admin/users/${u.id}`, label: u.name, hint: u.email })),
  ] : [];
  return (
    <div className="relative">
      <label className="block">
        <span className="sr-only">{tr('ابحث في كل شي', 'Search everything')}</span>
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr('ابحث: اسم، إيميل، جوال، شركة، سجل، أو رقم طلب…', 'Search: name, email, phone, company, CR or request number…')} className="input w-full" />
      </label>
      {term.length >= 2 && data && (
        <ul className="panel absolute inset-x-0 top-full z-20 mt-1 max-h-80 overflow-y-auto p-1">
          {rows.length ? rows.map((x) => (
            <li key={x.key}>
              <Link to={x.to} className="flex items-center justify-between gap-3 rounded-xl px-3 py-2 hover:bg-[var(--mist)]">
                <bdi className="truncate font-semibold">{x.label}</bdi>
                <span className="shrink-0 truncate text-xs text-slate-500">{x.hint}</span>
              </Link>
            </li>
          )) : <li className="px-3 py-2 text-sm text-slate-500">{tr('ما لقيت شي', 'Nothing found')}</li>}
        </ul>
      )}
    </div>
  );
}

const DAYS = [['الإثنين', 'Mon'], ['الثلاثاء', 'Tue'], ['الأربعاء', 'Wed'], ['الخميس', 'Thu'], ['الجمعة', 'Fri'], ['السبت', 'Sat'], ['الأحد', 'Sun']];
function Pulse() {
  const { tr, locale } = useI18n();
  const { data } = useQuery({ queryKey: ['admin-pulse'], queryFn: () => get('/admin/pulse'), staleTime: 5 * 60_000 });
  if (!data) return null;
  const grid = new Map(data.hours.map((x) => [`${x.d}-${x.h}`, x.n]));
  const max = Math.max(1, ...data.hours.map((x) => x.n));
  return (
    <section className="panel space-y-4 p-5 sm:p-6">
      <h2 className="font-sans text-lg font-bold">{tr('نبض المنصة (آخر 90 يوم)', 'Platform pulse (last 90 days)')}</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-2xl bg-[var(--mist)] p-4">
          <p className="text-sm text-slate-500">{tr('رضا العملاء (NPS)', 'Customer satisfaction (NPS)')}</p>
          <p className="text-2xl font-bold tabular-nums">{data.nps.score == null ? '—' : data.nps.score}</p>
          <p className="text-xs text-slate-500">{tr(`من ${formatNumber(data.nps.count, locale)} رد — فوق 30 ممتاز`, `from ${data.nps.count} answers — above 30 is great`)}</p>
        </div>
        <div className="rounded-2xl bg-[var(--mist)] p-4">
          <p className="text-sm text-slate-500">{tr('العمولة الضايعة المتوقعة', 'Estimated lost commission')}</p>
          <p className="text-2xl font-bold tabular-nums">{formatNumber(data.lost.commission, locale)} {tr('ريال', 'SAR')}</p>
          <p className="text-xs text-slate-500">{tr(`${formatNumber(data.lost.requests, locale)} طلب فيه عرض سعر ومحادثة طويلة وانلغى بدون دفع داخل فزعة`, `${data.lost.requests} quoted, long-chat requests cancelled without paying in Fazaa`)}</p>
        </div>
      </div>
      {data.ab?.length > 0 && (
        <div>
          <p className="mb-2 text-sm font-semibold">{tr('تجارب النسختين (A/B)', 'A/B experiments')}</p>
          <ul className="space-y-1 text-sm">
            {data.ab.map((x) => (
              <li key={`${x.experiment}-${x.variant}`} className="flex flex-wrap gap-x-3 tabular-nums">
                <span className="font-mono">{x.experiment} · {x.variant.toUpperCase()}</span>
                <span className="text-slate-500">{tr(`شاف ${formatNumber(x.views, locale)} · ضغط ${formatNumber(x.converts, locale)}`, `${x.views} views · ${x.converts} clicks`)}</span>
                <span className="font-bold">{x.views ? `${((x.converts / x.views) * 100).toFixed(1)}%` : '—'}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div>
        <p className="mb-2 text-sm font-semibold">{tr('متى يطلب الناس؟ (اليوم × الساعة، بتوقيت السعودية)', 'When do people order? (day × hour, Saudi time)')}</p>
        <div className="overflow-x-auto">
          <table className="border-separate border-spacing-0.5 text-[0.625rem]" dir="ltr">
            <tbody>
              {DAYS.map(([ar, en], i) => (
                <tr key={en}>
                  <th className="pe-1 text-end font-semibold text-slate-500">{tr(ar, en)}</th>
                  {Array.from({ length: 24 }, (_, h) => {
                    const n = grid.get(`${i + 1}-${h}`) || 0;
                    return <td key={h} title={`${h}:00 — ${n}`} className="size-4 rounded-sm" style={{ background: n ? `color-mix(in srgb, var(--color-brand-600) ${Math.round(15 + (85 * n) / max)}%, transparent)` : 'var(--mist)' }} />;
                  })}
                </tr>
              ))}
              <tr>
                <th />
                {Array.from({ length: 24 }, (_, h) => <td key={h} className="text-center text-slate-500">{h % 6 === 0 ? h : ''}</td>)}
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

/** قائمة الإدارة: مجموعات بأسماء واضحة، وكل قسم معه سطر يشرح وش فيه، وعدّاد لما يكون فيه شي ينتظرك */
function useAdminNav() {
  const { tr } = useI18n();
  const { user } = useAuth();
  const { data } = useQuery({ queryKey: ['admin-stats'], queryFn: () => get('/admin/stats'), refetchInterval: 60_000, enabled: !user.mfaSetupRequired });
  const t = data?.totals || {};
  const q = data?.queue || {};
  const scopes = user.adminScopes;
  const allowed = (item) => !scopes || (item.scope !== 'owner' && (!item.scope || [].concat(item.scope).some((x) => scopes.includes(x))));
  const g = {
    home: tr('الرئيسية', 'Home'),
    act: tr('ينتظر قرارك', 'Needs your decision'),
    people: tr('الناس والطلبات', 'People & requests'),
    market: tr('فزعة ماركت', 'Fazaa Market'),
    money: tr('الفلوس', 'Money'),
    content: tr('محتوى الموقع', 'Site content'),
    tech: tr('الإعدادات التقنية', 'Technical'),
  };
  const nav = [
    { group: g.home, to: '/admin', end: true, label: tr('الملخص', 'Summary'), hint: tr('وش ينتظرك، أرقام اليوم، وكل أرقام الموقع', 'What needs you, today, and all site numbers'), icon: LayoutDashboard },
    { group: g.act, to: '/admin/companies', scope: 'companies', label: tr('الشركات وتوثيقها', 'Companies & verification'), hint: tr('طلبات تسجيل الشركات، وثائق السجل التجاري، الإيقاف والتفعيل', 'Sign-ups, CR documents, suspend and reactivate'), icon: Building2, badge: (t.companiesPending || 0) + (t.documentsPending || 0) },
    { group: g.act, to: '/admin/reports', scope: 'moderation', label: tr('بلاغات الناس', 'User reports'), hint: tr('شكاوى العملاء والشركات على حساب أو طلب أو تقييم', 'Complaints about an account, request or review'), icon: Flag, badge: t.reportsOpen },
    { group: g.act, to: '/admin/chat-flags', scope: 'moderation', label: tr('رسائل مشبوهة', 'Suspicious messages'), hint: tr('رسائل في المحادثات فيها رقم جوال أو احتيال أو سب، يكشفها النظام تلقائيًا', 'Chat messages with phone numbers, scams or abuse, caught automatically'), icon: MessageSquareWarning, badge: q.chatFlags },
    { group: g.act, to: '/admin/fraud', scope: 'owner', label: tr('حسابات مكررة', 'Duplicate accounts'), hint: tr('نفس الجوال أو نفس الجهاز على أكثر من حساب', 'Same phone or device on several accounts'), icon: ShieldAlert },
    { group: g.act, to: '/admin/reviews', scope: 'moderation', label: tr('التقييمات', 'Reviews'), hint: tr('تقييمات العملاء للشركات: إخفاء أو إظهار', 'Customer reviews: hide or show'), icon: Star },
    { group: g.act, to: '/admin/messages', scope: 'support', label: tr('رسائل «تواصل معنا»', 'Contact messages'), hint: tr('الرسائل اللي توصلنا من صفحة تواصل معنا، والرد عليها', 'Messages from the contact page, and replies'), icon: Mail, badge: t.messagesNew },
    { group: g.people, to: '/admin/requests', scope: 'support', label: tr('طلبات الخدمة', 'Service requests'), hint: tr('كل طلب من عميل لشركة: حالته، العروض، والمحادثة', 'Every customer request: status, quotes, chat'), icon: ClipboardList },
    { group: g.people, to: '/admin/users', scope: 'owner', label: tr('كل الحسابات', 'All accounts'), hint: tr('العملاء والشركات والفنيين: بياناتهم، إيقاف، حذف', 'Customers, companies, technicians: details, suspend, delete'), icon: Users },
    { group: g.market, to: '/admin/market', scope: ['finance', 'moderation'], label: tr('السوق (بيع وشراء)', 'Market (buy & sell)'), hint: tr('الإعلانات، طلبات الشراء، النزاعات، ومستحقات البائعين', 'Listings, orders, disputes and seller payouts'), icon: Store, badge: (q.marketListings || 0) + (q.marketFlags || 0) + (q.marketDisputes || 0) + (q.marketReports || 0) },
    { group: g.money, to: '/admin/billing', scope: 'finance', label: tr('الاشتراكات والمدفوعات', 'Subscriptions & payments'), hint: tr('باقات الشركات، فزعة بلس، العمولة، وتقرير الإيرادات بالشهر', 'Company plans, Plus, commission, monthly revenue'), icon: CreditCard },
    { group: g.money, to: '/admin/coupons', scope: 'finance', label: tr('أكواد الخصم', 'Discount codes'), hint: tr('أكواد خصم للعملاء وللشركات', 'Codes for customers and companies'), icon: TicketPercent },
    { group: g.content, to: '/admin/catalog', scope: 'content', label: tr('الخدمات وأقسامها', 'Services & categories'), hint: tr('الأقسام (سباكة، كهرباء…) والخدمات اللي تحتها وأسئلتها', 'Categories, services under them and their questions'), icon: Tags },
    { group: g.content, to: '/admin/cities', scope: 'content', label: tr('المدن والأحياء', 'Cities & areas'), hint: tr('المدن اللي يشتغل فيها الموقع', 'Cities the site covers'), icon: MapPin },
    { group: g.content, to: '/admin/site', scope: 'content', label: tr('شكل الموقع ونصوصه', 'Look & texts'), hint: tr('الشعار، الألوان، نصوص الصفحات، وضع الصيانة', 'Logo, colors, page texts, maintenance mode'), icon: Palette },
    { group: g.content, to: '/admin/articles', scope: 'content', label: tr('المقالات والنصائح', 'Articles & tips'), hint: tr('مقالات «نصائح فزعة» اللي تطلع للزوار', 'The “Fazaa tips” articles visitors read'), icon: BookOpen },
    { group: g.tech, to: '/admin/system', scope: 'owner', label: tr('الربط والإشعارات', 'Connections & notices'), hint: tr('الإيميل، الرسائل، واتساب، الدفع — وإرسال إشعار لكل المستخدمين', 'Email, SMS, WhatsApp, payments — and broadcast a notice'), icon: PlugZap },
    { group: g.tech, to: '/admin/assistants', scope: 'owner', label: tr('فريق الإدارة وصلاحياتهم', 'Admin team & permissions'), hint: tr('أضف شخص يساعدك وحدد الأقسام اللي يدخلها', 'Add a helper and choose what they can open'), icon: UserCog },
    { group: g.tech, to: '/admin/audit', scope: 'owner', label: tr('سجل العمليات', 'Audit log'), hint: tr('مين سوّى وش ومتى داخل لوحة الإدارة', 'Who did what, and when, in the admin panel'), icon: History },
    { group: g.tech, to: '/admin/errors', scope: 'owner', label: tr('أخطاء الموقع', 'Site errors'), hint: tr('أخطاء تقنية صارت للزوار أو الخادم', 'Technical errors visitors or the server hit'), icon: AlertOctagon, badge: q.errors },
    { group: g.tech, to: '/admin/backups', scope: 'owner', label: tr('النسخ الاحتياطي', 'Backups'), hint: tr('نسخة يومية تلقائية من البيانات، والاسترجاع', 'Automatic daily copy of the data, and restore'), icon: DatabaseBackup },
    { group: g.tech, to: '/admin/performance', label: tr('سرعة الموقع', 'Site speed'), hint: tr('كم ياخذ الموقع عشان يفتح عند الزوار', 'How fast pages open for visitors'), icon: Gauge },
  ].filter(allowed);
  return { nav, allowed, data };
}

/** خانة رقم صغيرة (أرقام اليوم) */
function Mini({ label, value, to }) {
  const { locale } = useI18n();
  const body = (
    <>
      <p className="text-sm text-slate-500">{label}</p>
      <p className="text-2xl font-bold tabular-nums">{typeof value === 'number' ? formatNumber(value, locale) : value}</p>
    </>
  );
  return to ? <Link to={to} className="block rounded-2xl bg-[var(--mist)] p-4 hover:ring-2 hover:ring-brand-200">{body}</Link> : <div className="rounded-2xl bg-[var(--mist)] p-4">{body}</div>;
}

function Section({ title, hint, children }) {
  return (
    <section className="space-y-3">
      <div>
        <h2 className="font-sans text-lg font-bold">{title}</h2>
        {hint && <p className="text-sm text-slate-500">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

function AdminHome() {
  const { tr, locale } = useI18n();
  usePageTitle(tr('لوحة الإدارة', 'Admin'));
  const { nav, allowed } = useAdminNav();
  const { data, isLoading, error } = useQuery({ queryKey: ['admin-stats'], queryFn: () => get('/admin/stats'), refetchInterval: 60_000 });
  if (isLoading) return <PageLoader />;
  if (error) return <ErrorAlert error={error} />;
  const t = data.totals;
  const q = data.queue;
  const d = data.today;
  const n = (v) => formatNumber(v, locale);
  const can = (to) => nav.some((x) => to.startsWith(x.to) && x.to !== '/admin');
  const backupOld = data.backup && (!data.backup.at || data.backup.failed || Date.now() - new Date(data.backup.at) > 2 * 86_400_000);
  const todo = [
    [t.companiesPending, '/admin/companies?status=pending', tr('شركات تنتظر التوثيق', 'Companies awaiting verification')],
    [t.documentsPending, '/admin/companies?status=pending', tr('وثائق سجل تجاري تنتظر مراجعتك', 'CR documents to review')],
    [t.reportsOpen, '/admin/reports', tr('بلاغات مفتوحة من الناس', 'Open user reports')],
    [q.chatFlags, '/admin/chat-flags', tr('رسائل مشبوهة في المحادثات', 'Suspicious chat messages')],
    [t.messagesNew, '/admin/messages', tr('رسائل جديدة من «تواصل معنا»', 'New contact messages')],
    [q.marketListings, '/admin/market/listings', tr('إعلانات في السوق تنتظر موافقتك', 'Market listings awaiting approval'), 'moderation'],
    [q.marketFlags, '/admin/market/flags', tr('نشاط مشبوه في السوق', 'Suspicious market activity'), 'finance'],
    [q.marketDisputes, '/admin/market/disputes', tr('نزاعات مفتوحة في السوق', 'Open market disputes'), 'finance'],
    [q.marketReports, '/admin/market/reports', tr('بلاغات في السوق', 'Market reports'), 'moderation'],
    [q.marketPayouts, '/admin/market/payouts', tr('مستحقات بائعين جاهزة للتحويل', 'Seller payouts ready to send'), 'finance'],
    [q.errors, '/admin/errors', tr('أخطاء تقنية ما انحلّت', 'Unresolved technical errors')],
  ].filter(([count, to, , scope]) => count > 0 && can(to) && (!scope || allowed({ scope })));
  const queuesBelow = (q.identity > 0 && allowed({ scope: 'moderation' })) || (q.crDisputes > 0 && allowed({ scope: 'companies' }));
  const groups = [...new Set(nav.map((x) => x.group))];

  return (
    <div className="space-y-8">
      <AdminSearch />

      <Section title={tr('ينتظر قرارك الآن', 'Needs your decision now')} hint={tr('اضغط على أي سطر يوديك للمكان اللي تتصرف منه.', 'Tap any line to go where you act on it.')}>
        {todo.length === 0 && !queuesBelow && !backupOld ? (
          <Alert tone="success">{tr('كل شي تمام، ما في شي ينتظرك.', 'All clear — nothing is waiting for you.')}</Alert>
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2">
            {todo.map(([count, to, label]) => (
              <li key={label}>
                <Link to={to} className="card flex items-center gap-3 p-4 hover:ring-2 hover:ring-brand-200">
                  <span className="min-w-9 rounded-full bg-red-600 px-2 py-0.5 text-center font-bold tabular-nums text-white">{n(count)}</span>
                  <span className="font-semibold">{label}</span>
                </Link>
              </li>
            ))}
            {backupOld && (
              <li>
                <Link to="/admin/backups" className="card flex items-center gap-3 p-4 hover:ring-2 hover:ring-brand-200">
                  <DatabaseBackup className="size-5 shrink-0 text-amber-600" />
                  <span className="font-semibold">{data.backup.failed ? tr('آخر نسخة احتياطية فشلت', 'The last backup failed') : tr('ما في نسخة احتياطية من أكثر من يومين', 'No backup in over two days')}</span>
                </Link>
              </li>
            )}
          </ul>
        )}
        <IdentityQueue />
        <CrDisputeQueue />
      </Section>

      <Section title={tr('اليوم بالأرقام', 'Today in numbers')} hint={tr('من الساعة 12 الليل بتوقيت السعودية.', 'Since midnight, Saudi time.')}>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Mini label={tr('حسابات جديدة', 'New accounts')} value={d.users} to={can('/admin/users') ? '/admin/users' : null} />
          <Mini label={tr('شركات سجّلت', 'Companies signed up')} value={d.companies} to={can('/admin/companies') ? '/admin/companies' : null} />
          <Mini label={tr('طلبات خدمة جديدة', 'New service requests')} value={d.requests} to={can('/admin/requests') ? '/admin/requests' : null} />
          <Mini label={tr('طلبات خلصت', 'Requests completed')} value={d.completed} />
          <Mini label={tr('تقييمات جديدة', 'New reviews')} value={d.reviews} to={can('/admin/reviews') ? '/admin/reviews' : null} />
          <Mini label={tr('طلبات شراء في السوق', 'Market orders')} value={d.marketOrders} />
          <Mini label={tr('إعلانات جديدة في السوق', 'New market listings')} value={d.marketListings} />
          {d.revenue != null && <Mini label={tr('دخل الاشتراكات اليوم', 'Subscription income today')} value={formatPrice(d.revenue, locale)} />}
        </div>
        {data.backup?.at && <p className="text-sm text-slate-500">{tr(`آخر نسخة احتياطية: ${formatDateTime(data.backup.at, locale)}`, `Last backup: ${formatDateTime(data.backup.at, locale)}`)}</p>}
      </Section>

      <Section title={tr('الموقع كامل', 'The whole site')} hint={tr('المجموع من أول يوم. اضغط على أي خانة تفتح القسم.', 'All-time totals. Tap a card to open its section.')}>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          {[
            ['/admin/users', <StatCard key="u" label={tr('كل الحسابات', 'All accounts')} value={n(t.users)} hint={tr(`${n(t.customers)} عميل، ${n(t.companyAccounts)} حساب شركة`, `${t.customers} customers, ${t.companyAccounts} business`)} icon={Users} />],
            ['/admin/companies', <StatCard key="c" label={tr('الشركات', 'Companies')} value={n(t.companies)} hint={tr(`${n(t.companiesVerified)} موثّقة، ${n(t.companiesPending)} تنتظر، ${n(t.companiesSuspended)} موقوفة`, `${t.companiesVerified} verified, ${t.companiesPending} waiting, ${t.companiesSuspended} suspended`)} icon={Building2} />],
            ['/admin/billing', <StatCard key="s" label={tr('اشتراكات Pro شغّالة', 'Active Pro subscriptions')} value={n(t.activeSubscriptions)} hint={t.revenueMonth != null ? tr(`دخل هذا الشهر: ${n(t.revenueMonth)} ريال`, `This month: SAR ${t.revenueMonth}`) : undefined} icon={Wallet} />],
            ['/admin/catalog', <StatCard key="sv" label={tr('الخدمات المفعّلة', 'Active services')} value={n(t.services)} icon={Tags} />],
            ['/admin/requests', <StatCard key="r" label={tr('طلبات الخدمة', 'Service requests')} value={n(t.requests)} hint={tr(`${n(t.requestsCompleted)} خلصت`, `${t.requestsCompleted} completed`)} icon={ClipboardList} />],
            ['/admin/reviews', <StatCard key="rv" label={tr('التقييمات', 'Reviews')} value={n(t.reviews)} icon={Star} />],
          ].map(([to, card]) => (can(to) ? <Link key={to} to={to} className="block rounded-[22px] hover:ring-2 hover:ring-brand-200">{card}</Link> : card))}
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          <Growth label={tr('نمو الحسابات', 'Account growth')} g={data.growth.users} />
          <Growth label={tr('نمو الشركات', 'Company growth')} g={data.growth.companies} />
          <Growth label={tr('نمو الطلبات', 'Request growth')} g={data.growth.requests} />
        </div>
        <div className="card grid gap-6 p-5 md:grid-cols-3">
          <BarChart data={data.series.users} label={tr('تسجيلات كل يوم (آخر 30 يوم)', 'Daily sign-ups (30 days)')} />
          <BarChart data={data.series.companies} label={tr('شركات جديدة كل يوم', 'New companies per day')} />
          <BarChart data={data.series.requests} label={tr('طلبات كل يوم', 'Requests per day')} />
        </div>
      </Section>

      <Section title={tr('تحليلات أعمق', 'Deeper analytics')} hint={tr('من وين يجون الناس، وين يوقفون، ومتى يطلبون.', 'Where people come from, where they drop off, and when they order.')}>
        <WeeklyInsights />
        <FunnelCard />
        <CoverageCard />
        <Pulse />
      </Section>

      <Section title={tr('دليل اللوحة', 'Panel guide')} hint={tr('كل قسم في القائمة ووش تلقى فيه.', 'Every menu section and what you find there.')}>
        <div className="grid gap-4 md:grid-cols-2">
          {groups.filter((x) => x !== nav[0].group).map((group) => (
            <div key={group} className="card p-5">
              <h3 className="font-bold">{group}</h3>
              <ul className="mt-2 space-y-2">
                {nav.filter((x) => x.group === group).map((x) => (
                  <li key={x.to}>
                    <Link to={x.to} className="flex gap-2 rounded-xl p-1.5 hover:bg-[var(--mist)]">
                      <x.icon className="mt-0.5 size-[18px] shrink-0 text-brand-700" aria-hidden="true" />
                      <span><span className="font-semibold">{x.label}</span><span className="block text-sm text-slate-500">{x.hint}</span></span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </Section>
    </div>
  );
}


const ADMIN_PAGES = [loadAdminSite, loadAdminMarket, loadAdminBilling, loadAdminSystem, loadArticles, loadCompanies, loadCatalog, loadLists, loadOps];

export default function AdminRoutes() {
  usePreload(ADMIN_PAGES, 'admin');
  const { tr } = useI18n();
  const { user } = useAuth();
  const site = useSite();
  const { nav } = useAdminNav();

  if (user.mfaSetupRequired) {
    return (
      <div className="container-page max-w-2xl py-12">
        <Alert tone="warning" title={tr('فعّل التحقق بخطوتين عشان تكمّل', 'Enable two-step verification to continue')} action={<Button to="/account/security">{tr('فعّل الحين', 'Enable now')}</Button>}>
          {tr('عشان نحمي المنصة، لوحة الإدارة ما تنفتح إلا بعد ما تفعّل التحقق بخطوتين عن طريق تطبيق المصادقة.', 'For platform safety, the admin panel requires two-step verification.')}
        </Alert>
      </div>
    );
  }

  const maintenanceOn = !!site.maintenance?.enabled;

  return (
    <DashboardShell
      title={tr('لوحة إدارة فزعة', 'Fazaa admin')}
      subtitle={<span className="flex items-center gap-1.5 text-sm"><ShieldAlert className="size-4 text-amber-600" /> {tr('كل إجراء هنا ينسجّل في سجل العمليات.', 'Every action here is recorded in the audit log.')}</span>}
      nav={nav}
    >
      {maintenanceOn && (
        <Alert tone="warning" className="mb-5" action={<Button size="sm" variant="secondary" to="/admin/site">{tr('أطفيه', 'Turn off')}</Button>}>
          {tr('وضع الصيانة شغّال: الزوار يشوفون صفحة «نرجع بعد دقايق».', 'Maintenance mode is on: visitors see a “back in a few minutes” page.')}
        </Alert>
      )}
      <Suspense fallback={<PageLoader />}>
      <Routes>
        <Route index element={<AdminHome />} />
        <Route path="companies" element={<AdminCompanies />} />
        <Route path="companies/:id" element={<AdminCompany />} />
        <Route path="users" element={<AdminUsers />} />
        <Route path="users/:id" element={<AdminUser />} />
        <Route path="reports" element={<AdminReports />} />
        <Route path="reviews" element={<AdminReviews />} />
        <Route path="requests" element={<AdminRequests />} />
        <Route path="requests/:ref" element={<AdminRequestDetail side="admin" />} />
        <Route path="market/*" element={<AdminMarket />} />
        <Route path="catalog" element={<AdminCatalog />} />
        <Route path="cities" element={<AdminCities />} />
        <Route path="messages" element={<AdminMessages />} />
        <Route path="billing" element={<AdminBilling />} />
        <Route path="coupons" element={<AdminCoupons />} />
        <Route path="fraud" element={<AdminFraud />} />
        <Route path="chat-flags" element={<AdminChatWatch />} />
        <Route path="site" element={<AdminSite />} />
        <Route path="articles" element={<AdminArticles />} />
        <Route path="articles/:id" element={<AdminArticle />} />
        <Route path="system" element={<AdminSystem />} />
        <Route path="audit" element={<AdminAudit />} />
        <Route path="errors" element={<AdminErrors />} />
        <Route path="backups" element={<AdminBackups />} />
        <Route path="performance" element={<AdminPerformance />} />
        <Route path="assistants" element={<AdminAssistants />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
      </Suspense>
    </DashboardShell>
  );
}
