import { useState } from 'react';
import { Link, NavLink, Route, Routes, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Store, Package, ClipboardList, Scale, Wallet, Flag, ShieldAlert, Users, Tags, Settings, Receipt, Search, Eye, EyeOff, Ban, Check, Trash2, Plus, Pencil,
  AlertTriangle, Landmark, Percent, MessagesSquare,
} from 'lucide-react';
import { BarChart } from '../../components/Dashboard.jsx';
import {
  Alert, Badge, Button, Checkbox, ConfirmModal, EmptyState, ErrorAlert, Modal, PageLoader, Pagination, Segmented, SelectField, StatCard, TextArea, TextField,
  useForm, cx,
} from '../../components/ui.jsx';
import { ListingStatusBadge, OrderStatusBadge, SellerBadges, SpecRow } from '../../components/market/MarketUI.jsx';
import { DisputeView } from '../market/MarketOrders.jsx';
import NotFound from '../NotFound.jsx';
import { useI18n } from '../../lib/i18n.jsx';
import { useToast } from '../../lib/toast.jsx';
import { get, post, patch, put, del, toQuery } from '../../lib/api.js';
import { errorMessage } from '../../lib/messages.js';
import { formatDateTime, formatNumber } from '../../lib/format.js';
import {
  useMarketMeta, money, formatQty, conditionLabel, LISTING_STATUS, ORDER_STATUS, DISPUTE_STATUS, DISPUTE_REASONS, RESOLUTIONS, REPORT_REASONS, systemMessageText,
  timelineText,
} from '../../lib/market.js';
import { usePageTitle } from '../../lib/usePageTitle.js';
import { BulkBar, ExportButton, SelectBox, useSelection } from './AdminOps.jsx';

function usePaged(key, url, deps) {
  const [page, setPage] = useState(1);
  const q = useQuery({ queryKey: [key, ...deps, page], queryFn: () => get(`${url}${url.includes('?') ? '&' : '?'}page=${page}`) });
  return { ...q, page, setPage };
}

function Tag({ map, value }) {
  const { tr } = useI18n();
  const [ar, en, tone] = map[value] || [value, value, 'slate'];
  return <Badge tone={tone || 'slate'}>{tr(ar, en)}</Badge>;
}

function Table({ head, children, min = 720 }) {
  return (
    <div className="card overflow-x-auto" tabIndex={0}>
      <table className="w-full text-[0.9375rem]" style={{ minWidth: min }}>
        <thead className="bg-slate-50 text-sm text-slate-600">
          <tr>{head.map((h) => <th key={h} className="px-4 py-3 text-start font-semibold">{h}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-slate-100">{children}</tbody>
      </table>
    </div>
  );
}

function useAction() {
  const { tr, locale } = useI18n();
  const toast = useToast();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  async function run(fn, invalidate = []) {
    setBusy(true);
    try {
      const res = await fn();
      for (const k of invalidate) qc.invalidateQueries({ queryKey: [k] });
      toast.success(tr('تم الإجراء', 'Done'));
      return res;
    } catch (err) {
      toast.error(errorMessage(err, locale));
      for (const k of invalidate) qc.invalidateQueries({ queryKey: [k] }); // الرفض غالباً لأن القائمة قديمة: نحدّثها
      return undefined;
    } finally {
      setBusy(false);
    }
  }
  return { run, busy };
}

const PAYOUT_STATUS = { pending: ['جاهز للتحويل', 'Ready to pay', 'amber'], on_hold: ['معلّق', 'On hold', 'red'], paid: ['تم التحويل', 'Paid', 'green'], cancelled: ['ملغي', 'Cancelled', 'slate'] };
const ACCOUNT_STATUS = { pending: ['قيد المراجعة', 'In review', 'amber'], verified: ['معتمد', 'Verified', 'green'], rejected: ['مرفوض', 'Rejected', 'red'] };
const REPORT_STATUS = { open: ['مفتوح', 'Open', 'red'], in_review: ['قيد المراجعة', 'In review', 'amber'], resolved: ['تمت المعالجة', 'Resolved', 'green'], dismissed: ['مرفوض', 'Dismissed', 'slate'] };
const SEVERITY = { high: ['عالية', 'High', 'red'], medium: ['متوسطة', 'Medium', 'amber'], low: ['منخفضة', 'Low', 'slate'] };
const FLAG_KIND = {
  ai_scam: ['مساعد فزعة شك في نصب', 'AI suspects a scam'],
  scam_attempt: ['محاولة نصب (طلب كود/بطاقة/كلمة مرور)', 'Scam attempt (code/card/password)'],
  contact_info_attempt: ['محاولة تبادل وسائل تواصل', 'Contact-sharing attempt'],
  prohibited_term: ['محاولة نشر مادة ممنوعة', 'Prohibited item attempt'],
  duplicate_message: ['رسائل مكررة', 'Duplicate messages'],
  order_cancellations: ['إلغاءات متكررة', 'Repeated cancellations'],
  payment_mismatch: ['دفع ما يطابق الفاتورة', 'Payment mismatch'],
  payment_after_cancel: ['دفع بعد الإلغاء (رجع تلقائيًا)', 'Payment after cancellation (auto-refunded)'],
  refund_failed: ['فشل استرداد — يحتاج متابعة', 'Refund failed — needs follow-up'],
};

// ——— نظرة عامة ———
function Overview() {
  const { tr, L, locale } = useI18n();
  usePageTitle(tr('إدارة السوق', 'Market management'));
  const { data, isLoading, error } = useQuery({ queryKey: ['admin-market-overview'], queryFn: () => get('/admin/market/overview'), refetchInterval: 60_000 });
  if (isLoading) return <PageLoader />;
  if (error) return <ErrorAlert error={error} />;
  const t = data.totals;
  const n = (v) => formatNumber(v, locale);
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2">
        {t.listingsPending > 0 && <Button variant="soft" to="/admin/market/listings">{tr(`${n(t.listingsPending)} إعلان ينتظر المراجعة`, `${t.listingsPending} listings to review`)}</Button>}
        {t.disputesOpen > 0 && <Button variant="danger-soft" to="/admin/market/disputes">{tr(`${n(t.disputesOpen)} نزاع مفتوح`, `${t.disputesOpen} open disputes`)}</Button>}
        {t.payoutsPendingCount > 0 && <Button variant="secondary" to="/admin/market/payouts">{tr(`${n(t.payoutsPendingCount)} مستحق جاهز للتحويل`, `${t.payoutsPendingCount} payouts ready`)}</Button>}
        {t.accountsPending > 0 && <Button variant="secondary" to="/admin/market/payouts">{tr(`${n(t.accountsPending)} حساب آيبان للمراجعة`, `${t.accountsPending} IBANs to review`)}</Button>}
        {t.flagsHigh > 0 && <Button variant="danger-soft" to="/admin/market/flags"><AlertTriangle className="size-4" /> {tr(`${n(t.flagsHigh)} نشاط مشبوه عالي الخطورة`, `${t.flagsHigh} high-risk flags`)}</Button>}
        {t.reportsOpen > 0 && <Button variant="secondary" to="/admin/market/reports">{tr(`${n(t.reportsOpen)} بلاغ`, `${t.reportsOpen} reports`)}</Button>}
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label={tr('قيمة الصفقات المكتملة', 'Completed GMV')} value={money(t.gmv, locale)} hint={tr(`آخر 30 يومًا: ${money(t.gmv30, locale)}`, `Last 30 days: ${money(t.gmv30, locale)}`)} icon={Receipt} />
        <StatCard label={tr('عمولة فزعة', 'Fazaa commission')} value={money(t.commission, locale)} hint={tr(`آخر 30 يومًا: ${money(t.commission30, locale)}`, `Last 30 days: ${money(t.commission30, locale)}`)} icon={Percent} tone="green" />
        <StatCard label={tr('مبالغ محصّلة لطلبات جارية', 'Collected for open orders')} value={money(t.heldFunds, locale)} hint={tr('ما تحوّلت للبائعين للحين', 'Not yet paid to sellers')} icon={Landmark} tone="violet" />
        <StatCard label={tr('مستحقات جاهزة للتحويل', 'Payouts ready')} value={money(t.payoutsPending, locale)} hint={tr(`${n(t.payoutsOnHold)} معلّق`, `${t.payoutsOnHold} on hold`)} icon={Wallet} tone="amber" />
        <StatCard label={tr('إعلانات منشورة', 'Live listings')} value={n(t.listingsPublished)} hint={tr(`${n(t.activeSellers)} بائع نشط`, `${t.activeSellers} active sellers`)} icon={Package} tone="sky" />
        <StatCard label={tr('طلبات قيد التنفيذ', 'Orders in progress')} value={n(t.ordersInProgress)} hint={tr(`${n(t.ordersPrePayment)} قبل الدفع`, `${t.ordersPrePayment} before payment`)} icon={ClipboardList} tone="slate" />
        <StatCard label={tr('طلبات مكتملة', 'Completed orders')} value={n(t.ordersCompleted)} hint={tr(`من أصل ${n(t.ordersTotal)}`, `of ${t.ordersTotal}`)} icon={Check} tone="green" />
        <StatCard label={tr('مستردات (30 يومًا)', 'Refunds (30 days)')} value={money(t.refunds30, locale)} hint={tr(`رسوم البوابة: ${money(t.fees, locale)}`, `Gateway fees: ${money(t.fees, locale)}`)} icon={Scale} tone="red" />
      </div>
      <div className="card grid gap-6 p-5 md:grid-cols-2">
        <BarChart data={data.series} valueKey="n" label={tr('طلبات يومية (30 يومًا)', 'Daily orders (30 days)')} />
        <BarChart data={data.series} valueKey="gmv" label={tr('قيمة الصفقات المكتملة يوميًا', 'Daily completed GMV')} />
      </div>
      {data.topCategories.length > 0 && (
        <Table head={[tr('التصنيف', 'Category'), tr('صفقات مكتملة', 'Completed deals'), tr('القيمة', 'GMV')]} min={420}>
          {data.topCategories.map((c) => (
            <tr key={c.id}><td className="px-4 py-2.5">{L(c)}</td><td className="px-4 py-2.5 tabular-nums">{n(c.orders)}</td><td className="px-4 py-2.5 tabular-nums">{money(c.gmv, locale)}</td></tr>
          ))}
        </Table>
      )}
      <Alert tone="info">
        {tr(
          `العمولة الحالية ${data.settings.commissionPercent}% · مراجعة الإعلانات ${data.settings.requireListingReview ? 'مفعّلة' : 'متوقفة'} · تحويل المستحقات يدوي بتحويل بنكي (التحويل الآلي غير متصل).`,
          `Commission ${data.settings.commissionPercent}% · listing review ${data.settings.requireListingReview ? 'on' : 'off'} · payouts are manual bank transfers (automatic payouts not connected).`
        )}
      </Alert>
    </div>
  );
}

// ——— الإعلانات ———
function Listings() {
  const { tr, locale } = useI18n();
  usePageTitle(tr('إعلانات السوق', 'Market listings'));
  const [status, setStatus] = useState('pending_review');
  const [q, setQ] = useState('');
  const [term, setTerm] = useState('');
  const { data, isLoading, error, page, setPage } = usePaged('admin-market-listings', `/admin/market/listings${toQuery({ status: status === 'all' ? '' : status, q: term })}`, [status, term]);
  const selection = useSelection();
  const qc = useQueryClient();
  const toast = useToast();
  const [removing, setRemoving] = useState(false);
  const [reason, setReason] = useState('');
  async function bulk(action) {
    try {
      const res = await post('/admin/market/listings/bulk', { ids: selection.ids, action, reason: reason.trim() || null });
      toast.success(tr(`تم على ${res.done} إعلان${res.failed.length ? ` — ${res.failed.length} ما ينفع بحالته` : ''}`, `Done for ${res.done}${res.failed.length ? `, ${res.failed.length} skipped` : ''}`));
      selection.clear();
      setRemoving(false);
      setReason('');
      qc.invalidateQueries({ queryKey: ['admin-market-listings'] });
    } catch (err) {
      toast.error(errorMessage(err, locale));
    }
  }
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented value={status} onChange={(v) => { setStatus(v); setPage(1); }} options={[{ value: 'all', label: tr('الكل', 'All') }, ...Object.entries(LISTING_STATUS).map(([k, [ar, en]]) => ({ value: k, label: tr(ar, en) }))]} />
        <form onSubmit={(e) => { e.preventDefault(); setTerm(q); setPage(1); }} className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4.5 -translate-y-1/2 text-slate-400" />
          <input className="input ps-10" placeholder={tr('عنوان، منشأة، رقم…', 'Title, business, id…')} value={q} onChange={(e) => setQ(e.target.value)} aria-label={tr('بحث', 'Search')} />
        </form>
      </div>
      <ErrorAlert error={error} />
      {!data ? (isLoading && <PageLoader />) : data.listings.length ? (
        <>
          <Table head={['', tr('الإعلان', 'Listing'), tr('البائع', 'Seller'), tr('السعر', 'Price'), tr('الحالة', 'Status'), tr('التحديث', 'Updated')]}>
            {data.listings.map((l) => (
              <tr key={l.id} className={cx('hover:bg-slate-50', selection.has(l.id) && 'bg-brand-50/60')}>
                <td className="w-10 px-4 py-3"><SelectBox selection={selection} id={l.id} label={tr(`اختر ${l.title}`, `Select ${l.title}`)} /></td>
                <td className="px-4 py-3">
                  <Link to={`/admin/market/listings/${l.id}`} className="flex items-center gap-3">
                    {l.image ? <img src={l.image} alt="" className="size-11 rounded-lg object-cover" /> : <span className="size-11 rounded-lg bg-ink-50" />}
                    <span className="min-w-0"><span className="block truncate font-semibold text-brand-700 hover:underline">{l.title}</span><span className="text-xs text-slate-500">#{l.id}</span></span>
                  </Link>
                  {l.flaggedTerms?.length > 0 && <Badge tone="amber" className="mt-1">{tr('كلمات للمراجعة:', 'Flagged:')} {l.flaggedTerms.map((x) => x.term).join(tr('، ', ', '))}</Badge>}
                </td>
                <td className="px-4 py-3">{l.seller.name}</td>
                <td className="px-4 py-3 tabular-nums">{money(l.unitPrice, locale)}</td>
                <td className="px-4 py-3"><ListingStatusBadge status={l.status} /></td>
                <td className="px-4 py-3 text-sm text-slate-500">{formatDateTime(l.updatedAt, locale)}</td>
              </tr>
            ))}
          </Table>
          <Pagination page={page} pageSize={data.pageSize} total={data.total} onChange={setPage} />
          <BulkBar selection={selection} allIds={data.listings.map((l) => l.id)}>
            <Button size="sm" variant="secondary" disabled={!selection.count} onClick={() => bulk('approve')}>{tr('وافق وانشر', 'Approve')}</Button>
            <Button size="sm" variant="secondary" disabled={!selection.count} onClick={() => bulk('restore')}>{tr('رجّعها', 'Restore')}</Button>
            <Button size="sm" variant="danger-soft" disabled={!selection.count} onClick={() => setRemoving(true)}>{tr('شيلها', 'Remove')}</Button>
          </BulkBar>
        </>
      ) : <EmptyState icon={Package} title={tr('ما فيه إعلانات', 'No listings')} />}
      <Modal
        open={removing}
        onClose={() => setRemoving(false)}
        title={tr(`إزالة ${selection.count} إعلان`, `Remove ${selection.count} listings`)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setRemoving(false)}>{tr('إلغاء', 'Cancel')}</Button>
            <Button variant="danger" disabled={reason.trim().length < 3} onClick={() => bulk('remove')}>{tr('شيلها', 'Remove')}</Button>
          </>
        }
      >
        <TextArea label={tr('السبب (يوصل لكل بائع)', 'Reason (sent to each seller)')} rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
      </Modal>
    </div>
  );
}

