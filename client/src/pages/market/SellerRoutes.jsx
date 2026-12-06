import { useEffect, useState } from 'react';
import { Link, Route, Routes, useNavigate, useParams } from 'react-router-dom';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { LayoutDashboard, Package, PlusCircle, ClipboardList, Wallet, Eye, Pencil, Pause, Play, Trash2, Upload, FileText, X, ArrowUp, ArrowDown, Send, Landmark, AlertTriangle, Plus, Search, ArrowDownUp, FileSpreadsheet, ListChecks, Images, Check } from 'lucide-react';
import { DashboardShell } from '../../components/Dashboard.jsx';
import { Picker } from '../../components/Picker.jsx';
import BulkListings from './BulkListings.jsx';
import BulkPhotos from './BulkPhotos.jsx';
import { Alert, Badge, Button, Checkbox, ConfirmModal, EmptyState, ErrorAlert, PageLoader, Pagination, Segmented, SelectField, StatCard, TextArea, TextField, useForm, cx, Modal } from '../../components/ui.jsx';
import { ListingCard, ListingStatusBadge } from '../../components/market/MarketUI.jsx';
import NotFound from '../NotFound.jsx';
import { useI18n } from '../../lib/i18n.jsx';
import { useCatalog } from '../../lib/catalog.js';
import { useToast } from '../../lib/toast.jsx';
import { get, post, patch, put, del, upload, toQuery } from '../../lib/api.js';
import { errorMessage } from '../../lib/messages.js';
import { formatDate, formatNumber } from '../../lib/format.js';
import { useMarketMeta, unitLabel, conditionLabel, money, LISTING_STATUS } from '../../lib/market.js';
import { usePageTitle } from '../../lib/usePageTitle.js';

const ELIGIBILITY = {
  company_not_created: ['سوّ ملف منشأتك أول وبعدين وثّقها بالسجل التجاري عشان تبدأ تبيع.', 'Create and verify your business profile to start selling.', '/company/onboarding'],
  company_not_verified: ['البيع في فزعة ماركت للمنشآت الموثّقة بس. كمّل توثيق منشأتك بالسجل التجاري.', 'Selling is open to verified businesses only. Complete your CR verification.', '/company/verification'],
  company_suspended: ['حساب منشأتك موقوف حاليًا.', 'Your business account is suspended.', '/company'],
  market_seller_suspended: ['وقّفنا منشأتك عن البيع في فزعة ماركت. كلّم الإدارة.', 'Your business is suspended from selling on Fazaa Market.', '/contact'],
};

function useOverview() {
  return useQuery({ queryKey: ['market-seller-overview'], queryFn: () => get('/market/seller/overview') });
}

function EligibilityAlert({ eligibility }) {
  const { tr } = useI18n();
  if (!eligibility || eligibility.canSell) return null;
  const [ar, en, to] = ELIGIBILITY[eligibility.reason] || ELIGIBILITY.company_not_verified;
  return <Alert tone="warning" className="mb-5" action={<Button size="sm" variant="secondary" to={to}>{tr('كمّل', 'Continue')}</Button>}>{tr(ar, en)}</Alert>;
}

function SellerOverview() {
  const { tr, locale } = useI18n();
  usePageTitle(tr('لوحة البائع', 'Seller dashboard'));
  const { data, isLoading, error } = useOverview();
  if (isLoading) return <PageLoader />;
  if (error) return <ErrorAlert error={error} />;
  const s = data.stats;
  const n = (v) => formatNumber(v, locale);
  return (
    <div className="space-y-5">
      <EligibilityAlert eligibility={data.eligibility} />
      {data.company && data.eligibility.canSell && !data.payoutAccount && (
        <Alert tone="info" action={<Button size="sm" to="/market/seller/payouts">{tr('أضف الحساب', 'Add account')}</Button>}>
          {tr('أضف حساب الآيبان عشان تستلم مستحقاتك من الصفقات المكتملة.', 'Add your IBAN to receive payouts from completed deals.')}
        </Alert>
      )}
      {data.payoutAccount?.status === 'rejected' && <Alert tone="error">{tr('حساب الاستلام يحتاج تعديل — راجع صفحة المستحقات.', 'Your payout account needs changes — see Payouts.')}</Alert>}
      {s && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label={tr('طلبات جديدة', 'New requests')} value={n(s.newInquiries)} icon={ClipboardList} tone="coral" />
            <StatCard label={tr('تنتظر التجهيز/التسليم', 'To fulfill')} value={n(s.toFulfil)} icon={Package} tone="amber" />
            <StatCard label={tr('إعلانات منشورة', 'Live listings')} value={n(s.listingsPublished)} hint={tr(`${n(s.listingsPending)} قيد المراجعة`, `${s.listingsPending} in review`)} icon={Eye} tone="green" />
            <StatCard label={tr('نزاعات مفتوحة', 'Open disputes')} value={n(s.disputed)} icon={AlertTriangle} tone="red" />
          </div>
          <div className="grid gap-3 md:grid-cols-3">
            <StatCard label={tr('مبيعات مكتملة', 'Completed sales')} value={money(s.sales, locale)} hint={tr(`${n(s.completed)} صفقة`, `${s.completed} deals`)} icon={Wallet} tone="brand" />
            <StatCard label={tr('مستحقات تنتظر التحويل', 'Payouts pending')} value={money(s.pendingPayout, locale)} icon={Landmark} tone="violet" />
            <StatCard label={tr('تحوّل لك', 'Paid out to you')} value={money(s.paidOut, locale)} hint={tr(`عمولة فزعة: ${money(s.commission, locale)}`, `Fazaa commission: ${money(s.commission, locale)}`)} icon={Wallet} tone="slate" />
          </div>
        </>
      )}
      <div className="panel p-5">
        <h2 className="font-sans text-lg font-bold">{tr('كيف تنحسب مستحقاتك؟', 'How payouts are calculated')}</h2>
        <p className="mt-2 text-[0.9375rem] text-slate-700">
          {tr(
            `المشتري يدفع لفزعة، وبعد ما يكتمل الطلب نخصم ${data.commissionPercent}% من قيمة البضاعة كعمولة ونحوّل الباقي (مع رسوم التوصيل إذا فيه — والتوصيل فوق 500 ريال تنحسب العمولة على زيادته) لحساب الآيبان المعتمد. مثلًا: بيع بقيمة 1,000 ريال ← تستلم ${formatNumber(1000 - data.commissionPercent * 10, locale)} ريال.`,
            `The buyer pays Fazaa. When the order completes, ${data.commissionPercent}% of the goods value is deducted as commission and the rest (plus any delivery fee; commission applies to delivery above SAR 500) is transferred to your verified IBAN. Example: a SAR 1,000 sale → you receive SAR ${1000 - data.commissionPercent * 10}.`
          )}
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button to="/market/seller/listings/new"><PlusCircle className="size-4.5" /> {tr('إعلان جديد', 'New listing')}</Button>
          <Button variant="secondary" to="/market/orders?role=seller&status=action">{tr('طلبات تحتاج إجراء', 'Orders needing action')}</Button>
        </div>
      </div>
    </div>
  );
}

