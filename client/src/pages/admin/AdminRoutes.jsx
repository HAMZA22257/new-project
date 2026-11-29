import { Suspense, useState } from 'react';
import { Link, Routes, Route } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { UserCog, LayoutDashboard, Building2, Users, Tags, MapPin, Flag, Star, ClipboardList, Mail, History, ShieldAlert, MessageSquareWarning, TrendingUp, TrendingDown, Palette, CreditCard, PlugZap, FileText, Wallet, Store, BookOpen, AlertOctagon, DatabaseBackup, Gauge, TicketPercent } from 'lucide-react';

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
import { formatNumber } from '../../lib/format.js';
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
                {Array.from({ length: 24 }, (_, h) => <td key={h} className="text-center text-slate-400">{h % 6 === 0 ? h : ''}</td>)}
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

function AdminHome() {
  const { tr, locale } = useI18n();
  usePageTitle(tr('لوحة الإدارة', 'Admin'));
  const { data, isLoading, error } = useQuery({ queryKey: ['admin-stats'], queryFn: () => get('/admin/stats'), refetchInterval: 60_000 });
  if (isLoading) return <PageLoader />;
  if (error) return <ErrorAlert error={error} />;
  const t = data.totals;
  const n = (v) => formatNumber(v, locale);
  return (
    <div className="space-y-6">
      <AdminSearch />
      {(t.companiesPending > 0 || t.reportsOpen > 0 || t.messagesNew > 0 || t.documentsPending > 0) && (
        <div className="flex flex-wrap gap-2">
          {t.companiesPending > 0 && <Button to="/admin/companies?status=pending" variant="soft">{tr(`${t.companiesPending} شركة تنتظر المراجعة`, `${t.companiesPending} companies awaiting review`)}</Button>}
          {t.documentsPending > 0 && <Button to="/admin/companies?status=pending" variant="secondary"><FileText className="size-4" /> {tr(`${t.documentsPending} وثيقة سجل للمراجعة`, `${t.documentsPending} CR documents to review`)}</Button>}
          {t.reportsOpen > 0 && <Button to="/admin/reports" variant="danger-soft">{tr(`${t.reportsOpen} بلاغ مفتوح`, `${t.reportsOpen} open reports`)}</Button>}
          {t.messagesNew > 0 && <Button to="/admin/messages" variant="secondary">{tr(`${t.messagesNew} رسالة جديدة`, `${t.messagesNew} new messages`)}</Button>}
        </div>
      )}
      <Pulse />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <StatCard label={tr('المستخدمون', 'Users')} value={n(t.users)} hint={tr(`${n(t.customers)} عميل، ${n(t.companyAccounts)} حساب شركة`, `${t.customers} customers, ${t.companyAccounts} business`)} icon={Users} />
        <StatCard label={tr('الشركات', 'Companies')} value={n(t.companies)} hint={tr(`${n(t.companiesVerified)} موثّقة، ${n(t.companiesPending)} تنتظر المراجعة`, `${t.companiesVerified} verified, ${t.companiesPending} awaiting review`)} icon={Building2} tone="green" />
        <StatCard label={tr('اشتراكات Pro فعّالة', 'Active Pro subscriptions')} value={n(t.activeSubscriptions)} hint={tr(`إيرادات هذا الشهر: ${n(t.revenueMonth)} ريال`, `Revenue this month: SAR ${t.revenueMonth}`)} icon={Wallet} tone="violet" />
        <StatCard label={tr('الخدمات المفعلة', 'Active services')} value={n(t.services)} icon={Tags} tone="slate" />
        <StatCard label={tr('الطلبات', 'Requests')} value={n(t.requests)} hint={tr(`${n(t.requestsCompleted)} مكتمل`, `${t.requestsCompleted} completed`)} icon={ClipboardList} tone="amber" />
        <StatCard label={tr('التقييمات', 'Reviews')} value={n(t.reviews)} icon={Star} tone="amber" />
        <StatCard label={tr('البلاغات المفتوحة', 'Open reports')} value={n(t.reportsOpen)} icon={Flag} tone="red" />
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <Growth label={tr('نمو المستخدمين', 'User growth')} g={data.growth.users} />
        <Growth label={tr('نمو الشركات', 'Company growth')} g={data.growth.companies} />
        <Growth label={tr('نمو الطلبات', 'Request growth')} g={data.growth.requests} />
      </div>
      <WeeklyInsights />
      <FunnelCard />
      <CoverageCard />
      <IdentityQueue />
      <CrDisputeQueue />
      <div className="card grid gap-6 p-5 md:grid-cols-3">
        <BarChart data={data.series.users} label={tr('تسجيلات يومية', 'Daily sign-ups')} />
        <BarChart data={data.series.companies} label={tr('شركات جديدة', 'New companies')} />
        <BarChart data={data.series.requests} label={tr('طلبات يومية', 'Daily requests')} />
      </div>
    </div>
  );
}