function ListingDetail() {
  const { id } = useParams();
  const { tr, L, locale } = useI18n();
  const { categories } = useMarketMeta();
  const { data, isLoading, error } = useQuery({ queryKey: ['admin-market-listing', id], queryFn: () => get(`/admin/market/listings/${id}`) });
  const { run, busy } = useAction();
  const [modal, setModal] = useState(null);
  const [reason, setReason] = useState('');
  const [editOpen, setEditOpen] = useState(false);
  const qc = useQueryClient();
  usePageTitle(tr('راجع إعلان', 'Review listing'));
  if (isLoading) return <PageLoader />;
  if (error) return <ErrorAlert error={error} />;
  const l = data.listing;
  const moderate = (action) =>
    run(() => post(`/admin/market/listings/${id}/moderate`, { action, reason: reason || null }), ['admin-market-listing', 'admin-market-listings', 'admin-market-overview']).then((ok) => ok && setModal(null));
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl">{l.title}</h2>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-600"><ListingStatusBadge status={l.status} /> {l.seller.name} <SellerBadges seller={l.seller} /></div>
        </div>
        <div className="flex flex-wrap gap-2">
          {l.status === 'pending_review' && <Button onClick={() => moderate('approve')} loading={busy}><Check className="size-4" /> {tr('موافقة ونشر', 'Approve')}</Button>}
          {['pending_review', 'published', 'paused', 'sold_out'].includes(l.status) && <Button variant="danger-soft" onClick={() => setModal('reject')}>{tr('رفض / طلب تعديل', 'Reject')}</Button>}
          {l.status !== 'removed' && <Button variant="danger" onClick={() => setModal('remove')}><Ban className="size-4" /> {tr('إزالة', 'Remove')}</Button>}
          {['removed', 'rejected'].includes(l.status) && <Button variant="secondary" onClick={() => moderate('restore')} loading={busy}>{tr('رجّعه وانشره', 'Restore')}</Button>}
          <Button variant="secondary" onClick={() => setEditOpen(true)}><Pencil className="size-4" /> {tr('عدّل المحتوى', 'Edit content')}</Button>
          <Button variant="ghost" to={`/market/l/${l.id}`}><Eye className="size-4" /> {tr('معاينة', 'Preview')}</Button>
        </div>
      </div>
      {l.flaggedTerms.length > 0 && <Alert tone="warning">{tr('كلمات تحتاج مراجعة:', 'Terms needing review:')} {l.flaggedTerms.map((t) => `${t.term} (${tr(t.reasonAr || '', t.reasonEn || t.reasonAr || '')})`).join(tr('، ', ', '))}</Alert>}
      {l.statusReason && <Alert tone="info">{tr('ملاحظة:', 'Note:')} {l.statusReason}</Alert>}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">{l.images.map((i) => <a key={i.id} href={i.url} target="_blank" rel="noopener noreferrer"><img src={i.url} alt="" className="aspect-square w-full rounded-xl object-cover" /></a>)}</div>
          <div className="card p-5"><p className="whitespace-pre-line text-slate-700">{l.description || '—'}</p></div>
        </div>
        <div className="card p-5">
          <dl>
            <SpecRow label={tr('السعر', 'Price')}>{money(l.unitPrice, locale)}</SpecRow>
            <SpecRow label={tr('المتاح', 'Available')}>{formatQty(l.quantityAvailable, l.unit, locale, tr)}</SpecRow>
            <SpecRow label={tr('أقل طلب', 'Min. order')}>{formatQty(l.minOrderQty, l.unit, locale, tr)}</SpecRow>
            <SpecRow label={tr('الحالة', 'Condition')}>{conditionLabel(l.condition, tr)}</SpecRow>
            {l.material && <SpecRow label={tr('المادة', 'Material')}>{l.material}</SpecRow>}
            {l.grade && <SpecRow label={tr('الدرجة', 'Grade')}>{l.grade}</SpecRow>}
            {l.specs.map((s, i) => <SpecRow key={i} label={s.label}>{s.value}</SpecRow>)}
            <SpecRow label={tr('عنوان الاستلام (خاص)', 'Pickup address (private)')}>{l.pickupAddress || '—'}</SpecRow>
            <SpecRow label={tr('المشاهدات', 'Views')}>{formatNumber(l.views, locale)}</SpecRow>
          </dl>
          {l.documents.length > 0 && (
            <ul className="mt-3 space-y-1 text-sm">{l.documents.map((d) => <li key={d.id}><a className="link" href={`/api/market/listings/${l.id}/documents/${d.id}`}>{d.title}</a> <Badge tone={d.scanStatus === 'clean' ? 'green' : 'amber'}>{d.scanStatus}</Badge></li>)}</ul>
          )}
        </div>
      </div>
      <div className="grid gap-5 md:grid-cols-3">
        <div className="card p-4">
          <h3 className="mb-2 font-bold">{tr('سجل الإعلان', 'History')}</h3>
          <ul className="space-y-1.5 text-sm">{data.history.map((h, i) => <li key={i}><span className="font-semibold">{h.action}</span> {h.to && `→ ${h.to}`} <span className="text-slate-500">· {h.actorRole} · {formatDateTime(h.createdAt, locale)}</span>{h.note && <span className="block text-slate-600">{h.note}</span>}</li>)}</ul>
        </div>
        <div className="card p-4">
          <h3 className="mb-2 font-bold">{tr('الطلبات', 'Orders')}</h3>
          {data.orders.length ? <ul className="space-y-1.5 text-sm">{data.orders.map((o) => <li key={o.ref} className="flex justify-between gap-2"><Link className="link ltr font-mono" to={`/admin/market/orders/${o.ref}`}>{o.ref}</Link><OrderStatusBadge status={o.status} /></li>)}</ul> : <p className="text-sm text-slate-500">—</p>}
        </div>
        <div className="card p-4">
          <h3 className="mb-2 font-bold">{tr('البلاغات', 'Reports')}</h3>
          {data.reports.length ? <ul className="space-y-1.5 text-sm">{data.reports.map((r) => <li key={r.id}><Tag map={REPORT_REASONS} value={r.reason} /> <Tag map={REPORT_STATUS} value={r.status} /></li>)}</ul> : <p className="text-sm text-slate-500">—</p>}
        </div>
      </div>
      <Modal
        open={!!modal}
        onClose={() => setModal(null)}
        title={modal === 'remove' ? tr('شيل الإعلان', 'Remove listing') : tr('رفض الإعلان', 'Reject listing')}
        footer={<><Button variant="secondary" onClick={() => setModal(null)}>{tr('إلغاء', 'Cancel')}</Button><Button variant="danger" loading={busy} disabled={!reason.trim()} onClick={() => moderate(modal)}>{tr('تأكيد', 'Confirm')}</Button></>}
      >
        <TextArea label={tr('السبب (يوصل للبائع)', 'Reason (sent to the seller)')} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} />
      </Modal>
      {editOpen && (
        <AdminListingEdit
          listing={l}
          categories={categories}
          L={L}
          onClose={() => setEditOpen(false)}
          onSaved={() => { setEditOpen(false); qc.invalidateQueries({ queryKey: ['admin-market-listing', id] }); }}
        />
      )}
    </div>
  );
}

function AdminListingEdit({ listing, categories, L, onClose, onSaved }) {
  const { tr } = useI18n();
  const f = useForm({ title: listing.title, material: listing.material || '', description: listing.description || '', grade: listing.grade || '', categoryId: String(listing.categoryId), condition: listing.condition, note: '' });
  return (
    <Modal
      open
      onClose={onClose}
      size="max-w-2xl"
      title={tr('عدّل محتوى الإعلان', 'Edit listing content')}
      footer={<><Button variant="secondary" onClick={onClose}>{tr('إلغاء', 'Cancel')}</Button><Button loading={f.submitting} onClick={() => f.submit(async (v) => { await patch(`/admin/market/listings/${listing.id}`, { ...v, categoryId: Number(v.categoryId) }); onSaved(); })}>{tr('حفظ', 'Save')}</Button></>}
    >
      <ErrorAlert error={f.error} className="mb-3" />
      <div className="space-y-3">
        <TextField label={tr('العنوان', 'Title')} value={f.values.title} onChange={f.set('title')} error={f.errors.title} />
        <div className="grid gap-3 sm:grid-cols-3">
          <SelectField label={tr('التصنيف', 'Category')} value={f.values.categoryId} onChange={f.set('categoryId')}>
            {categories.flatMap((c) => [<option key={c.id} value={c.id}>{L(c)}</option>, ...c.children.map((ch) => <option key={ch.id} value={ch.id}>— {L(ch)}</option>)])}
          </SelectField>
          <TextField label={tr('المادة', 'Material')} value={f.values.material} onChange={f.set('material')} error={f.errors.material} />
          <TextField label={tr('الدرجة', 'Grade')} value={f.values.grade} onChange={f.set('grade')} error={f.errors.grade} />
        </div>
        <TextArea rows={5} label={tr('الوصف', 'Description')} value={f.values.description} onChange={f.set('description')} error={f.errors.description} />
        <TextField label={tr('سبب التعديل (للسجل)', 'Reason for the edit (logged)')} value={f.values.note} onChange={f.set('note')} />
      </div>
    </Modal>
  );
}