/** تعديل جماعي للسعر أو الكمية: تعيين قيمة، أو نسبة %، أو زيادة/نقص */
function BulkEditModal({ ids, onClose, onDone }) {
  const { tr, locale } = useI18n();
  const [field, setField] = useState('price');
  const [mode, setMode] = useState('percent');
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  async function apply() {
    setBusy(true);
    setError(null);
    try {
      const res = await post('/market/seller/listings/bulk', { ids, field, mode, value: Number(value) });
      onDone(res.updated);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }
  const hint = {
    percent: field === 'price' ? tr('مثلًا -10 تنزّل كل الأسعار 10%، و5 ترفعها 5%', 'e.g. -10 lowers prices 10%, 5 raises them 5%') : tr('مثلًا -50 تنقص الكميات للنص', 'e.g. -50 halves the quantities'),
    add: field === 'price' ? tr('مثلًا -20 تنقص 20 ريال من كل سعر', 'e.g. -20 takes SAR 20 off each price') : tr('مثلًا 5 تزيد 5 على كل كمية', 'e.g. 5 adds 5 to each quantity'),
    set: field === 'price' ? tr('كل الإعلانات المختارة تصير بنفس السعر', 'All selected listings get this price') : tr('كل الإعلانات المختارة تصير بنفس الكمية', 'All selected listings get this quantity'),
  }[mode];
  return (
    <Modal
      open
      onClose={onClose}
      title={tr(`تعديل ${formatNumber(ids.length, locale)} إعلان`, `Edit ${ids.length} listings`)}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{tr('إلغاء', 'Cancel')}</Button>
          <Button onClick={apply} loading={busy} disabled={value === '' || !Number.isFinite(Number(value))}>{tr('طبّق', 'Apply')}</Button>
        </>
      }
    >
      <div className="space-y-4">
        <ErrorAlert error={error} />
        <Segmented value={field} onChange={setField} options={[{ value: 'price', label: tr('السعر', 'Price') }, { value: 'quantity', label: tr('الكمية', 'Quantity') }]} />
        <Segmented
          value={mode}
          onChange={setMode}
          options={[
            { value: 'percent', label: tr('نسبة %', 'Percent') },
            { value: 'add', label: tr('زيادة / نقص', 'Add / subtract') },
            { value: 'set', label: tr('قيمة وحدة للكل', 'Same value') },
          ]}
        />
        <TextField type="number" inputMode="decimal" step="any" label={mode === 'percent' ? tr('النسبة', 'Percent') : field === 'price' ? tr('المبلغ (ريال)', 'Amount (SAR)') : tr('الكمية', 'Quantity')} value={value} onChange={(e) => setValue(e.target.value)} hint={hint} />
      </div>
    </Modal>
  );
}

