import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Wallet, CalendarClock, Receipt, Landmark, Check, X, Gift } from 'lucide-react';
import { Badge, Button, Checkbox, EmptyState, ErrorAlert, Modal, PageLoader, Pagination, Segmented, StatCard, TextArea, TextField, useForm } from '../../components/ui.jsx';
import { useI18n } from '../../lib/i18n.jsx';
import { useToast } from '../../lib/toast.jsx';
import { get, patch, post, put } from '../../lib/api.js';
import { errorMessage } from '../../lib/messages.js';
import { formatDate, formatNumber, formatPrice } from '../../lib/format.js';
import { usePageTitle } from '../../lib/usePageTitle.js';
import { ExportButton } from './AdminOps.jsx';

const PSTATUS = {
  pending: ['ينتظر الدفع', 'Pending', 'amber'],
  paid: ['مدفوع', 'Paid', 'green'],
  failed: ['فشل', 'Failed', 'red'],
  expired: ['منتهية', 'Expired', 'slate'],
  cancelled: ['ملغاة', 'Cancelled', 'slate'],
  refunded: ['مستردة', 'Refunded', 'purple'],
};
const SSTATUS = { active: ['فعّال', 'Active', 'green'], expired: ['منتهٍ', 'Expired', 'slate'], cancelled: ['ملغى', 'Cancelled', 'slate'] };

function PlanForm({ plan, onClose }) {
  const { tr } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const free = plan.tier === 'free';
  const f = useForm({
    nameAr: plan.nameAr,
    nameEn: plan.nameEn,
    descriptionAr: plan.descriptionAr || '',
    descriptionEn: plan.descriptionEn || '',
    price: String(plan.price),
    durationDays: plan.durationDays ? String(plan.durationDays) : '',
    maxPhotos: plan.limits.photos == null ? '' : String(plan.limits.photos),
    maxServices: plan.limits.services == null ? '' : String(plan.limits.services),
    websiteLink: !!plan.features.websiteLink,
    featured: !!plan.features.featured,
    analyticsDays: String(plan.features.analyticsDays || 30),
    isActive: plan.isActive,
    sortOrder: plan.sortOrder,
  });
  const v = f.values;

  async function submit(e) {
    e.preventDefault();
    const res = await f.submit(() =>
      patch(`/admin/plans/${plan.id}`, {
        nameAr: v.nameAr,
        nameEn: v.nameEn,
        descriptionAr: v.descriptionAr || null,
        descriptionEn: v.descriptionEn || null,
        price: free ? 0 : Number(v.price),
        durationDays: free ? null : Number(v.durationDays),
        maxPhotos: v.maxPhotos === '' ? null : Number(v.maxPhotos),
        maxServices: v.maxServices === '' ? null : Number(v.maxServices),
        features: { websiteLink: v.websiteLink, featured: v.featured, analyticsDays: Number(v.analyticsDays) },
        isActive: v.isActive,
        sortOrder: Number(v.sortOrder) || 0,
      })
    );
    if (res?.ok) {
      qc.invalidateQueries({ queryKey: ['admin-plans'] });
      toast.success(tr('انحفظت الباقة. السعر الجديد ينطبق على عمليات الدفع الجاية بس.', 'Plan saved. New prices apply to future checkouts only.'));
      onClose();
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={tr('عدّل الباقة', 'Edit plan')}
      size="max-w-2xl"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{tr('إلغاء', 'Cancel')}</Button>
          <Button type="submit" form="plan-form" loading={f.submitting}>{tr('احفظ', 'Save')}</Button>
        </>
      }
    >
      <form id="plan-form" onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
        <ErrorAlert error={f.error} className="sm:col-span-2" />
        <TextField label={tr('الاسم (عربي)', 'Name (Arabic)')} value={v.nameAr} onChange={f.set('nameAr')} error={f.errors.nameAr} />
        <TextField label={tr('الاسم (إنجليزي)', 'Name (English)')} dir="ltr" value={v.nameEn} onChange={f.set('nameEn')} error={f.errors.nameEn} />
        <TextArea label={tr('الوصف (عربي)', 'Description (Arabic)')} rows={2} value={v.descriptionAr} onChange={f.set('descriptionAr')} error={f.errors.descriptionAr} />
        <TextArea label={tr('الوصف (إنجليزي)', 'Description (English)')} dir="ltr" rows={2} value={v.descriptionEn} onChange={f.set('descriptionEn')} error={f.errors.descriptionEn} />
        {!free && (
          <>
            <TextField type="number" min="1" label={tr('السعر (ريال)', 'Price (SAR)')} value={v.price} onChange={f.set('price')} error={f.errors.price} />
            <TextField type="number" min="1" label={tr('المدة (أيام)', 'Duration (days)')} value={v.durationDays} onChange={f.set('durationDays')} error={f.errors.durationDays} />
          </>
        )}
        <TextField type="number" min="0" label={tr('حد صور الأعمال (فارغ = بلا حد)', 'Portfolio limit (empty = unlimited)')} value={v.maxPhotos} onChange={f.set('maxPhotos')} error={f.errors.maxPhotos} />
        <TextField type="number" min="1" label={tr('حد الخدمات (فارغ = بلا حد)', 'Services limit (empty = unlimited)')} value={v.maxServices} onChange={f.set('maxServices')} error={f.errors.maxServices} />
        <TextField type="number" min="7" max="365" label={tr('أيام الإحصائيات المتاحة', 'Analytics days')} value={v.analyticsDays} onChange={f.set('analyticsDays')} error={f.errors['features.analyticsDays']} />
        <TextField type="number" min="0" label={tr('الترتيب', 'Sort order')} value={v.sortOrder} onChange={f.set('sortOrder')} />
        <Checkbox label={tr('طلّع روابط الموقع والحسابات', 'Show website & social links')} checked={v.websiteLink} onChange={f.set('websiteLink')} />
        <Checkbox label={tr('الظهور في قسم المميزة', 'Featured placement')} checked={v.featured} onChange={f.set('featured')} />
        <Checkbox label={tr('الباقة متاحة للاشتراك', 'Available for purchase')} checked={v.isActive} onChange={f.set('isActive')} disabled={free} />
      </form>
    </Modal>
  );
}