// ——— الطلبات ———
function Orders() {
  const { tr, locale } = useI18n();
  usePageTitle(tr('طلبات السوق', 'Market orders'));
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [term, setTerm] = useState('');
  const { data, isLoading, error, page, setPage } = usePaged('admin-market-orders', `/admin/market/orders${toQuery({ status, q: term })}`, [status, term]);
  return (
    <div className="space-y-4">
      <div className="flex justify-end"><ExportButton kind="market-orders" /></div>
      <div className="flex flex-wrap items-center gap-3">
        <select className="input w-auto" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} aria-label={tr('الحالة', 'Status')}>
          <option value="">{tr('كل الحالات', 'All statuses')}</option>
          {Object.entries(ORDER_STATUS).map(([k, [ar, en]]) => <option key={k} value={k}>{tr(ar, en)}</option>)}
        </select>
        <form onSubmit={(e) => { e.preventDefault(); setTerm(q); setPage(1); }} className="relative w-full sm:w-80">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4.5 -translate-y-1/2 text-slate-400" />
          <input className="input ps-10" placeholder={tr('رقم الطلب، منشأة، بريد المشتري…', 'Order ref, business, buyer email…')} value={q} onChange={(e) => setQ(e.target.value)} aria-label={tr('بحث', 'Search')} />
        </form>
      </div>
      <ErrorAlert error={error} />
      {!data ? (isLoading && <PageLoader />) : data.orders.length ? (
        <>
          <Table head={[tr('الطلب', 'Order'), tr('البائع', 'Seller'), tr('المشتري', 'Buyer'), tr('الإجمالي', 'Total'), tr('الحالة', 'Status'), tr('التحديث', 'Updated')]} min={860}>
            {data.orders.map((o) => (
              <tr key={o.ref} className="hover:bg-slate-50">
                <td className="px-4 py-3"><Link className="link ltr font-mono" to={`/admin/market/orders/${o.ref}`}>{o.ref}</Link><p className="max-w-56 truncate text-sm text-slate-500">{o.title}</p></td>
                <td className="px-4 py-3">{o.sellerName}</td>
                <td className="px-4 py-3">{o.buyerName}<p className="ltr text-xs text-slate-500">{o.buyerEmail}</p></td>
                <td className="px-4 py-3 tabular-nums">{money(o.total, locale)}</td>
                <td className="px-4 py-3"><OrderStatusBadge status={o.status} /></td>
                <td className="px-4 py-3 text-sm text-slate-500">{formatDateTime(o.updatedAt, locale)}</td>
              </tr>
            ))}
          </Table>
          <Pagination page={page} pageSize={data.pageSize} total={data.total} onChange={setPage} />
        </>
      ) : <EmptyState icon={ClipboardList} title={tr('ما فيه طلبات', 'No orders')} />}
    </div>
  );
}

function OrderDetail() {
  const { ref } = useParams();
  const { tr, locale } = useI18n();
  const key = ['admin-market-order', ref];
  const { data, isLoading, error } = useQuery({ queryKey: key, queryFn: () => get(`/admin/market/orders/${ref}`) });
  const { run, busy } = useAction();
  const [modal, setModal] = useState(null);
  const f = useForm({ amount: '', reference: '', note: '' });
  usePageTitle(tr(`الطلب ${ref}`, `Order ${ref}`));
  if (isLoading) return <PageLoader />;
  if (error) return <ErrorAlert error={error} />;
  const o = data.order;
  const act = (action, body) => run(() => post(`/admin/market/orders/${ref}/actions`, { action, ...body }), ['admin-market-order', 'admin-market-orders', 'admin-market-overview']).then((ok) => ok && setModal(null));
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-xl"><span className="ltr font-mono">{o.ref}</span> <span className="font-sans text-base"><OrderStatusBadge status={o.status} /></span></h2>
        <div className="flex flex-wrap gap-2">
          {['order_created', 'payment_pending'].includes(o.status) && <Button variant="secondary" onClick={() => { f.setValues({ amount: String(o.total), reference: '', note: '' }); setModal('bank'); }}><Landmark className="size-4" /> {tr('سجّل تحويل بنكي مستلم', 'Record received bank transfer')}</Button>}
          {['ready', 'delivered'].includes(o.status) && <Button variant="secondary" onClick={() => setModal('complete')}>{tr('إكمال الطلب', 'Complete order')}</Button>}
          {['inquiry', 'order_created', 'payment_pending', 'paid', 'processing', 'ready', 'delivered'].includes(o.status) && <Button variant="danger-soft" onClick={() => { f.setValues({ amount: '', reference: '', note: '' }); setModal('cancel'); }}>{tr('ألغِ (مع استرداد إذا كان مدفوع)', 'Cancel (refund if paid)')}</Button>}
          {o.dispute && <Button variant="danger-soft" to={`/admin/market/disputes/${o.dispute.ref}`}><Scale className="size-4" /> {tr('النزاع', 'Dispute')}</Button>}
          {o.threadId && <Button variant="ghost" to={`/admin/market/threads/${o.threadId}`}><MessagesSquare className="size-4" /> {tr('المحادثة', 'Conversation')}</Button>}
        </div>
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="card p-5">
          <h3 className="mb-2 font-bold">{o.item?.title}</h3>
          <dl>
            <SpecRow label={tr('البائع', 'Seller')}><Link className="link" to={`/admin/companies/${data.sellerCompanyId}`}>{o.seller.name}</Link></SpecRow>
            <SpecRow label={tr('المشتري', 'Buyer')}><Link className="link" to={`/admin/users/${data.buyerAccount.id}`}>{data.buyerAccount.name}</Link> <span className="ltr block text-xs text-slate-500">{data.buyerAccount.email}</span></SpecRow>
            <SpecRow label={tr('الكمية', 'Quantity')}>{formatQty(o.quantity, o.unit, locale, tr)}</SpecRow>
            <SpecRow label={tr('سعر الوحدة', 'Unit price')}>{money(o.unitPrice, locale)}</SpecRow>
            <SpecRow label={tr('قيمة البضاعة', 'Goods')}>{money(o.subtotal, locale)}</SpecRow>
            <SpecRow label={tr('التوصيل', 'Delivery')}>{money(o.deliveryFee, locale)}</SpecRow>
            <SpecRow label={tr('الإجمالي', 'Total')}>{money(o.total, locale)}</SpecRow>
            <SpecRow label={tr('المسترد', 'Refunded')}>{money(o.refunded, locale)}</SpecRow>
            <SpecRow label={tr('العمولة', 'Commission')}>{o.commission != null ? `${money(o.commission, locale)} (${o.commissionPercent}%)` : '—'}</SpecRow>
            <SpecRow label={tr('مبلغ البائع', 'Seller amount')}>{money(o.sellerAmount, locale)}</SpecRow>
            <SpecRow label={tr('رسوم البوابة', 'Gateway fee')}>{money(o.processingFee, locale)}</SpecRow>
          </dl>
        </div>
        <div className="space-y-4">
          <div className="card p-5">
            <h3 className="mb-2 font-bold">{tr('السجل المالي', 'Ledger')}</h3>
            {data.ledger.length ? <ul className="space-y-1 text-sm">{data.ledger.map((l, i) => <li key={i} className="flex justify-between gap-2"><span>{l.type}{l.note ? ` · ${l.note}` : ''}</span><span className="tabular-nums">{money(l.amount, locale)}</span></li>)}</ul> : <p className="text-sm text-slate-500">—</p>}
            {data.payout && <p className="mt-3 flex flex-wrap items-center gap-2 text-sm">{tr('المستحق:', 'Payout:')} {money(data.payout.amount, locale)} <Tag map={PAYOUT_STATUS} value={data.payout.status} /> {data.payout.reference && <span className="ltr font-mono text-xs">{data.payout.reference}</span>}</p>}
          </div>
          <div className="card p-5">
            <h3 className="mb-2 font-bold">{tr('المدفوعات', 'Payments')}</h3>
            {o.payments.length ? <ul className="space-y-1 text-sm">{o.payments.map((p) => <li key={p.ref} className="flex flex-wrap justify-between gap-2"><span>{p.kind} · {p.provider} <span className="ltr font-mono text-xs">{p.ref}</span>{p.testMode && <Badge tone="amber" className="ms-1">test</Badge>}{p.applied === false && p.kind === 'charge' && p.status === 'paid' && <Badge tone="red" className="ms-1">{tr('غير مطبقة', 'not applied')}</Badge>}</span><span>{money(p.amount, locale)} <Badge tone={['paid', 'succeeded'].includes(p.status) ? 'green' : 'slate'}>{p.status}</Badge></span>{(p.reference || p.failureReason) && <span className="w-full text-xs text-slate-500">{p.reference || p.failureReason}</span>}</li>)}</ul> : <p className="text-sm text-slate-500">—</p>}
          </div>
          {data.flags.length > 0 && (
            <div className="card p-5">
              <h3 className="mb-2 font-bold">{tr('نشاط مشبوه', 'Flags')}</h3>
              <ul className="space-y-1 text-sm">{data.flags.map((fl) => <li key={fl.id}><Tag map={SEVERITY} value={fl.severity} /> {tr(...(FLAG_KIND[fl.kind] || [fl.kind, fl.kind]))}</li>)}</ul>
            </div>
          )}
        </div>
      </div>
      <div className="card p-5">
        <h3 className="mb-2 font-bold">{tr('مسار الطلب', 'Timeline')}</h3>
        <ul className="space-y-1.5 text-sm">{o.timeline.map((t, i) => <li key={i}><span className="font-semibold">{timelineText(t, tr)}</span> <span className="ltr font-mono text-xs text-slate-500">{t.action}</span> <span className="text-slate-500">· {t.actorRole} · {formatDateTime(t.createdAt, locale)}</span>{t.note && <span className="block text-slate-600">{t.note}</span>}</li>)}</ul>
      </div>
      <Modal
        open={!!modal}
        onClose={() => setModal(null)}
        title={modal === 'bank' ? tr('سجّل تحويل بنكي', 'Record bank transfer') : modal === 'complete' ? tr('إكمال الطلب', 'Complete order') : tr('إلغاء الطلب', 'Cancel order')}
        footer={
          <>
            <Button variant="secondary" onClick={() => setModal(null)}>{tr('رجوع', 'Back')}</Button>
            <Button
              variant={modal === 'cancel' ? 'danger' : 'primary'}
              loading={busy}
              onClick={() => act(modal === 'bank' ? 'record_bank_payment' : modal, { amount: f.values.amount || null, reference: f.values.reference || null, note: f.values.note || null })}
            >
              {tr('تأكيد', 'Confirm')}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          {modal === 'bank' && <Alert tone="warning">{tr('سجّل بس تحويل وصل فعلًا لحساب فزعة. المبلغ لازم يطابق إجمالي الطلب بالضبط.', 'Only record a transfer that actually arrived in Fazaa’s account. The amount must equal the order total.')}</Alert>}
          {modal === 'cancel' && o.paymentStatus !== 'unpaid' && <Alert tone="warning">{tr('الطلب مدفوع: الباقي كله بيرجع للمشتري عن طريق البوابة (أو أدخل مرجع التحويل البنكي إذا كان الدفع بتحويل).', 'Paid order: the remaining amount is refunded via the gateway (or enter the bank transfer reference if paid by transfer).')}</Alert>}
          {modal === 'bank' && <TextField label={tr('المبلغ المستلم (ريال)', 'Amount received (SAR)')} type="number" step="any" value={f.values.amount} onChange={f.set('amount')} />}
          {modal !== 'complete' && <TextField label={tr('المرجع البنكي', 'Bank reference')} value={f.values.reference} onChange={f.set('reference')} />}
          <TextArea label={modal === 'cancel' ? tr('السبب (إلزامي، يوصل للطرفين)', 'Reason (required, sent to both)') : tr('ملاحظة', 'Note')} value={f.values.note} onChange={f.set('note')} maxLength={500} />
        </div>
      </Modal>
    </div>
  );
}