function SellerListings() {
  const { tr, locale } = useI18n();
  const toast = useToast();
  const qc = useQueryClient();
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState([]);
  const [editing, setEditing] = useState(false);
  const togglePick = (id) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [toDelete, setToDelete] = useState(null);
  const [q, setQ] = useState('');
  const [sort, setSort] = useState('updated');
  const [term, setTerm] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setTerm(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);
  usePageTitle(tr('إعلاناتي', 'My listings'));
  const key = ['market-seller-listings', status, sort, term, page];
  const { data, isLoading, error } = useQuery({
    queryKey: key,
    queryFn: () => get(`/market/seller/listings${toQuery({ status, sort, q: term, page })}`),
    placeholderData: keepPreviousData,
  });
  async function act(id, action) {
    try {
      await post(`/market/seller/listings/${id}/${action}`);
      qc.invalidateQueries({ queryKey: ['market-seller-listings'] });
    } catch (err) {
      toast.error(errorMessage(err, locale));
    }
  }
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Segmented
          value={status}
          onChange={(v) => { setStatus(v); setPage(1); setPicked([]); }}
          options={[{ value: 'all', label: tr('الكل', 'All') }, ...['published', 'pending_review', 'draft', 'rejected', 'paused', 'sold_out', 'removed'].map((s) => ({ value: s, label: tr(LISTING_STATUS[s][0], LISTING_STATUS[s][1]) }))]}
        />
        <div className="flex flex-wrap gap-2">
          <Button variant={selecting ? 'soft' : 'ghost'} onClick={() => { setSelecting((x) => !x); setPicked([]); }}><ListChecks className="size-4.5" /> {selecting ? tr('خلّصت', 'Done') : tr('تعديل جماعي', 'Bulk edit')}</Button>
          <Button variant="secondary" to="/market/seller/listings/photos"><Images className="size-4.5" /> {tr('صور بالجملة', 'Bulk photos')}</Button>
          <Button variant="secondary" to="/market/seller/listings/bulk"><FileSpreadsheet className="size-4.5" /> {tr('رفع بالجملة', 'Bulk upload')}</Button>
          <Button to="/market/seller/listings/new"><PlusCircle className="size-4.5" /> {tr('إعلان جديد', 'New listing')}</Button>
        </div>
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <label className="relative min-w-0 flex-1 basis-56">
          <span className="sr-only">{tr('ابحث في إعلاناتك', 'Search your listings')}</span>
          <Search className="pointer-events-none absolute inset-y-0 start-3.5 my-auto size-4.5 text-slate-400" aria-hidden="true" />
          <input className="input rounded-full! ps-10" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); setPicked([]); }} placeholder={tr('عنوان الإعلان أو المادة', 'Listing title or material')} maxLength={60} />
        </label>
        <Picker
          className="w-full sm:w-60"
          label={tr('الترتيب', 'Sort')}
          icon={ArrowDownUp}
          value={sort}
          onChange={(v) => { setSort(v); setPage(1); setPicked([]); }}
          options={[
            { value: 'updated', label: tr('آخر تعديل', 'Recently updated') },
            { value: 'views', label: tr('الأكثر مشاهدة', 'Most viewed') },
            { value: 'orders', label: tr('عليها طلبات مفتوحة', 'Open orders first') },
            { value: 'price_desc', label: tr('الأعلى سعرًا', 'Highest price') },
            { value: 'price_asc', label: tr('الأقل سعرًا', 'Lowest price') },
          ]}
        />
      </div>
      <ErrorAlert error={error} />
      {isLoading ? <PageLoader /> : data?.listings.length ? (
        <>
          <div key={`${status}-${sort}`} className="reveal-items grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {data.listings.map((l, i) => (
              <div key={l.id} className={cx('relative flex flex-col gap-2', selecting && picked.includes(l.id) && 'rounded-[28px] ring-2 ring-brand-500 ring-offset-4 ring-offset-[var(--canvas)]')} style={{ '--i': i % 3 }}>
                {selecting && (
                  <button
                    type="button"
                    onClick={() => togglePick(l.id)}
                    aria-pressed={picked.includes(l.id)}
                    aria-label={tr(`اختر ${l.title}`, `Select ${l.title}`)}
                    className="absolute inset-0 z-10 rounded-[28px]"
                  >
                    <span className={cx('absolute end-3 top-3 flex size-7 items-center justify-center rounded-full border-2', picked.includes(l.id) ? 'border-brand-600 bg-brand-600 text-white' : 'border-white bg-white/80')}>
                      {picked.includes(l.id) && <Check className="size-4" />}
                    </span>
                  </button>
                )}
                <ListingCard listing={l} to={`/market/seller/listings/${l.id}`} showStatus />
                {l.statusReason && ['rejected', 'removed'].includes(l.status) && <p className="rounded-2xl bg-red-50 px-3 py-2 text-sm text-red-700">{l.statusReason}</p>}
                <div className="flex flex-wrap gap-1.5">
                  <Button size="sm" variant="secondary" to={`/market/seller/listings/${l.id}`}><Pencil className="size-4" /> {tr('عدّل', 'Edit')}</Button>
                  <Button size="sm" variant="ghost" to={`/market/l/${l.id}`}><Eye className="size-4" /> {formatNumber(l.views ?? 0, locale)}</Button>
                  {['published', 'sold_out'].includes(l.status) && <Button size="sm" variant="ghost" onClick={() => act(l.id, 'pause')}><Pause className="size-4" /> {tr('وقّف', 'Pause')}</Button>}
                  {l.status === 'paused' && <Button size="sm" variant="ghost" onClick={() => act(l.id, 'resume')}><Play className="size-4" /> {tr('فعّل', 'Resume')}</Button>}
                  {['draft', 'rejected'].includes(l.status) && <Button size="sm" variant="danger-soft" onClick={() => setToDelete(l)}><Trash2 className="size-4" /></Button>}
                  {l.openOrders > 0 && <Badge tone="amber">{tr(`${l.openOrders} طلب مفتوح`, `${l.openOrders} open orders`)}</Badge>}
                </div>
              </div>
            ))}
          </div>
          <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onChange={(p) => { setPage(p); setPicked([]); }} />
          {selecting && (
            <div className="sticky bottom-3 z-20 mt-4 flex flex-wrap items-center justify-between gap-3 rounded-full bg-[var(--surface)] px-4 py-2.5 shadow-[var(--shadow-float)] ring-1 ring-[var(--line)]">
              <span className="flex items-center gap-3 text-sm font-semibold text-slate-700">
                {tr(`اخترت ${formatNumber(picked.length, locale)}`, `${picked.length} selected`)}
                <button type="button" className="link" onClick={() => setPicked(data.listings.filter((l) => l.status !== 'removed').map((l) => l.id))}>{tr('اختر كل الصفحة', 'Select page')}</button>
              </span>
              <Button onClick={() => setEditing(true)} disabled={!picked.length}><Pencil className="size-4" /> {tr('عدّل السعر أو الكمية', 'Edit price or quantity')}</Button>
            </div>
          )}
        </>
      ) : (
        <EmptyState icon={Package} title={term ? tr('ما لقينا إعلان بهذا البحث', 'No listings match your search') : tr('ما فيه إعلانات', 'No listings')} description={tr('اعرض فائض منشأتك من مواد ومعدات عشان يوصل لمنشآت تدوّر عليه.', 'List your surplus materials and equipment for businesses looking for them.')} action={<Button to="/market/seller/listings/new">{tr('أضف أول إعلان', 'Add your first listing')}</Button>} />
      )}
      {editing && (
        <BulkEditModal
          ids={picked}
          onClose={() => setEditing(false)}
          onDone={(n) => {
            setEditing(false);
            setSelecting(false);
            setPicked([]);
            qc.invalidateQueries({ queryKey: ['market-seller-listings'] });
            toast.success(tr(`تعدّل ${formatNumber(n, locale)} إعلان`, `${n} listings updated`));
          }}
        />
      )}
      <ConfirmModal
        open={!!toDelete}
        onClose={() => setToDelete(null)}
        title={tr('احذف الإعلان', 'Delete listing')}
        message={tr(`«${toDelete?.title}» بينحذف نهائيًا مع صوره.`, `“${toDelete?.title}” and its photos will be deleted.`)}
        confirmLabel={tr('احذف', 'Delete')}
        onConfirm={async () => {
          try {
            await del(`/market/seller/listings/${toDelete.id}`);
            qc.invalidateQueries({ queryKey: ['market-seller-listings'] });
          } catch (err) {
            toast.error(errorMessage(err, locale));
          }
          setToDelete(null);
        }}
      />
    </div>
  );
}