function Plans() {
  const { tr, L, locale } = useI18n();
  const { data, isLoading, error } = useQuery({ queryKey: ['admin-plans'], queryFn: () => get('/admin/plans') });
  const [editing, setEditing] = useState(null);
  if (!data) return isLoading ? <PageLoader /> : <ErrorAlert error={error} />;
  return (
    <section className="space-y-3">
      <h2 className="font-sans text-lg font-bold">{tr('الباقات', 'Plans')}</h2>
      <div className="grid gap-4 md:grid-cols-3">
        {data.plans.map((p) => (
          <div key={p.id} className="card p-5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-bold" title={p.code}>{L(p)}</h3>
              </div>
              <Button variant="ghost" size="icon" onClick={() => setEditing(p)} aria-label={tr('عدّل', 'Edit')}><Pencil className="size-4" /></Button>
            </div>
            <p className="mt-3 text-2xl font-bold text-ink-700">
              {p.tier === 'free' ? tr('مجانًا', 'Free') : formatPrice(p.price, locale)}
              {p.durationDays && <span className="text-sm font-medium text-slate-500"> / {tr(`${p.durationDays} يومًا`, `${p.durationDays} days`)}</span>}
            </p>
            <ul className="mt-3 space-y-1 text-sm text-slate-600">
              <li>{tr('صور الأعمال: ', 'Portfolio: ')}{p.limits.photos ?? tr('بلا حد', 'unlimited')}</li>
              <li>{tr('الخدمات: ', 'Services: ')}{p.limits.services ?? tr('بلا حد', 'unlimited')}</li>
              <li>{tr('مميزة: ', 'Featured: ')}{p.features.featured ? tr('نعم', 'yes') : tr('لا', 'no')}</li>
              <li>{tr('روابط الموقع: ', 'Website links: ')}{p.features.websiteLink ? tr('نعم', 'yes') : tr('لا', 'no')}</li>
            </ul>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {!p.isActive && <Badge tone="slate">{tr('متوقفة', 'Inactive')}</Badge>}
              {p.tier !== 'free' && <Badge tone="brand">{tr(`${formatNumber(p.activeSubscriptions, locale)} اشتراك فعّال`, `${p.activeSubscriptions} active`)}</Badge>}
            </div>
          </div>
        ))}
      </div>
      {editing && <PlanForm plan={editing} onClose={() => setEditing(null)} />}
    </section>
  );
}