const ADMIN_PAGES = [loadAdminSite, loadAdminMarket, loadAdminBilling, loadAdminSystem, loadArticles, loadCompanies, loadCatalog, loadLists, loadOps];

export default function AdminRoutes() {
  usePreload(ADMIN_PAGES, 'admin');
  const { tr } = useI18n();
  const { user } = useAuth();
  const site = useSite();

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
  const scopes = user.adminScopes;
  const allowed = (item) => !scopes || (item.scope !== 'owner' && (!item.scope || [].concat(item.scope).some((x) => scopes.includes(x))));
  const nav = [
    { to: '/admin', end: true, label: tr('الإحصائيات', 'Overview'), icon: LayoutDashboard },
    { to: '/admin/companies', scope: 'companies', label: tr('الشركات', 'Companies'), icon: Building2 },
    { to: '/admin/users', scope: 'owner', label: tr('المستخدمون', 'Users'), icon: Users },
    { to: '/admin/chat-flags', scope: 'moderation', label: tr('مراقبة المحادثات', 'Chat watch'), icon: MessageSquareWarning },
    { to: '/admin/fraud', scope: 'owner', label: tr('تنبيهات الاحتيال', 'Fraud signals'), icon: ShieldAlert },
    { to: '/admin/reports', scope: 'moderation', label: tr('البلاغات', 'Reports'), icon: Flag },
    { to: '/admin/reviews', scope: 'moderation', label: tr('التقييمات', 'Reviews'), icon: Star },
    { to: '/admin/requests', scope: 'support', label: tr('الطلبات', 'Requests'), icon: ClipboardList },
    { to: '/admin/market', scope: ['finance', 'moderation'], label: tr('إدارة فزعة ماركت', 'Fazaa Market'), icon: Store },
    { to: '/admin/catalog', scope: 'content', label: tr('التصنيفات والخدمات', 'Categories & services'), icon: Tags },
    { to: '/admin/cities', scope: 'content', label: tr('المدن', 'Cities'), icon: MapPin },
    { to: '/admin/billing', scope: 'finance', label: tr('الباقات والمدفوعات', 'Plans & payments'), icon: CreditCard },
    { to: '/admin/coupons', scope: 'finance', label: tr('أكواد الخصم', 'Discount codes'), icon: TicketPercent },
    { to: '/admin/site', scope: 'content', label: tr('محتوى الموقع والمظهر', 'Site content & theme'), icon: Palette },
    { to: '/admin/articles', scope: 'content', label: tr('نصائح فزعة (المقالات)', 'Tips (articles)'), icon: BookOpen },
    { to: '/admin/messages', scope: 'support', label: tr('رسائل التواصل', 'Messages'), icon: Mail },
    { to: '/admin/system', scope: 'owner', label: tr('التكاملات والإشعارات', 'Integrations & notices'), icon: PlugZap },
    { to: '/admin/audit', scope: 'owner', label: tr('سجل العمليات', 'Audit log'), icon: History },
    { to: '/admin/errors', scope: 'owner', label: tr('سجل الأخطاء', 'Error log'), icon: AlertOctagon },
    { to: '/admin/backups', scope: 'owner', label: tr('النسخ الاحتياطي', 'Backups'), icon: DatabaseBackup },
    { to: '/admin/performance', label: tr('السرعة', 'Speed'), icon: Gauge },
    { to: '/admin/assistants', scope: 'owner', label: tr('مساعدين الإدارة', 'Admin assistants'), icon: UserCog },
  ].filter(allowed);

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