// ——— محرر الإعلان ———
const EMPTY = {
  categoryId: '', title: '', material: '', description: '', condition: 'new', grade: '', specs: [], unit: 'ton', quantity: '', minOrderQty: '', unitPrice: '',
  priceNegotiable: false, vatIncluded: true, cityId: '', areaId: '', pickupAvailable: true, deliveryAvailable: false, deliveryNotes: '', pickupAddress: '',
  availableFrom: '', availableUntil: '',
};

function fromListing(l) {
  return {
    categoryId: String(l.categoryId), title: l.title, material: l.material || '', description: l.description || '', condition: l.condition, grade: l.grade || '',
    specs: l.specs || [], unit: l.unit, quantity: String(l.quantityAvailable), minOrderQty: String(l.minOrderQty), unitPrice: String(l.unitPrice),
    priceNegotiable: l.priceNegotiable, vatIncluded: l.vatIncluded, cityId: String(l.cityId), areaId: l.areaId ? String(l.areaId) : '',
    pickupAvailable: l.pickupAvailable, deliveryAvailable: l.deliveryAvailable, deliveryNotes: l.deliveryNotes || '', pickupAddress: l.pickupAddress || '',
    availableFrom: l.availableFrom || '', availableUntil: l.availableUntil || '',
  };
}

function toBody(v) {
  return {
    ...v,
    categoryId: Number(v.categoryId),
    cityId: Number(v.cityId),
    areaId: v.areaId ? Number(v.areaId) : null,
    specs: v.specs.filter((s) => s.label.trim() && s.value.trim()),
    quantity: v.quantity,
    minOrderQty: v.minOrderQty,
    unitPrice: v.unitPrice,
    availableFrom: v.availableFrom || null,
    availableUntil: v.availableUntil || null,
  };
}