/** حساب فزعة البنكي: يظهر للشركات كطريقة دفع عند تفعيله (يعمل حتى بدون بوابة دفع إلكتروني) */
function BankSettings() {
  const { tr } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const { data, isLoading } = useQuery({ queryKey: ['admin-billing-bank'], queryFn: () => get('/admin/billing/bank') });
  if (isLoading) return <PageLoader />;
  return (
    <BankForm
      bank={data.bank}
      onSaved={() => {
        qc.invalidateQueries({ queryKey: ['admin-billing-bank'] });
        toast.success(tr('انحفظت بيانات الحساب البنكي', 'Bank details saved'));
      }}
    />
  );
}

function BankForm({ bank, onSaved }) {
  const { tr } = useI18n();
  const f = useForm({ enabled: !!bank.enabled, bankName: bank.bankName || '', beneficiary: bank.beneficiary || '', iban: bank.iban || '' });
  const v = f.values;
  async function submit(e) {
    e.preventDefault();
    const res = await f.submit(() => put('/admin/billing/bank', { enabled: v.enabled, bankName: v.bankName || null, beneficiary: v.beneficiary || null, iban: v.iban }));
    if (res?.ok) onSaved();
  }
  return (
    <section className="panel space-y-4 p-5 sm:p-6">
      <div>
        <h2 className="flex items-center gap-2 font-sans text-lg font-bold"><Landmark className="size-5 text-brand-600" /> {tr('التحويل البنكي للاشتراكات', 'Bank transfer for subscriptions')}</h2>
        <p className="mt-1 text-sm text-slate-500">{tr('إذا فعّلته تطلع بيانات حسابك للشركات في صفحة الاشتراك. الشركة تحوّل وتبلغك، وأنت تأكد إن المبلغ وصل بضغطة ويتفعّل اشتراكها تلقائيًا.', 'When on, companies see these details on their subscription page. They transfer and notify you; one click from you confirms it and activates their plan automatically.')}</p>
      </div>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <ErrorAlert error={f.error} />
        <Checkbox label={tr('قبول الاشتراك بالتحويل البنكي', 'Accept bank transfers for subscriptions')} checked={v.enabled} onChange={f.set('enabled')} />
        <div className="grid gap-4 sm:grid-cols-3">
          <TextField label={tr('اسم البنك', 'Bank name')} value={v.bankName} onChange={f.set('bankName')} error={f.errors.bankName} />
          <TextField label={tr('اسم المستفيد', 'Beneficiary')} value={v.beneficiary} onChange={f.set('beneficiary')} error={f.errors.beneficiary} />
          <TextField label="IBAN" dir="ltr" placeholder="SA00 0000 0000 0000 0000 0000" value={v.iban} onChange={f.set('iban')} error={f.errors.iban} />
        </div>
        <Button type="submit" loading={f.submitting}>{tr('احفظ', 'Save')}</Button>
      </form>
    </section>
  );
}