// ——— النزاعات ———
function Disputes() {
  const { tr, locale } = useI18n();
  usePageTitle(tr('النزاعات', 'Disputes'));
  const [status, setStatus] = useState('active');
  const { data, isLoading, error, page, setPage } = usePaged('admin-market-disputes', `/admin/market/disputes${toQuery({ status: status === 'all' ? '' : status })}`, [status]);
  return (
    <div className="space-y-4">
      <Segmented value={status} onChange={(v) => { setStatus(v); setPage(1); }} options={[{ value: 'active', label: tr('نشطة', 'Active') }, { value: 'resolved', label: tr('محسومة', 'Resolved') }, { value: 'closed', label: tr('مغلقة', 'Closed') }, { value: 'all', label: tr('الكل', 'All') }]} />
      <ErrorAlert error={error} />
      {!data ? (isLoading && <PageLoader />) : data.disputes.length ? (
        <>
          <Table head={[tr('النزاع', 'Dispute'), tr('السبب', 'Reason'), tr('الأطراف', 'Parties'), tr('القيمة', 'Value'), tr('الحالة', 'Status'), tr('آخر تحديث', 'Updated')]} min={860}>
            {data.disputes.map((d) => (
              <tr key={d.ref} className="hover:bg-slate-50">
                <td className="px-4 py-3"><Link className="link ltr font-mono" to={`/admin/market/disputes/${d.ref}`}>{d.ref}</Link><p className="ltr font-mono text-xs text-slate-500">{d.orderRef}</p></td>
                <td className="px-4 py-3"><Tag map={DISPUTE_REASONS} value={d.reason} /><p className="text-xs text-slate-500">{tr('فتحه', 'by')} {d.openedSide === 'buyer' ? tr('المشتري', 'buyer') : tr('البائع', 'seller')}</p></td>
                <td className="px-4 py-3 text-sm">{d.company}<br /><span className="text-slate-500">{d.buyer}</span></td>
                <td className="px-4 py-3 tabular-nums">{money(d.total, locale)}{d.requestedRefund != null && <p className="text-xs text-slate-500">{tr('مطلوب:', 'asked:')} {money(d.requestedRefund, locale)}</p>}</td>
                <td className="px-4 py-3"><Tag map={DISPUTE_STATUS} value={d.status} /></td>
                <td className="px-4 py-3 text-sm text-slate-500">{formatDateTime(d.updatedAt, locale)}</td>
              </tr>
            ))}
          </Table>
          <Pagination page={page} pageSize={data.pageSize} total={data.total} onChange={setPage} />
        </>
      ) : <EmptyState icon={Scale} title={tr('ما فيه نزاعات', 'No disputes')} />}
    </div>
  );
}

function DisputeDetail() {
  const { ref } = useParams();
  const { tr, locale } = useI18n();
  const qc = useQueryClient();
  const key = ['admin-market-dispute', ref];
  const { data, isLoading, error } = useQuery({ queryKey: key, queryFn: () => get(`/admin/market/disputes/${ref}`) });
  const { run, busy } = useAction();
  const f = useForm({ resolution: 'refund_partial', refundAmount: '', refundReference: '', note: '' });
  const [evNote, setEvNote] = useState('');
  usePageTitle(tr(`النزاع ${ref}`, `Dispute ${ref}`));
  if (isLoading) return <PageLoader />;
  if (error) return <ErrorAlert error={error} />;
  const d = data.dispute;
  const o = data.order;
  const active = ['open', 'under_review', 'awaiting_evidence'].includes(d.status);
  const bank = o.payments.some((p) => p.kind === 'charge' && p.applied && p.provider === 'bank_transfer');
  const act = (action, body = {}) =>
    run(() => post(`/admin/market/disputes/${ref}/actions`, { action, ...body }), ['admin-market-dispute', 'admin-market-disputes', 'admin-market-overview']).then((res) => {
      if (res) qc.setQueryData(key, { ...data, dispute: res.dispute });
      return res;
    });
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <div className="min-w-0 space-y-4">
        <h2 className="flex flex-wrap items-center gap-2 text-xl"><Scale className="size-6 text-coral-600" /> <span className="ltr font-mono">{d.ref}</span> <Link className="link ltr font-mono text-base" to={`/admin/market/orders/${o.ref}`}>{o.ref}</Link></h2>
        <DisputeView dispute={d} admin onChange={() => {}} />
      </div>
      <aside className="min-w-0 space-y-4">
        <div className="card p-5">
          <h3 className="mb-2 font-bold">{tr('ملخص الطلب', 'Order summary')}</h3>
          <dl>
            <SpecRow label={tr('الحالة قبل النزاع', 'Status before dispute')}>{o.statusBeforeDispute ? tr(...(ORDER_STATUS[o.statusBeforeDispute] || [o.statusBeforeDispute, o.statusBeforeDispute])) : '—'}</SpecRow>
            <SpecRow label={tr('الإجمالي المدفوع', 'Total paid')}>{money(o.total, locale)}</SpecRow>
            <SpecRow label={tr('قابل للاسترداد', 'Refundable')}>{money(d.refundable, locale)}</SpecRow>
            <SpecRow label={tr('العمولة', 'Commission')}>{o.commissionPercent}%</SpecRow>
            <SpecRow label={tr('طريقة الدفع', 'Payment method')}>{bank ? tr('تحويل بنكي', 'Bank transfer') : tr('بوابة ميسّر', 'Moyasar gateway')}</SpecRow>
          </dl>
          {o.threadId && <Button size="sm" variant="ghost" className="mt-2" to={`/admin/market/threads/${o.threadId}`}><MessagesSquare className="size-4" /> {tr('اقرأ المحادثة', 'Read the conversation')}</Button>}
        </div>
        {active && (
          <>
            <div className="card space-y-3 p-5">
              <h3 className="font-bold">{tr('إجراءات المراجعة', 'Review actions')}</h3>
              {d.status === 'open' && <Button size="sm" variant="secondary" loading={busy} onClick={() => act('start_review')}>{tr('ابدأ المراجعة', 'Start review')}</Button>}
              <TextArea rows={2} label={tr('رسالة للطرفين', 'Message to both parties')} value={evNote} onChange={(e) => setEvNote(e.target.value)} maxLength={2000} />
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="secondary" loading={busy} disabled={!evNote.trim()} onClick={() => act('request_evidence', { note: evNote }).then((r) => r && setEvNote(''))}>{tr('اطلب أدلة زيادة', 'Request evidence')}</Button>
                <Button size="sm" variant="ghost" loading={busy} disabled={!evNote.trim()} onClick={() => act('note', { note: evNote }).then((r) => r && setEvNote(''))}>{tr('أضف ملاحظة', 'Add note')}</Button>
              </div>
            </div>
            <div className="card space-y-3 p-5">
              <h3 className="font-bold">{tr('القرار', 'Decision')}</h3>
              <ErrorAlert error={f.error} />
              <SelectField label={tr('القرار', 'Resolution')} value={f.values.resolution} onChange={f.set('resolution')}>
                {['refund_full', 'refund_partial', 'release_to_seller', 'resume'].map((k) => <option key={k} value={k}>{tr(...RESOLUTIONS[k])}</option>)}
              </SelectField>
              {f.values.resolution === 'refund_partial' && <TextField label={tr(`مبلغ الاسترداد (أقل من ${d.refundable})`, `Refund amount (below ${d.refundable})`)} type="number" step="any" value={f.values.refundAmount} onChange={f.set('refundAmount')} error={f.errors.refundAmount} />}
              {bank && f.values.resolution.startsWith('refund') && <TextField label={tr('مرجع التحويل البنكي للاسترداد', 'Bank reference of the refund transfer')} value={f.values.refundReference} onChange={f.set('refundReference')} error={f.errors.reference} />}
              <TextArea rows={3} label={tr('سبب القرار (يوصل للطرفين)', 'Reasoning (sent to both)')} value={f.values.note} onChange={f.set('note')} error={f.errors.note} maxLength={2000} />
              <p className="text-xs text-slate-500">
                {f.values.resolution === 'refund_partial'
                  ? tr('المبلغ يرجع للمشتري، والطلب يكتمل بعمولة محسوبة على القيمة الباقية.', 'The amount is refunded; the order completes with commission on the remaining value.')
                  : f.values.resolution === 'refund_full'
                    ? tr('المبلغ كله يرجع والطلب يتسكّر.', 'Full refund; the order is closed.')
                    : f.values.resolution === 'release_to_seller'
                      ? tr('الطلب يكتمل وينسوّى مستحق البائع.', 'The order completes and the seller payout is created.')
                      : tr('الطلب يرجع لحالته قبل النزاع.', 'The order returns to its previous status.')}
              </p>
              <Button
                variant="danger"
                loading={f.submitting}
                onClick={() => f.submit(async (v) => {
                  const res = await post(`/admin/market/disputes/${ref}/actions`, { action: 'resolve', resolution: v.resolution, refundAmount: v.resolution === 'refund_partial' ? v.refundAmount : null, refundReference: v.refundReference || null, note: v.note });
                  qc.setQueryData(key, { ...data, dispute: res.dispute });
                  qc.invalidateQueries({ queryKey: key });
                })}
              >
                {tr('أصدر القرار', 'Issue decision')}
              </Button>
            </div>
          </>
        )}
      </aside>
    </div>
  );
}

// ——— المستحقات وحسابات الآيبان ———
function Payouts() {
  const { tr, locale } = useI18n();
  usePageTitle(tr('المستحقات', 'Payouts'));
  const [status, setStatus] = useState('pending');
  const { data, isLoading, error, page, setPage } = usePaged('admin-market-payouts', `/admin/market/payouts${toQuery({ status: status === 'all' ? '' : status })}`, [status]);
  const accounts = useQuery({ queryKey: ['admin-market-accounts'], queryFn: () => get('/admin/market/payout-accounts') });
  const [openId, setOpenId] = useState(null);
  const { run, busy } = useAction();
  const [note, setNote] = useState('');
  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <h3 className="font-sans text-lg font-bold">{tr('حسابات الآيبان', 'Payout accounts')}</h3>
        <p className="text-sm text-slate-600">{tr('طابق اسم المستفيد مع الاسم القانوني في السجل التجاري قبل الاعتماد.', 'Match the beneficiary name with the CR legal name before verifying.')}</p>
        <ErrorAlert error={accounts.error} />
        {accounts.data?.accounts.length ? (
          <Table head={[tr('المنشأة', 'Business'), tr('المستفيد', 'Beneficiary'), tr('الآيبان', 'IBAN'), tr('الحالة', 'Status'), '']} min={760}>
            {accounts.data.accounts.map((a) => (
              <tr key={a.companyId}>
                <td className="px-4 py-3">{a.company}<p className="text-xs text-slate-500">{a.crLegalName || '—'} · {a.crNumber}</p></td>
                <td className="px-4 py-3">{a.beneficiaryName}<p className="text-xs text-slate-500">{a.bankName}</p></td>
                <td className="ltr px-4 py-3 font-mono text-sm">•••• {a.ibanLast4}</td>
                <td className="px-4 py-3"><Tag map={ACCOUNT_STATUS} value={a.status} /></td>
                <td className="px-4 py-3">
                  {a.status !== 'verified' && <Button size="sm" loading={busy} onClick={() => run(() => post(`/admin/market/payout-accounts/${a.companyId}`, { action: 'verify', seen: a.updatedAt }), ['admin-market-accounts', 'admin-market-payouts', 'admin-market-overview'])}>{tr('اعتماد', 'Verify')}</Button>}
                  {a.status !== 'rejected' && <Button size="sm" variant="ghost" disabled={!note.trim()} title={tr('اكتب سبب الرفض في الحقل تحت', 'Type the reason below')} onClick={() => run(() => post(`/admin/market/payout-accounts/${a.companyId}`, { action: 'reject', note }), ['admin-market-accounts'])}>{tr('رفض', 'Reject')}</Button>}
                </td>
              </tr>
            ))}
          </Table>
        ) : <p className="text-sm text-slate-500">{tr('ما فيه حسابات.', 'No accounts.')}</p>}
        <TextField label={tr('سبب الرفض (للحساب اللي بترفضه)', 'Rejection reason')} value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-sans text-lg font-bold">{tr('المستحقات', 'Payouts')}</h3>
          <Segmented value={status} onChange={(v) => { setStatus(v); setPage(1); }} options={[{ value: 'pending', label: tr('جاهزة', 'Ready') }, { value: 'on_hold', label: tr('معلّقة', 'On hold') }, { value: 'paid', label: tr('محوّلة', 'Paid') }, { value: 'all', label: tr('الكل', 'All') }]} />
        </div>
        <ErrorAlert error={error} />
        {!data ? (isLoading && <PageLoader />) : data.payouts.length ? (
          <>
            <Table head={[tr('الطلب', 'Order'), tr('المنشأة', 'Business'), tr('المبلغ', 'Amount'), tr('الحالة', 'Status'), tr('المرجع', 'Reference'), '']} min={820}>
              {data.payouts.map((p) => (
                <tr key={p.id}>
                  <td className="px-4 py-3"><Link className="link ltr font-mono" to={`/admin/market/orders/${p.orderRef}`}>{p.orderRef}</Link></td>
                  <td className="px-4 py-3">{p.company}<p className="text-xs text-slate-500"><Tag map={ACCOUNT_STATUS} value={p.accountStatus || 'pending'} /></p></td>
                  <td className="px-4 py-3 font-semibold tabular-nums">{money(p.amount, locale)}</td>
                  <td className="px-4 py-3"><Tag map={PAYOUT_STATUS} value={p.status} />{p.holdReason && <p className="text-xs text-slate-500">{p.holdReason}</p>}</td>
                  <td className="ltr px-4 py-3 font-mono text-xs">{p.reference || '—'}</td>
                  <td className="px-4 py-3"><Button size="sm" variant="secondary" onClick={() => setOpenId(p.id)}>{tr('فتح', 'Open')}</Button></td>
                </tr>
              ))}
            </Table>
            <Pagination page={page} pageSize={data.pageSize} total={data.total} onChange={setPage} />
          </>
        ) : <EmptyState icon={Wallet} title={tr('ما فيه مستحقات', 'No payouts')} />}
      </section>
      <PayIssues />
      <ServicePayouts />
      {openId && <PayoutModal id={openId} onClose={() => setOpenId(null)} />}
    </div>
  );
}