function ImagesManager({ listing, onChange }) {
  const { tr, locale } = useI18n();
  const toast = useToast();
  const { meta } = useMarketMeta();
  const [busy, setBusy] = useState(false);
  const max = meta ? 10 : 10;
  async function onFiles(files) {
    if (!files?.length) return;
    setBusy(true);
    try {
      const form = new FormData();
      for (const f of [...files].slice(0, 6)) form.append('photos', f);
      const res = await upload(`/market/seller/listings/${listing.id}/images`, form);
      onChange(res.listing);
    } catch (err) {
      toast.error(errorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  }
  async function move(idx, d) {
    const ids = listing.images.map((i) => i.id);
    const j = idx + d;
    if (j < 0 || j >= ids.length) return;
    [ids[idx], ids[j]] = [ids[j], ids[idx]];
    const res = await put(`/market/seller/listings/${listing.id}/images/order`, { ids });
    onChange(res.listing);
  }
  return (
    <section className="panel p-5">
      <h2 className="font-sans text-lg font-bold">{tr('الصور', 'Photos')}</h2>
      <p className="mb-3 text-sm text-slate-600">{tr('صور حقيقية لنفس المادة. أول صورة هي الغلاف. بيانات الموقع تنشال من الصور تلقائيًا.', 'Real photos of the actual material. The first photo is the cover. Location metadata is removed automatically.')}</p>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
        {listing.images.map((img, idx) => (
          <div key={img.id} className="group relative overflow-hidden rounded-xl bg-ink-50">
            <img src={img.url} alt="" className="aspect-square w-full object-cover" />
            {idx === 0 && <span className="absolute start-1 top-1 rounded bg-ink-900/80 px-1.5 text-[0.6875rem] font-bold text-white">{tr('الغلاف', 'Cover')}</span>}
            <div className="absolute inset-x-1 bottom-1 flex justify-between">
              <span className="flex gap-1">
                <button type="button" className="rounded bg-white/90 p-1" onClick={() => move(idx, -1)} aria-label={tr('قدّم', 'Move earlier')}><ArrowUp className="size-3.5" /></button>
                <button type="button" className="rounded bg-white/90 p-1" onClick={() => move(idx, 1)} aria-label={tr('أخّر', 'Move later')}><ArrowDown className="size-3.5" /></button>
              </span>
              <button
                type="button"
                className="rounded bg-white/90 p-1 text-red-600"
                aria-label={tr('احذف الصورة', 'Delete photo')}
                onClick={async () => {
                  try {
                    onChange((await del(`/market/seller/listings/${listing.id}/images/${img.id}`)).listing);
                  } catch (err) {
                    toast.error(errorMessage(err, locale));
                  }
                }}
              >
                <X className="size-3.5" />
              </button>
            </div>
          </div>
        ))}
        {listing.images.length < max && (
          <label className={cx('flex aspect-square cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-slate-300 text-sm text-slate-500 hover:border-brand-400 hover:text-brand-700', busy && 'opacity-60')}>
            <Upload className="size-5" />
            {busy ? tr('قاعد نرفع...', 'Uploading...') : tr('أضف صور', 'Add photos')}
            <input type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" multiple className="sr-only" disabled={busy} onChange={(e) => { onFiles(e.target.files); e.target.value = ''; }} />
          </label>
        )}
      </div>
    </section>
  );
}

function DocumentsManager({ listing, onChange }) {
  const { tr, locale } = useI18n();
  const toast = useToast();
  const [title, setTitle] = useState('');
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  return (
    <section className="panel p-5">
      <h2 className="font-sans text-lg font-bold">{tr('شهادات ومستندات (اختياري)', 'Certificates & documents (optional)')}</h2>
      <p className="mb-3 text-sm text-slate-600">{tr('مثل شهادة المطابقة أو تقرير الفحص. تطلع للمستخدمين المسجّلين بس، ولا تكتب فيها أرقام تواصل.', 'e.g. conformity certificate or inspection report. Visible to signed-in users only.')}</p>
      {listing.documents.length > 0 && (
        <ul className="mb-3 space-y-1.5">
          {listing.documents.map((d) => (
            <li key={d.id} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm">
              <span className="flex items-center gap-2"><FileText className="size-4" /> {d.title}</span>
              <button type="button" className="text-red-600" aria-label={tr('احذف', 'Delete')} onClick={async () => onChange((await del(`/market/seller/listings/${listing.id}/documents/${d.id}`)).listing)}><Trash2 className="size-4" /></button>
            </li>
          ))}
        </ul>
      )}
      {listing.documents.length < 5 && (
        <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <TextField label={tr('عنوان المستند', 'Document title')} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} />
          <div>
            <label className="label" htmlFor="doc-file">{tr('الملف (PDF أو صورة)', 'File (PDF or image)')}</label>
            <input id="doc-file" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" onChange={(e) => setFile(e.target.files?.[0] || null)} className="block w-full text-sm" />
          </div>
          <Button
            variant="secondary"
            loading={busy}
            disabled={!file || title.trim().length < 2}
            onClick={async () => {
              setBusy(true);
              try {
                const form = new FormData();
                form.append('title', title);
                form.append('file', file);
                onChange((await upload(`/market/seller/listings/${listing.id}/documents`, form)).listing);
                setTitle('');
                setFile(null);
              } catch (err) {
                toast.error(errorMessage(err, locale));
              } finally {
                setBusy(false);
              }
            }}
          >
            <Upload className="size-4" /> {tr('ارفع', 'Upload')}
          </Button>
        </div>
      )}
    </section>
  );
}

function ListingForm({ initial, listingId, onSaved }) {
  const { tr, L, locale } = useI18n();
  const { categories, meta } = useMarketMeta();
  const { cities, cityById } = useCatalog();
  const f = useForm(initial);
  const v = f.values;
  const city = cityById(v.cityId);
  const set = (k, val) => f.setValues((s) => ({ ...s, [k]: val }));
  const contactError = f.meta?.contactKinds;
  const prohibited = f.error?.code === 'prohibited_item' ? f.error.data?.terms : null;

  return (
    <form
      className="space-y-5"
      noValidate
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const ok = await f.submit(async (vals) => {
          const res = listingId ? await patch(`/market/seller/listings/${listingId}`, toBody(vals)) : await post('/market/seller/listings', toBody(vals));
          onSaved(res.listing);
          return true;
        });
        // عند الخطأ: نُظهر أول حقل فيه مشكلة (أو رسالة الخطأ أعلى النموذج)
        if (!ok) {
          setTimeout(() => {
            const target = form.querySelector('[aria-invalid="true"], [role="alert"]') || form;
            target.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }, 50);
        }
      }}
    >
      {prohibited ? (
        <Alert tone="error" title={tr('الإعلان يحتوي مادة ممنوعة', 'This listing contains a prohibited item')}>
          {prohibited.map((t) => `${t.term}${t.reasonAr ? ` — ${tr(t.reasonAr, t.reasonEn || t.reasonAr)}` : ''}`).join(tr('، ', ', '))}
        </Alert>
      ) : (
        <ErrorAlert error={f.error} />
      )}
      {contactError && <Alert tone="warning">{tr('لا تكتب أرقام جوال أو إيميل أو روابط في الإعلان — التواصل يكون عن طريق فزعة لين تكتمل الصفقة.', 'Don’t put phone numbers, emails or links in the listing — communication happens on Fazaa until the deal completes.')}</Alert>}

      <section className="panel space-y-4 p-5">
        <h2 className="font-sans text-lg font-bold">{tr('المادة', 'Material')}</h2>
        <SelectField label={tr('التصنيف ونوع المادة', 'Category & material type')} required value={v.categoryId} onChange={f.set('categoryId')} error={f.errors.categoryId}>
          <option value="">{tr('اختر...', 'Choose...')}</option>
          {categories.map((c) =>
            c.children.length ? (
              <optgroup key={c.id} label={L(c)}>
                {c.children.map((ch) => <option key={ch.id} value={ch.id}>{L(ch)}</option>)}
              </optgroup>
            ) : (
              <option key={c.id} value={c.id}>{L(c)}</option>
            )
          )}
        </SelectField>
        <TextField label={tr('عنوان الإعلان', 'Listing title')} required value={v.title} onChange={f.set('title')} error={f.errors.title} maxLength={120} placeholder={tr('مثلًا: حديد تسليح فائض مقاس 16 ملم', 'e.g. Surplus rebar 16 mm')} />
        <div className="grid gap-4 sm:grid-cols-3">
          <TextField label={tr('نوع المادة تحديدًا', 'Material type')} value={v.material} onChange={f.set('material')} error={f.errors.material} maxLength={80} />
          <SelectField label={tr('الحالة', 'Condition')} value={v.condition} onChange={f.set('condition')} error={f.errors.condition}>
            {(meta?.conditions || []).map((c) => <option key={c} value={c}>{conditionLabel(c, tr)}</option>)}
          </SelectField>
          <TextField label={tr('الجودة / الدرجة', 'Quality / grade')} value={v.grade} onChange={f.set('grade')} error={f.errors.grade} maxLength={60} />
        </div>
        <TextArea rows={5} label={tr('الوصف', 'Description')} value={v.description} onChange={f.set('description')} error={f.errors.description} maxLength={5000} hint={tr('مصدر المادة، حالتها، كيف تنخزن، وأي عيوب.', 'Origin, condition, storage and any defects.')} />
        <fieldset>
          <legend className="label">{tr('المواصفات', 'Specifications')}</legend>
          {f.errors.specs && <p className="mb-2 text-sm text-red-600">{tr('المواصفات لازم ما يكون فيها وسائل تواصل', 'Specs must not contain contact details')}</p>}
          <div className="space-y-2">
            {v.specs.map((s, i) => (
              <div key={i} className="grid grid-cols-[1fr_1.4fr_auto] gap-2">
                <input className="input" placeholder={tr('البند (مثل: المقاس)', 'Label (e.g. size)')} value={s.label} maxLength={60} onChange={(e) => set('specs', v.specs.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
                <input className="input" placeholder={tr('القيمة', 'Value')} value={s.value} maxLength={200} onChange={(e) => set('specs', v.specs.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))} />
                <Button variant="ghost" size="icon" onClick={() => set('specs', v.specs.filter((_, j) => j !== i))} aria-label={tr('احذف', 'Remove')}><X className="size-4" /></Button>
              </div>
            ))}
          </div>
          {v.specs.length < 30 && <Button size="sm" variant="soft" className="mt-2" onClick={() => set('specs', [...v.specs, { label: '', value: '' }])}><Plus className="size-4" /> {tr('أضف مواصفة', 'Add spec')}</Button>}
        </fieldset>
      </section>

      <section className="panel space-y-4 p-5">
        <h2 className="font-sans text-lg font-bold">{tr('الكمية والسعر', 'Quantity & price')}</h2>
        <div className="grid gap-4 sm:grid-cols-3">
          <SelectField label={tr('الوحدة', 'Unit')} value={v.unit} onChange={f.set('unit')} error={f.errors.unit}>
            {(meta?.units || []).map((u) => <option key={u} value={u}>{unitLabel(u, tr)}</option>)}
          </SelectField>
          <TextField label={tr('الكمية المتاحة', 'Available quantity')} type="number" inputMode="decimal" min="0" step="any" required value={v.quantity} onChange={f.set('quantity')} error={f.errors.quantity} hint={listingId ? tr('ما تشمل الكميات المحجوزة في طلبات قائمة', 'Excludes quantities reserved in open orders') : null} />
          <TextField label={tr('أقل كمية للطلب', 'Minimum order')} type="number" inputMode="decimal" min="0" step="any" required value={v.minOrderQty} onChange={f.set('minOrderQty')} error={f.errors.minOrderQty} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label={tr(`السعر للوحدة (ريال / ${unitLabel(v.unit, tr)})`, `Price per ${unitLabel(v.unit, tr)} (SAR)`)} type="number" inputMode="decimal" min="0.01" step="any" required value={v.unitPrice} onChange={f.set('unitPrice')} error={f.errors.unitPrice} />
          <div className="space-y-3 pt-7">
            <Checkbox label={tr('السعر قابل للتفاوض', 'Price is negotiable')} checked={v.priceNegotiable} onChange={f.set('priceNegotiable')} />
            <Checkbox label={tr('السعر شامل ضريبة القيمة المضافة', 'Price includes VAT')} checked={v.vatIncluded} onChange={f.set('vatIncluded')} />
          </div>
        </div>
        {v.unitPrice && v.quantity && (
          <p className="rounded-xl bg-ink-50 p-3 text-sm text-slate-700">
            {tr(
              `بيع الكمية كاملة = ${money(Math.round(Number(v.unitPrice) * Number(v.quantity) * 100) / 100, locale)} — عمولة فزعة ${meta?.commissionPercent ?? 7}% على الصفقات المكتملة بس.`,
              `If everything sells: ${money(Math.round(Number(v.unitPrice) * Number(v.quantity) * 100) / 100, locale)} — Fazaa takes ${meta?.commissionPercent ?? 7}% commission on completed deals only.`
            )}
          </p>
        )}
      </section>

      <section className="panel space-y-4 p-5">
        <h2 className="font-sans text-lg font-bold">{tr('الموقع والاستلام', 'Location & fulfilment')}</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField searchable label={tr('المدينة', 'City')} required value={v.cityId} onChange={(e) => f.setValues((s) => ({ ...s, cityId: e.target.value, areaId: '' }))} error={f.errors.cityId}>
            <option value="">{tr('اختر...', 'Choose...')}</option>
            {cities.map((c) => <option key={c.id} value={c.id}>{L(c)}</option>)}
          </SelectField>
          {city?.areas?.length > 0 && (
            <SelectField searchable label={tr('الحي (اختياري)', 'District (optional)')} value={v.areaId} onChange={f.set('areaId')} error={f.errors.areaId}>
              <option value="">—</option>
              {city.areas.map((a) => <option key={a.id} value={a.id}>{L(a)}</option>)}
            </SelectField>
          )}
        </div>
        <div className="flex flex-wrap gap-6">
          <Checkbox label={tr('استلام من موقعنا', 'Pickup from our location')} checked={v.pickupAvailable} onChange={f.set('pickupAvailable')} />
          <Checkbox label={tr('نوفر التوصيل', 'We deliver')} checked={v.deliveryAvailable} onChange={f.set('deliveryAvailable')} />
        </div>
        {f.errors.pickupAvailable && <p className="text-sm text-red-600">{tr('اختر الاستلام أو التوصيل (أو كليهما)', 'Choose pickup, delivery or both')}</p>}
        {v.deliveryAvailable && <TextArea rows={2} label={tr('تفاصيل التوصيل (المناطق، المدة، التكلفة التقريبية)', 'Delivery details (areas, timing, approximate cost)')} value={v.deliveryNotes} onChange={f.set('deliveryNotes')} error={f.errors.deliveryNotes} maxLength={500} />}
        {v.pickupAvailable && <TextArea rows={2} label={tr('عنوان الاستلام (خاص — يطلع للمشتري بعد الدفع بس)', 'Pickup address (private — shown to the buyer after payment)')} value={v.pickupAddress} onChange={f.set('pickupAddress')} error={f.errors.pickupAddress} maxLength={300} />}
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label={tr('متاح من تاريخ (اختياري)', 'Available from (optional)')} type="date" value={v.availableFrom} onChange={f.set('availableFrom')} error={f.errors.availableFrom} />
          <TextField label={tr('متاح حتى تاريخ (اختياري)', 'Available until (optional)')} type="date" value={v.availableUntil} onChange={f.set('availableUntil')} error={f.errors.availableUntil} />
        </div>
      </section>

      <div className="flex flex-wrap gap-2">
        <Button type="submit" loading={f.submitting}>{listingId ? tr('احفظ التعديلات', 'Save changes') : tr('احفظ وكمّل لإضافة الصور', 'Save and add photos')}</Button>
        {listingId && meta?.requireListingReview && <p className="self-center text-sm text-slate-500">{tr('إذا عدّلت العنوان أو الوصف أو التصنيف لإعلان منشور يرجع للمراجعة.', 'Changing title, description or category of a live listing sends it back to review.')}</p>}
      </div>
    </form>
  );
}