/** التحويلات البنكية التي تنتظر تأكيد الإدارة */
function PendingTransfers() {
  const { tr, L, locale } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const [rejecting, setRejecting] = useState(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(null);
  const { data } = useQuery({ queryKey: ['admin-transfers'], queryFn: () => get('/admin/payments?status=pending&provider=bank_transfer') });
  const list = data?.payments || [];
  if (!list.length) return null;

  async function review(ref, action, why) {
    setBusy(ref + action);
    try {
      await post(`/admin/payments/${encodeURIComponent(ref)}/review`, { action, reason: why || null });
      toast.success(action === 'approve' ? tr('أكدنا التحويل وتفعّل الاشتراك', 'Transfer confirmed — plan activated') : tr('رفضنا التحويل وبلّغنا الشركة', 'Transfer rejected — the company was notified'));
      qc.invalidateQueries({ queryKey: ['admin-transfers'] });
      qc.invalidateQueries({ queryKey: ['admin-payments'] });
      qc.invalidateQueries({ queryKey: ['admin-subscriptions'] });
      setRejecting(null);
      setReason('');
    } catch (err) {
      toast.error(errorMessage(err, locale));
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="space-y-3">
      <h2 className="flex items-center gap-2 font-sans text-lg font-bold">
        <Landmark className="size-5 text-brand-600" /> {tr('تحويلات تنتظر التأكيد', 'Transfers awaiting confirmation')}
        <Badge tone="amber">{formatNumber(list.length, locale)}</Badge>
      </h2>
      <p className="text-sm text-slate-500">{tr('تأكد إن المبلغ وصل في كشف حسابك البنكي (الاسم ورقم العملية والمبلغ) قبل ما تأكد.', 'Check your bank statement (name, transaction number and amount) before confirming.')}</p>
      <ul className="grid gap-3 lg:grid-cols-2">
        {list.map((p) => (
          <li key={p.ref} className="panel p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <Link to={`/admin/companies/${p.companyId}`} className="link font-bold">{p.companyName}</Link>
                <p className="text-sm text-slate-500">{L({ nameAr: p.planNameAr, nameEn: p.planNameEn })} — {formatDate(p.createdAt, locale)}</p>
              </div>
              <p className="text-xl font-extrabold tabular-nums text-ink-700">{formatPrice(p.amount, locale)}</p>
            </div>
            <dl className="mt-3 grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-3 text-sm">
              <div><dt className="text-slate-500">{tr('اسم المحوِّل', 'Sender')}</dt><dd className="font-semibold">{p.payerName}</dd></div>
              <div><dt className="text-slate-500">{tr('رقم العملية', 'Transaction no.')}</dt><dd className="ltr font-mono">{p.payerReference || '—'}</dd></div>
              <div className="col-span-2"><dt className="text-slate-500">{tr('رقم الطلب', 'Ref')}</dt><dd className="ltr font-mono">{p.ref}</dd></div>
            </dl>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button size="sm" loading={busy === p.ref + 'approve'} onClick={() => review(p.ref, 'approve')}><Check className="size-4" /> {tr('وصل المبلغ — فعّل الاشتراك', 'Received — activate')}</Button>
              <Button size="sm" variant="ghost" onClick={() => setRejecting(p)}><X className="size-4" /> {tr('ما وصل', 'Not received')}</Button>
            </div>
          </li>
        ))}
      </ul>
      {rejecting && (
        <Modal
          open
          onClose={() => setRejecting(null)}
          title={tr('ارفض التحويل', 'Reject transfer')}
          footer={
            <>
              <Button variant="secondary" onClick={() => setRejecting(null)}>{tr('رجوع', 'Back')}</Button>
              <Button variant="danger" loading={busy === rejecting.ref + 'reject'} onClick={() => review(rejecting.ref, 'reject', reason)}>{tr('ارفض وبلّغ الشركة', 'Reject & notify')}</Button>
            </>
          }
        >
          <TextArea label={tr('السبب (يطلع لصاحب الشركة)', 'Reason (shown to the company)')} rows={3} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} placeholder={tr('مثلًا: المبلغ ما وصل حسابنا للحين', 'e.g. The amount has not reached our account yet')} />
        </Modal>
      )}
    </section>
  );
}

function Subscriptions() {
  const { tr, L, locale } = useI18n();
  const [status, setStatus] = useState('active');
  const [page, setPage] = useState(1);
  const { data, isLoading, error } = useQuery({ queryKey: ['admin-subscriptions', status, page], queryFn: () => get(`/admin/subscriptions?status=${status}&page=${page}`) });
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 font-sans text-lg font-bold"><CalendarClock className="size-5" /> {tr('الاشتراكات', 'Subscriptions')}</h2>
        <Segmented value={status} onChange={(v) => { setStatus(v); setPage(1); }} options={[
          { value: 'active', label: tr('فعّالة', 'Active') },
          { value: 'expired', label: tr('منتهية', 'Expired') },
          { value: 'cancelled', label: tr('ملغاة', 'Cancelled') },
          { value: 'all', label: tr('الكل', 'All') },
        ]} />
      </div>
      {!data ? (isLoading ? <PageLoader /> : <ErrorAlert error={error} />) : data.subscriptions.length ? (
        <div className="card overflow-x-auto" tabIndex={0}>
          <table className="w-full min-w-[640px] text-[0.9375rem]">
            <thead className="bg-slate-50 text-sm text-slate-600">
              <tr>
                <th className="px-4 py-3 text-start font-semibold">{tr('الشركة', 'Company')}</th>
                <th className="px-4 py-3 text-start font-semibold">{tr('الباقة', 'Plan')}</th>
                <th className="px-4 py-3 text-start font-semibold">{tr('الحالة', 'Status')}</th>
                <th className="px-4 py-3 text-start font-semibold">{tr('ينتهي', 'Ends')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.subscriptions.map((s) => {
                const [ar, en, tone] = SSTATUS[s.status] || [s.status, s.status, 'slate'];
                return (
                  <tr key={s.id}>
                    <td className="px-4 py-3"><Link to={`/admin/companies/${s.companyId}`} className="link">{s.companyName}</Link></td>
                    <td className="px-4 py-3">{L({ nameAr: s.planNameAr, nameEn: s.planNameEn })}</td>
                    <td className="px-4 py-3"><Badge tone={tone}>{tr(ar, en)}</Badge>{s.cancelAtPeriodEnd && s.status === 'active' && <Badge className="ms-1">{tr('ما بيتجدد', 'Not renewing')}</Badge>}</td>
                    <td className="px-4 py-3 text-sm">{formatDate(s.periodEnd, locale)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="px-4 pb-4"><Pagination page={data.page} pageSize={data.pageSize} total={data.total} onChange={setPage} /></div>
        </div>
      ) : <EmptyState title={tr('ما فيه اشتراكات هنا', 'No subscriptions')} />}
    </section>
  );
}

function Payments() {
  const { tr, L, locale } = useI18n();
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);
  const { data, isLoading, error } = useQuery({ queryKey: ['admin-payments', status, page], queryFn: () => get(`/admin/payments?status=${status}&page=${page}`) });
  return (
    <section className="space-y-3">
      <div className="flex justify-end"><ExportButton kind="payments" /></div>
      <ErrorAlert error={error} />
      {data && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          <StatCard label={tr('إيرادات هذا الشهر', 'Revenue this month')} value={formatPrice(data.revenue.month, locale)} icon={Wallet} tone="green" />
          <StatCard label={tr('إجمالي الإيرادات', 'Total revenue')} value={formatPrice(data.revenue.total, locale)} icon={Receipt} />
          <StatCard label={tr('اشتراكات فعّالة', 'Active subscriptions')} value={formatNumber(data.revenue.activePro, locale)} icon={CalendarClock} tone="violet" />
        </div>
      )}
      <p className="text-sm text-slate-500">{tr('الإيرادات تحسب المدفوعات المؤكدة بس، وما تحسب عمليات وضع الاختبار.', 'Revenue counts confirmed payments only and excludes test-mode transactions.')}</p>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 font-sans text-lg font-bold"><Receipt className="size-5" /> {tr('المدفوعات', 'Payments')}</h2>
        <Segmented value={status} onChange={(v) => { setStatus(v); setPage(1); }} options={[
          { value: 'all', label: tr('الكل', 'All') },
          { value: 'paid', label: tr('مدفوعة', 'Paid') },
          { value: 'pending', label: tr('معلقة', 'Pending') },
          { value: 'failed', label: tr('فاشلة', 'Failed') },
          { value: 'refunded', label: tr('مستردة', 'Refunded') },
        ]} />
      </div>
      {!data ? (isLoading && <PageLoader />) : data.payments.length ? (
        <div className="card overflow-x-auto" tabIndex={0}>
          <table className="w-full min-w-[760px] text-[0.9375rem]">
            <thead className="bg-slate-50 text-sm text-slate-600">
              <tr>
                <th className="px-4 py-3 text-start font-semibold">{tr('الرقم', 'Ref')}</th>
                <th className="px-4 py-3 text-start font-semibold">{tr('الشركة', 'Company')}</th>
                <th className="px-4 py-3 text-start font-semibold">{tr('الباقة', 'Plan')}</th>
                <th className="px-4 py-3 text-start font-semibold">{tr('المبلغ', 'Amount')}</th>
                <th className="px-4 py-3 text-start font-semibold">{tr('الحالة', 'Status')}</th>
                <th className="px-4 py-3 text-start font-semibold">{tr('التاريخ', 'Date')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.payments.map((p) => {
                const [ar, en, tone] = PSTATUS[p.status] || [p.status, p.status, 'slate'];
                return (
                  <tr key={p.ref}>
                    <td className="px-4 py-3 font-mono text-sm"><bdi>{p.ref}</bdi></td>
                    <td className="px-4 py-3"><Link to={`/admin/companies/${p.companyId}`} className="link">{p.companyName}</Link></td>
                    <td className="px-4 py-3">{L({ nameAr: p.planNameAr, nameEn: p.planNameEn })}</td>
                    <td className="px-4 py-3 tabular-nums">{formatPrice(p.amount, locale)}</td>
                    <td className="px-4 py-3">
                      <Badge tone={tone}>{tr(ar, en)}</Badge>
                      {p.provider === 'manual' && <Badge className="ms-1">{tr('يدوي', 'Manual')}</Badge>}
                      {p.provider === 'bank_transfer' && <Badge className="ms-1">{tr('تحويل بنكي', 'Bank transfer')}</Badge>}
                      {p.testMode && <Badge className="ms-1">{tr('اختبار', 'Test')}</Badge>}
                      {p.failureReason === 'mismatch' && <Badge tone="red" className="ms-1">{tr('عدم تطابق', 'Mismatch')}</Badge>}
                    </td>
                    <td className="px-4 py-3 text-sm text-slate-500">{formatDate(p.paidAt || p.createdAt, locale)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="px-4 pb-4"><Pagination page={data.page} pageSize={data.pageSize} total={data.total} onChange={setPage} /></div>
        </div>
      ) : <EmptyState title={tr('ما فيه مدفوعات', 'No payments')} />}
    </section>
  );
}

/** التجربة المجانية ومكافأة الدعوة (أيام Pro) */
function GrowthSettings() {
  const { tr } = useI18n();
  const toast = useToast();
  const { data, isLoading } = useQuery({ queryKey: ['admin-billing-growth'], queryFn: () => get('/admin/billing/growth') });
  if (isLoading) return <PageLoader />;
  return <GrowthForm growth={data.growth} onSaved={() => toast.success(tr('انحفظت الإعدادات', 'Saved'))} />;
}

function GrowthForm({ growth, onSaved }) {
  const { tr } = useI18n();
  const f = useForm({ trialDays: String(growth.trialDays), referralDays: String(growth.referralDays), referralMaxPerYear: String(growth.referralMaxPerYear) });
  async function submit(e) {
    e.preventDefault();
    const res = await f.submit((v) => put('/admin/billing/growth', { trialDays: Number(v.trialDays) || 0, referralDays: Number(v.referralDays) || 0, referralMaxPerYear: Number(v.referralMaxPerYear) || 0 }));
    if (res?.growth) onSaved();
  }
  return (
    <section className="panel space-y-4 p-5 sm:p-6">
      <div>
        <h2 className="flex items-center gap-2 font-sans text-lg font-bold"><Gift className="size-5 text-brand-600" /> {tr('التجربة المجانية والدعوات', 'Free trial & referrals')}</h2>
        <p className="mt-1 text-sm text-slate-500">{tr('كله تلقائي: كل شركة جديدة تتوثّق تاخذ Pro مجانًا لمدة التجربة، والشركة اللي تسجل بدعوة تاخذ هي واللي دعاها أيام المكافأة. اكتب 0 عشان توقفها.', 'Automatic: every newly verified company gets a free Pro trial, and referrals reward both companies. Use 0 to switch off.')}</p>
      </div>
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-4 sm:items-end" noValidate>
        <ErrorAlert error={f.error} className="sm:col-span-4" />
        <TextField type="number" min="0" max="90" label={tr('أيام التجربة', 'Trial days')} value={f.values.trialDays} onChange={f.set('trialDays')} />
        <TextField type="number" min="0" max="90" label={tr('أيام مكافأة الدعوة', 'Referral reward days')} value={f.values.referralDays} onChange={f.set('referralDays')} />
        <TextField type="number" min="0" max="50" label={tr('أقصى مكافآت للشركة بالسنة', 'Max rewards per company / year')} value={f.values.referralMaxPerYear} onChange={f.set('referralMaxPerYear')} />
        <Button type="submit" loading={f.submitting}>{tr('احفظ', 'Save')}</Button>
      </form>
    </section>
  );
}

/** "فزعة بلس" للعملاء: الأسعار والمزايا */
function PlusSettings() {
  const { tr } = useI18n();
  const toast = useToast();
  const { data, isLoading } = useQuery({ queryKey: ['admin-plus'], queryFn: () => get('/admin/billing/plus') });
  if (isLoading) return <PageLoader />;
  return <PlusForm p={data.plus} subscribers={data.subscribers} onSaved={() => toast.success(tr('انحفظ', 'Saved'))} />;
}
function PlusForm({ p, subscribers, onSaved }) {
  const { tr } = useI18n();
  const f = useForm({ enabled: p.enabled, monthly: String(p.monthly), yearly: String(p.yearly), pointsMultiplier: String(p.pointsMultiplier), payDiscountPercent: String(p.payDiscountPercent), payDiscountMaxSar: String(p.payDiscountMaxSar ?? 50) });
  async function submit(e) {
    e.preventDefault();
    const v = f.values;
    const res = await f.submit(() => put('/admin/billing/plus', { enabled: v.enabled, monthly: Number(v.monthly), yearly: Number(v.yearly), pointsMultiplier: Number(v.pointsMultiplier), payDiscountPercent: Number(v.payDiscountPercent), payDiscountMaxSar: Number(v.payDiscountMaxSar) }));
    if (res?.plus) onSaved();
  }
  return (
    <section className="panel space-y-4 p-5 sm:p-6">
      <div>
        <h2 className="font-sans text-lg font-bold">{tr(`فزعة بلس للعملاء (${subscribers} مشترك)`, `Fazaa Plus for customers (${subscribers} subscribers)`)}</h2>
        <p className="mt-1 text-sm text-slate-500">{tr('الخصم الإضافي على الدفع تتحمله فزعة من عمولتها.', 'The extra payment discount is funded by Fazaa.')}</p>
      </div>
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-3 sm:items-end" noValidate>
        <ErrorAlert error={f.error} className="sm:col-span-3" />
        <label className="flex items-center gap-2 text-sm font-semibold sm:col-span-3"><input type="checkbox" checked={f.values.enabled} onChange={f.set('enabled')} className="size-4.5 accent-brand-600" /> {tr('الاشتراك متاح للعملاء', 'Open to customers')}</label>
        <TextField type="number" min="1" label={tr('شهري (ريال)', 'Monthly (SAR)')} value={f.values.monthly} onChange={f.set('monthly')} />
        <TextField type="number" min="1" label={tr('سنوي (ريال)', 'Yearly (SAR)')} value={f.values.yearly} onChange={f.set('yearly')} />
        <TextField type="number" min="1" max="5" label={tr('مضاعفة النقاط', 'Points multiplier')} value={f.values.pointsMultiplier} onChange={f.set('pointsMultiplier')} />
        <TextField type="number" min="0" max="20" label={tr('خصم الدفع (%)', 'Payment discount (%)')} value={f.values.payDiscountPercent} onChange={f.set('payDiscountPercent')} />
        <TextField type="number" min="0" max="1000" label={tr('أعلى خصم للطلب (ريال)', 'Max discount per request (SAR)')} value={f.values.payDiscountMaxSar} onChange={f.set('payDiscountMaxSar')} />
        <Button type="submit" loading={f.submitting}>{tr('احفظ', 'Save')}</Button>
      </form>
    </section>
  );
}

/** عمولة فزعة على الخدمات (بس على اللي العميل يدفعه عن طريق فزعة) */
function ServiceCommission() {
  const { tr } = useI18n();
  const toast = useToast();
  const { data, isLoading } = useQuery({ queryKey: ['admin-service-commission'], queryFn: () => get('/admin/billing/service-commission') });
  if (isLoading) return <PageLoader />;
  return <ServiceCommissionForm c={data.commission} onSaved={() => toast.success(tr('انحفظت العمولة', 'Saved'))} />;
}
function ServiceCommissionForm({ c, onSaved }) {
  const { tr } = useI18n();
  const f = useForm({ regularPercent: String(c.regularPercent), proPercent: String(c.proPercent) });
  async function submit(e) {
    e.preventDefault();
    const res = await f.submit((v) => put('/admin/billing/service-commission', { regularPercent: v.regularPercent === '' ? undefined : Number(v.regularPercent), proPercent: v.proPercent === '' ? undefined : Number(v.proPercent) }));
    if (res?.commission) onSaved();
  }
  return (
    <section className="panel space-y-4 p-5 sm:p-6">
      <div>
        <h2 className="font-sans text-lg font-bold">{tr('عمولة فزعة على الخدمات', 'Fazaa commission on services')}</h2>
        <p className="mt-1 text-sm text-slate-500">{tr('تنخصم بس من الطلبات اللي العميل دفعها عن طريق فزعة، وقت تحويل المبلغ للشركة. الدفع المباشر للشركة (كاش/تحويل) ما عليه عمولة.', 'Taken only from requests the customer paid through Fazaa, when the money is sent to the company. Direct payments carry no commission.')}</p>
      </div>
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-3 sm:items-end" noValidate>
        <ErrorAlert error={f.error} className="sm:col-span-3" />
        <TextField type="number" min="0" max="20" step="0.5" label={tr('الشركات العادية (%)', 'Regular companies (%)')} value={f.values.regularPercent} onChange={f.set('regularPercent')} />
        <TextField type="number" min="0" max="20" step="0.5" label={tr('شركات Pro (%)', 'Pro companies (%)')} value={f.values.proPercent} onChange={f.set('proPercent')} />
        <Button type="submit" loading={f.submitting}>{tr('احفظ', 'Save')}</Button>
      </form>
    </section>
  );
}

export default function AdminBilling() {
  const { tr } = useI18n();
  usePageTitle(tr('الباقات والمدفوعات', 'Plans & payments'));
  return (
    <div className="space-y-8">
      <Revenue />
      <PendingTransfers />
      <Payments />
      <Plans />
      <BankSettings />
      <GrowthSettings />
      <ServiceCommission />
      <PlusSettings />
      <Subscriptions />
    </div>
  );
}

/** تقرير الإيرادات الشهري: الاشتراكات، عمولة الخدمات والماركت، بلس، وناقص خصومات أكواد فزعة */
function Revenue() {
  const { tr, locale } = useI18n();
  const { data } = useQuery({ queryKey: ['admin-revenue'], queryFn: () => get('/admin/revenue') });
  const months = (data?.months || []).filter((m, i) => i < 3 || m.net !== 0);
  if (!months.length) return null;
  const cols = [
    ['subscriptions', tr('اشتراكات Pro', 'Pro')],
    ['services', tr('عمولة الخدمات', 'Service fees')],
    ['market', tr('عمولة الماركت', 'Market fees')],
    ['plus', tr('فزعة بلس', 'Plus')],
    ['coupons', tr('خصومات على فزعة (أكواد، بلس، نقاط)', 'Discounts Fazaa pays (codes, Plus, points)')],
    ['net', tr('الصافي', 'Net')],
  ];
  return (
    <section className="panel space-y-3 p-5 sm:p-6">
      <h2 className="font-sans text-lg font-bold">{tr('الإيرادات بالشهر', 'Revenue by month')}</h2>
      <div className="overflow-x-auto" tabIndex={0}>
        <table className="w-full min-w-[640px] text-sm">
          <thead><tr className="text-start text-slate-500">{[tr('الشهر', 'Month'), ...cols.map((c) => c[1])].map((h) => <th key={h} className="px-2 py-2 text-start font-semibold">{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-[var(--line)]">
            {months.map((m) => (
              <tr key={m.month}>
                <td className="px-2 py-2 font-semibold"><bdi dir="ltr">{m.month}</bdi></td>
                {cols.map(([k]) => <td key={k} className={k === 'net' ? 'px-2 py-2 font-bold tabular-nums text-brand-800' : k === 'coupons' ? 'px-2 py-2 tabular-nums text-rose-700' : 'px-2 py-2 tabular-nums'}>{k === 'coupons' && m[k] ? '−' : ''}{formatPrice(m[k], locale)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