// ——— مشاكل الدفع اللي العميل رفض فيها حل الشركة: قرارك (يرجع للعميل أو يتحول للشركة) ———
const ISSUE_REASON = { not_done: ['الشغل ما خلص', 'Not finished'], poor_quality: ['الشغل مو زين', 'Poor work'], no_show: ['الفني ما جا', 'No-show'], overcharged: ['مبلغ زيادة', 'Overcharged'], other: ['سبب ثاني', 'Other'] };
function PayIssues() {
  const { tr, locale } = useI18n();
  const { data } = useQuery({ queryKey: ['admin-pay-issues'], queryFn: () => get('/admin/market/pay-issues') });
  const { run, busy } = useAction();
  if (!data?.issues.length) return null;
  return (
    <section className="space-y-3">
      <h3 className="font-sans text-lg font-bold">{tr('مشاكل دفع تحتاج قرارك', 'Payment problems that need your decision')}</h3>
      {data.issues.map((x) => (
        <div key={x.id} className="panel flex flex-wrap items-center gap-3 p-4">
          <div className="min-w-0 flex-1">
            <p className="font-bold"><span className="ltr font-mono">{x.ref}</span> · {money(x.amount, locale)}</p>
            <p className="text-sm text-slate-600">{x.customer} ← {x.company} · {tr(...(ISSUE_REASON[x.reason] || [x.reason, x.reason]))}</p>
            {x.details && <p className="mt-1 text-sm">{x.details}</p>}
          </div>
          <Button size="sm" variant="secondary" loading={busy} onClick={() => run(() => post(`/admin/market/pay-issues/${x.id}`, { decision: 'refund' }), ['admin-pay-issues'])}>{tr('رجّع للعميل', 'Refund customer')}</Button>
          <Button size="sm" loading={busy} onClick={() => run(() => post(`/admin/market/pay-issues/${x.id}`, { decision: 'release' }), ['admin-pay-issues', 'admin-service-payouts'])}>{tr('حوّل للشركة', 'Release to company')}</Button>
        </div>
      ))}
    </section>
  );
}

// ——— مستحقات "ادفع عن طريق فزعة" (طلبات الخدمات) ———
function ServicePayouts() {
  const { tr, locale } = useI18n();
  const [status, setStatus] = useState('pending');
  const { data, isLoading, error, page, setPage } = usePaged('admin-service-payouts', `/admin/market/service-payouts${toQuery({ status: status === 'all' ? '' : status })}`, [status]);
  const [openId, setOpenId] = useState(null);
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-sans text-lg font-bold">{tr('مستحقات الخدمات (ادفع عن طريق فزعة)', 'Service payouts (Pay via Fazaa)')}</h3>
        <Segmented value={status} onChange={(v) => { setStatus(v); setPage(1); }} options={[{ value: 'pending', label: tr('جاهزة', 'Ready') }, { value: 'on_hold', label: tr('معلّقة', 'On hold') }, { value: 'paid', label: tr('محوّلة', 'Paid') }, { value: 'all', label: tr('الكل', 'All') }]} />
      </div>
      <ErrorAlert error={error} />
      {!data ? (isLoading && <PageLoader />) : data.payouts.length ? (
        <>
          <Table head={[tr('الطلب', 'Request'), tr('المنشأة', 'Business'), tr('المبلغ', 'Amount'), tr('الحالة', 'Status'), tr('المرجع', 'Reference'), '']} min={820}>
            {data.payouts.map((p) => (
              <tr key={p.id}>
                <td className="ltr px-4 py-3 font-mono">{p.orderRef}</td>
                <td className="px-4 py-3">{p.company}<p className="text-xs text-slate-500"><Tag map={ACCOUNT_STATUS} value={p.accountStatus || 'pending'} /></p></td>
                <td className="px-4 py-3 font-semibold tabular-nums">{money(p.amount, locale)}</td>
                <td className="px-4 py-3"><Tag map={PAYOUT_STATUS} value={p.status} />{p.holdReason && <p className="text-xs text-slate-500">{p.holdReason}</p>}</td>
                <td className="ltr px-4 py-3 font-mono text-xs">{p.reference || '—'}</td>
                <td className="px-4 py-3"><Button size="sm" variant="secondary" onClick={() => setOpenId(p.id)}>{tr('فتح', 'Open')}</Button></td>
              </tr>
            ))}
          </Table>
          <Pagination page={page} pageSize={data.pageSize} total={data.total} onChange={setPage} />
        </>
      ) : <EmptyState icon={Wallet} title={tr('ما فيه مستحقات خدمات', 'No service payouts')} />}
      {openId && <PayoutModal id={openId} base="/admin/market/service-payouts" onClose={() => setOpenId(null)} />}
    </section>
  );
}

function PayoutModal({ id, onClose, base = '/admin/market/payouts' }) {
  const { tr, locale } = useI18n();
  const { data, isLoading, error } = useQuery({ queryKey: ['admin-market-payout', base, id], queryFn: () => get(`${base}/${id}`) });
  const { run, busy } = useAction();
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const p = data?.payout;
  const done = (ok) => ok && onClose();
  const inval = ['admin-market-payouts', 'admin-service-payouts', 'admin-market-overview', 'admin-market-payout'];
  return (
    <Modal open onClose={onClose} title={tr('تحويل مستحق', 'Payout transfer')} size="max-w-xl">
      {isLoading ? <PageLoader /> : error ? <ErrorAlert error={error} /> : (
        <div className="space-y-4">
          <dl>
            <SpecRow label={tr('الطلب', 'Order')}><span className="ltr font-mono">{p.orderRef}</span></SpecRow>
            <SpecRow label={tr('المنشأة', 'Business')}>{p.company}</SpecRow>
            <SpecRow label={tr('الاسم القانوني (السجل)', 'Legal name (CR)')}>{p.crLegalName || '—'}</SpecRow>
            <SpecRow label={tr('المبلغ', 'Amount')}><span className="text-lg">{money(p.amount, locale)}</span></SpecRow>
            <SpecRow label={tr('الحالة', 'Status')}><Tag map={PAYOUT_STATUS} value={p.status} /></SpecRow>
          </dl>
          {p.account ? (
            <div className="rounded-xl bg-slate-50 p-3 text-sm">
              <p className="font-bold">{tr('بيانات التحويل', 'Transfer details')} <Tag map={ACCOUNT_STATUS} value={p.account.status} /></p>
              <p>{p.account.beneficiaryName} · {p.account.bankName || '—'}</p>
              <p className="ltr mt-1 select-all font-mono text-base">{p.account.iban}</p>
              <p className="mt-1 text-xs text-slate-500">{tr('عرض هذا الرقم ينسجّل في سجل العمليات.', 'Viewing this number is recorded in the audit log.')}</p>
            </div>
          ) : <Alert tone="warning">{tr('ما فيه حساب آيبان لهذي المنشأة.', 'No IBAN on file for this business.')}</Alert>}
          {p.status === 'pending' && (
            <div className="space-y-2">
              <TextField label={tr('مرجع التحويل البنكي (بعد ما تسويه)', 'Bank transfer reference (after sending)')} value={reference} onChange={(e) => setReference(e.target.value)} maxLength={120} />
              <div className="flex flex-wrap gap-2">
                <Button loading={busy} disabled={!reference.trim()} onClick={() => run(() => post(`${base}/${id}`, { action: 'mark_paid', reference }), inval).then(done)}>{tr('أكّد التحويل', 'Mark as paid')}</Button>
                <Button variant="ghost" loading={busy} onClick={() => run(() => post(`${base}/${id}`, { action: 'hold', note: note || null }), inval).then(done)}>{tr('تعليق', 'Hold')}</Button>
              </div>
              <TextField label={tr('سبب التعليق (اختياري)', 'Hold reason (optional)')} value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />
            </div>
          )}
          {p.status === 'on_hold' && <Button loading={busy} onClick={() => run(() => post(`${base}/${id}`, { action: 'release' }), inval).then(done)}>{tr('ألغِ التعليق', 'Release hold')}</Button>}
          {p.status === 'paid' && <p className="text-sm">{tr('تم التحويل', 'Paid')} {formatDateTime(p.paidAt, locale)} · <span className="ltr font-mono">{p.reference}</span></p>}
        </div>
      )}
    </Modal>
  );
}

// ——— المدفوعات والعمولات ———
function Finance() {
  const { tr, locale } = useI18n();
  usePageTitle(tr('المدفوعات والعمولات', 'Payments & commissions'));
  const [kind, setKind] = useState('');
  const pays = usePaged('admin-market-payments', `/admin/market/payments${toQuery({ kind })}`, [kind]);
  const com = useQuery({ queryKey: ['admin-market-commissions'], queryFn: () => get('/admin/market/commissions') });
  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <h3 className="font-sans text-lg font-bold">{tr('ملخص شهري', 'Monthly summary')}</h3>
        <ErrorAlert error={com.error} />
        {com.data?.months.length ? (
          <Table head={[tr('الشهر', 'Month'), tr('المحصّل', 'Collected'), tr('المسترد', 'Refunded'), tr('العمولة', 'Commission'), tr('رسوم البوابة', 'Fees'), tr('المحوّل للبائعين', 'Paid to sellers')]} min={760}>
            {com.data.months.map((m) => (
              <tr key={m.month}><td className="ltr px-4 py-2.5 font-mono">{m.month}</td><td className="px-4 py-2.5 tabular-nums">{money(m.collected, locale)}</td><td className="px-4 py-2.5 tabular-nums">{money(m.refunded, locale)}</td><td className="px-4 py-2.5 font-semibold tabular-nums">{money(m.commission, locale)}</td><td className="px-4 py-2.5 tabular-nums">{money(m.fees, locale)}</td><td className="px-4 py-2.5 tabular-nums">{money(m.payouts, locale)}</td></tr>
            ))}
          </Table>
        ) : <p className="text-sm text-slate-500">{tr('ما فيه حركات مالية للحين.', 'No transactions yet.')}</p>}
      </section>
      {com.data?.orders.length > 0 && (
        <section className="space-y-3">
          <h3 className="font-sans text-lg font-bold">{tr('عمولات الصفقات المكتملة', 'Commission per completed deal')}</h3>
          <Table head={[tr('الطلب', 'Order'), tr('المنشأة', 'Business'), tr('الإجمالي', 'Total'), tr('المسترد', 'Refunded'), tr('العمولة', 'Commission'), tr('مبلغ البائع', 'Seller amount')]} min={760}>
            {com.data.orders.map((o) => (
              <tr key={o.ref}><td className="px-4 py-2.5"><Link className="link ltr font-mono" to={`/admin/market/orders/${o.ref}`}>{o.ref}</Link></td><td className="px-4 py-2.5">{o.company}</td><td className="px-4 py-2.5 tabular-nums">{money(o.total, locale)}</td><td className="px-4 py-2.5 tabular-nums">{money(o.refunded, locale)}</td><td className="px-4 py-2.5 tabular-nums">{money(o.commission, locale)} <span className="text-xs text-slate-500">({o.commissionPercent}%)</span></td><td className="px-4 py-2.5 tabular-nums">{money(o.sellerAmount, locale)}</td></tr>
            ))}
          </Table>
        </section>
      )}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-sans text-lg font-bold">{tr('كل المدفوعات', 'All payments')}</h3>
          <Segmented value={kind} onChange={(v) => { setKind(v); pays.setPage(1); }} options={[{ value: '', label: tr('الكل', 'All') }, { value: 'charge', label: tr('دفع', 'Charges') }, { value: 'refund', label: tr('استرداد', 'Refunds') }]} />
        </div>
        <ErrorAlert error={pays.error} />
        {!pays.data ? (pays.isLoading && <PageLoader />) : pays.data.payments.length ? (
          <>
            <Table head={[tr('المرجع', 'Ref'), tr('الطلب', 'Order'), tr('النوع', 'Kind'), tr('المبلغ', 'Amount'), tr('الحالة', 'Status'), tr('التاريخ', 'Date')]} min={760}>
              {pays.data.payments.map((p) => (
                <tr key={p.ref}>
                  <td className="ltr px-4 py-2.5 font-mono text-sm">{p.ref}{p.testMode && <Badge tone="amber" className="ms-1">test</Badge>}</td>
                  <td className="px-4 py-2.5"><Link className="link ltr font-mono text-sm" to={`/admin/market/orders/${p.orderRef}`}>{p.orderRef}</Link></td>
                  <td className="px-4 py-2.5 text-sm">{p.kind} · {p.provider}{p.kind === 'charge' && p.status === 'paid' && !p.applied && <Badge tone="red" className="ms-1">{tr('غير مطبقة', 'not applied')}</Badge>}</td>
                  <td className="px-4 py-2.5 tabular-nums">{money(p.amount, locale)}</td>
                  <td className="px-4 py-2.5"><Badge tone={['paid', 'succeeded'].includes(p.status) ? 'green' : p.status === 'pending' ? 'amber' : 'slate'}>{p.status}</Badge>{p.failureReason && <p className="text-xs text-red-600">{p.failureReason}</p>}</td>
                  <td className="px-4 py-2.5 text-sm text-slate-500">{formatDateTime(p.paidAt || p.createdAt, locale)}</td>
                </tr>
              ))}
            </Table>
            <Pagination page={pays.page} pageSize={pays.data.pageSize} total={pays.data.total} onChange={pays.setPage} />
          </>
        ) : <EmptyState icon={Receipt} title={tr('ما فيه مدفوعات', 'No payments')} />}
      </section>
    </div>
  );
}