function NewListing() {
  const { tr } = useI18n();
  const navigate = useNavigate();
  const { data } = useOverview();
  const { meta } = useMarketMeta();
  usePageTitle(tr('إعلان جديد', 'New listing'));
  if (data && !data.eligibility.canSell) return <EligibilityAlert eligibility={data.eligibility} />;
  return (
    <div className="space-y-5">
      {meta?.rulesAr && (
        <details className="panel p-4">
          <summary className="cursor-pointer font-bold">{tr('قواعد السوق قبل النشر', 'Market rules — please read before listing')}</summary>
          <p className="mt-2 whitespace-pre-line text-sm text-slate-700">{tr(meta.rulesAr, meta.rulesEn || meta.rulesAr)}</p>
        </details>
      )}
      <ListingForm initial={EMPTY} onSaved={(l) => navigate(`/market/seller/listings/${l.id}`, { replace: true })} />
    </div>
  );
}

function EditListing() {
  const { id } = useParams();
  const { tr, locale } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const key = ['market-seller-listing', id];
  const { data, isLoading, error } = useQuery({ queryKey: key, queryFn: () => get(`/market/seller/listings/${id}`), retry: false });
  const [submitting, setSubmitting] = useState(false);
  usePageTitle(tr('عدّل الإعلان', 'Edit listing'));
  if (isLoading) return <PageLoader />;
  if (error?.status === 404) return <NotFound />;
  if (error) return <ErrorAlert error={error} />;
  const l = data.listing;
  const update = (listing) => {
    qc.setQueryData(key, { listing });
    qc.invalidateQueries({ queryKey: ['market-seller-listings'] });
  };
  const canSubmit = ['draft', 'rejected'].includes(l.status);
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <ListingStatusBadge status={l.status} />
          <span className="text-sm text-slate-500">{tr('آخر تحديث', 'Updated')} {formatDate(l.updatedAt, locale)}</span>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" to={`/market/l/${l.id}`}><Eye className="size-4" /> {tr('عاين', 'Preview')}</Button>
          {canSubmit && (
            <Button
              size="sm"
              loading={submitting}
              onClick={async () => {
                setSubmitting(true);
                try {
                  const res = await post(`/market/seller/listings/${l.id}/submit`);
                  update(res.listing);
                  toast.success(res.listing.status === 'published' ? tr('نشرنا الإعلان.', 'Listing published.') : tr('انرسل الإعلان للمراجعة.', 'Sent for review.'));
                } catch (err) {
                  toast.error(errorMessage(err, locale));
                } finally {
                  setSubmitting(false);
                }
              }}
            >
              <Send className="size-4" /> {tr('أرسل للنشر', 'Submit for publishing')}
            </Button>
          )}
        </div>
      </div>
      {l.status === 'pending_review' && <Alert tone="info">{tr('فريق فزعة يراجع الإعلان، وبيوصلك إشعار لما ينتشر.', 'Your listing is being reviewed; you’ll be notified when it’s live.')}</Alert>}
      {['rejected', 'removed'].includes(l.status) && l.statusReason && <Alert tone="error" title={tr('ملاحظة الإدارة', 'Admin note')}>{l.statusReason}</Alert>}
      {l.flaggedTerms?.length > 0 && <Alert tone="warning">{tr('الإعلان فيه كلمات تحتاج مراجعة الإدارة قبل النشر:', 'This listing contains terms that need admin review:')} {l.flaggedTerms.map((t) => t.term).join(tr('، ', ', '))}</Alert>}
      <ImagesManager listing={l} onChange={update} />
      <ListingForm key={l.updatedAt} initial={fromListing(l)} listingId={l.id} onSaved={(x) => { update(x); toast.success(tr('انحفظ.', 'Saved.')); }} />
      <DocumentsManager listing={l} onChange={update} />
    </div>
  );
}

