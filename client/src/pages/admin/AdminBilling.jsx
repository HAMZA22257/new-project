import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Wallet, CalendarClock, Receipt } from 'lucide-react';
import { Badge, Button, Checkbox, EmptyState, ErrorAlert, Modal, PageLoader, Pagination, Segmented, StatCard, TextArea, TextField, useForm } from '../../components/ui.jsx';
import { useI18n } from '../../lib/i18n.jsx';
import { useToast } from '../../lib/toast.jsx';
import { get, patch } from '../../lib/api.js';
import { formatDate, formatNumber, formatPrice } from '../../lib/format.js';
import { usePageTitle } from '../../lib/usePageTitle.js';

const PSTATUS = {
  pending: ['بانتظار الدفع', 'Pending', 'amber'],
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
      toast.success(tr('تم حفظ الباقة. السعر الجديد يُطبق على عمليات الدفع القادمة فقط.', 'Plan saved. New prices apply to future checkouts only.'));
      onClose();
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={tr('تعديل الباقة', 'Edit plan')}
      size="max-w-2xl"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{tr('إلغاء', 'Cancel')}</Button>
          <Button type="submit" form="plan-form" loading={f.submitting}>{tr('حفظ', 'Save')}</Button>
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
        <Checkbox label={tr('إظهار روابط الموقع والحسابات', 'Show website & social links')} checked={v.websiteLink} onChange={f.set('websiteLink')} />
        <Checkbox label={tr('الظهور في قسم المميزة', 'Featured placement')} checked={v.featured} onChange={f.set('featured')} />
        <Checkbox label={tr('الباقة متاحة للاشتراك', 'Available for purchase')} checked={v.isActive} onChange={f.set('isActive')} disabled={free} />
      </form>
    </Modal>
  );
}

function Plans() {
  const { tr, L, locale } = useI18n();
  const { data, isLoading } = useQuery({ queryKey: ['admin-plans'], queryFn: () => get('/admin/plans') });
  const [editing, setEditing] = useState(null);
  if (isLoading) return <PageLoader />;
  return (
    <section className="space-y-3">
      <h2 className="font-sans text-lg font-bold">{tr('الباقات', 'Plans')}</h2>
      <div className="grid gap-4 md:grid-cols-3">
        {data.plans.map((p) => (
          <div key={p.id} className="card p-5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-bold">{L(p)}</h3>
                <p className="text-sm text-slate-500"><bdi className="font-mono">{p.code}</bdi></p>
              </div>
              <Button variant="ghost" size="icon" onClick={() => setEditing(p)} aria-label={tr('تعديل', 'Edit')}><Pencil className="size-4" /></Button>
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

function Subscriptions() {
  const { tr, L, locale } = useI18n();
  const [status, setStatus] = useState('active');
  const [page, setPage] = useState(1);
  const { data, isLoading } = useQuery({ queryKey: ['admin-subscriptions', status, page], queryFn: () => get(`/admin/subscriptions?status=${status}&page=${page}`) });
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
      {isLoading ? <PageLoader /> : data.subscriptions.length ? (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[640px] text-[15px]">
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
                    <td className="px-4 py-3"><Badge tone={tone}>{tr(ar, en)}</Badge>{s.cancelAtPeriodEnd && s.status === 'active' && <Badge className="ms-1">{tr('لن يتجدد', 'Not renewing')}</Badge>}</td>
                    <td className="px-4 py-3 text-sm">{formatDate(s.periodEnd, locale)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="px-4 pb-4"><Pagination page={data.page} pageSize={data.pageSize} total={data.total} onChange={setPage} /></div>
        </div>
      ) : <EmptyState title={tr('لا توجد اشتراكات هنا', 'No subscriptions')} />}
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
      <ErrorAlert error={error} />
      {data && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          <StatCard label={tr('إيرادات هذا الشهر', 'Revenue this month')} value={formatPrice(data.revenue.month, locale)} icon={Wallet} tone="green" />
          <StatCard label={tr('إجمالي الإيرادات', 'Total revenue')} value={formatPrice(data.revenue.total, locale)} icon={Receipt} />
          <StatCard label={tr('اشتراكات فعّالة', 'Active subscriptions')} value={formatNumber(data.revenue.activePro, locale)} icon={CalendarClock} tone="violet" />
        </div>
      )}
      <p className="text-sm text-slate-500">{tr('الإيرادات تحسب المدفوعات المؤكدة فقط، وتستبعد عمليات وضع الاختبار.', 'Revenue counts confirmed payments only and excludes test-mode transactions.')}</p>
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
      {isLoading ? <PageLoader /> : data.payments.length ? (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[760px] text-[15px]">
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
      ) : <EmptyState title={tr('لا توجد مدفوعات', 'No payments')} />}
    </section>
  );
}

export default function AdminBilling() {
  const { tr } = useI18n();
  usePageTitle(tr('الباقات والمدفوعات', 'Plans & payments'));
  return (
    <div className="space-y-8">
      <Payments />
      <Plans />
      <Subscriptions />
    </div>
  );
}
