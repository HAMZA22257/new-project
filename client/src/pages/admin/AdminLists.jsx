import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Search, ArrowRight, ArrowLeft, ShieldCheck, Lock, Mail, Pencil } from 'lucide-react';
import { RequestStatus, CompanyStatus } from '../../components/Dashboard.jsx';
import ReviewPhotos from '../../components/ReviewPhotos.jsx';
import { Alert, Badge, Button, cx, EmptyState, ErrorAlert, Modal, PageLoader, Pagination, Segmented, Stars, TextArea, TextField, useForm } from '../../components/ui.jsx';
import { useI18n } from '../../lib/i18n.jsx';
import { useCatalog } from '../../lib/catalog.js';
import { useToast } from '../../lib/toast.jsx';
import { api, get, post, toQuery } from '../../lib/api.js';
import { errorMessage } from '../../lib/messages.js';
import { auditLabel } from '../../lib/auditLabels.js';
import { displayPhone, formatDate, formatDateTime } from '../../lib/format.js';
import { usePageTitle } from '../../lib/usePageTitle.js';
import { BulkBar, ExportButton, SelectBox, useSelection } from './AdminOps.jsx';
import PhoneField from '../../components/PhoneField.jsx';

function usePaged(key, url, deps) {
  const [page, setPage] = useState(1);
  const q = useQuery({ queryKey: [key, ...deps, page], queryFn: () => get(`${url}${url.includes('?') ? '&' : '?'}page=${page}`) });
  return { ...q, page, setPage };
}

const ROLE = { customer: ['عميل', 'Customer', 'slate'], company: ['شركة', 'Business', 'brand'], admin: ['مدير', 'Admin', 'purple'] };
const USTATUS = { active: ['نشط', 'Active', 'green'], suspended: ['موقوف', 'Suspended', 'red'], deleted: ['محذوف', 'Deleted', 'slate'] };

function Tag({ map, value }) {
  const { tr } = useI18n();
  const [ar, en, tone] = map[value] || [value, value, 'slate'];
  return <Badge tone={tone}>{tr(ar, en)}</Badge>;
}

