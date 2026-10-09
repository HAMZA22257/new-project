import { useState } from 'react';
import { Routes, Route, Link, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { LayoutDashboard, ClipboardList, Heart, Star, Bell, User, ShieldCheck, Building2, ChevronLeft, ChevronRight, Inbox, Search } from 'lucide-react';
import { DashboardShell, RequestStatus, notificationText } from '../../components/Dashboard.jsx';
import RequestDetail from '../../components/RequestDetail.jsx';
import CompanyCard from '../../components/CompanyCard.jsx';
import { Alert, Button, EmptyState, ErrorAlert, Modal, PageLoader, Pagination, PasswordField, Segmented, SelectField, StatCard, Stars, TextField, useForm, cx } from '../../components/ui.jsx';
import Security from './Security.jsx';
import NotFound from '../NotFound.jsx';
import { useI18n } from '../../lib/i18n.jsx';
import { useAuth, homeFor } from '../../lib/auth.jsx';
import { useToast } from '../../lib/toast.jsx';
import { get, post, patch, del } from '../../lib/api.js';
import { displayPhone, formatDate, timeAgo } from '../../lib/format.js';
import { usePageTitle } from '../../lib/usePageTitle.js';

function RequestRow({ r, to }) {
  const { L, locale, isAr } = useI18n();
  const Chevron = isAr ? ChevronLeft : ChevronRight;
  return (
    <li>
      <Link to={to} className="flex items-center gap-4 px-4 py-3.5 transition hover:bg-slate-50 sm:px-5">
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-slate-900">{L({ nameAr: r.serviceAr, nameEn: r.serviceEn })} {r.companyName && <span className="font-normal text-slate-500">— {r.companyName}</span>}</p>
          <p className="text-sm text-slate-500"><bdi className="font-mono">{r.ref}</bdi> · {formatDate(r.createdAt, locale)}</p>
        </div>
        <RequestStatus status={r.status} />
        <Chevron className="size-4 text-slate-400" />
      </Link>
    </li>
  );
}

function Overview() {
  const { tr } = useI18n();
  const { user } = useAuth();
  usePageTitle(tr('حسابي', 'My account'));
  const isCustomer = user.role === 'customer';
  const { data: open } = useQuery({ queryKey: ['requests', 'mine', 'open', 1], queryFn: () => get('/requests/mine?status=open'), enabled: isCustomer });
  const { data: favs } = useQuery({ queryKey: ['favorites'], queryFn: () => get('/me/favorites'), enabled: isCustomer });

  return (
    <div className="space-y-6">
      {user.role !== 'customer' && (
        <Alert tone="info" action={<Button to={homeFor(user)}>{user.role === 'admin' ? tr('لوحة الإدارة', 'Admin panel') : tr('لوحة الشركة', 'Company dashboard')}</Button>}>
          {user.role === 'admin' ? tr('أنت مسجل كمدير للمنصة.', 'You are signed in as an admin.') : tr('هذا حساب شركة. إدارة شركتك وطلباتها من لوحة الشركة.', 'This is a business account. Manage your company from the dashboard.')}
        </Alert>
      )}
      {isCustomer && (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <StatCard label={tr('طلبات مفتوحة', 'Open requests')} value={open?.total ?? '—'} icon={ClipboardList} />
            <StatCard label={tr('شركات محفوظة', 'Saved companies')} value={favs?.results.length ?? '—'} icon={Heart} tone="red" />
            <StatCard label={tr('إشعارات غير مقروءة', 'Unread notifications')} value={user.unreadNotifications} icon={Bell} tone="amber" />
          </div>
          <section className="card overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <h2 className="text-lg font-bold">{tr('طلباتك المفتوحة', 'Your open requests')}</h2>
              <Link to="/account/requests" className="link text-sm">{tr('كل الطلبات', 'All requests')}</Link>
            </div>
            {open?.requests.length ? (
              <ul className="divide-y divide-slate-100">
                {open.requests.slice(0, 5).map((r) => <RequestRow key={r.ref} r={r} to={`/account/requests/${r.ref}`} />)}
              </ul>
            ) : (
              <div className="p-6 text-center">
                <p className="text-slate-600">{tr('لا توجد طلبات مفتوحة.', 'No open requests.')}</p>
                <Button to="/services" variant="soft" className="mt-3"><Search className="size-4" /> {tr('ابحث عن خدمة', 'Find a service')}</Button>
              </div>
            )}
          </section>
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
          <ul className="card divide-y divide-slate-100 overflow-hidden">
            {data.requests.map((r) => <RequestRow key={r.ref} r={r} to={`/account/requests/${r.ref}`} />)}
          </ul>
          <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onChange={setPage} />
        </>
      ) : (
        <EmptyState icon={ClipboardList} title={tr('لا توجد طلبات', 'No requests')} description={tr('عندما ترسل طلب خدمة لأي شركة سيظهر هنا وتتابع حالته.', 'Requests you send will appear here.')} action={<Button to="/services">{tr('ابحث عن خدمة', 'Find a service')}</Button>} />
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
    return <EmptyState icon={Heart} title={tr('لا توجد شركات محفوظة', 'No saved companies')} description={tr('اضغط على ♡ في أي شركة لحفظها والرجوع لها لاحقًا.', 'Tap ♡ on any company to save it.')} action={<Button to="/search">{tr('تصفح الشركات', 'Browse companies')}</Button>} />;
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {data.results.map((c) => <CompanyCard key={c.id} company={c} />)}
    </div>
  );
}

function MyReviews() {
  const { tr, locale } = useI18n();
  usePageTitle(tr('تقييماتي', 'My reviews'));
  const { data, isLoading } = useQuery({ queryKey: ['my-reviews'], queryFn: () => get('/me/reviews') });
  if (isLoading) return <PageLoader />;
  if (!data?.reviews.length) return <EmptyState icon={Star} title={tr('لم تكتب تقييمات بعد', 'No reviews yet')} description={tr('بعد إنجاز أي طلب يمكنك تقييم الشركة من صفحة الطلب.', 'After a request is completed you can review it.')} />;
  return (
    <ul className="space-y-3">
      {data.reviews.map((r) => (
        <li key={r.id} className="card p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Link to={`/companies/${r.companySlug}`} className="font-bold hover:text-brand-700">{r.companyName}</Link>
            <span className="text-sm text-slate-500">{formatDate(r.createdAt, locale)}</span>
          </div>
          <Stars value={r.rating} className="mt-1" />
          {r.comment && <p className="mt-2 text-slate-700">{r.comment}</p>}
          {r.reply && <p className="mt-2 rounded-xl bg-brand-50 p-3 text-[15px]"><span className="font-semibold">{tr('رد الشركة: ', 'Reply: ')}</span>{r.reply}</p>}
          {r.status === 'hidden' && <p className="mt-2 text-sm text-red-600">{tr('تم إخفاء هذا التقييم من قبل الإدارة.', 'Hidden by moderators.')}</p>}
        </li>
      ))}
    </ul>
  );
}

export function Notifications() {
  const { tr, locale } = useI18n();
  usePageTitle(tr('الإشعارات', 'Notifications'));
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [page, setPage] = useState(1);
  const { data, isLoading } = useQuery({ queryKey: ['notifications', page], queryFn: () => get(`/me/notifications?page=${page}`) });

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
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-slate-600">{tr(`${data.unread} غير مقروء`, `${data.unread} unread`)}</p>
        {data.unread > 0 && <Button variant="secondary" size="sm" onClick={markAll}>{tr('تحديد الكل كمقروء', 'Mark all read')}</Button>}
      </div>
      {data.notifications.length ? (
        <>
          <ul className="card divide-y divide-slate-100 overflow-hidden">
            {data.notifications.map((n) => (
              <li key={n.id}>
                <button type="button" onClick={() => open(n)} className={cx('flex w-full items-start gap-3 px-5 py-4 text-start transition hover:bg-slate-50', !n.read && 'bg-brand-50/50')}>
                  <span className={cx('mt-2 size-2.5 shrink-0 rounded-full', n.read ? 'bg-transparent' : 'bg-brand-600')} />
                  <span className="flex-1">
                    <span className={cx('block text-[15px]', !n.read && 'font-semibold')}>{notificationText(n, tr)}</span>
                    <span className="text-sm text-slate-500">{timeAgo(n.createdAt, locale)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onChange={setPage} />
        </>
      ) : (
        <EmptyState icon={Inbox} title={tr('لا توجد إشعارات', 'No notifications')} description={tr('ستصلك هنا تحديثات الطلبات والتقييمات.', 'Updates about requests and reviews will show here.')} />
      )}
    </div>
  );
}

function Profile() {
  const { tr, setLocale } = useI18n();
  const { user, setUser, logout } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  usePageTitle(tr('الملف الشخصي', 'Profile'));
  const f = useForm({ name: user.name, phone: user.phone ? displayPhone(user.phone).replace(/\s/g, '') : '', locale: user.locale });
  const [deleteOpen, setDeleteOpen] = useState(false);
  const d = useForm({ password: '' });

  async function save(e) {
    e.preventDefault();
    const res = await f.submit((v) => patch('/me', { name: v.name, phone: v.phone.trim() || null, locale: v.locale }));
    if (res?.user) {
      setUser(res.user);
      setLocale(res.user.locale);
      toast.success(tr('تم حفظ التغييرات', 'Saved'));
    }
  }

  async function deleteAccount(e) {
    e.preventDefault();
    const ok = await d.submit((v) => del('/me', { password: v.password }));
    if (ok !== undefined) {
      await logout();
      navigate('/');
      toast.success(tr('تم حذف حسابك نهائيًا.', 'Your account was deleted.'));
    }
  }

  return (
    <div className="space-y-6">
      <form onSubmit={save} className="card space-y-5 p-5 sm:p-6" noValidate>
        <h2 className="text-lg font-bold">{tr('معلوماتك', 'Your info')}</h2>
        <ErrorAlert error={f.error} />
        <TextField label={tr('الاسم', 'Name')} value={f.values.name} onChange={f.set('name')} error={f.errors.name} maxLength={80} />
        <TextField label={tr('البريد الإلكتروني', 'Email')} type="email" value={user.email} disabled hint={tr('لتغيير البريد تواصل مع الدعم.', 'Contact support to change email.')} />
        <TextField label={tr('رقم الجوال', 'Mobile')} type="tel" placeholder="05XXXXXXXX" value={f.values.phone} onChange={f.set('phone')} error={f.errors.phone} />
        <SelectField label={tr('لغة الموقع', 'Language')} value={f.values.locale} onChange={f.set('locale')}>
          <option value="ar">العربية</option>
          <option value="en">English</option>
        </SelectField>
        <Button type="submit" loading={f.submitting}>{tr('حفظ التغييرات', 'Save changes')}</Button>
      </form>

      {user.role === 'customer' && (
        <section className="card border-red-200 p-5 sm:p-6">
          <h2 className="text-lg font-bold text-red-700">{tr('حذف الحساب', 'Delete account')}</h2>
          <p className="mt-1 text-slate-600">{tr('سيتم حذف بياناتك الشخصية ومحفوظاتك وإشعاراتك نهائيًا. التقييمات تبقى باسم "مستخدم محذوف".', 'Your personal data, saved companies and notifications are deleted permanently.')}</p>
          <Button variant="danger-soft" className="mt-4" onClick={() => setDeleteOpen(true)}>{tr('حذف حسابي', 'Delete my account')}</Button>
        </section>
      )}

      <Modal
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title={tr('تأكيد حذف الحساب', 'Confirm deletion')}
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeleteOpen(false)}>{tr('إلغاء', 'Cancel')}</Button>
            <Button variant="danger" type="submit" form="delete-form" loading={d.submitting}>{tr('حذف نهائي', 'Delete permanently')}</Button>
          </>
        }
      >
        <form id="delete-form" onSubmit={deleteAccount} className="space-y-4">
          <Alert tone="error">{tr('لا يمكن التراجع عن هذا الإجراء.', 'This cannot be undone.')}</Alert>
          <ErrorAlert error={d.error} />
          <PasswordField label={tr('أدخل كلمة المرور للتأكيد', 'Enter your password to confirm')} autoComplete="current-password" value={d.values.password} onChange={d.set('password')} error={d.errors.password} />
        </form>
      </Modal>
    </div>
  );
}

export default function AccountRoutes() {
  const { tr } = useI18n();
  const { user } = useAuth();
  const isCustomer = user.role === 'customer';
  const nav = [
    { to: '/account', end: true, label: tr('نظرة عامة', 'Overview'), icon: LayoutDashboard },
    user.role === 'company' && { to: '/company', label: tr('لوحة الشركة', 'Company dashboard'), icon: Building2 },
    user.role === 'admin' && { to: '/admin', label: tr('لوحة الإدارة', 'Admin panel'), icon: ShieldCheck },
    isCustomer && { to: '/account/requests', label: tr('طلباتي', 'My requests'), icon: ClipboardList },
    isCustomer && { to: '/account/favorites', label: tr('المحفوظة', 'Saved'), icon: Heart },
    isCustomer && { to: '/account/reviews', label: tr('تقييماتي', 'My reviews'), icon: Star },
    { to: '/account/notifications', label: tr('الإشعارات', 'Notifications'), icon: Bell, badge: user.unreadNotifications },
    { to: '/account/profile', label: tr('الملف الشخصي', 'Profile'), icon: User },
    { to: '/account/security', label: tr('الأمان', 'Security'), icon: ShieldCheck },
  ];
  return (
    <DashboardShell title={tr(`مرحبًا، ${user.name.split(' ')[0]}`, `Hi, ${user.name.split(' ')[0]}`)} nav={nav}>
      <Routes>
        <Route index element={<Overview />} />
        <Route path="requests" element={<MyRequests />} />
        <Route path="requests/:ref" element={<RequestDetail side="customer" />} />
        <Route path="favorites" element={<Favorites />} />
        <Route path="reviews" element={<MyReviews />} />
        <Route path="notifications" element={<Notifications />} />
        <Route path="profile" element={<Profile />} />
        <Route path="security" element={<Security />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </DashboardShell>
  );
}