// ——— البلاغات ———
function Reports() {
  const { tr, locale } = useI18n();
  usePageTitle(tr('بلاغات السوق', 'Market reports'));
  const [status, setStatus] = useState('open');
  const { data, isLoading, error, page, setPage } = usePaged('admin-market-reports', `/admin/market/reports${toQuery({ status: status === 'all' ? '' : status })}`, [status]);
  const { run, busy } = useAction();
  const [notes, setNotes] = useState({});
  return (
    <div className="space-y-4">
      <Segmented value={status} onChange={(v) => { setStatus(v); setPage(1); }} options={[{ value: 'open', label: tr('مفتوحة', 'Open') }, { value: 'in_review', label: tr('قيد المراجعة', 'In review') }, { value: 'resolved', label: tr('معالجة', 'Resolved') }, { value: 'dismissed', label: tr('مرفوضة', 'Dismissed') }, { value: 'all', label: tr('الكل', 'All') }]} />
      <ErrorAlert error={error} />
      {!data ? (isLoading && <PageLoader />) : data.reports.length ? (
        <>
          <div className="space-y-3">
            {data.reports.map((r) => (
              <div key={r.id} className="card p-4">
                <div className="flex flex-wrap items-center gap-2"><Tag map={REPORT_REASONS} value={r.reason} /><Tag map={REPORT_STATUS} value={r.status} /><span className="text-sm text-slate-500">{formatDateTime(r.createdAt, locale)} · {r.reporter.name} <span className="ltr">({r.reporter.email})</span></span></div>
                <p className="mt-2 text-sm">
                  {r.targetType === 'listing' && <>{tr('إعلان:', 'Listing:')} <Link className="link" to={`/admin/market/listings/${r.listing?.id}`}>{r.listing?.title}</Link></>}
                  {r.targetType === 'order' && <>{tr('طلب:', 'Order:')} <Link className="link ltr font-mono" to={`/admin/market/orders/${r.orderRef}`}>{r.orderRef}</Link></>}
                  {r.targetType === 'message' && <>{tr('رسالة:', 'Message:')} <span className="rounded bg-slate-100 px-1.5">{r.message?.body}</span> <Link className="link" to={`/admin/market/threads/${r.message?.threadId}`}>{tr('المحادثة', 'thread')}</Link></>}
                  {r.company && <span className="text-slate-500"> · {r.company}</span>}
                </p>
                {r.details && <p className="mt-1 text-sm text-slate-700">{r.details}</p>}
                {r.adminNote && <p className="mt-1 text-sm text-brand-700">{tr('ملاحظة الإدارة:', 'Admin note:')} {r.adminNote}</p>}
                {['open', 'in_review'].includes(r.status) && (
                  <div className="mt-3 flex flex-wrap items-end gap-2">
                    <input className="input max-w-sm flex-1" placeholder={tr('ملاحظة (اختياري)', 'Note (optional)')} value={notes[r.id] || ''} onChange={(e) => setNotes((s) => ({ ...s, [r.id]: e.target.value }))} />
                    {r.status === 'open' && <Button size="sm" variant="secondary" loading={busy} onClick={() => run(() => post(`/admin/market/reports/${r.id}`, { status: 'in_review', note: notes[r.id] || null }), ['admin-market-reports'])}>{tr('قيد المراجعة', 'In review')}</Button>}
                    <Button size="sm" loading={busy} onClick={() => run(() => post(`/admin/market/reports/${r.id}`, { status: 'resolved', note: notes[r.id] || null }), ['admin-market-reports', 'admin-market-overview'])}>{tr('تمت المعالجة', 'Resolved')}</Button>
                    <Button size="sm" variant="ghost" loading={busy} onClick={() => run(() => post(`/admin/market/reports/${r.id}`, { status: 'dismissed', note: notes[r.id] || null }), ['admin-market-reports', 'admin-market-overview'])}>{tr('رفض البلاغ', 'Dismiss')}</Button>
                  </div>
                )}
              </div>
            ))}
          </div>
          <Pagination page={page} pageSize={data.pageSize} total={data.total} onChange={setPage} />
        </>
      ) : <EmptyState icon={Flag} title={tr('ما فيه بلاغات', 'No reports')} />}
    </div>
  );
}

// ——— النشاط المشبوه ———
function Flags() {
  const { tr, locale } = useI18n();
  usePageTitle(tr('النشاط المشبوه', 'Suspicious activity'));
  const [status, setStatus] = useState('open');
  const { data, isLoading, error, page, setPage } = usePaged('admin-market-flags', `/admin/market/flags?status=${status}`, [status]);
  const { run, busy } = useAction();
  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-600">{tr('الخادم يرصدها تلقائيًا: شكوك مساعد فزعة في النصب (احكم عليها «عادي» أو «مهم» وهو يتعلم منك)، محاولات إرسال أرقام أو روابط، كلمات ممنوعة، إلغاءات كثيرة، ودفعات مو متطابقة أو فشل استرداد.', 'Recorded automatically by the server: AI scam suspicions (mark them fine or important and it learns), contact-sharing attempts, prohibited terms, repeated cancellations, mismatched payments and failed refunds.')}</p>
      <Segmented value={status} onChange={(v) => { setStatus(v); setPage(1); }} options={[{ value: 'open', label: tr('غير مراجعة', 'Unreviewed') }, { value: 'all', label: tr('الكل', 'All') }]} />
      <ErrorAlert error={error} />
      {!data ? (isLoading && <PageLoader />) : data.flags.length ? (
        <>
          <Table head={[tr('النوع', 'Kind'), tr('الخطورة', 'Severity'), tr('المستخدم / المنشأة', 'User / business'), tr('التفاصيل', 'Details'), tr('الوقت', 'When'), '']} min={900}>
            {data.flags.map((f) => (
              <tr key={f.id} className={cx(f.reviewed && 'opacity-60')}>
                <td className="px-4 py-3 text-sm font-semibold">{tr(...(FLAG_KIND[f.kind] || [f.kind, f.kind]))}</td>
                <td className="px-4 py-3"><Tag map={SEVERITY} value={f.severity} /></td>
                <td className="px-4 py-3 text-sm">
                  {f.user && <><Link className="link" to={`/admin/users/${f.user.id}`}>{f.user.name}</Link> <span className="text-xs text-slate-500">({tr(`${f.user.flags30d} خلال 30 يومًا`, `${f.user.flags30d} in 30d`)})</span>{f.user.marketSuspended && <Badge tone="red" className="ms-1">{tr('موقوف', 'Suspended')}</Badge>}</>}
                  {f.company && <p>{f.company.name}</p>}
                </td>
                <td className="max-w-xs px-4 py-3 text-xs text-slate-600">
                  {f.orderRef && <Link className="link ltr font-mono" to={`/admin/market/orders/${f.orderRef}`}>{f.orderRef}</Link>}
                  {f.threadId && <Link className="link ms-2" to={`/admin/market/threads/${f.threadId}`}>{tr('المحادثة', 'thread')}</Link>}
                  {f.data?.risk != null && <p className="mt-1 font-bold text-red-700">{tr(`احتمال النصب ${f.data.risk}%`, `Scam risk ${f.data.risk}%`)}{f.data.reason ? ` — ${f.data.reason}` : ''}</p>}
                  {f.data && <p className="mt-1 break-words">{f.data.kinds ? f.data.kinds.join(', ') : ''}{f.data.excerpt ? ` — «${f.data.excerpt}»` : ''}{f.data.terms ? f.data.terms.join(', ') : ''}</p>}
                </td>
                <td className="px-4 py-3 text-sm text-slate-500">{formatDateTime(f.createdAt, locale)}</td>
                <td className="px-4 py-3">
                  {f.reviewed && f.verdict && <Badge tone={f.verdict === 'important' ? 'red' : 'slate'}>{f.verdict === 'important' ? tr('مهم', 'Important') : tr('عادي', 'Fine')}</Badge>}
                  {!f.reviewed && (f.kind === 'ai_scam' || f.kind === 'scam_attempt' ? (
                    <div className="flex flex-col gap-1.5">
                      <Button size="sm" variant="secondary" loading={busy} onClick={() => run(() => post(`/admin/market/flags/${f.id}/review`, { verdict: 'fine' }), ['admin-market-flags', 'admin-market-overview'])}>{tr('عادي، عدّيها', 'Fine, ignore')}</Button>
                      <Button size="sm" loading={busy} onClick={() => run(() => post(`/admin/market/flags/${f.id}/review`, { verdict: 'important' }), ['admin-market-flags', 'admin-market-overview'])}>{tr('مهم، ركّز عليه', 'Important, watch for it')}</Button>
                    </div>
                  ) : <Button size="sm" variant="secondary" loading={busy} onClick={() => run(() => post(`/admin/market/flags/${f.id}/review`), ['admin-market-flags', 'admin-market-overview'])}>{tr('تمت المراجعة', 'Reviewed')}</Button>)}
                </td>
              </tr>
            ))}
          </Table>
          <Pagination page={page} pageSize={data.pageSize} total={data.total} onChange={setPage} />
        </>
      ) : <EmptyState icon={ShieldAlert} title={tr('ما فيه نشاط مشبوه', 'No suspicious activity')} />}
    </div>
  );
}