// ——— المستخدمون ———
export function AdminUsers() {
  const { tr, locale } = useI18n();
  usePageTitle(tr('المستخدمون', 'Users'));
  const [role, setRole] = useState('all');
  const [q, setQ] = useState('');
  const [term, setTerm] = useState('');
  const { data, isLoading, error, page, setPage } = usePaged('admin-users', `/admin/users${toQuery({ role, q: term })}`, [role, term]);

  return (
    <div className="space-y-4">
      <div className="flex justify-end"><ExportButton kind="customers" label={tr('تصدير العملاء Excel', 'Export customers')} /></div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented
          value={role}
          onChange={(v) => { setRole(v); setPage(1); }}
          options={[
            { value: 'all', label: tr('الكل', 'All') },
            { value: 'customer', label: tr('عملاء', 'Customers') },
            { value: 'company', label: tr('شركات', 'Businesses') },
            { value: 'admin', label: tr('مديرون', 'Admins') },
          ]}
        />
        <form onSubmit={(e) => { e.preventDefault(); setTerm(q); setPage(1); }} className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4.5 -translate-y-1/2 text-slate-400" />
          <input className="input ps-10" placeholder={tr('اسم، بريد، جوال…', 'Name, email, phone…')} value={q} onChange={(e) => setQ(e.target.value)} aria-label={tr('بحث', 'Search')} />
        </form>
      </div>
      <ErrorAlert error={error} />
      {!data ? (isLoading && <PageLoader />) : (
        <>
          <div className="card overflow-x-auto" tabIndex={0}>
            <table className="w-full min-w-[720px] text-[0.9375rem]">
              <thead className="bg-slate-50 text-sm text-slate-600">
                <tr>
                  <th className="px-4 py-3 text-start font-semibold">{tr('المستخدم', 'User')}</th>
                  <th className="px-4 py-3 text-start font-semibold">{tr('النوع', 'Role')}</th>
                  <th className="px-4 py-3 text-start font-semibold">{tr('الحالة', 'Status')}</th>
                  <th className="px-4 py-3 text-start font-semibold">{tr('الأمان', 'Security')}</th>
                  <th className="px-4 py-3 text-start font-semibold">{tr('التسجيل / آخر دخول', 'Joined / last login')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.users.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <Link to={`/admin/users/${u.id}`} className="font-semibold text-brand-700 hover:underline">{u.name}</Link>
                      <p className="ltr text-sm text-slate-500">{u.email}</p>
                    </td>
                    <td className="px-4 py-3"><Tag map={ROLE} value={u.role} /></td>
                    <td className="px-4 py-3"><Tag map={USTATUS} value={u.status} /></td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        {u.emailVerified ? <Badge tone="green">{tr('الإيميل مؤكد', 'Email verified')}</Badge> :<Badge tone="amber">{tr('إيميل مو مؤكد', 'Unverified')}</Badge>}
                        {u.totpEnabled && <Badge tone="brand" icon={ShieldCheck}>2FA</Badge>}
                        {u.locked && <Badge tone="red" icon={Lock}>{tr('مقفل', 'Locked')}</Badge>}
                        {u.failedLogins >= 3 && !u.locked && <Badge tone="amber">{tr(`${u.failedLogins} محاولات غلط`, `${u.failedLogins} failed`)}</Badge>}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-sm text-slate-500">{formatDate(u.createdAt, locale)}<br />{u.lastLoginAt ? formatDateTime(u.lastLoginAt, locale) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={page} pageSize={data.pageSize} total={data.total} onChange={setPage} />
        </>
      )}
    </div>
  );
}

/** تغيير جوال أو إيميل المستخدم (طلب دعم) — بعد تأكيد هوية صاحب الحساب */
function ContactModal({ user, onClose, onDone }) {
  const { tr } = useI18n();
  const toast = useToast();
  const f = useForm({ email: user.email, phone: user.phone || '', note: '' });
  async function save() {
    const res = await f.submit((v) => api(`/admin/users/${user.id}/contact`, { method: 'PATCH', body: { email: v.email.trim(), phone: v.phone.trim() || null, note: v.note.trim() || null } }));
    if (res?.ok) {
      toast.success(res.changed.length ? tr('تم التغيير — وصله إشعار في حسابه', 'Changed — the user was notified') : tr('ما فيه تغيير', 'Nothing changed'));
      onDone();
    }
  }
  return (
    <Modal
      open
      onClose={onClose}
      title={tr('تغيير بيانات التواصل', 'Change contact details')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{tr('إلغاء', 'Cancel')}</Button>
          <Button onClick={save} loading={f.submitting}>{tr('احفظ', 'Save')}</Button>
        </>
      }
    >
      <div className="space-y-4">
        <Alert tone="warning">{tr('تأكد من هوية صاحب الحساب أول (مثلًا يكلمك من نفس الإيميل أو يرسل صورة الهوية). الإيميل الجديد لازم يتأكد من صاحبه برمز.', 'Confirm the owner’s identity first. A new email must be confirmed with a code.')}</Alert>
        <ErrorAlert error={f.error} />
        <TextField label={tr('الإيميل', 'Email')} type="email" dir="ltr" value={f.values.email} onChange={f.set('email')} error={f.errors.email} />
        <PhoneField label={tr('رقم الجوال', 'Mobile')} value={f.values.phone} onChange={f.set('phone')} error={f.errors.phone} />
        <TextField label={tr('ملاحظة (ليش تغيّر)', 'Note (why)')} value={f.values.note} onChange={f.set('note')} maxLength={300} />
      </div>
    </Modal>
  );
}

export function AdminUser() {
  const { id } = useParams();
  const { tr, locale, isRtl } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const { data, isLoading, error } = useQuery({ queryKey: ['admin-user', id], queryFn: () => get(`/admin/users/${id}`) });
  const [suspendOpen, setSuspendOpen] = useState(false);
  const [contactOpen, setContactOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const Back = isRtl ? ArrowRight : ArrowLeft;

  async function act(action) {
    setBusy(true);
    try {
      await post(`/admin/users/${id}/status`, { action, reason: reason.trim() || null });
      qc.invalidateQueries({ queryKey: ['admin-user', id] });
      qc.invalidateQueries({ queryKey: ['admin-users'] });
      setSuspendOpen(false);
      toast.success(tr('تم الإجراء', 'Done'));
    } catch (err) {
      toast.error(errorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  }

  if (isLoading) return <PageLoader />;
  if (error) return <ErrorAlert error={error} />;
  const { user: u, company, counts, activity } = data;

  return (
    <div className="space-y-5">
      <Link to="/admin/users" className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-brand-700"><Back className="size-4" /> {tr('كل المستخدمين', 'All users')}</Link>
      <section className="card p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold">{u.name}</h2>
            <p className="ltr text-slate-600">{u.email}</p>
            {u.phone && <p className="text-slate-600" dir="ltr">{displayPhone(u.phone)}</p>}
            <div className="mt-2 flex flex-wrap gap-1.5">
              <Tag map={ROLE} value={u.role} />
              <Tag map={USTATUS} value={u.status} />
              {u.emailVerified && <Badge tone="green">{tr('إيميل مؤكد', 'Email verified')}</Badge>}
              {u.totpEnabled && <Badge tone="brand" icon={ShieldCheck}>2FA</Badge>}
            </div>
            {u.statusReason && <p className="mt-2 text-sm text-red-700">{tr('سبب الإيقاف: ', 'Suspension reason: ')}{u.statusReason}</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            {u.status === 'active' && <Button variant="danger-soft" onClick={() => { setReason(''); setSuspendOpen(true); }}>{tr('وقّف الحساب', 'Suspend')}</Button>}
            {u.status === 'suspended' && <Button onClick={() => act('activate')} loading={busy}>{tr('رجّع التفعيل', 'Reactivate')}</Button>}
            {(u.failedLogins > 0 || u.lockedUntil) && <Button variant="secondary" onClick={() => act('unlock')} loading={busy}><Lock className="size-4" /> {tr('فك القفل', 'Unlock')}</Button>}
            {!u.emailVerified && u.status === 'active' && <Button variant="secondary" onClick={() => act('verify_email')} loading={busy}>{tr('أكّد الإيميل يدوي', 'Mark email verified')}</Button>}
            {counts.activeSessions > 0 && <Button variant="secondary" onClick={() => act('logout_all')} loading={busy}>{tr('طلّعه من كل الأجهزة', 'Sign out everywhere')}</Button>}
            {u.role !== 'admin' && u.status !== 'deleted' && (
              <Button variant="secondary" onClick={() => setContactOpen(true)}><Pencil className="size-4" /> {tr('غيّر الجوال أو الإيميل', 'Change mobile or email')}</Button>
            )}
            <Button variant="ghost" href={`mailto:${u.email}`}><Mail className="size-4" /> {tr('مراسلة', 'Email')}</Button>
          </div>
        </div>
        <dl className="mt-5 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          {[
            [tr('الطلبات', 'Requests'), counts.requests],
            [tr('التقييمات', 'Reviews'), counts.reviews],
            [tr('البلاغات المرسلة', 'Reports sent'), counts.reports],
            [tr('جلسات نشطة', 'Active sessions'), counts.activeSessions],
          ].map(([k, v]) => (
            <div key={k} className="rounded-xl bg-slate-50 p-3"><dt className="text-slate-500">{k}</dt><dd className="text-lg font-bold">{v}</dd></div>
          ))}
        </dl>
        {company && (
          <p className="mt-4 flex items-center gap-2 text-[0.9375rem]">{tr('الشركة:', 'Company:')} <Link to={`/admin/companies/${company.id}`} className="link">{company.name}</Link> <CompanyStatus status={company.status} /></p>
        )}
      </section>
      {contactOpen && (
        <ContactModal
          user={u}
          onClose={() => setContactOpen(false)}
          onDone={() => {
            setContactOpen(false);
            qc.invalidateQueries({ queryKey: ['admin-user', id] });
            qc.invalidateQueries({ queryKey: ['admin-users'] });
          }}
        />
      )}
      <section className="card p-5">
        <h3 className="mb-3 font-bold">{tr('آخر النشاط', 'Recent activity')}</h3>
        <ul className="divide-y divide-slate-100 text-sm">
          {activity.map((a, i) => (
            <li key={i} className="flex flex-wrap justify-between gap-2 py-2">
              <span className="text-slate-700" title={a.action}>{auditLabel(a.action, tr)}</span>
              <span className="text-slate-500"><bdi dir="ltr">{a.ip}</bdi> · {formatDateTime(a.createdAt, locale)}</span>
            </li>
          ))}
        </ul>
      </section>
      <Modal
        open={suspendOpen}
        onClose={() => setSuspendOpen(false)}
        title={tr('وقّف الحساب', 'Suspend account')}
        footer={
          <>
            <Button variant="secondary" onClick={() => setSuspendOpen(false)}>{tr('إلغاء', 'Cancel')}</Button>
            <Button variant="danger" loading={busy} disabled={reason.trim().length < 3} onClick={() => act('suspend')}>{tr('وقّف وطلّعه', 'Suspend & sign out')}</Button>
          </>
        }
      >
        <p className="mb-3 text-slate-600">{tr('المستخدم بيطلع من كل الأجهزة على طول وما بيقدر يدخل.', 'The user is signed out everywhere immediately.')}</p>
        <TextArea label={tr('السبب', 'Reason')} rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
      </Modal>
    </div>
  );
}

// ——— البلاغات ———
const REASON_LABEL = {
  wrong_info: ['معلومات غير صحيحة', 'False information'],
  misleading_price: ['سعر مضلل', 'Misleading price'],
  fake: ['شركة وهمية', 'Fake company'],
  inappropriate: ['محتوى مخالف أو غير لائق', 'Illegal/inappropriate'],
  abuse: ['إساءة', 'Abuse'],
  service_issue: ['مشكلة في الخدمة', 'Service problem'],
  other: ['أخرى', 'Other'],
};
const TARGET_LABEL = { company: ['الشركة', 'Company'], review: ['تقييم', 'Review'], photo: ['صورة', 'Photo'] };

export function AdminReports() {
  const { tr, locale } = useI18n();
  usePageTitle(tr('البلاغات', 'Reports'));
  const qc = useQueryClient();
  const toast = useToast();
  const [status, setStatus] = useState('open');
  const { data, isLoading, error, page, setPage } = usePaged('admin-reports', `/admin/reports?status=${status}`, [status]);
  const [handling, setHandling] = useState(null);
  const [note, setNote] = useState('');

  async function handle(next) {
    try {
      await post(`/admin/reports/${handling.id}`, { status: next, note: note.trim() || null });
      qc.invalidateQueries({ queryKey: ['admin-reports'] });
      qc.invalidateQueries({ queryKey: ['admin-stats'] });
      setHandling(null);
      toast.success(tr('تحدّث البلاغ', 'Report updated'));
    } catch (err) {
      toast.error(errorMessage(err, locale));
    }
  }

  return (
    <div className="space-y-4">
      <Segmented value={status} onChange={(v) => { setStatus(v); setPage(1); }} options={[
        { value: 'open', label: tr('مفتوحة', 'Open') },
        { value: 'in_review', label: tr('قيد المراجعة', 'In review') },
        { value: 'resolved', label: tr('تم الحل', 'Resolved') },
        { value: 'dismissed', label: tr('مرفوضة', 'Dismissed') },
        { value: 'all', label: tr('الكل', 'All') },
      ]} />
      {!data ? (isLoading ? <PageLoader /> : <ErrorAlert error={error} />) : data.reports.length ? (
        <>
          <ul className="space-y-3">
            {data.reports.map((r) => (
              <li key={r.id} className="card p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="red">{tr(...(REASON_LABEL[r.reason] || [r.reason, r.reason]))}</Badge>
                    <Badge>{tr(...(TARGET_LABEL[r.targetType] || [r.targetType, r.targetType]))}</Badge>
                    {r.status === 'in_review' && <Badge tone="amber">{tr('قيد المراجعة', 'In review')}</Badge>}
                    <Link to={`/admin/companies/${r.companyId}`} className="font-bold hover:text-brand-700">{r.companyName}</Link>
                  </div>
                  <span className="text-sm text-slate-500">{formatDateTime(r.createdAt, locale)}</span>
                </div>
                {r.targetType === 'review' && r.reviewComment && (
                  <blockquote className="mt-2 border-s-4 border-slate-200 ps-3 text-sm text-slate-600">{r.reviewComment}</blockquote>
                )}
                {r.targetType === 'photo' && r.photoUrl && (
                  <a href={r.photoUrl} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block"><img src={r.photoUrl} alt="" className="size-24 rounded-lg object-cover" loading="lazy" /></a>
                )}
                {r.details && <p className="mt-2 whitespace-pre-line text-slate-700">{r.details}</p>}
                <p className="mt-2 text-sm text-slate-500">{tr('المُبلِّغ: ', 'Reporter: ')}{r.reporterName} · <bdi>{r.reporterEmail}</bdi></p>
                {r.adminNote && <p className="mt-2 rounded-xl bg-slate-50 p-3 text-sm">{tr('ملاحظة الإدارة: ', 'Admin note: ')}{r.adminNote} {r.handlerName && `— ${r.handlerName}`}</p>}
                {(r.status === 'open' || r.status === 'in_review') && <Button size="sm" className="mt-3" onClick={() => { setHandling(r); setNote(r.adminNote || ''); }}>{tr('عالج البلاغ', 'Handle')}</Button>}
              </li>
            ))}
          </ul>
          <Pagination page={page} pageSize={data.pageSize} total={data.total} onChange={setPage} />
        </>
      ) : <EmptyState title={tr('ما فيه بلاغات هنا', 'No reports')} />}
      <Modal
        open={!!handling}
        onClose={() => setHandling(null)}
        title={tr('عالج البلاغ', 'Handle report')}
        footer={
          <>
            <Button variant="secondary" onClick={() => handle('dismissed')}>{tr('ارفض البلاغ', 'Dismiss')}</Button>
            {handling?.status === 'open' && <Button variant="secondary" onClick={() => handle('in_review')}>{tr('قيد المراجعة', 'Mark in review')}</Button>}
            <Button onClick={() => handle('resolved')}>{tr('تم الحل', 'Resolved')}</Button>
          </>
        }
      >
        <p className="mb-3 text-slate-600">{tr('إذا المخالفة كبيرة، علّق الشركة من صفحتها أول.', 'For serious violations, suspend the company from its page first.')}</p>
        <TextArea label={tr('ملاحظة داخلية', 'Internal note')} rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
      </Modal>
    </div>
  );
}

// ——— التقييمات ———
export function AdminReviews() {
  const { tr, locale } = useI18n();
  usePageTitle(tr('التقييمات', 'Reviews'));
  const qc = useQueryClient();
  const toast = useToast();
  const [status, setStatus] = useState('all');
  const { data, isLoading, error, page, setPage } = usePaged('admin-reviews', `/admin/reviews?status=${status}`, [status]);
  const [hiding, setHiding] = useState(null);
  const [note, setNote] = useState('');
  const selection = useSelection();
  async function bulkStatus(next) {
    try {
      const res = await post('/admin/reviews/bulk', { ids: selection.ids, status: next });
      toast.success(tr(`تحدّث ${res.updated} تقييم`, `${res.updated} reviews updated`));
      selection.clear();
      qc.invalidateQueries({ queryKey: ['admin-reviews'] });
    } catch (err) {
      toast.error(errorMessage(err, locale));
    }
  }
  async function setReviewStatus(r, next, reason = null) {
    try {
      await post(`/admin/reviews/${r.id}/status`, { status: next, note: reason });
      qc.invalidateQueries({ queryKey: ['admin-reviews'] });
      setHiding(null);
      toast.success(next === 'hidden' ? tr('انخفى التقييم وانحسب متوسط الشركة من جديد', 'Review hidden; rating recalculated') : tr('رجع التقييم منشور', 'Review published'));
    } catch (err) {
      toast.error(errorMessage(err, locale));
    }
  }
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented value={status} onChange={(v) => { setStatus(v); setPage(1); selection.clear(); }} options={[
          { value: 'all', label: tr('الكل', 'All') },
          { value: 'flagged', label: tr('أوقفها الإشراف التلقائي', 'Held automatically') },
          { value: 'published', label: tr('منشورة', 'Published') },
          { value: 'hidden', label: tr('مخفية', 'Hidden') },
        ]} />
        <ExportButton kind="reviews" />
      </div>
      {status === 'flagged' && <p className="text-sm text-slate-500">{tr('هذي التقييمات انوقفت تلقائيًا (كلام مسيء أو إشارات تقييم وهمي) وما تنحسب في تقييم الشركة لين تنشرها.', 'These were held automatically (abusive words or fake-review signals) and do not count until you publish them.')}</p>}
      {!data ? (isLoading ? <PageLoader /> : <ErrorAlert error={error} />) : data.reviews.length ? (
        <>
          <ul className="space-y-3">
            {data.reviews.map((r) => (
              <li key={r.id} className={cx('card p-5', selection.has(r.id) && 'ring-2 ring-brand-300')}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="flex items-center gap-2"><SelectBox selection={selection} id={r.id} label={tr('اختر التقييم', 'Select review')} /><span className="font-semibold">{r.customerName}</span> {tr('← ', '→ ')}<Link to={`/companies/${r.companySlug}`} className="link">{r.companyName}</Link></p>
                  <span className="text-sm text-slate-500"><bdi className="font-mono">{r.ref}</bdi> · {formatDate(r.createdAt, locale)}</span>
                </div>
                <Stars value={r.rating} className="mt-1" />
                {r.comment && <p className="mt-2 text-slate-700">{r.comment}</p>}
                <ReviewPhotos photos={r.photos} />
                {r.moderationNote && <p className="mt-2 rounded-xl bg-slate-50 p-2.5 text-sm">{tr('ملاحظة الإشراف: ', 'Moderation note: ')}{r.moderationNote}</p>}
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {r.status === 'hidden' && <Badge tone="red">{tr('مخفي', 'Hidden')}</Badge>}
                  {r.autoFlag && <Badge tone="amber">{r.autoFlag === 'abuse' ? tr('كلام مسيء', 'Abusive words') : tr('تقييم مشبوه', 'Suspected fake')}</Badge>}
                  {r.autoSignals?.sameNetworkAsOwner && <Badge tone="slate">{tr('من نفس شبكة صاحب الشركة', 'Same network as the owner')}</Badge>}
                  {r.autoSignals?.instantJobNewAccount && <Badge tone="slate">{tr(`حساب جديد وطلب خلص بعد ${r.autoSignals.instantJobNewAccount.jobMinutes} دقيقة`, `New account, job done in ${r.autoSignals.instantJobNewAccount.jobMinutes} min`)}</Badge>}
                  {r.autoSignals?.burstFromNewAccounts && <Badge tone="slate">{tr(`${r.autoSignals.burstFromNewAccounts} تقييمات من حسابات جديدة في يوم`, `${r.autoSignals.burstFromNewAccounts} reviews from new accounts in a day`)}</Badge>}
                  {r.openReports > 0 && <Badge tone="amber">{tr(`${r.openReports} بلاغ`, `${r.openReports} reports`)}</Badge>}
                  {r.status === 'published' ? (
                    <Button size="sm" variant="danger-soft" onClick={() => { setHiding(r); setNote(''); }}>{tr('خبّ التقييم', 'Hide')}</Button>
                  ) : (
                    <Button size="sm" variant="secondary" onClick={() => setReviewStatus(r, 'published')}>{tr('رجّعه منشور', 'Publish')}</Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
          <Pagination page={page} pageSize={data.pageSize} total={data.total} onChange={setPage} />
          <BulkBar selection={selection} allIds={data.reviews.map((r) => r.id)}>
            <Button size="sm" variant="secondary" disabled={!selection.count} onClick={() => bulkStatus('published')}>{tr('انشرها', 'Publish')}</Button>
            <Button size="sm" variant="danger-soft" disabled={!selection.count} onClick={() => bulkStatus('hidden')}>{tr('خبّها', 'Hide')}</Button>
          </BulkBar>
        </>
      ) : <EmptyState title={tr('ما فيه تقييمات', 'No reviews')} />}
      <Modal
        open={!!hiding}
        onClose={() => setHiding(null)}
        title={tr('خبّ التقييم', 'Hide review')}
        footer={
          <>
            <Button variant="secondary" onClick={() => setHiding(null)}>{tr('إلغاء', 'Cancel')}</Button>
            <Button variant="danger" disabled={note.trim().length < 3} onClick={() => setReviewStatus(hiding, 'hidden', note.trim())}>{tr('خبّه', 'Hide')}</Button>
          </>
        }
      >
        <p className="mb-3 text-slate-600">{tr('التقييم المخفي ما ينحسب في متوسط تقييم الشركة. سجّل سبب الإخفاء (مثل: إساءة، محتوى مخالف).', 'Hidden reviews are excluded from the company rating. Record the reason.')}</p>
        <TextArea label={tr('سبب الإخفاء', 'Reason')} rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
      </Modal>
    </div>
  );
}

// ——— الطلبات ———
export function AdminRequests() {
  const { tr, L, locale } = useI18n();
  const { cityById } = useCatalog();
  usePageTitle(tr('الطلبات', 'Requests'));
  const [status, setStatus] = useState('all');
  const { data, isLoading, error, page, setPage } = usePaged('admin-requests', `/admin/requests?status=${status}`, [status]);
  return (
    <div className="space-y-4">
      <div className="flex justify-end"><ExportButton kind="requests" /></div>
      <Segmented value={status} onChange={(v) => { setStatus(v); setPage(1); }} options={[
        { value: 'all', label: tr('الكل', 'All') },
        { value: 'new', label: tr('جديدة', 'New') },
        { value: 'accepted', label: tr('مقبولة', 'Accepted') },
        { value: 'in_progress', label: tr('جارية', 'In progress') },
        { value: 'completed', label: tr('مكتملة', 'Completed') },
        { value: 'cancelled', label: tr('ملغاة', 'Cancelled') },
      ]} />
      {!data ? (isLoading ? <PageLoader /> : <ErrorAlert error={error} />) : (
        <>
          <div className="card overflow-x-auto" tabIndex={0}>
            <table className="w-full min-w-[640px] text-[0.9375rem]">
              <thead className="bg-slate-50 text-sm text-slate-600">
                <tr>
                  <th className="px-4 py-3 text-start font-semibold">{tr('الرقم', 'Ref')}</th>
                  <th className="px-4 py-3 text-start font-semibold">{tr('الخدمة', 'Service')}</th>
                  <th className="px-4 py-3 text-start font-semibold">{tr('العميل ← الشركة', 'Customer → company')}</th>
                  <th className="px-4 py-3 text-start font-semibold">{tr('الحالة', 'Status')}</th>
                  <th className="px-4 py-3 text-start font-semibold">{tr('التاريخ', 'Date')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.requests.map((r) => (
                  <tr key={r.ref}>
                    <td className="px-4 py-2.5 font-mono text-sm"><Link to={`/admin/requests/${r.ref}`} className="link"><bdi>{r.ref}</bdi></Link></td>
                    <td className="px-4 py-2.5">{tr(r.service, r.serviceEn || r.service)} <span className="text-sm text-slate-500">· {L(cityById(r.cityId))}</span></td>
                    <td className="px-4 py-2.5">{r.customerName} ← {r.companyName}</td>
                    <td className="px-4 py-2.5"><RequestStatus status={r.status} /></td>
                    <td className="px-4 py-2.5 text-sm text-slate-500">{formatDate(r.createdAt, locale)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!data.requests.length && <p className="p-6 text-center text-slate-500">{tr('ما فيه طلبات', 'No requests')}</p>}
          </div>
          <Pagination page={page} pageSize={data.pageSize} total={data.total} onChange={setPage} />
        </>
      )}
    </div>
  );
}

/** محادثة رسالة الدعم + الرد (يوصل للعميل في حسابه وبالإيميل) */
function AdminThread({ id, onDone }) {
  const { tr, locale } = useI18n();
  const { data } = useQuery({ queryKey: ['admin-thread', id], queryFn: () => get(`/admin/messages/${id}/thread`) });
  const f = useForm({ body: '' });
  async function send(e) {
    e.preventDefault();
    const res = await f.submit(() => post(`/admin/messages/${id}/reply`, { body: f.values.body }));
    if (res) onDone();
  }
  return (
    <div className="mt-3 space-y-2 rounded-2xl bg-slate-50 p-3">
      {data?.replies.map((r) => (
        <div key={r.id} className={r.fromAdmin ? 'rounded-xl bg-brand-50 p-2.5' : 'rounded-xl bg-white p-2.5'}>
          <p className="text-xs font-bold text-slate-500">{r.fromAdmin ? tr('ردّنا', 'Our reply') : tr('العميل', 'Customer')} · {formatDateTime(r.createdAt, locale)}</p>
          <p className="whitespace-pre-line text-sm">{r.body}</p>
        </div>
      ))}
      <form onSubmit={send} className="space-y-2" noValidate>
        <ErrorAlert error={f.error} />
        <TextArea label={tr('ردّك (يوصله في حسابه وبالإيميل)', 'Your reply (in-app and email)')} rows={3} maxLength={3000} value={f.values.body} onChange={f.set('body')} />
        <Button size="sm" type="submit" loading={f.submitting} disabled={!f.values.body.trim()}>{tr('أرسل الرد', 'Send reply')}</Button>
      </form>
    </div>
  );
}

// ——— رسائل تواصل معنا ———
export function AdminMessages() {
  const { tr, locale } = useI18n();
  usePageTitle(tr('رسائل التواصل', 'Messages'));
  const qc = useQueryClient();
  const [status, setStatus] = useState('new');
  const [open, setOpen] = useState(null);
  const { data, isLoading, error, page, setPage } = usePaged('admin-messages', `/admin/messages?status=${status}`, [status]);
  async function setMsg(id, next) {
    await post(`/admin/messages/${id}`, { status: next });
    qc.invalidateQueries({ queryKey: ['admin-messages'] });
    qc.invalidateQueries({ queryKey: ['admin-stats'] });
  }
  return (
    <div className="space-y-4">
      <Segmented value={status} onChange={(v) => { setStatus(v); setPage(1); }} options={[
        { value: 'new', label: tr('جديدة', 'New') },
        { value: 'read', label: tr('مقروءة', 'Read') },
        { value: 'answered', label: tr('ردّينا', 'Answered') },
        { value: 'archived', label: tr('مؤرشفة', 'Archived') },
        { value: 'all', label: tr('الكل', 'All') },
      ]} />
      {!data ? (isLoading ? <PageLoader /> : <ErrorAlert error={error} />) : data.messages.length ? (
        <>
          <ul className="space-y-3">
            {data.messages.map((m) => (
              <li key={m.id} className="card p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-bold">{m.subject}</p>
                  <span className="text-sm text-slate-500">{formatDateTime(m.createdAt, locale)}</span>
                </div>
                <p className="text-sm text-slate-600">{m.name} · <bdi>{m.email}</bdi>{m.phone && <> · <bdi dir="ltr">{displayPhone(m.phone)}</bdi></>}</p>
                {(m.category || m.requestRef) && <p className="mt-1 text-xs text-slate-500">{[m.category, m.requestRef].filter(Boolean).join(' · ')}{m.hasAccount ? ` · ${tr('عنده حساب', 'has an account')}` : ''}</p>}
                <p className="mt-2 whitespace-pre-line text-slate-700">{m.message}</p>
                {open === m.id && <AdminThread id={m.id} onDone={() => { setOpen(null); qc.invalidateQueries({ queryKey: ['admin-messages'] }); qc.invalidateQueries({ queryKey: ['admin-stats'] }); }} />}
                <div className="mt-3 flex flex-wrap gap-2">
                  {open !== m.id && <Button size="sm" onClick={() => setOpen(m.id)}><Mail className="size-4" /> {m.replies ? tr(`المحادثة (${m.replies}) ورد`, `Thread (${m.replies}) & reply`) : tr('رد', 'Reply')}</Button>}
                  {m.status !== 'read' && <Button size="sm" variant="secondary" onClick={() => setMsg(m.id, 'read')}>{tr('خلّها مقروءة', 'Mark read')}</Button>}
                  {m.status !== 'archived' && <Button size="sm" variant="ghost" onClick={() => setMsg(m.id, 'archived')}>{tr('أرشفها', 'Archive')}</Button>}
                </div>
              </li>
            ))}
          </ul>
          <Pagination page={page} pageSize={data.pageSize} total={data.total} onChange={setPage} />
        </>
      ) : <EmptyState title={tr('ما فيه رسائل', 'No messages')} />}
    </div>
  );
}

// ——— سجل العمليات ———
export function AdminAudit() {
  const { tr, locale } = useI18n();
  usePageTitle(tr('سجل العمليات', 'Audit log'));
  const [action, setAction] = useState('');
  const { data, isLoading, error, page, setPage } = usePaged('admin-audit', `/admin/audit${toQuery({ action })}`, [action]);
  return (
    <div className="space-y-4">
      <Segmented value={action} onChange={(v) => { setAction(v); setPage(1); }} options={[
        { value: '', label: tr('الكل', 'All') },
        { value: 'auth.', label: tr('الدخول والأمان', 'Auth') },
        { value: 'admin.', label: tr('قرارات الإدارة', 'Admin') },
        { value: 'company.', label: tr('الشركات', 'Companies') },
        { value: 'request.', label: tr('الطلبات', 'Requests') },
      ]} />
      {!data ? (isLoading ? <PageLoader /> : <ErrorAlert error={error} />) : (
        <>
          <div className="card overflow-x-auto" tabIndex={0}>
            <table className="w-full min-w-[720px] text-sm">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-4 py-3 text-start font-semibold">{tr('العملية', 'Action')}</th>
                  <th className="px-4 py-3 text-start font-semibold">{tr('المنفّذ', 'Actor')}</th>
                  <th className="px-4 py-3 text-start font-semibold">{tr('الهدف', 'Target')}</th>
                  <th className="px-4 py-3 text-start font-semibold">IP</th>
                  <th className="px-4 py-3 text-start font-semibold">{tr('الوقت', 'Time')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.logs.map((l) => (
                  <tr key={l.id}>
                    <td className="px-4 py-2"><span title={l.action}>{auditLabel(l.action, tr)}</span>{l.meta && <span className="block max-w-xs truncate text-xs text-slate-500" dir="ltr" title={JSON.stringify(l.meta)}>{JSON.stringify(l.meta)}</span>}</td>
                    <td className="px-4 py-2">{l.actorName || '—'}<span className="ltr block text-xs text-slate-500">{l.actorEmail}</span></td>
                    <td className="px-4 py-2" dir="ltr">{l.targetType ? `${l.targetType}#${l.targetId}` : '—'}</td>
                    <td className="px-4 py-2" dir="ltr">{l.ip || '—'}</td>
                    <td className="px-4 py-2 whitespace-nowrap text-slate-500">{formatDateTime(l.createdAt, locale)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={page} pageSize={data.pageSize} total={data.total} onChange={setPage} />
        </>
      )}
    </div>
  );
}
