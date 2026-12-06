import { useState } from 'react';
import { Routes, Route, Link, Navigate, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { LayoutDashboard, ClipboardList, Heart, Star, Bell, User, ShieldCheck, Building2, ChevronLeft, ChevronRight, Inbox, Search, Siren, MessagesSquare, Flag, Boxes, CreditCard, ShieldAlert, AlertTriangle, BadgeCheck, MessageCircle, Megaphone, XCircle, CheckCircle2, CheckCheck, CalendarClock, BellRing, Truck, RotateCcw, Download } from 'lucide-react';
import { DashboardShell, RequestStatus, notificationText } from '../../components/Dashboard.jsx';
import RequestDetail, { reorderState } from '../../components/RequestDetail.jsx';
import DeleteAccount from '../../components/DeleteAccount.jsx';
import ProfileCard from '../../components/ProfileCard.jsx';
import QuoteCompare from './QuoteCompare.jsx';
import CompanyCard from '../../components/CompanyCard.jsx';
import ReviewPhotos from '../../components/ReviewPhotos.jsx';
import { ServiceAlertsList } from '../../components/ServiceAlerts.jsx';
import Icon from '../../components/Icon.jsx';
import { CountUp } from '../../components/Motion.jsx';
import { Alert, Avatar, Badge, Button, Checkbox, EmptyState, ErrorAlert, PageLoader, Pagination, Segmented, SelectField, Stars, TextField, useForm, cx } from '../../components/ui.jsx';
import PhoneField from '../../components/PhoneField.jsx';
import Security from './Security.jsx';
import NotFound from '../NotFound.jsx';
import { useI18n } from '../../lib/i18n.jsx';
import { useAuth, homeFor } from '../../lib/auth.jsx';
import { useToast } from '../../lib/toast.jsx';
import { errorMessage } from '../../lib/messages.js';
import { downloadFile, get, post, patch, put } from '../../lib/api.js';
import AssistantMemory from '../../components/AssistantMemory.jsx';
import { formatDate, formatPrice, timeAgo, intl } from '../../lib/format.js';
import { usePageTitle } from '../../lib/usePageTitle.js';
import { PushCard } from '../../components/PushCard.jsx';
import { AddressBook } from '../../components/AddressBook.jsx';
import { LoyaltyCard } from '../../components/Loyalty.jsx';
import { Organization, JoinOrganization } from './Organization.jsx';
import { IdentityCard } from '../../components/Identity.jsx';
import { MyJobs, MyJobPage } from './Jobs.jsx';
import { MyHome } from './MyHome.jsx';
import { Crown, Home as HomeIcon, LifeBuoy, ScrollText, Wallet as WalletIcon } from 'lucide-react';
import { SupportList, SupportThread } from './Support.jsx';
import { WalletPage } from './Wallet.jsx';
import { MaintenanceHistory } from './History.jsx';
import { PlusBadge, PlusPage } from './Plus.jsx';
import YearReview from './YearReview.jsx';

// مكان الطلب على مساره (لشريط التقدم الصغير في البطاقة)
const PROGRESS = { new: 1, quoted: 1, accepted: 2, in_progress: 3, completed: 4 };

/** بطاقة طلب: الخدمة والشركة والحالة، وشريط صغير يوضح وين وصل الطلب */
function RequestCard({ r, to, i = 0, reorder = false }) {
  const { tr, L, locale, isRtl } = useI18n();
  const Chevron = isRtl ? ChevronLeft : ChevronRight;
  const stopped = r.status === 'rejected' || r.status === 'cancelled';
  const step = (PROGRESS[r.status] || 1) + (r.hasReview ? 1 : 0);
  return (
    <li className="min-w-0" style={{ '--i': i % 2 }}>
      <Link to={to} className="panel spot group relative isolate flex h-full flex-col gap-4 p-4 transition duration-300 hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-[var(--shadow-lift)] sm:p-5">
        <div className="flex items-start gap-3.5">
          <span className="service-icon"><Icon name={r.serviceIcon} className="size-[22px]" /></span>
          <div className="min-w-0 flex-1">
            <p className="font-bold text-slate-900 group-hover:text-brand-700">{L({ nameAr: r.serviceAr, nameEn: r.serviceEn })}</p>
            <p className="mt-0.5 flex items-center gap-1.5 truncate text-sm text-slate-600">
              {r.companyName && (
                <>
                  <Avatar src={r.companyLogo} name={r.companyName} size="size-5" className="rounded-md text-[0.625rem]" />
                  <span className="truncate">{r.companyName}</span>
                </>
              )}
            </p>
          </div>
          <RequestStatus status={r.status} />
        </div>
        <div className="flex gap-1" aria-hidden="true">
          {[1, 2, 3, 4, 5].map((s) => (
            <span key={s} className={cx('h-1.5 flex-1 rounded-full', stopped ? 'bg-slate-200' : s <= step ? 'bg-brand-500' : 'bg-slate-200')} />
          ))}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-slate-500">
          <span><bdi className="font-mono">{r.ref}</bdi> — {formatDate(r.createdAt, locale)}</span>
          <span className="flex items-center gap-2">
            {r.quoteGroup && <Badge tone="brand">{r.quoteAmount != null ? formatPrice(r.quoteAmount, locale) : tr('عرض سعر', 'Quote')}</Badge>}
            <Chevron className="size-4 text-slate-400 transition group-hover:text-brand-600" />
          </span>
        </div>
      </Link>
      {reorder && r.status === 'completed' && r.companySlug && <ReorderButton r={r} />}
    </li>
  );
}

/** "حمّل نسخة من بياناتك": ملف فيه كل بيانات الحساب */
function DownloadMyData() {
  const { tr, locale } = useI18n();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  async function run() {
    setBusy(true);
    try {
      await downloadFile('/me/export');
    } catch (err) {
      toast.error(errorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel flex flex-wrap items-center gap-4 p-5 sm:p-6">
      <div className="min-w-0 flex-1">
        <h2 className="text-lg font-bold">{tr('نسخة من بياناتك', 'A copy of your data')}</h2>
        <p className="mt-1 text-slate-600">{tr('ملف فيه كل اللي محفوظ عندنا عنك: حسابك، وطلباتك، ورسايلك، وتقييماتك، وعناوينك، وسجل دخولك.', 'One file with everything we keep about you: account, requests, messages, reviews, addresses and sign-ins.')}</p>
      </div>
      <Button variant="secondary" onClick={run} loading={busy}><Download className="size-4.5" /> {tr('حمّل بياناتي', 'Download my data')}</Button>
    </section>
  );
}

/** "شركات تعاملت معها قبل" — ترجع لها بضغطة (اطلبها تاني أو افتح صفحتها) */
function PastCompanies() {
  const { tr, L, locale } = useI18n();
  const { data } = useQuery({ queryKey: ['past-companies'], queryFn: () => get('/me/past-companies') });
  const list = data?.companies || [];
  if (!list.length) return null;
  return (
    <section>
      <h2 className="mb-3 text-lg font-bold">{tr('شركات تعاملت معها قبل', 'Companies you’ve used before')}</h2>
      <ul className="grid gap-3 sm:grid-cols-2">
        {list.map((c) => (
          <li key={c.id} className="panel flex min-w-0 flex-wrap items-center gap-3 p-4">
            <Avatar src={c.logo} name={c.name} size="size-12" className="rounded-xl" />
            <div className="min-w-0 flex-1 basis-40">
              <Link to={`/companies/${c.slug}`} className="line-clamp-2 font-bold leading-snug hover:text-brand-700">{c.name}</Link>
              <p className="truncate text-sm text-slate-500">
                {L(c.lastService)} · {formatDate(c.lastAt, locale)}
                {c.times > 1 && tr(` · ${c.times} مرات`, ` · ${c.times} times`)}
              </p>
            </div>
            <ReorderButton r={{ ref: c.lastRef, companySlug: c.slug, status: 'completed' }} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** "اطلبها تاني" من القائمة مباشرة (بدون فتح الطلب) */
function ReorderButton({ r }) {
  const { tr, locale } = useI18n();
  const navigate = useNavigate();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  async function go() {
    setBusy(true);
    try {
      const { request } = await get(`/requests/${r.ref}`);
      navigate(`/companies/${r.companySlug}`, { state: { reorder: reorderState(request) } });
    } catch (err) {
      toast.error(errorMessage(err, locale));
      setBusy(false);
    }
  }
  return (
    <button type="button" onClick={go} disabled={busy} className="mt-2 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold text-brand-700 transition hover:bg-brand-50 disabled:opacity-60">
      <RotateCcw className={cx('size-4', busy && 'animate-spin')} /> {tr('اطلبها مرة ثانية', 'Order again')}
    </button>
  );
}

function Overview() {
  const { tr, locale } = useI18n();
  const { user } = useAuth();
  usePageTitle(tr('حسابي', 'My account'));
  const isCustomer = user.role === 'customer';
  const { data: open } = useQuery({ queryKey: ['requests', 'mine', 'open', 1], queryFn: () => get('/requests/mine?status=open'), enabled: isCustomer });
  const { data: favs } = useQuery({ queryKey: ['favorites'], queryFn: () => get('/me/favorites'), enabled: isCustomer });
  const stats = [
    [ClipboardList, tr('طلبات مفتوحة', 'Open requests'), open?.total, '/account/requests'],
    [Heart, tr('شركات محفوظة', 'Saved companies'), favs?.results.length, '/account/favorites'],
    [Bell, tr('إشعارات جديدة', 'New notifications'), user.unreadNotifications, '/account/notifications'],
  ];

  return (
    <div className="space-y-6">
      {user.role !== 'customer' && (
        <Alert tone="info" action={<Button to={homeFor(user)}>{user.role === 'admin' ? tr('لوحة الإدارة', 'Admin panel') : tr('لوحة الشركة', 'Company dashboard')}</Button>}>
          {user.role === 'admin' ? tr('أنت داخل كمدير للمنصة.', 'You are signed in as an admin.') : tr('هذا حساب شركة. تدير شركتك وطلباتها من لوحة الشركة.', 'This is a business account. Manage your company from the dashboard.')}
        </Alert>
      )}
      {isCustomer && (
        <>
          <section className="deep relative overflow-hidden rounded-[28px] p-6 sm:p-8">
            <div className="deep-lines" aria-hidden="true" />
            <div className="relative flex flex-wrap items-center justify-between gap-5">
              <div>
                <h2 className="flex flex-wrap items-center gap-2 text-xl font-bold sm:text-2xl">{tr('وش تحتاج اليوم؟', 'What do you need today?')} {user.plusUntil && <PlusBadge />}</h2>
                <p className="mt-1 text-white/75">{tr('دوّر على خدمة وقارن الشركات الموثّقة في مدينتك.', 'Find a service and compare verified companies in your city.')}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="white" to="/services"><Search className="size-4.5" /> {tr('دوّر على خدمة', 'Find a service')}</Button>
                <Button variant="outline-light" to="/now"><Siren className="size-4.5" /> {tr('فزعة الآن', 'Fazaa Now')}</Button>
              </div>
            </div>
          </section>
          <PastCompanies />
          <LoyaltyCard />

          <div className="grid gap-3 sm:grid-cols-3">
            {stats.map(([IconC, label, value, to]) => (
              <Link key={to} to={to} className="panel spot relative isolate flex items-center gap-4 p-4 transition hover:-translate-y-0.5 hover:border-brand-300">
                <span className="flex size-11 items-center justify-center rounded-2xl bg-brand-50 text-brand-700"><IconC className="size-5" /></span>
                <span>
                  <span className="block text-2xl font-extrabold tabular-nums text-ink-700">{value == null ? '—' : <CountUp value={value} locale={locale} />}</span>
                  <span className="block text-sm text-slate-600">{label}</span>
                </span>
              </Link>
            ))}
          </div>

          <section>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-lg font-bold">{tr('طلباتك المفتوحة', 'Your open requests')}</h2>
              <Link to="/account/requests" className="link text-sm">{tr('كل الطلبات', 'All requests')}</Link>
            </div>
            {open?.requests.length ? (
              <ul className="reveal-items grid gap-3 md:grid-cols-2">
                {open.requests.slice(0, 4).map((r, i) => <RequestCard key={r.ref} r={r} i={i} to={`/account/requests/${r.ref}`} />)}
              </ul>
            ) : (
              <EmptyState
                icon={ClipboardList}
                title={tr('ما عندك طلبات مفتوحة', 'No open requests')}
                description={tr('اختر خدمة وأرسل طلبك لشركة موثّقة، وتابعه من هنا خطوة بخطوة.', 'Pick a service, send a request to a verified company, and follow it here step by step.')}
              />
            )}
          </section>

          {favs?.results.length > 0 && (
            <section>
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-lg font-bold">{tr('محفوظة عندك', 'Saved by you')}</h2>
                <Link to="/account/favorites" className="link text-sm">{tr('كل المحفوظة', 'All saved')}</Link>
              </div>
              <div className="reveal-items grid gap-3 md:grid-cols-2">
                {favs.results.slice(0, 2).map((c, i) => <div key={c.id} style={{ '--i': i }}><CompanyCard company={c} /></div>)}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}

function MyRequests() {
  const { tr } = useI18n();
  usePageTitle(tr('طلباتي', 'My requests'));
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);
  const { data, isLoading, error } = useQuery({ queryKey: ['requests', 'mine', status, page], queryFn: () => get(`/requests/mine?status=${status}&page=${page}`) });
  const empty = {
    all: [tr('ما فيه طلبات للحين', 'No requests yet'), tr('لما ترسل طلب خدمة لأي شركة بيطلع هنا، وتتابع حالته خطوة بخطوة.', 'Requests you send will appear here, step by step.')],
    open: [tr('ما عندك طلبات مفتوحة', 'No open requests'), tr('كل طلباتك خلصت أو انقفلت. تبي شي جديد؟', 'Everything is done. Need something new?')],
    completed: [tr('ما فيه طلبات مكتملة', 'No completed requests'), tr('لما يخلص أي طلب يطلع هنا وتقدر تقيّم الشركة.', 'Completed requests appear here so you can review them.')],
    closed: [tr('ما فيه طلبات ملغاة', 'No closed requests'), tr('الطلبات اللي انلغت أو اعتذرت عنها الشركة تطلع هنا.', 'Cancelled or declined requests appear here.')],
  }[status];
  return (
    <div className="space-y-4">
      <Segmented
        value={status}
        onChange={(v) => { setStatus(v); setPage(1); }}
        options={[
          { value: 'all', label: tr('الكل', 'All') },
          { value: 'open', label: tr('مفتوحة', 'Open') },
          { value: 'completed', label: tr('مكتملة', 'Completed') },
          { value: 'closed', label: tr('ملغاة / مرفوضة', 'Closed') },
        ]}
      />
      <ErrorAlert error={error} />
      {isLoading ? <PageLoader /> : data?.requests.length ? (
        <>
          <ul key={status} className="reveal-items grid gap-3 md:grid-cols-2">
            {data.requests.map((r, i) => <RequestCard key={r.ref} r={r} i={i} to={`/account/requests/${r.ref}`} reorder />)}
          </ul>
          <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onChange={setPage} />
        </>
      ) : (
        <EmptyState icon={ClipboardList} title={empty[0]} description={empty[1]} action={<Button to="/services"><Search className="size-4" /> {tr('دوّر على خدمة', 'Find a service')}</Button>} />
      )}
    </div>
  );
}

function Favorites() {
  const { tr } = useI18n();
  usePageTitle(tr('شركاتي المحفوظة', 'Saved companies'));
  const { data, isLoading } = useQuery({ queryKey: ['favorites'], queryFn: () => get('/me/favorites') });
  if (isLoading) return <PageLoader />;
  if (!data?.results.length)
    return (
      <div>
        <EmptyState
          icon={Heart}
          title={tr('ما فيه شركات محفوظة', 'No saved companies')}
          description={tr('اضغط على القلب في أي شركة عشان تحفظها هنا وترجع لها بسرعة وقت ما تحتاجها.', 'Tap the heart on any company to keep it here for later.')}
          action={<Button to="/search"><Search className="size-4" /> {tr('تصفّح الشركات', 'Browse companies')}</Button>}
        />
        <ServiceAlertsList />
      </div>
    );
  return (
    <div className="space-y-4">
      <p className="text-slate-600">{tr(`${data.results.length} شركة محفوظة`, `${data.results.length} saved`)}</p>
      <div className="reveal-items grid gap-4 md:grid-cols-2">
        {data.results.map((c, i) => <div key={c.id} style={{ '--i': i % 2 }}><CompanyCard company={c} /></div>)}
      </div>
      <ServiceAlertsList />
    </div>
  );
}

function MyReviews() {
  const { tr, locale } = useI18n();
  usePageTitle(tr('تقييماتي', 'My reviews'));
  const { data, isLoading } = useQuery({ queryKey: ['my-reviews'], queryFn: () => get('/me/reviews') });
  if (isLoading) return <PageLoader />;
  if (!data?.reviews.length) return <EmptyState icon={Star} title={tr('ما كتبت تقييمات للحين', 'No reviews yet')} description={tr('بعد ما يخلص أي طلب تقدر تقيّم الشركة من صفحة الطلب.', 'After a request is completed you can review it.')} />;
  return (
    <ul className="reveal-items space-y-3">
      {data.reviews.map((r, i) => (
        <li key={r.id} className="panel p-5" style={{ '--i': i % 4 }}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Link to={`/companies/${r.companySlug}`} className="flex items-center gap-2 font-bold hover:text-brand-700"><Building2 className="size-4 text-brand-600" />{r.companyName}</Link>
            <span className="text-sm text-slate-500">{formatDate(r.createdAt, locale)}</span>
          </div>
          <Stars value={r.rating} className="mt-1" />
          {r.comment && <p className="mt-2 text-slate-700">{r.comment}</p>}
          <ReviewPhotos photos={r.photos} />
          {r.reply && <p className="mt-3 rounded-2xl border-s-4 border-brand-400 bg-brand-50 p-3 text-[0.9375rem]"><span className="font-semibold">{tr('رد الشركة: ', 'Reply: ')}</span>{r.reply}</p>}
          {r.status === 'hidden' && <p className="mt-2 text-sm text-red-600">{tr('الإدارة أخفت هذا التقييم.', 'Hidden by moderators.')}</p>}
        </li>
      ))}
    </ul>
  );
}

// نوع الإشعار ← أيقونة ولون (الأخضر للتقدم، الأحمر للمشاكل، الذهبي للتقييمات، الكهرماني للماركت)
const NOTE_TONES = {
  brand: 'bg-brand-50 text-brand-700',
  green: 'bg-emerald-50 text-emerald-700',
  rose: 'bg-rose-50 text-rose-700',
  amber: 'bg-amber-50 text-amber-700',
  market: 'bg-[color-mix(in_oklab,var(--market-glow)_18%,var(--surface))] text-[var(--market)]',
  slate: 'bg-slate-100 text-slate-600',
};
function noteKind(type = '') {
  const bad = /rejected|cancel|declined|suspended|failed|expired|lost|not_chosen|removed|dispute/.test(type);
  const good = /accepted|completed|verified|activated|chosen|approved|paid|confirmed|delivered|reinstated|resolved|sent/.test(type);
  if (type === 'market_message') return [MessagesSquare, 'market'];
  if (type === 'request_message') return [MessagesSquare, 'brand'];
  if (type === 'request_appointment' || type === 'appointment_reminder' || type === 'reschedule_approved') return [CalendarClock, 'green'];
  if (type === 'request_reschedule' || type === 'request_time_changed') return [CalendarClock, 'amber'];
  if (type === 'request_on_the_way') return [Truck, 'brand'];
  if (type === 'upkeep_reminder') return [RotateCcw, 'amber'];
  if (type === 'urgent_request_waiting') return [Siren, 'rose'];
  if (type === 'urgent_request_new') return [Siren, 'rose'];
  if (type === 'new_device_login') return [ShieldAlert, 'rose'];
  if (type === 'error_repeating') return [AlertTriangle, 'rose'];
  if (type === 'score_dropped') return [AlertTriangle, 'amber'];
  if (type === 'service_alert') return [BellRing, 'amber'];
  if (/report|dispute/.test(type)) return [Flag, 'rose'];
  if (type.startsWith('market_')) return [Boxes, bad ? 'rose' : 'market'];
  if (type.startsWith('review')) return [Star, 'amber'];
  if (/^(plan_|payment_|bank_transfer)/.test(type)) return [CreditCard, bad ? 'rose' : good ? 'green' : 'brand'];
  if (/^(company_|cr_|contact_|document_)/.test(type)) return [bad ? ShieldAlert : BadgeCheck, bad ? 'rose' : good ? 'green' : 'brand'];
  if (type === 'whatsapp_link_lost') return [MessageCircle, 'rose'];
  if (type === 'broadcast') return [Megaphone, 'brand'];
  if (/^(request_|quote_)/.test(type)) return [bad ? XCircle : good ? CheckCircle2 : ClipboardList, bad ? 'rose' : good ? 'green' : 'brand'];
  return [Bell, 'slate'];
}

/** عنوان مجموعة اليوم: اليوم، أمس، اسم اليوم خلال الأسبوع، وإلا التاريخ */
function dayLabel(date, tr, locale) {
  const d = new Date(date);
  const start = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((start(new Date()) - start(d)) / 86_400_000);
  if (diff <= 0) return tr('اليوم', 'Today');
  if (diff === 1) return tr('أمس', 'Yesterday');
  if (diff < 7) return intl('DateTimeFormat', locale === 'ar' ? 'ar-SA' : 'en-GB', { weekday: 'long' }).format(d);
  return formatDate(date, locale);
}

export function Notifications() {
  const { tr, locale } = useI18n();
  usePageTitle(tr('الإشعارات', 'Notifications'));
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [page, setPage] = useState(1);
  const { data, isLoading, error } = useQuery({ queryKey: ['notifications', page], queryFn: () => get(`/me/notifications?page=${page}`) });

  async function markAll() {
    await post('/me/notifications/read', { all: true });
    qc.invalidateQueries({ queryKey: ['notifications'] });
    qc.invalidateQueries({ queryKey: ['me'] });
  }
  async function open(n) {
    if (!n.read) {
      await post('/me/notifications/read', { ids: [n.id] }).catch(() => {});
      qc.invalidateQueries({ queryKey: ['notifications'] });
      qc.invalidateQueries({ queryKey: ['me'] });
    }
    if (n.link?.startsWith('/')) navigate(n.link);
  }

  if (isLoading) return <PageLoader />;
  if (!data) return <ErrorAlert error={error} />;
  // تجميع حسب اليوم مع الحفاظ على الترتيب (الأحدث أول)
  const groups = [];
  for (const n of data.notifications) {
    const label = dayLabel(n.createdAt, tr, locale);
    if (groups.at(-1)?.label !== label) groups.push({ label, items: [] });
    groups.at(-1).items.push(n);
  }

  return (
    <div className="space-y-5">
      <PushCard />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="flex items-center gap-2 text-slate-600">
          {data.unread > 0 && <span className="size-2 rounded-full bg-brand-600" aria-hidden="true" />}
          {data.unread > 0 ? tr(`${data.unread} غير مقروء`, `${data.unread} unread`) : tr('قريت كل إشعاراتك', 'You’re all caught up')}
        </p>
        {data.unread > 0 && <Button variant="secondary" size="sm" onClick={markAll}><CheckCheck className="size-4" /> {tr('خلّها كلها مقروءة', 'Mark all read')}</Button>}
      </div>
      {groups.length ? (
        <>
          {groups.map((g) => (
            <section key={g.label} aria-label={g.label}>
              <h2 className="mb-2 px-1 text-sm font-bold text-slate-500">{g.label}</h2>
              <ul className="panel reveal-items divide-y divide-[var(--line)] overflow-hidden">
                {g.items.map((n, i) => {
                  const [IconC, tone] = noteKind(n.type);
                  return (
                    <li key={n.id} style={{ '--i': i % 6 }}>
                      <button type="button" onClick={() => open(n)} className={cx('group flex w-full items-start gap-3.5 px-4 py-3.5 text-start transition hover:bg-brand-50/60 sm:px-5', !n.read && 'bg-brand-50/40')}>
                        <span className={cx('relative flex size-10 shrink-0 items-center justify-center rounded-2xl', NOTE_TONES[tone])}>
                          <IconC className="size-[18px]" aria-hidden="true" />
                          {!n.read && <span className="absolute -end-0.5 -top-0.5 size-2.5 rounded-full bg-brand-600 ring-2 ring-[var(--surface)]" aria-label={tr('جديد', 'New')} />}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className={cx('block text-[0.9375rem] leading-relaxed', n.read ? 'text-slate-700' : 'font-semibold text-slate-900')}>{notificationText(n, tr)}</span>
                          <span className="text-sm text-slate-500">{timeAgo(n.createdAt, locale)}</span>
                        </span>
                        {n.link?.startsWith('/') && <ChevronLeft className="mt-2.5 size-4 shrink-0 text-slate-300 transition group-hover:text-brand-600 ltr:rotate-180" aria-hidden="true" />}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
          <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onChange={setPage} />
        </>
      ) : (
        <EmptyState icon={Inbox} title={tr('ما فيه إشعارات', 'No notifications')} description={tr('بتوصلك هنا تحديثات طلباتك والتقييمات وكل جديد يخصك.', 'Updates about your requests, reviews and account will show here.')} />
      )}
    </div>
  );
}

function Profile() {
  const { tr, setLocale } = useI18n();
  const { user, setUser } = useAuth();
  const toast = useToast();
  usePageTitle(tr('الملف الشخصي', 'Profile'));
  const f = useForm({ name: user.name, phone: user.phone || '', locale: user.locale });

  async function save(e) {
    e.preventDefault();
    // الجوال ينضاف مرة وحدة بس (لو فاضي) — بعدها ما يتعدل من هنا
    const res = await f.submit((v) => patch('/me', { name: v.name, locale: v.locale, ...(user.phone ? {} : { phone: v.phone.trim() || null }) }));
    if (res?.user) {
      setUser(res.user);
      setLocale(res.user.locale);
      toast.success(tr('انحفظت التغييرات', 'Saved'));
    }
  }

  return (
    <div className="space-y-6">
      <ProfileCard />
      <form onSubmit={save} className="panel space-y-5 p-5 sm:p-6" noValidate>
        <h2 className="text-lg font-bold">{tr('عدّل معلوماتك', 'Edit your info')}</h2>
        <ErrorAlert error={f.error} />
        <TextField label={tr('الاسم', 'Name')} value={f.values.name} onChange={f.set('name')} error={f.errors.name} maxLength={80} />
        {!user.phone && (
          <PhoneField label={tr('رقم الجوال', 'Mobile')} value={f.values.phone} onChange={f.set('phone')} error={f.errors.phone} hint={tr('ينضاف مرة وحدة — وبعدها ما يتغير إلا عن طريق الدعم.', 'Added once — after that only support can change it.')} />
        )}
        <SelectField label={tr('لغة الموقع', 'Language')} value={f.values.locale} onChange={f.set('locale')}>
          <option value="ar">العربية</option>
          <option value="en">English</option>
          <option value="ur">اردو</option>
        </SelectField>
        <Button type="submit" loading={f.submitting}>{tr('احفظ التغييرات', 'Save changes')}</Button>
      </form>

      {user.role === 'customer' && <AddressBook />}
      {user.role === 'customer' && <MonthlyReportToggle />}
      {user.role === 'customer' && <AssistantMemory />}
      {['staff', 'company'].includes(user.role) && <IdentityCard />}

      <DownloadMyData />
      <DeleteAccount />
    </div>
  );
}

/** تقرير الشهر بالإيميل: صرفت كم ووفّرت كم وصيانات قادمة */
function MonthlyReportToggle() {
  const { tr } = useI18n();
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ['monthly-report'], queryFn: () => get('/me/monthly-report') });
  if (!data) return null;
  return (
    <section className="panel p-5 sm:p-6">
      <Checkbox
        checked={data.enabled}
        onChange={async (e) => {
          await put('/me/monthly-report', { enabled: e.target.checked }).catch(() => {});
          qc.invalidateQueries({ queryKey: ['monthly-report'] });
        }}
        label={tr('أرسل لي ملخص شهري بالإيميل', 'Email me a monthly summary')}
        description={tr('كم خدمة خلصت، كم وفّرت، نقاطك، والصيانات اللي قرّب موعدها.', 'Services done, savings, points and upcoming maintenance.')}
      />
    </section>
  );
}

export default function AccountRoutes() {
  const { tr } = useI18n();
  const { user } = useAuth();
  const isCustomer = user.role === 'customer';
  // حساب الشركة/الإدارة: هنا إعدادات الحساب فقط (الإشعارات، الملف الشخصي، الأمان) — صفحات العميل للعملاء وحدهم
  const nav = [
    isCustomer && { to: '/account', end: true, label: tr('نظرة عامة', 'Overview'), icon: LayoutDashboard },
    user.role === 'company' && { to: '/company', label: tr('لوحة الشركة', 'Company dashboard'), icon: Building2 },
    user.role === 'admin' && { to: '/admin', label: tr('لوحة الإدارة', 'Admin panel'), icon: ShieldCheck },
    isCustomer && { to: '/account/requests', label: tr('طلباتي', 'My requests'), icon: ClipboardList },
    isCustomer && { to: '/account/jobs', label: tr('انشر شغلك', 'Post a job'), icon: Megaphone },
    isCustomer && { to: '/account/home', label: tr('بيتي', 'My home'), icon: HomeIcon },
    isCustomer && { to: '/account/history', label: tr('سجل الصيانة', 'Maintenance history'), icon: ScrollText },
    isCustomer && { to: '/account/wallet', label: tr('رصيدي', 'My balance'), icon: WalletIcon },
    isCustomer && { to: '/account/plus', label: tr('فزعة بلس', 'Fazaa Plus'), icon: Crown },
    isCustomer && { to: '/account/favorites', label: tr('المحفوظة', 'Saved'), icon: Heart },
    isCustomer && { to: '/account/reviews', label: tr('تقييماتي', 'My reviews'), icon: Star },
    isCustomer && { to: '/account/org', label: tr('حساب المنشأة', 'Organization'), icon: Building2 },
    { to: '/account/notifications', label: tr('الإشعارات', 'Notifications'), icon: Bell, badge: user.unreadNotifications },
    { to: '/account/support', label: tr('الدعم', 'Support'), icon: LifeBuoy },
    { to: '/account/profile', label: tr('الملف الشخصي', 'Profile'), icon: User },
    { to: '/account/security', label: tr('الأمان', 'Security'), icon: ShieldCheck },
  ];
  const customerOnly = (el) => (isCustomer ? el : <Navigate to={homeFor(user)} replace />);
  return (
    <DashboardShell title={isCustomer ? tr(`هلا ${user.name.split(' ')[0]}`, `Hi, ${user.name.split(' ')[0]}`) : tr('إعدادات الحساب', 'Account settings')} nav={nav}>
      <Routes>
        <Route index element={customerOnly(<Overview />)} />
        <Route path="requests" element={customerOnly(<MyRequests />)} />
        <Route path="requests/:ref" element={customerOnly(<RequestDetail side="customer" />)} />
        <Route path="quotes/:group" element={customerOnly(<QuoteCompare />)} />
        <Route path="favorites" element={customerOnly(<Favorites />)} />
        <Route path="reviews" element={customerOnly(<MyReviews />)} />
        <Route path="org" element={customerOnly(<Organization />)} />
        <Route path="jobs" element={customerOnly(<MyJobs />)} />
        <Route path="home" element={customerOnly(<MyHome />)} />
        <Route path="plus" element={customerOnly(<PlusPage />)} />
        <Route path="year" element={customerOnly(<YearReview />)} />
        <Route path="history" element={customerOnly(<MaintenanceHistory />)} />
        <Route path="wallet" element={customerOnly(<WalletPage />)} />
        <Route path="support" element={<SupportList />} />
        <Route path="support/:id" element={<SupportThread />} />
        <Route path="jobs/:id" element={customerOnly(<MyJobPage />)} />
        <Route path="org/join/:token" element={customerOnly(<JoinOrganization />)} />
        <Route path="notifications" element={<Notifications />} />
        <Route path="profile" element={<Profile />} />
        <Route path="security" element={<Security />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </DashboardShell>
  );
}