// ——— البائعون والمشترون (الإيقاف) ———
function Participants() {
  const { tr, locale } = useI18n();
  usePageTitle(tr('البائعون والمشترون', 'Sellers & buyers'));
  const [type, setType] = useState('sellers');
  const [q, setQ] = useState('');
  const [term, setTerm] = useState('');
  const { data, isLoading, error } = useQuery({ queryKey: ['admin-market-participants', type, term], queryFn: () => get(`/admin/market/participants${toQuery({ type, q: term })}`) });
  const { run, busy } = useAction();
  const [target, setTarget] = useState(null);
  const [reason, setReason] = useState('');
  const rows = type === 'sellers' ? data?.sellers : data?.buyers;
  const toggle = (row, suspend) =>
    run(() => post(`/admin/market/${type}/${row.id}/suspension`, { suspend, reason: suspend ? reason : null }), ['admin-market-participants']).then((ok) => ok && setTarget(null));
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented value={type} onChange={setType} options={[{ value: 'sellers', label: tr('البائعون', 'Sellers') }, { value: 'buyers', label: tr('المشترون', 'Buyers') }]} />
        <form onSubmit={(e) => { e.preventDefault(); setTerm(q); }} className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4.5 -translate-y-1/2 text-slate-400" />
          <input className="input ps-10" placeholder={tr('دوّر بالاسم أو الإيميل', 'Search name or email')} value={q} onChange={(e) => setQ(e.target.value)} aria-label={tr('بحث', 'Search')} />
        </form>
      </div>
      <ErrorAlert error={error} />
      {isLoading ? <PageLoader /> : rows?.length ? (
        <Table head={[tr('الاسم', 'Name'), tr('النشاط', 'Activity'), tr('نشاط مشبوه', 'Flags'), tr('الحالة في السوق', 'Market status'), '']} min={760}>
          {rows.map((r) => (
            <tr key={r.id}>
              <td className="px-4 py-3">{type === 'sellers' ? <Link className="link" to={`/admin/companies/${r.id}`}>{r.name}</Link> : <><Link className="link" to={`/admin/users/${r.id}`}>{r.name}</Link><p className="ltr text-xs text-slate-500">{r.email}</p></>}</td>
              <td className="px-4 py-3 text-sm">{type === 'sellers' ? tr(`${formatNumber(r.listings, locale)} إعلان · ${formatNumber(r.orders, locale)} طلب`, `${r.listings} listings · ${r.orders} orders`) : tr(`${formatNumber(r.orders, locale)} طلب`, `${r.orders} orders`)}</td>
              <td className="px-4 py-3">{r.flags > 0 ? <Badge tone="amber">{r.flags}</Badge> : '—'}</td>
              <td className="px-4 py-3">{r.suspended ? <><Badge tone="red">{tr('موقوف', 'Suspended')}</Badge><p className="text-xs text-slate-500">{r.reason}</p></> : <Badge tone="green">{tr('نشط', 'Active')}</Badge>}</td>
              <td className="px-4 py-3">{r.suspended ? <Button size="sm" variant="secondary" loading={busy} onClick={() => toggle(r, false)}>{tr('رجّع التفعيل', 'Reinstate')}</Button> : <Button size="sm" variant="danger-soft" onClick={() => { setReason(''); setTarget(r); }}>{tr('إيقاف', 'Suspend')}</Button>}</td>
            </tr>
          ))}
        </Table>
      ) : <EmptyState icon={Users} title={tr('ما فيه نتائج', 'No results')} />}
      <Modal
        open={!!target}
        onClose={() => setTarget(null)}
        title={tr('وقّف من السوق', 'Suspend from the market')}
        footer={<><Button variant="secondary" onClick={() => setTarget(null)}>{tr('إلغاء', 'Cancel')}</Button><Button variant="danger" loading={busy} disabled={!reason.trim()} onClick={() => toggle(target, true)}>{tr('إيقاف', 'Suspend')}</Button></>}
      >
        <p className="mb-3 text-slate-700">{type === 'sellers' ? tr('إعلانات المنشأة بتختفي من السوق وما بتقدر تنشر أو تقبل طلبات جديدة. حسابها في فزعة للخدمات ما يتأثر.', 'The business’s listings are hidden and it can’t publish or confirm new orders. Its Fazaa services account is not affected.') : tr('المستخدم ما بيقدر يشتري أو يراسل البائعين.', 'The user won’t be able to buy or message sellers.')}</p>
        <TextArea label={tr('السبب (يوصل للمستخدم)', 'Reason (sent to the user)')} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} />
      </Modal>
    </div>
  );
}

// ——— التصنيفات والمواد الممنوعة ———
function Catalog() {
  const { tr, L, locale } = useI18n();
  usePageTitle(tr('تصنيفات السوق والمواد الممنوعة', 'Market categories & prohibited items'));
  const qc = useQueryClient();
  const cats = useQuery({ queryKey: ['admin-market-categories'], queryFn: () => get('/admin/market/categories') });
  const terms = useQuery({ queryKey: ['admin-market-terms'], queryFn: () => get('/admin/market/prohibited') });
  const [editCat, setEditCat] = useState(null);
  const [editTerm, setEditTerm] = useState(null);
  const [delCat, setDelCat] = useState(null);
  const { run } = useAction();
  const refresh = () => { qc.invalidateQueries({ queryKey: ['admin-market-categories'] }); qc.invalidateQueries({ queryKey: ['market-meta'] }); };
  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-sans text-lg font-bold">{tr('التصنيفات (مستويان)', 'Categories (two levels)')}</h3>
          <Button size="sm" onClick={() => setEditCat({})}><Plus className="size-4" /> {tr('تصنيف جديد', 'New category')}</Button>
        </div>
        <ErrorAlert error={cats.error} />
        {cats.data?.categories.map((c) => (
          <div key={c.id} className="card p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-bold">{L(c)} <span className="text-xs text-slate-500">/{c.slug} · {tr(`${formatNumber(c.listings, locale)} إعلان`, `${c.listings} listings`)}</span> {!c.isActive && <Badge tone="slate">{tr('موقوف', 'Inactive')}</Badge>}</p>
              <span className="flex gap-1">
                <Button size="sm" variant="ghost" onClick={() => setEditCat({ parentId: c.id })}><Plus className="size-4" /> {tr('نوع فرعي', 'Sub-type')}</Button>
                <Button size="sm" variant="ghost" onClick={() => setEditCat(c)}><Pencil className="size-4" /></Button>
                <Button size="sm" variant="ghost" onClick={() => setDelCat(c)}><Trash2 className="size-4" /></Button>
              </span>
            </div>
            {c.children.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-2">
                {c.children.map((ch) => (
                  <span key={ch.id} className={cx('chip', !ch.isActive && 'opacity-50')}>
                    {L(ch)} <span className="text-xs text-slate-500">({ch.listings})</span>
                    <button type="button" onClick={() => setEditCat({ ...ch })} aria-label={tr('تعديل', 'Edit')}><Pencil className="size-3.5" /></button>
                    <button type="button" onClick={() => setDelCat(ch)} aria-label={tr('حذف', 'Delete')}><Trash2 className="size-3.5" /></button>
                  </span>
                ))}
              </div>
            )}
          </div>
        ))}
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-sans text-lg font-bold">{tr('المواد الممنوعة', 'Prohibited items')}</h3>
          <Button size="sm" onClick={() => setEditTerm({})}><Plus className="size-4" /> {tr('إضافة كلمة', 'Add term')}</Button>
        </div>
        <p className="text-sm text-slate-600">{tr('«منع» يرفض الإعلان على طول. «مراجعة» يخلي الحفظ ممكن بس لازم الإدارة تراجعه قبل النشر. المطابقة بكلمات كاملة.', '“Block” rejects the listing; “Review” forces admin review before publishing. Matching is by whole words.')}</p>
        <ErrorAlert error={terms.error} />
        {terms.data && (
          <Table head={[tr('الكلمة', 'Term'), tr('الإجراء', 'Action'), tr('السبب', 'Reason'), tr('الحالة', 'Status'), '']} min={640}>
            {terms.data.terms.map((t) => (
              <tr key={t.id}>
                <td className="px-4 py-2.5 font-semibold">{t.term}</td>
                <td className="px-4 py-2.5"><Badge tone={t.action === 'block' ? 'red' : 'amber'}>{t.action === 'block' ? tr('منع', 'Block') : tr('مراجعة', 'Review')}</Badge></td>
                <td className="px-4 py-2.5 text-sm">{tr(t.reasonAr || '—', t.reasonEn || t.reasonAr || '—')}</td>
                <td className="px-4 py-2.5">{t.isActive ? <Badge tone="green">{tr('مفعّل', 'Active')}</Badge> : <Badge tone="slate">{tr('موقوف', 'Off')}</Badge>}</td>
                <td className="px-4 py-2.5">
                  <Button size="sm" variant="ghost" onClick={() => setEditTerm(t)}><Pencil className="size-4" /></Button>
                  <Button size="sm" variant="ghost" onClick={() => run(() => del(`/admin/market/prohibited/${t.id}`), ['admin-market-terms'])}><Trash2 className="size-4" /></Button>
                </td>
              </tr>
            ))}
          </Table>
        )}
      </section>

      {editCat && <CategoryModal cat={editCat} categories={cats.data?.categories || []} onClose={() => setEditCat(null)} onSaved={() => { setEditCat(null); refresh(); }} />}
      {editTerm && <TermModal term={editTerm} onClose={() => setEditTerm(null)} onSaved={() => { setEditTerm(null); qc.invalidateQueries({ queryKey: ['admin-market-terms'] }); }} />}
      <ConfirmModal
        open={!!delCat}
        onClose={() => setDelCat(null)}
        title={tr('حذف التصنيف', 'Delete category')}
        message={tr('تقدر تحذف التصنيف بس إذا ما عليه إعلانات أو أنواع فرعية. الأفضل توقّفه.', 'Only categories without listings or sub-types can be deleted. Prefer deactivating.')}
        confirmLabel={tr('حذف', 'Delete')}
        onConfirm={() => run(() => del(`/admin/market/categories/${delCat.id}`), ['admin-market-categories', 'market-meta']).then(() => setDelCat(null))}
      />
    </div>
  );
}

function CategoryModal({ cat, categories, onClose, onSaved }) {
  const { tr, L } = useI18n();
  const isNew = !cat.id;
  const f = useForm({
    parentId: cat.parentId ? String(cat.parentId) : '', slug: cat.slug || '', nameAr: cat.nameAr || '', nameEn: cat.nameEn || '',
    descriptionAr: cat.descriptionAr || '', descriptionEn: cat.descriptionEn || '', icon: cat.icon || 'package', sortOrder: cat.sortOrder ?? 0, isActive: cat.isActive ?? true,
  });
  return (
    <Modal
      open
      onClose={onClose}
      title={isNew ? tr('تصنيف جديد', 'New category') : tr('عدّل التصنيف', 'Edit category')}
      footer={<><Button variant="secondary" onClick={onClose}>{tr('إلغاء', 'Cancel')}</Button><Button loading={f.submitting} onClick={() => f.submit(async (v) => {
        const body = { ...v, parentId: v.parentId ? Number(v.parentId) : null, sortOrder: Number(v.sortOrder) || 0 };
        if (isNew) await post('/admin/market/categories', body); else await patch(`/admin/market/categories/${cat.id}`, body);
        onSaved();
      })}>{tr('حفظ', 'Save')}</Button></>}
    >
      <ErrorAlert error={f.error} className="mb-3" />
      <div className="space-y-3">
        <SelectField label={tr('التصنيف الأب', 'Parent')} value={f.values.parentId} onChange={f.set('parentId')} error={f.errors.parentId}>
          <option value="">{tr('— تصنيف رئيسي —', '— Top level —')}</option>
          {categories.filter((c) => c.id !== cat.id).map((c) => <option key={c.id} value={c.id}>{L(c)}</option>)}
        </SelectField>
        <div className="grid gap-3 sm:grid-cols-2">
          <TextField label={tr('الاسم بالعربية', 'Arabic name')} value={f.values.nameAr} onChange={f.set('nameAr')} error={f.errors.nameAr} />
          <TextField label={tr('الاسم بالإنجليزية', 'English name')} value={f.values.nameEn} onChange={f.set('nameEn')} error={f.errors.nameEn} />
          <TextField label={tr('الرابط (slug)', 'Slug')} dir="ltr" value={f.values.slug} onChange={f.set('slug')} error={f.errors.slug} />
          <TextField label={tr('الأيقونة', 'Icon')} dir="ltr" value={f.values.icon} onChange={f.set('icon')} error={f.errors.icon} hint="layers, recycle, trees, brick-wall, factory, cog, package, boxes, cable, fuel" />
        </div>
        <TextArea rows={2} label={tr('وصف بالعربية', 'Arabic description')} value={f.values.descriptionAr} onChange={f.set('descriptionAr')} />
        <TextArea rows={2} label={tr('وصف بالإنجليزية', 'English description')} value={f.values.descriptionEn} onChange={f.set('descriptionEn')} />
        <div className="flex items-center gap-6">
          <TextField label={tr('الترتيب', 'Order')} type="number" value={f.values.sortOrder} onChange={f.set('sortOrder')} className="w-28" />
          <Checkbox label={tr('مفعّل', 'Active')} checked={f.values.isActive} onChange={f.set('isActive')} />
        </div>
      </div>
    </Modal>
  );
}