// ——— المستحقات وحساب الاستلام ———
function SellerPayouts() {
  const { tr, locale } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  usePageTitle(tr('المستحقات', 'Payouts'));
  const acct = useQuery({ queryKey: ['market-payout-account'], queryFn: () => get('/market/seller/payout-account') });
  const payouts = useQuery({ queryKey: ['market-payouts'], queryFn: () => get('/market/seller/payouts') });
  const a = acct.data?.account;
  const f = useForm({ beneficiaryName: a?.beneficiaryName || '', bankName: a?.bankName || '', iban: '' });
  const STATUS = { pending: ['ينتظر التحويل', 'Pending', 'amber'], on_hold: ['معلّق', 'On hold', 'red'], paid: ['تحوّل', 'Paid', 'green'], cancelled: ['ملغي', 'Cancelled', 'slate'] };
  const HOLD = {
    payout_account_missing: tr('أضف حساب الآيبان', 'Add your IBAN'),
    payout_account_unverified: tr('ننتظر اعتماد حساب الآيبان', 'Waiting for IBAN verification'),
  };
  const ACCT = { pending: ['قيد المراجعة', 'In review', 'amber'], verified: ['معتمد', 'Verified', 'green'], rejected: ['يحتاج تعديل', 'Needs changes', 'red'] };
  return (
    <div className="space-y-5">
      <section className="panel p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-sans text-lg font-bold">{tr('حساب استلام المستحقات (IBAN)', 'Payout account (IBAN)')}</h2>
          {a && <Badge tone={ACCT[a.status][2]}>{tr(ACCT[a.status][0], ACCT[a.status][1])}</Badge>}
        </div>
        <p className="mt-1 text-sm text-slate-600">{tr('لازم الحساب يكون باسم المنشأة المسجّلة. الرقم ينحفظ مشفّر والإدارة تراجعه قبل أي تحويل. إذا غيّرت الحساب تتعلق المستحقات لين ينعتمد من جديد.', 'The account must be in the registered business’s name. It is stored encrypted and reviewed by the admin before any transfer. Changing it holds payouts until re-verified.')}</p>
        {a && (
          <dl className="mt-3 grid gap-2 rounded-xl bg-slate-50 p-3 text-sm sm:grid-cols-3">
            <div><dt className="text-slate-500">{tr('المستفيد', 'Beneficiary')}</dt><dd className="font-semibold">{a.beneficiaryName}</dd></div>
            <div><dt className="text-slate-500">{tr('البنك', 'Bank')}</dt><dd className="font-semibold">{a.bankName || '—'}</dd></div>
            <div><dt className="text-slate-500">IBAN</dt><dd className="ltr font-mono font-semibold">{a.ibanMasked}</dd></div>
          </dl>
        )}
        {a?.status === 'rejected' && a.reviewNote && <Alert tone="error" className="mt-3">{a.reviewNote}</Alert>}
        <form
          className="mt-4 grid gap-3 sm:grid-cols-3"
          onSubmit={(e) => {
            e.preventDefault();
            f.submit(async (v) => {
              await put('/market/seller/payout-account', v);
              f.setValues((s) => ({ ...s, iban: '' }));
              qc.invalidateQueries({ queryKey: ['market-payout-account'] });
              qc.invalidateQueries({ queryKey: ['market-seller-overview'] });
              toast.success(tr('انحفظ الحساب وانرسل للمراجعة.', 'Account saved and sent for review.'));
            });
          }}
        >
          <TextField label={tr('اسم المستفيد (كما في البنك)', 'Beneficiary name (as at the bank)')} required value={f.values.beneficiaryName} onChange={f.set('beneficiaryName')} error={f.errors.beneficiaryName} maxLength={150} />
          <TextField label={tr('اسم البنك', 'Bank name')} value={f.values.bankName} onChange={f.set('bankName')} error={f.errors.bankName} maxLength={80} />
          <TextField label="IBAN" required dir="ltr" placeholder="SA00 0000 0000 0000 0000 0000" value={f.values.iban} onChange={f.set('iban')} error={f.errors.iban} maxLength={40} autoComplete="off" />
          <div className="sm:col-span-3">
            <ErrorAlert error={f.error} className="mb-2" />
            <Button type="submit" loading={f.submitting}>{a ? tr('حدّث الحساب', 'Update account') : tr('احفظ الحساب', 'Save account')}</Button>
          </div>
        </form>
      </section>

      <section className="panel p-5">
        <h2 className="mb-3 font-sans text-lg font-bold">{tr('سجل المستحقات', 'Payout history')}</h2>
        <ErrorAlert error={payouts.error} />
        {payouts.isLoading ? <PageLoader /> : payouts.data?.payouts.length ? (
          <div className="-mx-5 overflow-x-auto px-5" tabIndex={0}>
            <table className="w-full min-w-[560px] text-sm">
              <thead className="text-start text-slate-500">
                <tr><th className="py-2 text-start">{tr('الطلب', 'Order')}</th><th className="text-start">{tr('المبلغ', 'Amount')}</th><th className="text-start">{tr('الحالة', 'Status')}</th><th className="text-start">{tr('مرجع التحويل', 'Reference')}</th><th className="text-start">{tr('التاريخ', 'Date')}</th></tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {payouts.data.payouts.map((p) => (
                  <tr key={p.id}>
                    <td className="py-2"><Link className="link ltr font-mono" to={`/market/orders/${p.orderRef}`}>{p.orderRef}</Link></td>
                    <td className="font-semibold tabular-nums">{money(p.amount, locale)}</td>
                    <td><Badge tone={STATUS[p.status][2]}>{tr(STATUS[p.status][0], STATUS[p.status][1])}</Badge>{p.holdReason && <span className="block text-xs text-slate-500">{HOLD[p.holdReason] || p.holdReason}</span>}</td>
                    <td className="ltr font-mono text-xs">{p.reference || '—'}</td>
                    <td>{formatDate(p.paidAt || p.createdAt, locale)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-slate-500">{tr('مستحقات الصفقات المكتملة بتطلع هنا.', 'Payouts for completed deals will appear here.')}</p>
        )}
        <p className="mt-3 text-xs text-slate-500">{tr('التحويل حاليًا يكون بتحويل بنكي تسويه إدارة فزعة وتسجّل رقمه المرجعي هنا.', 'Payouts are currently bank transfers made by the Fazaa team, with the reference recorded here.')}</p>
      </section>
    </div>
  );
}

export default function SellerRoutes() {
  const { tr } = useI18n();
  const { data } = useOverview();
  const nav = [
    { to: '/market/seller', end: true, label: tr('نظرة عامة', 'Overview'), icon: LayoutDashboard },
    { to: '/market/seller/listings', end: true, label: tr('إعلاناتي', 'My listings'), icon: Package },
    { to: '/market/seller/listings/new', label: tr('إعلان جديد', 'New listing'), icon: PlusCircle },
    { to: '/market/seller/listings/bulk', label: tr('رفع بالجملة (Excel)', 'Bulk upload (Excel)'), icon: FileSpreadsheet },
    { to: '/market/orders?role=seller', label: tr('طلبات البيع', 'Sales orders'), icon: ClipboardList, badge: data?.stats?.newInquiries },
    { to: '/market/seller/payouts', label: tr('المستحقات', 'Payouts'), icon: Wallet },
  ];
  return (
    <DashboardShell title={tr('لوحة البائع — فزعة ماركت', 'Seller dashboard — Fazaa Market')} subtitle={data?.company?.name} nav={nav}>
      <Routes>
        <Route index element={<SellerOverview />} />
        <Route path="listings" element={<SellerListings />} />
        <Route path="listings/new" element={<NewListing />} />
        <Route path="listings/bulk" element={<BulkListings />} />
        <Route path="listings/photos" element={<BulkPhotos />} />
        <Route path="listings/:id" element={<EditListing />} />
        <Route path="payouts" element={<SellerPayouts />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </DashboardShell>
  );
}