function TermModal({ term, onClose, onSaved }) {
  const { tr } = useI18n();
  const isNew = !term.id;
  const f = useForm({ term: term.term || '', action: term.action || 'block', reasonAr: term.reasonAr || '', reasonEn: term.reasonEn || '', isActive: term.isActive ?? true });
  return (
    <Modal
      open
      onClose={onClose}
      title={isNew ? tr('كلمة ممنوعة جديدة', 'New prohibited term') : tr('عدّل الكلمة', 'Edit term')}
      footer={<><Button variant="secondary" onClick={onClose}>{tr('إلغاء', 'Cancel')}</Button><Button loading={f.submitting} onClick={() => f.submit(async (v) => { if (isNew) await post('/admin/market/prohibited', v); else await patch(`/admin/market/prohibited/${term.id}`, v); onSaved(); })}>{tr('حفظ', 'Save')}</Button></>}
    >
      <ErrorAlert error={f.error} className="mb-3" />
      <div className="space-y-3">
        <TextField label={tr('الكلمة أو العبارة', 'Word or phrase')} value={f.values.term} onChange={f.set('term')} error={f.errors.term} />
        <SelectField label={tr('الإجراء', 'Action')} value={f.values.action} onChange={f.set('action')}>
          <option value="block">{tr('منع النشر', 'Block')}</option>
          <option value="review">{tr('مراجعة الإدارة قبل النشر', 'Require admin review')}</option>
        </SelectField>
        <TextField label={tr('السبب بالعربية', 'Reason (Arabic)')} value={f.values.reasonAr} onChange={f.set('reasonAr')} />
        <TextField label={tr('السبب بالإنجليزية', 'Reason (English)')} value={f.values.reasonEn} onChange={f.set('reasonEn')} />
        <Checkbox label={tr('مفعّلة', 'Active')} checked={f.values.isActive} onChange={f.set('isActive')} />
      </div>
    </Modal>
  );
}

// ——— الإعدادات ———
function MarketSettingsPage() {
  const { tr } = useI18n();
  usePageTitle(tr('إعدادات السوق', 'Market settings'));
  const { data, isLoading, error } = useQuery({ queryKey: ['admin-market-settings'], queryFn: () => get('/admin/market/settings') });
  if (isLoading) return <PageLoader />;
  if (error) return <ErrorAlert error={error} />;
  return <SettingsForm initial={data.settings} />;
}

function SettingsForm({ initial }) {
  const { tr } = useI18n();
  const toast = useToast();
  const qc = useQueryClient();
  const f = useForm(initial);
  const v = f.values;
  const num = (k, label, props = {}) => <TextField label={label} type="number" step="any" required value={v[k]} onChange={f.set(k)} error={f.errors[k]} {...props} />;
  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        f.submit(async (vals) => {
          const res = await put('/admin/market/settings', {
            ...vals,
            commissionPercent: Number(vals.commissionPercent), paymentWindowHours: Number(vals.paymentWindowHours), inquiryExpiryDays: Number(vals.inquiryExpiryDays),
            autoCompleteDays: Number(vals.autoCompleteDays), maxImages: Number(vals.maxImages), maxListingsPerSeller: Number(vals.maxListingsPerSeller),
            minOrderAmount: Number(vals.minOrderAmount), maxOnlinePaymentAmount: Number(vals.maxOnlinePaymentAmount),
          });
          f.setValues(res.settings);
          qc.invalidateQueries({ queryKey: ['market-meta'] });
          qc.invalidateQueries({ queryKey: ['admin-market-overview'] });
          toast.success(tr('انحفظت إعدادات السوق.', 'Market settings saved.'));
        });
      }}
    >
      <ErrorAlert error={f.error} />
      <section className="card space-y-4 p-5">
        <h3 className="font-sans text-lg font-bold">{tr('العمولة والدفع', 'Commission & payment')}</h3>
        <Checkbox label={tr('السوق مفعّل للمستخدمين', 'Market is enabled for users')} checked={v.enabled} onChange={f.set('enabled')} />
        <div className="grid gap-4 sm:grid-cols-3">
          {num('commissionPercent', tr('نسبة العمولة %', 'Commission %'), { min: 0, max: 50, hint: tr('تنطبق بس على الطلبات اللي تتأكد بعد الحفظ', 'Applies to orders confirmed after saving') })}
          {num('minOrderAmount', tr('أقل قيمة طلب (ريال)', 'Min order value (SAR)'))}
          {num('maxOnlinePaymentAmount', tr('حد الدفع الإلكتروني (ريال)', 'Online payment limit (SAR)'))}
          {num('paymentWindowHours', tr('مهلة الدفع (ساعات)', 'Payment window (hours)'))}
          {num('inquiryExpiryDays', tr('مهلة رد البائع (أيام)', 'Seller response window (days)'))}
          {num('autoCompleteDays', tr('مهلة تأكيد الاستلام (أيام)', 'Receipt confirmation window (days)'))}
        </div>
      </section>
      <section className="card space-y-4 p-5">
        <h3 className="font-sans text-lg font-bold">{tr('الإعلانات والتواصل', 'Listings & contact')}</h3>
        <Checkbox label={tr('مراجعة الإدارة لكل إعلان قبل النشر', 'Admin review for every listing before publishing')} checked={v.requireListingReview} onChange={f.set('requireListingReview')} />
        <div className="grid gap-4 sm:grid-cols-3">
          {num('maxImages', tr('أقصى عدد صور للإعلان', 'Max photos per listing'), { min: 1, max: 30 })}
          {num('maxListingsPerSeller', tr('أقصى عدد إعلانات للبائع', 'Max listings per seller'))}
          <SelectField label={tr('كشف بيانات التواصل', 'Reveal contact details')} value={v.contactReveal} onChange={f.set('contactReveal')}>
            <option value="completed">{tr('بعد اكتمال الصفقة', 'After the deal completes')}</option>
            <option value="paid">{tr('بعد الدفع', 'After payment')}</option>
            <option value="never">{tr('ما تنكشف (المحادثة بس)', 'Never (messages only)')}</option>
          </SelectField>
        </div>
      </section>
      <section className="card space-y-4 p-5">
        <h3 className="font-sans text-lg font-bold">{tr('التحويل البنكي لحساب فزعة (للطلبات الكبيرة)', 'Bank transfer to Fazaa (large orders)')}</h3>
        <Checkbox label={tr('طلّع بيانات التحويل البنكي للمشترين', 'Show bank transfer details to buyers')} checked={v.bankTransferEnabled} onChange={f.set('bankTransferEnabled')} />
        <div className="grid gap-4 sm:grid-cols-3">
          <TextField label={tr('اسم البنك', 'Bank name')} value={v.bankName} onChange={f.set('bankName')} error={f.errors.bankName} />
          <TextField label={tr('اسم المستفيد', 'Beneficiary')} value={v.bankBeneficiary} onChange={f.set('bankBeneficiary')} error={f.errors.bankBeneficiary} />
          <TextField label="IBAN" dir="ltr" value={v.bankIban} onChange={f.set('bankIban')} error={f.errors.bankIban} />
        </div>
      </section>
      <section className="card space-y-4 p-5">
        <h3 className="font-sans text-lg font-bold">{tr('قواعد السوق', 'Market rules')}</h3>
        <TextArea rows={6} label={tr('بالعربية', 'Arabic')} value={v.rulesAr} onChange={f.set('rulesAr')} error={f.errors.rulesAr} />
        <TextArea rows={6} label={tr('بالإنجليزية', 'English')} value={v.rulesEn} onChange={f.set('rulesEn')} error={f.errors.rulesEn} />
      </section>
      <Button type="submit" loading={f.submitting}>{tr('احفظ الإعدادات', 'Save settings')}</Button>
    </form>
  );
}

// ——— قراءة محادثة (للتحقيق) ———
function AdminThread() {
  const { id } = useParams();
  const { tr, locale } = useI18n();
  const key = ['admin-market-thread', id];
  const { data, isLoading, error } = useQuery({ queryKey: key, queryFn: () => get(`/admin/market/threads/${id}`) });
  const { run, busy } = useAction();
  if (isLoading) return <PageLoader />;
  if (error) return <ErrorAlert error={error} />;
  const t = data.thread;
  return (
    <div className="space-y-4">
      <Alert tone="info">{tr('قراءة المحادثة تنسجّل في سجل العمليات، وتستخدم بس للتحقيق في البلاغات والنزاعات.', 'Reading conversations is audited and used only to investigate reports and disputes.')}</Alert>
      <div className="card p-4">
        <p className="font-bold">{t.listing.title}</p>
        <p className="text-sm text-slate-600">{tr('البائع:', 'Seller:')} {t.seller.name} · {tr('المشتري:', 'Buyer:')} {t.buyer.name}</p>
      </div>
      <ul className="space-y-2">
        {t.messages.map((m) => (
          <li key={m.id} className={cx('rounded-xl p-3 text-[0.9375rem]', m.side === 'system' ? 'bg-ink-50 text-center text-sm' : m.side === 'buyer' ? 'bg-white ring-1 ring-ink-100' : 'bg-brand-50')}>
            {m.side === 'system' ? systemMessageText(m.body, m.orderRef, tr) : (
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs text-slate-500">{m.side === 'buyer' ? tr('المشتري', 'Buyer') : tr('البائع', 'Seller')} · {formatDateTime(m.createdAt, locale)}</p>
                  <p className={cx('whitespace-pre-line break-words', m.hidden && 'italic text-slate-500')}>{m.hidden ? tr('(مخفية)', '(hidden)') : m.body}</p>
                </div>
                <Button size="sm" variant="ghost" loading={busy} onClick={() => run(() => post(`/admin/market/messages/${m.id}/hide`, { hidden: !m.hidden }), ['admin-market-thread'])} aria-label={m.hidden ? tr('إظهار', 'Unhide') : tr('إخفاء', 'Hide')}>
                  {m.hidden ? <Eye className="size-4" /> : <EyeOff className="size-4" />}
                </Button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function AdminMarket() {
  const { tr } = useI18n();
  const tabs = [
    { to: '/admin/market', end: true, label: tr('نظرة عامة', 'Overview'), icon: Store },
    { to: '/admin/market/listings', label: tr('الإعلانات', 'Listings'), icon: Package },
    { to: '/admin/market/orders', label: tr('الطلبات', 'Orders'), icon: ClipboardList },
    { to: '/admin/market/disputes', label: tr('النزاعات', 'Disputes'), icon: Scale },
    { to: '/admin/market/payouts', label: tr('المستحقات', 'Payouts'), icon: Wallet },
    { to: '/admin/market/finance', label: tr('المدفوعات والعمولات', 'Payments & commission'), icon: Receipt },
    { to: '/admin/market/reports', label: tr('البلاغات', 'Reports'), icon: Flag },
    { to: '/admin/market/flags', label: tr('نشاط مشبوه', 'Suspicious'), icon: ShieldAlert },
    { to: '/admin/market/participants', label: tr('البائعون والمشترون', 'Sellers & buyers'), icon: Users },
    { to: '/admin/market/catalog', label: tr('التصنيفات والممنوعات', 'Categories & prohibited'), icon: Tags },
    { to: '/admin/market/settings', label: tr('الإعدادات', 'Settings'), icon: Settings },
  ];
  return (
    <div className="space-y-5">
      <nav className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1" aria-label={tr('أقسام إدارة السوق', 'Market sections')}>
        {tabs.map((t) => (
          <NavLink key={t.to} to={t.to} end={t.end} className={({ isActive }) => cx('flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold', isActive ? 'bg-ink-700 text-white' : 'bg-white text-slate-700 ring-1 ring-ink-100 hover:bg-slate-50')}>
            <t.icon className="size-4" aria-hidden="true" /> {t.label}
          </NavLink>
        ))}
      </nav>
      <Routes>
        <Route index element={<Overview />} />
        <Route path="listings" element={<Listings />} />
        <Route path="listings/:id" element={<ListingDetail />} />
        <Route path="orders" element={<Orders />} />
        <Route path="orders/:ref" element={<OrderDetail />} />
        <Route path="disputes" element={<Disputes />} />
        <Route path="disputes/:ref" element={<DisputeDetail />} />
        <Route path="payouts" element={<Payouts />} />
        <Route path="finance" element={<Finance />} />
        <Route path="reports" element={<Reports />} />
        <Route path="flags" element={<Flags />} />
        <Route path="participants" element={<Participants />} />
        <Route path="catalog" element={<Catalog />} />
        <Route path="settings" element={<MarketSettingsPage />} />
        <Route path="threads/:id" element={<AdminThread />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </div>
  );
}
