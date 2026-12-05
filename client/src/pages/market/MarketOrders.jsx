import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { ClipboardList, CreditCard, Landmark, MessagesSquare, Scale, Truck, Warehouse, PhoneCall, Mail, Clock, Flag, FileText, Upload, Undo2, ShieldCheck, Info, Search, ArrowDownUp, Package, HandCoins, Repeat, Check } from 'lucide-react';
import {
  Alert, Badge, Button, ConfirmModal, EmptyState, ErrorAlert, Modal, PageLoader, Pagination, Segmented, SelectField, Spinner, TextArea, TextField, useForm, cx,
} from '../../components/ui.jsx';
import { Picker } from '../../components/Picker.jsx';
import { OrderProgress, OrderStatusBadge, SellerBadges, SpecRow } from '../../components/market/MarketUI.jsx';
import { ReportModal } from './ListingPage.jsx';
import NotFound from '../NotFound.jsx';
import { useI18n } from '../../lib/i18n.jsx';
import { useAuth } from '../../lib/auth.jsx';
import { useCatalog } from '../../lib/catalog.js';
import { useToast } from '../../lib/toast.jsx';
import { get, post, upload, toQuery } from '../../lib/api.js';
import { errorMessage } from '../../lib/messages.js';
import { formatDate, formatDateTime, displayPhone, telHref } from '../../lib/format.js';
import { money, formatQty, unitLabel, conditionLabel, DISPUTE_REASONS, DISPUTE_STATUS, RESOLUTIONS, timelineText, timelineNote } from '../../lib/market.js';
import { usePageTitle } from '../../lib/usePageTitle.js';

// ——— قائمة الطلبات ———
export function MarketOrders() {
  const { tr, locale } = useI18n();
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const role = params.get('role') === 'seller' && user.role === 'company' ? 'seller' : 'buyer';
  const status = params.get('status') || 'all';
  const page = Number(params.get('page') || 1);
  const sort = params.get('sort') || 'updated';
  const [q, setQ] = useState(params.get('q') || '');
  const [term, setTerm] = useState(q.trim());
  useEffect(() => {
    const t = setTimeout(() => setTerm(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);
  usePageTitle(tr('طلبات السوق', 'Market orders'));
  const { data, isLoading, isFetching, error } = useQuery({
    queryKey: ['market-orders', role, status, sort, term, page],
    queryFn: () => get(`/market/orders${toQuery({ role, status, sort, q: term, page })}`),
    placeholderData: keepPreviousData,
  });
  const set = (patch) => setParams({ role, status, sort, ...patch });
  return (
    <div className="container-page py-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-2xl sm:text-3xl">{tr('الطلبات', 'Orders')}</h1>
        {user.role === 'company' && (
          <Segmented
            value={role}
            onChange={(v) => set({ role: v, status: 'all' })}
            options={[{ value: 'buyer', label: tr('مشترياتي', 'My purchases') }, { value: 'seller', label: tr('مبيعات منشأتي', 'My sales') }]}
          />
        )}
      </div>
      <Segmented
        className="mt-4"
        value={status}
        onChange={(v) => set({ status: v })}
        options={[
          { value: 'all', label: tr('الكل', 'All') },
          { value: 'action', label: tr('تحتاج إجراء', 'Needs action') },
          { value: 'open', label: tr('جارية', 'Open') },
          { value: 'completed', label: tr('مكتملة', 'Completed') },
          { value: 'closed', label: tr('ملغاة / مستردة', 'Cancelled / refunded') },
        ]}
      />
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <label className="relative min-w-0 flex-1 basis-56">
          <span className="sr-only">{tr('ابحث في الطلبات', 'Search orders')}</span>
          <Search className="pointer-events-none absolute inset-y-0 start-3.5 my-auto size-4.5 text-slate-400" aria-hidden="true" />
          <input className="input rounded-full! ps-10" value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr('رقم الطلب، المادة أو اسم الطرف الثاني', 'Order no., material or other party')} maxLength={60} />
        </label>
        <Picker
          className="w-full sm:w-56"
          label={tr('الترتيب', 'Sort')}
          icon={ArrowDownUp}
          value={sort}
          onChange={(v) => set({ sort: v, page: '1' })}
          options={[
            { value: 'updated', label: tr('آخر تحديث', 'Recently updated') },
            { value: 'newest', label: tr('الأحدث', 'Newest') },
            { value: 'total_desc', label: tr('الأعلى قيمة', 'Highest value') },
            { value: 'total_asc', label: tr('الأقل قيمة', 'Lowest value') },
          ]}
        />
        {isFetching && !isLoading && <Spinner className="size-4" />}
      </div>
      <div className="mt-5">
        <ErrorAlert error={error} />
        {isLoading ? <PageLoader /> : data?.orders.length ? (
          <>
            <ul key={`${role}-${status}-${sort}`} className="reveal-items grid gap-3 md:grid-cols-2">
              {data.orders.map((o, i) => (
                <li key={o.ref} style={{ '--i': i % 2 }}>
                  <Link to={`/market/orders/${o.ref}`} className="panel spot group relative isolate flex h-full flex-col gap-3 p-4 transition duration-300 hover:-translate-y-0.5 hover:border-[var(--market-glow)] hover:shadow-[var(--shadow-lift)] sm:p-5">
                    <div className="flex items-start gap-3">
                      {o.image ? <img src={o.image} alt="" className="size-14 shrink-0 rounded-2xl object-cover" /> : <span className="market-icon size-14"><Package className="size-6" /></span>}
                      <div className="min-w-0 flex-1">
                        <p className="line-clamp-2 font-bold text-ink-700 group-hover:text-brand-700">{o.title}</p>
                        <p className="mt-0.5 truncate text-sm text-slate-600">{role === 'seller' ? o.buyerName : o.sellerName}</p>
                      </div>
                      <OrderStatusBadge status={o.status} />
                    </div>
                    <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-[var(--line)] pt-3 text-sm text-slate-500">
                      <bdi className="font-mono">{o.ref}</bdi>
                      <span>{formatQty(o.quantity, o.unit, locale, tr)}</span>
                      <span>{formatDate(o.updatedAt, locale, { year: undefined })}</span>
                      <span className="ms-auto text-base font-extrabold tabular-nums text-ink-700">{money(role === 'seller' && o.sellerAmount != null ? o.sellerAmount : o.total, locale)}</span>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
            <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onChange={(p) => set({ page: String(p) })} />
          </>
        ) : (
          <EmptyState
            icon={ClipboardList}
            title={tr('ما فيه طلبات هنا', 'No orders here')}
            description={role === 'seller' ? tr('طلبات الشراء على إعلانات منشأتك بتطلع هنا.', 'Order requests on your listings appear here.') : tr('تصفّح السوق وأرسل طلب شراء لأول مادة تحتاجها.', 'Browse the market and send your first order request.')}
            action={<Button variant="secondary" to={role === 'seller' ? '/market/seller/listings' : '/market/search'}>{role === 'seller' ? tr('إعلاناتي', 'My listings') : tr('تصفّح المواد', 'Browse materials')}</Button>}
          />
        )}
      </div>
    </div>
  );
}

// ——— تفاصيل الطلب ———
function useCountdown(iso) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!iso) return undefined;
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, [iso]);
  if (!iso) return null;
  const ms = new Date(iso).getTime() - now;
  if (ms <= 0) return { expired: true };
  return { hours: Math.floor(ms / 3_600_000), minutes: Math.floor((ms % 3_600_000) / 60_000) };
}

function ConfirmOrderForm({ order, onDone }) {
  const { tr, locale } = useI18n();
  const f = useForm({ unitPrice: String(order.proposedUnitPrice ?? order.unitPrice), deliveryFee: '', note: '' });
  const qty = order.quantity;
  const price = Number(f.values.unitPrice) || 0;
  const fee = order.fulfillment === 'delivery' ? Number(f.values.deliveryFee) || 0 : 0;
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        f.submit(async (v) => {
          const res = await post(`/market/orders/${order.ref}/actions`, {
            action: 'confirm',
            unitPrice: v.unitPrice,
            deliveryFee: order.fulfillment === 'delivery' ? v.deliveryFee || 0 : null,
            note: v.note,
          });
          onDone(res.order);
        });
      }}
    >
      <ErrorAlert error={f.error} />
      {order.proposedUnitPrice != null && (
        <p className="rounded-lg bg-accent-50 px-3 py-2 text-sm text-accent-800">
          {tr(`المشتري اقترح ${money(order.proposedUnitPrice, locale)} للوحدة (سعر الإعلان ${money(order.listingUnitPrice, locale)}).`, `Buyer proposed ${money(order.proposedUnitPrice, locale)} per unit (listing price ${money(order.listingUnitPrice, locale)}).`)}
        </p>
      )}
      <TextField
        label={tr(`السعر النهائي للوحدة (${unitLabel(order.unit, tr)})`, `Final unit price (${unitLabel(order.unit, tr)})`)}
        type="number" inputMode="decimal" step="any" min="0.01" required
        value={f.values.unitPrice} onChange={f.set('unitPrice')} error={f.errors.unitPrice}
        hint={order.listing?.negotiable ? tr('السعر قابل للتفاوض في هذا الإعلان.', 'This listing is negotiable.') : tr('تقدر تنزّل السعر بس (الإعلان ما فيه تفاوض).', 'You can only lower the price (non-negotiable listing).')}
      />
      {order.fulfillment === 'delivery' && (
        <TextField label={tr('رسوم التوصيل (ريال)', 'Delivery fee (SAR)')} hint={tr('بدون عمولة لحد 500 ريال، والزيادة تنحسب عليها العمولة.', 'No commission up to SAR 500; commission applies to anything above.')} type="number" inputMode="decimal" step="any" min="0" value={f.values.deliveryFee} onChange={f.set('deliveryFee')} error={f.errors.deliveryFee} />
      )}
      <TextArea rows={2} label={tr('ملاحظة للمشتري (اختياري)', 'Note to the buyer (optional)')} value={f.values.note} onChange={f.set('note')} error={f.errors.note} maxLength={1000} />
      <div className="rounded-xl bg-ink-50 p-3 text-sm">
        <p className="flex justify-between"><span>{tr('الإجمالي التقديري', 'Estimated total')}</span><span className="font-bold tabular-nums">{money(Math.round((qty * price + fee) * 100) / 100, locale)}</span></p>
        <p className="mt-1 text-xs text-slate-500">{tr('المبلغ النهائي والعمولة ينحسبون في الخادم لما تأكد، والكمية تنحجز للمشتري لين تنتهي مهلة الدفع.', 'The final amount and commission are calculated by the server; the quantity is reserved until the payment window ends.')}</p>
      </div>
      <Button type="submit" className="w-full" loading={f.submitting}>{tr('أكّد الطلب وأرسله للدفع', 'Confirm and request payment')}</Button>
    </form>
  );
}

/** عرض سعر من المشتري: البائع يقبله بضغطة، أو يرد بسعر ثاني، أو يعتذر */
function OfferBox({ order, onDone, onDecline }) {
  const { tr, locale } = useI18n();
  const toast = useToast();
  const [mode, setMode] = useState(null);
  const [busy, setBusy] = useState(false);
  const offerTotal = Math.round(order.quantity * order.proposedUnitPrice * 100) / 100;
  const diff = order.listingUnitPrice ? Math.round((1 - order.proposedUnitPrice / order.listingUnitPrice) * 100) : 0;
  async function accept() {
    // التوصيل يحتاج رسوم: نفتح النموذج معبّى بسعر المشتري
    if (order.fulfillment === 'delivery') return setMode('accept');
    setBusy(true);
    try {
      const res = await post(`/market/orders/${order.ref}/actions`, { action: 'confirm', unitPrice: order.proposedUnitPrice });
      toast.success(tr('قبلت العرض وانرسل الطلب للدفع', 'Offer accepted — sent for payment'));
      onDone(res.order);
    } catch (err) {
      toast.error(errorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="rounded-2xl border-2 border-accent-200 bg-accent-50/60 p-4">
      <p className="flex items-center gap-2 font-bold text-ink-900"><HandCoins className="size-5 text-accent-700" /> {tr('المشتري قدّم عرض سعر', 'The buyer made an offer')}</p>
      <p className="mt-2 text-[0.9375rem] text-slate-700">
        <b className="text-2xl font-extrabold tabular-nums text-ink-900">{money(order.proposedUnitPrice, locale)}</b> {tr(`للوحدة بدل ${money(order.listingUnitPrice, locale)}`, `per unit instead of ${money(order.listingUnitPrice, locale)}`)}
        {diff > 0 && <span className="ms-2 rounded-full bg-[var(--surface)] px-2 py-0.5 text-xs font-bold text-accent-800">-{diff}%</span>}
      </p>
      <p className="text-sm text-slate-500">{tr(`الإجمالي على عرضه: ${money(offerTotal, locale)}`, `Total at their price: ${money(offerTotal, locale)}`)}</p>
      {mode ? (
        <div className="mt-4 rounded-2xl bg-[var(--surface)] p-3 ring-1 ring-[var(--line)]">
          <p className="mb-2 font-bold">{mode === 'accept' ? tr('اقبل سعره (أضف رسوم التوصيل)', 'Accept (add the delivery fee)') : tr('سعرك اللي تبيه', 'Your counter price')}</p>
          <ConfirmOrderForm order={{ ...order, proposedUnitPrice: mode === 'accept' ? order.proposedUnitPrice : null }} onDone={onDone} />
          <button type="button" onClick={() => setMode(null)} className="link mt-2 text-sm">{tr('رجوع', 'Back')}</button>
        </div>
      ) : (
        <div className="mt-4 grid gap-2 sm:grid-cols-3">
          <Button onClick={accept} loading={busy}><Check className="size-4.5" /> {tr('اقبل سعره', 'Accept')}</Button>
          <Button variant="secondary" onClick={() => setMode('counter')}><Repeat className="size-4.5" /> {tr('رد بسعر ثاني', 'Counter')}</Button>
          <Button variant="danger-soft" onClick={onDecline}>{tr('اعتذر', 'Decline')}</Button>
        </div>
      )}
    </div>
  );
}

function ReasonModal({ open, onClose, title, label, confirmLabel, onSubmit, required = true, tone = 'danger', children }) {
  const { tr } = useI18n();
  const f = useForm({ reason: '' });
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{tr('رجوع', 'Back')}</Button>
          <Button variant={tone} loading={f.submitting} disabled={required && !f.values.reason.trim()} onClick={() => f.submit(async (v) => { await onSubmit(v.reason); onClose(); })}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <ErrorAlert error={f.error} className="mb-3" />
      {children}
      <TextArea rows={3} label={label} value={f.values.reason} onChange={f.set('reason')} error={f.errors.reason || f.errors.note} maxLength={500} />
    </Modal>
  );
}

function DisputeModal({ order, open, onClose }) {
  const { tr } = useI18n();
  const navigate = useNavigate();
  const f = useForm({ reason: order.side === 'buyer' ? 'not_as_described' : 'buyer_unresponsive', description: '', requestedRefund: '' });
  const reasons = Object.entries(DISPUTE_REASONS).filter(([k]) => (order.side === 'buyer' ? k !== 'buyer_unresponsive' : !['seller_unresponsive', 'not_received'].includes(k)));
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={tr('افتح نزاع', 'Open a dispute')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{tr('إلغاء', 'Cancel')}</Button>
          <Button variant="danger" loading={f.submitting} onClick={() => f.submit(async (v) => {
            const res = await post(`/market/orders/${order.ref}/dispute`, {
              reason: v.reason,
              description: v.description,
              requestedRefund: order.side === 'buyer' && v.requestedRefund ? v.requestedRefund : null,
            });
            navigate(`/market/disputes/${res.ref}`);
          })}>{tr('افتح النزاع', 'Open dispute')}</Button>
        </>
      }
    >
      <ErrorAlert error={f.error} className="mb-3" />
      <div className="space-y-3">
        <Alert tone="warning">{tr('فتح النزاع يوقّف الطلب ومستحق البائع لين إدارة فزعة تراجع الأدلة وتقرر. تقدر ترفع صور ومستندات بعد ما تفتحه.', 'A dispute freezes the order and the seller’s payout until the Fazaa team reviews the evidence. You can upload photos and documents after opening it.')}</Alert>
        <SelectField label={tr('السبب', 'Reason')} value={f.values.reason} onChange={f.set('reason')} error={f.errors.reason}>
          {reasons.map(([k, [ar, en]]) => <option key={k} value={k}>{tr(ar, en)}</option>)}
        </SelectField>
        <TextArea rows={4} label={tr('اشرح المشكلة بالتفصيل', 'Describe the problem in detail')} value={f.values.description} onChange={f.set('description')} error={f.errors.description} maxLength={4000} />
        {order.side === 'buyer' && (
          <TextField label={tr('المبلغ اللي تبي ترجّعه (اختياري)', 'Refund you are asking for (optional)')} type="number" inputMode="decimal" min="0" step="any" value={f.values.requestedRefund} onChange={f.set('requestedRefund')} error={f.errors.requestedRefund} />
        )}
      </div>
    </Modal>
  );
}

function ActionsPanel({ order, refresh }) {
  const { tr, locale } = useI18n();
  const toast = useToast();
  const [modal, setModal] = useState(null);
  const [busy, setBusy] = useState(null);
  const countdown = useCountdown(order.paymentDueAt);
  const a = order.allowedActions;

  async function run(action, extra = {}) {
    setBusy(action);
    try {
      const res = await post(`/market/orders/${order.ref}/actions`, { action, ...extra });
      refresh(res.order);
      toast.success(tr('تحدّث الطلب.', 'Order updated.'));
    } catch (err) {
      toast.error(errorMessage(err, locale));
      throw err;
    } finally {
      setBusy(null);
    }
  }

  async function pay() {
    setBusy('pay');
    try {
      const res = await post(`/market/orders/${order.ref}/checkout`);
      window.location.assign(res.url);
    } catch (err) {
      toast.error(errorMessage(err, locale));
      setBusy(null);
    }
  }

  const overLimit = order.total > order.onlinePaymentLimit;
  return (
    <div className="space-y-3">
      {order.side === 'buyer' && order.canPay && (
        <div className="rounded-2xl border-2 border-brand-200 bg-brand-50/60 p-4">
          <p className="font-bold text-brand-900">{tr('ننتظر دفعك', 'Awaiting your payment')}</p>
          <p className="mt-1 text-3xl font-bold tabular-nums text-ink-900">{money(order.total, locale)}</p>
          {countdown && !countdown.expired && (
            <p className="mt-1 flex items-center gap-1 text-sm text-slate-600"><Clock className="size-4" /> {tr(`مهلة الدفع: ${countdown.hours} ساعة و${countdown.minutes} دقيقة — الكمية محجوزة لك`, `Pay within ${countdown.hours}h ${countdown.minutes}m — quantity is reserved for you`)}</p>
          )}
          {!order.paymentsAvailable ? (
            <Alert tone="warning" className="mt-3">{tr('الدفع الإلكتروني قيد الإعداد حاليًا.', 'Online payment is pending configuration.')}</Alert>
          ) : overLimit ? (
            <Alert tone="info" className="mt-3">{tr(`قيمة الطلب أعلى من حد الدفع الإلكتروني (${money(order.onlinePaymentLimit, locale)}).`, `The total exceeds the online payment limit (${money(order.onlinePaymentLimit, locale)}).`)}</Alert>
          ) : (
            <Button className="mt-3 w-full" onClick={pay} loading={busy === 'pay'}><CreditCard className="size-4.5" /> {order.pendingCheckoutUrl ? tr('كمّل الدفع', 'Continue payment') : tr('ادفع عن طريق فزعة', 'Pay through Fazaa')}</Button>
          )}
          {order.bankTransfer && (
            <div className="mt-3 rounded-xl bg-white p-3 text-sm ring-1 ring-ink-100">
              <p className="flex items-center gap-1.5 font-bold"><Landmark className="size-4" /> {tr('أو حوّل بنكي لحساب فزعة', 'Or transfer to Fazaa’s bank account')}</p>
              <dl className="mt-2 space-y-1">
                <div className="flex justify-between gap-2"><dt className="text-slate-500">{tr('البنك', 'Bank')}</dt><dd>{order.bankTransfer.bankName}</dd></div>
                <div className="flex justify-between gap-2"><dt className="text-slate-500">{tr('المستفيد', 'Beneficiary')}</dt><dd>{order.bankTransfer.beneficiary}</dd></div>
                <div className="flex justify-between gap-2"><dt className="text-slate-500">IBAN</dt><dd className="ltr font-mono text-xs">{order.bankTransfer.iban}</dd></div>
                <div className="flex justify-between gap-2"><dt className="text-slate-500">{tr('اكتب في الوصف', 'Transfer reference')}</dt><dd className="ltr font-mono font-bold">{order.bankTransfer.reference}</dd></div>
              </dl>
              <p className="mt-2 text-xs text-slate-500">{tr('حوّل نفس المبلغ بالضبط. الإدارة تأكد الاستلام وتسجّله بنفسها.', 'Transfer the exact amount. The admin team confirms receipt manually.')}</p>
            </div>
          )}
        </div>
      )}

      {order.side === 'seller' && a.includes('confirm') && order.proposedUnitPrice != null && (
        <OfferBox order={order} onDone={refresh} onDecline={() => setModal('decline')} />
      )}
      {order.side === 'seller' && a.includes('confirm') && order.proposedUnitPrice == null && (
        <div className="rounded-2xl border border-ink-100 bg-white p-4">
          <p className="mb-3 font-bold">{tr('أكّد التوفر والسعر', 'Confirm availability and price')}</p>
          <ConfirmOrderForm order={order} onDone={refresh} />
        </div>
      )}
      {order.side === 'buyer' && order.proposedUnitPrice != null && order.confirmedAt && ['order_created', 'payment_pending'].includes(order.status) && (
        order.unitPrice === order.proposedUnitPrice ? (
          <Alert tone="success">{tr('البائع قبل عرضك 🎉 — كمّل الدفع والكمية محجوزة لك.', 'The seller accepted your offer 🎉 — complete the payment; the quantity is reserved for you.')}</Alert>
        ) : (
          <Alert tone="info" title={tr('البائع رد على عرضك بسعر ثاني', 'The seller countered your offer')}>
            {tr(`عرضك ${money(order.proposedUnitPrice, locale)} للوحدة، والبائع يبي ${money(order.unitPrice, locale)}. إذا يناسبك ادفع، وإذا لا ألغِ الطلب وأرسل عرض جديد.`, `You offered ${money(order.proposedUnitPrice, locale)} per unit; the seller asks ${money(order.unitPrice, locale)}. Pay if it works, or cancel and send a new offer.`)}
          </Alert>
        )
      )}

      <div className="flex flex-col gap-2">
        {a.includes('start_processing') && <Button onClick={() => run('start_processing').catch(() => {})} loading={busy === 'start_processing'}>{tr('ابدأ التجهيز', 'Start preparing')}</Button>}
        {a.includes('mark_ready') && <Button variant={a.includes('start_processing') ? 'secondary' : 'primary'} onClick={() => run('mark_ready').catch(() => {})} loading={busy === 'mark_ready'}>{order.fulfillment === 'pickup' ? tr('جاهز للاستلام', 'Ready for pickup') : tr('جاهز للتوصيل', 'Ready for delivery')}</Button>}
        {a.includes('mark_delivered') && <Button onClick={() => setModal('delivered')}><Truck className="size-4.5" /> {tr('سلّمته للمشتري', 'Handed over to the buyer')}</Button>}
        {a.includes('confirm_receipt') && <Button onClick={() => setModal('receipt')}><ShieldCheck className="size-4.5" /> {tr('أكّد الاستلام', 'Confirm receipt')}</Button>}
        {a.includes('decline') && <Button variant="danger-soft" onClick={() => setModal('decline')}>{tr('اعتذر عن الطلب', 'Decline the order')}</Button>}
        {a.includes('cancel') && <Button variant="danger-soft" onClick={() => setModal('cancel')}>{tr('ألغِ الطلب', 'Cancel order')}</Button>}
        {order.canDispute && <Button variant="secondary" onClick={() => setModal('dispute')}><Scale className="size-4.5" /> {tr('افتح نزاع', 'Open a dispute')}</Button>}
        {order.dispute && <Button variant="secondary" to={`/market/disputes/${order.dispute.ref}`}><Scale className="size-4.5" /> {tr('شوف النزاع', 'View dispute')}</Button>}
        {order.threadId && <Button variant="ghost" to={`/market/messages/${order.threadId}`}><MessagesSquare className="size-4.5" /> {tr('المحادثة', 'Conversation')}</Button>}
      </div>

      <ConfirmModal
        open={modal === 'delivered'}
        onClose={() => setModal(null)}
        tone="primary"
        title={tr('أكّد التسليم', 'Confirm hand-over')}
        message={tr('أكّد إنك سلّمت الطلب للمشتري. المشتري عنده مهلة يأكد الاستلام أو يفتح نزاع، وبعدها يكتمل الطلب تلقائيًا.', 'Confirm you handed the order to the buyer. The buyer then has a window to confirm or open a dispute; after that the order completes automatically.')}
        loading={busy === 'mark_delivered'}
        onConfirm={() => run('mark_delivered').then(() => setModal(null)).catch(() => {})}
      />
      <ConfirmModal
        open={modal === 'receipt'}
        onClose={() => setModal(null)}
        tone="primary"
        title={tr('أكّد الاستلام', 'Confirm receipt')}
        message={tr('إذا أكدت الاستلام يكتمل الطلب ويتحوّل مبلغ البائع، وما تقدر تفتح نزاع بعدها. تأكد من الكمية والجودة أول.', 'Confirming completes the order and releases the seller’s payout; you can’t open a dispute afterwards. Check quantity and quality first.')}
        loading={busy === 'confirm_receipt'}
        onConfirm={() => run('confirm_receipt').then(() => setModal(null)).catch(() => {})}
      />
      <ReasonModal
        open={modal === 'decline'}
        onClose={() => setModal(null)}
        title={tr('اعتذر عن الطلب', 'Decline order')}
        label={tr('السبب (يظهر للمشتري)', 'Reason (shown to the buyer)')}
        confirmLabel={tr('الاعتذار', 'Decline')}
        onSubmit={(reason) => run('decline', { reason })}
      />
      <ReasonModal
        open={modal === 'cancel'}
        onClose={() => setModal(null)}
        title={tr('ألغِ الطلب', 'Cancel order')}
        label={order.side === 'seller' ? tr('سبب الإلغاء (يظهر للمشتري)', 'Reason (shown to the buyer)') : tr('السبب (اختياري)', 'Reason (optional)')}
        required={order.side === 'seller'}
        confirmLabel={tr('ألغِ الطلب', 'Cancel order')}
        onSubmit={(reason) => run('cancel', { reason: reason || null })}
      >
        {order.side === 'seller' && ['paid', 'processing'].includes(order.status) && (
          <Alert tone="warning" className="mb-3">{tr('الطلب مدفوع: الإلغاء يرجّع كامل المبلغ للمشتري عن طريق بوابة الدفع.', 'This order is paid: cancelling refunds the full amount to the buyer.')}</Alert>
        )}
      </ReasonModal>
      {modal === 'dispute' && <DisputeModal order={order} open onClose={() => setModal(null)} />}
    </div>
  );
}

export function OrderPage() {
  const { ref } = useParams();
  const { tr, L, locale } = useI18n();
  const { cityById, areaById } = useCatalog();
  const [params, setParams] = useSearchParams();
  const qc = useQueryClient();
  const toast = useToast();
  const [reportOpen, setReportOpen] = useState(false);
  const verified = useRef(false);
  const key = ['market-order', ref];
  const { data, isLoading, error } = useQuery({ queryKey: key, queryFn: () => get(`/market/orders/${ref}`), retry: false, refetchInterval: 30_000 });
  const order = data?.order;
  usePageTitle(tr(`الطلب ${ref}`, `Order ${ref}`));
  const refresh = (o) => {
    qc.setQueryData(key, { order: o });
    qc.invalidateQueries({ queryKey: ['market-orders'] });
  };

  // العودة من صفحة الدفع: نتحقق من الخادم (الذي يتحقق من البوابة) — لا نثق بعنوان الصفحة
  useEffect(() => {
    const pref = params.get('payment');
    if (!pref || verified.current || !/^MP-[A-Z0-9]{10}$/.test(pref)) return;
    verified.current = true;
    post(`/market/orders/${ref}/payments/${pref}/verify`)
      .then((res) => {
        refresh(res.order);
        if (res.status === 'paid') toast.success(tr('تأكد الدفع. البائع بيبدأ التجهيز.', 'Payment confirmed. The seller will start preparing.'));
        else if (res.error === 'payment_mismatch') toast.error(errorMessage({ code: 'payment_mismatch' }, locale));
        else toast.error(tr('الدفع ما كمل للحين. إذا دفعت قبل شوي انتظر دقيقة وبعدين حدّث الصفحة.', 'Payment not completed yet. If you just paid, wait a minute and refresh.'));
      })
      .catch(() => {})
      .finally(() => {
        const next = new URLSearchParams(params);
        next.delete('payment');
        setParams(next, { replace: true });
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (isLoading) return <PageLoader />;
  if (error?.status === 404) return <NotFound />;
  if (error) return <div className="container-page py-10"><ErrorAlert error={error} /></div>;

  const dCity = cityById(order.deliveryCityId);
  const dArea = areaById(order.deliveryCityId, order.deliveryAreaId);
  const sideLabel = order.side === 'buyer' ? tr('أنت المشتري', 'You are the buyer') : order.side === 'seller' ? tr('أنت البائع', 'You are the seller') : tr('عرض الإدارة', 'Admin view');
  const contact = order.side === 'buyer' ? order.seller.contact : order.buyer.contact;

  return (
    <div className="container-page py-6 sm:py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm text-slate-500">{sideLabel} · {formatDateTime(order.createdAt, locale)}</p>
          <h1 className="flex flex-wrap items-center gap-3 text-2xl sm:text-3xl">
            <span className="ltr font-mono">{order.ref}</span> <span className="font-sans text-base"><OrderStatusBadge status={order.status} /></span>
          </h1>
        </div>
        <Button variant="ghost" size="sm" to={`/market/orders${order.side === 'seller' ? '?role=seller' : ''}`}>{tr('كل الطلبات', 'All orders')}</Button>
      </div>

      <div className="panel mt-5 overflow-hidden bg-[color-mix(in_oklab,var(--market-glow)_6%,var(--surface))] px-3 py-6 sm:px-6">
        <OrderProgress status={order.status} statusBeforeDispute={order.statusBeforeDispute} events={(order.timeline || []).map((t) => ({ status: t.to, createdAt: t.createdAt }))} />
      </div>

      {order.status === 'inquiry' && order.side === 'buyer' && (
        <Alert tone="info" className="mt-4">{tr('انرسل طلبك للبائع. بيأكد التوفر والسعر النهائي، وبعدين تدفع عن طريق فزعة.', 'Your request was sent. The seller will confirm availability and the final price, then you pay through Fazaa.')}</Alert>
      )}
      {order.cancelReason && ['cancelled', 'refunded'].includes(order.status) && (
        <Alert tone="warning" className="mt-4">{tr('سبب الإلغاء:', 'Reason:')} {order.cancelReason === 'payment_window_expired' ? tr('انتهت مهلة الدفع', 'Payment window expired') : order.cancelReason === 'inquiry_expired' ? tr('البائع ما رد خلال المهلة', 'No seller response in time') : order.cancelReason}</Alert>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-6">
          <section className="panel p-5">
            <div className="flex gap-4">
              {order.listing?.image ? <img src={order.listing.image} alt="" className="size-20 shrink-0 rounded-xl object-cover" /> : <span className="size-20 shrink-0 rounded-xl bg-ink-50" />}
              <div className="min-w-0">
                <Link to={`/market/l/${order.listing?.id}`} className="font-bold text-ink-700 hover:text-brand-700">{order.item?.title}</Link>
                {order.item?.material && <p className="text-sm text-slate-600">{order.item.material} · {conditionLabel(order.item.condition, tr)}</p>}
                <p className="mt-1 text-sm text-slate-600">{tr('البائع:', 'Seller:')} {order.seller.name}</p>
                <SellerBadges seller={order.seller} className="mt-1.5" />
              </div>
            </div>
            <dl className="mt-4">
              <SpecRow label={tr('الكمية', 'Quantity')}><span className="tabular-nums">{formatQty(order.quantity, order.unit, locale, tr)}</span></SpecRow>
              <SpecRow label={tr('سعر الوحدة', 'Unit price')}><span className="tabular-nums">{money(order.unitPrice, locale)}</span></SpecRow>
              {order.proposedUnitPrice != null && order.status === 'inquiry' && <SpecRow label={tr('السعر المقترح من المشتري', 'Buyer’s proposed price')}>{money(order.proposedUnitPrice, locale)}</SpecRow>}
              <SpecRow label={tr('قيمة البضاعة', 'Goods value')}><span className="tabular-nums">{money(order.subtotal, locale)}</span></SpecRow>
              {order.deliveryFee > 0 && <SpecRow label={tr('رسوم التوصيل', 'Delivery fee')}><span className="tabular-nums">{money(order.deliveryFee, locale)}</span></SpecRow>}
              <SpecRow label={tr('الإجمالي المدفوع عن طريق فزعة', 'Total paid via Fazaa')}><span className="text-lg tabular-nums">{money(order.total, locale)}</span></SpecRow>
              {order.refunded > 0 && <SpecRow label={tr('المسترد للمشتري', 'Refunded to buyer')}><span className="tabular-nums text-coral-600">− {money(order.refunded, locale)}</span></SpecRow>}
              {order.commission != null && (
                <>
                  <SpecRow label={tr(`عمولة فزعة (${order.commissionPercent}% من قيمة البضاعة)`, `Fazaa commission (${order.commissionPercent}% of goods)`)}><span className="tabular-nums">− {money(order.commission, locale)}</span></SpecRow>
                  <SpecRow label={tr('صافي مبلغ البائع', 'Seller receives')}><span className="text-lg tabular-nums text-brand-700">{money(order.sellerAmount, locale)}</span></SpecRow>
                </>
              )}
            </dl>
            {order.status === 'inquiry' && order.side !== 'buyer' && <p className="mt-2 text-xs text-slate-500">{tr('العمولة النهائية تنحسب لما تأكد الطلب.', 'The final commission is set when you confirm the order.')}</p>}
          </section>

          <section className="panel p-5">
            <h2 className="mb-2 flex items-center gap-2 font-sans text-lg font-bold">
              {order.fulfillment === 'pickup' ? <Warehouse className="size-5" /> : <Truck className="size-5" />}
              {order.fulfillment === 'pickup' ? tr('استلام من موقع البائع', 'Pickup from the seller') : tr('توصيل', 'Delivery')}
            </h2>
            {order.fulfillment === 'delivery' ? (
              <dl>
                <SpecRow label={tr('المدينة', 'City')}>{[dArea && L(dArea), dCity && L(dCity)].filter(Boolean).join(tr('، ', ', ')) || '—'}</SpecRow>
                <SpecRow label={tr('العنوان', 'Address')}>{order.deliveryAddress || (order.side === 'seller' ? tr('يطلع بعد الدفع', 'Shown after payment') : '—')}</SpecRow>
              </dl>
            ) : (
              <p className="text-[0.9375rem] text-slate-700">
                {order.seller.pickupAddress || (order.side === 'buyer' ? tr('عنوان الاستلام يطلع بعد الدفع.', 'The pickup address appears after payment.') : '—')}
              </p>
            )}
            {(order.buyerNote || order.sellerNote) && (
              <div className="mt-3 space-y-2 text-sm">
                {order.buyerNote && <p className="rounded-lg bg-slate-50 p-2.5"><span className="font-semibold">{tr('ملاحظة المشتري:', 'Buyer note:')}</span> {order.buyerNote}</p>}
                {order.sellerNote && <p className="rounded-lg bg-slate-50 p-2.5"><span className="font-semibold">{tr('ملاحظة البائع:', 'Seller note:')}</span> {order.sellerNote}</p>}
              </div>
            )}
          </section>

          <section className="panel p-5">
            <h2 className="mb-2 font-sans text-lg font-bold">{tr('بيانات التواصل', 'Contact details')}</h2>
            {contact ? (
              <ul className="space-y-1.5 text-[0.9375rem]">
                <li className="font-semibold">{order.side === 'buyer' ? order.seller.name : order.buyer.name}</li>
                {contact.phone && <li><a className="link flex items-center gap-2" href={telHref(contact.phone)}><PhoneCall className="size-4" /> <span className="ltr">{displayPhone(contact.phone)}</span></a></li>}
                {contact.email && <li><a className="link flex items-center gap-2" href={`mailto:${contact.email}`}><Mail className="size-4" /> <span className="ltr">{contact.email}</span></a></li>}
              </ul>
            ) : (
              <p className="flex items-start gap-2 text-sm text-slate-600">
                <Info className="mt-0.5 size-4 shrink-0" />
                {order.contactRevealRule === 'never'
                  ? tr('التواصل يكون عن طريق محادثة فزعة بس.', 'Communication happens through Fazaa messages only.')
                  : order.contactRevealRule === 'paid'
                    ? tr('بيانات التواصل تطلع بعد الدفع. لين ذاك الوقت استخدم محادثة فزعة.', 'Contact details appear after payment. Until then, use Fazaa messages.')
                    : tr('بيانات التواصل تطلع للطرفين بعد ما تكتمل الصفقة. لين ذاك الوقت استخدم محادثة فزعة.', 'Contact details are shared after the deal completes. Until then, use Fazaa messages.')}
              </p>
            )}
            {order.side === 'seller' && <p className="mt-2 text-sm text-slate-600">{tr('المشتري:', 'Buyer:')} <span className="font-semibold">{order.buyer.name}</span> {order.buyer.crVerified && <Badge tone="brand">{tr('منشأة موثّقة', 'Verified business')}</Badge>}</p>}
          </section>

          <section className="panel p-5">
            <h2 className="mb-3 font-sans text-lg font-bold">{tr('سجل الطلب', 'Order history')}</h2>
            <ol className="space-y-3 border-s-2 border-ink-100 ps-4">
              {order.timeline.map((t, i) => (
                <li key={i} className="relative">
                  <span className="absolute -start-[1.4rem] top-1.5 size-2.5 rounded-full bg-brand-500" aria-hidden="true" />
                  <p className="text-[0.9375rem] font-semibold text-ink-700">{timelineText(t, tr)}</p>
                  <p className="text-xs text-slate-500">{formatDateTime(t.createdAt, locale)} · {{ buyer: tr('المشتري', 'Buyer'), seller: tr('البائع', 'Seller'), admin: tr('الإدارة', 'Admin'), system: tr('النظام', 'System') }[t.actorRole]}</p>
                  {timelineNote(t, tr) && <p className="mt-0.5 text-sm text-slate-600">{timelineNote(t, tr)}</p>}
                </li>
              ))}
            </ol>
          </section>
        </div>

        <aside className="min-w-0 space-y-4 lg:sticky lg:top-20 lg:self-start">
          <ActionsPanel order={order} refresh={refresh} />
          {order.payments.length > 0 && (
            <div className="panel p-4">
              <h2 className="mb-2 font-sans font-bold">{tr('المدفوعات', 'Payments')}</h2>
              <ul className="space-y-1.5 text-sm">
                {order.payments.map((p) => (
                  <li key={p.ref} className="flex items-center justify-between gap-2">
                    <span>{p.kind === 'refund' ? tr('استرداد', 'Refund') : tr('دفع', 'Payment')} <span className="ltr font-mono text-xs text-slate-500">{p.ref}</span>{p.testMode && <Badge tone="amber" className="ms-1">{tr('تجريبي', 'Test')}</Badge>}</span>
                    <span className="flex items-center gap-2"><span className="tabular-nums">{money(p.amount, locale)}</span><Badge tone={['paid', 'succeeded'].includes(p.status) ? 'green' : p.status === 'pending' ? 'amber' : 'slate'}>{p.status}</Badge></span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {order.side !== 'admin' && (
            <button type="button" onClick={() => setReportOpen(true)} className="flex items-center gap-1.5 text-sm text-slate-500 hover:text-red-600">
              <Flag className="size-4" /> {tr('بلّغ عن مشكلة في هذا الطلب', 'Report a problem with this order')}
            </button>
          )}
        </aside>
      </div>
      <ReportModal open={reportOpen} onClose={() => setReportOpen(false)} target={{ targetType: 'order', orderRef: order.ref }} />
    </div>
  );
}

// ——— صفحة النزاع ———
export function DisputeView({ dispute, onChange, admin = false }) {
  const { tr, locale } = useI18n();
  const toast = useToast();
  const note = useForm({ body: '' });
  const [file, setFile] = useState(null);
  const [fileNote, setFileNote] = useState('');
  const [uploading, setUploading] = useState(false);
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const ds = DISPUTE_STATUS[dispute.status] || [dispute.status, dispute.status, 'slate'];
  const st = tr(ds[0], ds[1]);
  const stTone = ds[2];
  const sideName = { buyer: tr('المشتري', 'Buyer'), seller: tr('البائع', 'Seller'), admin: tr('إدارة فزعة', 'Fazaa admin'), system: tr('النظام', 'System') };
  const kindName = { note: '', evidence: tr('دليل', 'Evidence'), evidence_request: tr('طلب أدلة', 'Evidence request'), decision: tr('القرار', 'Decision') };

  return (
    <div className="space-y-5">
      <div className="panel p-5">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={stTone}>{st}</Badge>
          <span className="text-sm text-slate-500">{tr('فتحه', 'Opened by')} {sideName[dispute.openedSide]} · {formatDateTime(dispute.createdAt, locale)}</span>
        </div>
        <p className="mt-3 font-bold">{tr(...(DISPUTE_REASONS[dispute.reason] || [dispute.reason, dispute.reason]))}</p>
        <p className="mt-1 whitespace-pre-line text-slate-700">{dispute.description}</p>
        {dispute.requestedRefund != null && <p className="mt-2 text-sm">{tr('المبلغ المطلوب استرداده:', 'Requested refund:')} <span className="font-bold tabular-nums">{money(dispute.requestedRefund, locale)}</span></p>}
        {dispute.resolution && (
          <Alert tone="success" className="mt-3" title={tr(...(RESOLUTIONS[dispute.resolution] || [dispute.resolution, dispute.resolution]))}>
            {dispute.refundAmount > 0 && <p>{tr('المبلغ المسترد:', 'Refunded:')} {money(dispute.refundAmount, locale)}</p>}
            {dispute.resolutionNote && <p>{dispute.resolutionNote}</p>}
          </Alert>
        )}
      </div>

      <div className="panel p-5">
        <h2 className="mb-3 font-sans text-lg font-bold">{tr('الملاحظات والأدلة', 'Notes & evidence')}</h2>
        {dispute.entries.length === 0 && <p className="text-sm text-slate-500">{tr('ما فيه ملاحظات للحين.', 'No notes yet.')}</p>}
        <ul className="space-y-3">
          {dispute.entries.map((e) => (
            <li key={e.id} className={cx('rounded-xl p-3', e.authorSide === 'admin' ? 'bg-brand-50' : 'bg-slate-50')}>
              <p className="text-xs text-slate-500">{sideName[e.authorSide]}{kindName[e.kind] ? ` · ${kindName[e.kind]}` : ''} · {formatDateTime(e.createdAt, locale)}</p>
              {e.body && <p className="mt-1 whitespace-pre-line text-[0.9375rem]">{e.body}</p>}
              {e.file && (
                e.file.mime === 'image/webp'
                  ? <a href={e.file.url} target="_blank" rel="noopener noreferrer"><img src={e.file.url} alt={tr('دليل', 'Evidence')} className="mt-2 max-h-48 rounded-lg" loading="lazy" /></a>
                  : <a className="link mt-1 flex items-center gap-1.5 text-sm" href={e.file.url}><FileText className="size-4" /> {tr('نزّل المستند', 'Download document')}</a>
              )}
              {e.fileForAdmin && <p className="mt-1 flex items-center gap-1.5 text-sm text-slate-500"><FileText className="size-4" /> {tr('مرفق ملف — تراجعه إدارة فزعة بس', 'A file is attached — only the Fazaa team reviews it')}</p>}
            </li>
          ))}
        </ul>

        {!admin && dispute.canAddEvidence && (
          <div className="mt-5 space-y-4 border-t border-ink-100 pt-4">
            <form
              className="space-y-2"
              onSubmit={(e) => {
                e.preventDefault();
                note.submit(async (v) => {
                  const res = await post(`/market/disputes/${dispute.ref}/notes`, { body: v.body });
                  note.setValues({ body: '' });
                  onChange(res.dispute);
                });
              }}
            >
              <ErrorAlert error={note.error} />
              <TextArea rows={3} label={tr('أضف ملاحظة', 'Add a note')} value={note.values.body} onChange={note.set('body')} error={note.errors.body} maxLength={4000} />
              <Button type="submit" size="sm" loading={note.submitting} disabled={!note.values.body.trim()}>{tr('أرسل الملاحظة', 'Send note')}</Button>
            </form>
            <div className="space-y-2">
              <label className="label" htmlFor="ev-file">{tr('ارفع دليل (صورة أو PDF لين 10MB)', 'Upload evidence (image or PDF, up to 10MB)')}</label>
              <input id="ev-file" type="file" accept="image/jpeg,image/png,image/webp,image/heic,application/pdf" onChange={(e) => setFile(e.target.files?.[0] || null)} className="block w-full text-sm" />
              <TextField label={tr('وصف الدليل (اختياري)', 'Description (optional)')} value={fileNote} onChange={(e) => setFileNote(e.target.value)} maxLength={1000} />
              <Button
                size="sm"
                variant="secondary"
                loading={uploading}
                disabled={!file}
                onClick={async () => {
                  setUploading(true);
                  try {
                    const form = new FormData();
                    form.append('file', file);
                    if (fileNote) form.append('note', fileNote);
                    const res = await upload(`/market/disputes/${dispute.ref}/evidence`, form);
                    setFile(null);
                    setFileNote('');
                    onChange(res.dispute);
                    toast.success(tr('انرفع الدليل.', 'Evidence uploaded.'));
                  } catch (err) {
                    toast.error(errorMessage(err, locale));
                  } finally {
                    setUploading(false);
                  }
                }}
              >
                <Upload className="size-4" /> {tr('ارفع', 'Upload')}
              </Button>
            </div>
          </div>
        )}
        {!admin && dispute.canWithdraw && (
          <div className="mt-4 border-t border-ink-100 pt-4">
            <Button variant="ghost" size="sm" onClick={() => setWithdrawOpen(true)}><Undo2 className="size-4" /> {tr('اسحب النزاع وكمّل الطلب', 'Withdraw and continue the order')}</Button>
          </div>
        )}
      </div>
      <ConfirmModal
        open={withdrawOpen}
        onClose={() => setWithdrawOpen(false)}
        tone="primary"
        title={tr('اسحب النزاع', 'Withdraw dispute')}
        message={tr('الطلب بيرجع لحالته قبل النزاع ويكمّل طبيعي.', 'The order returns to its previous status and continues normally.')}
        onConfirm={async () => {
          try {
            const res = await post(`/market/disputes/${dispute.ref}/withdraw`);
            onChange(res.dispute);
            setWithdrawOpen(false);
          } catch (err) {
            toast.error(errorMessage(err, locale));
          }
        }}
      />
    </div>
  );
}

export function DisputePage() {
  const { ref } = useParams();
  const { tr } = useI18n();
  const qc = useQueryClient();
  const key = ['market-dispute', ref];
  const { data, isLoading, error } = useQuery({ queryKey: key, queryFn: () => get(`/market/disputes/${ref}`), retry: false, refetchInterval: 60_000 });
  usePageTitle(tr(`النزاع ${ref}`, `Dispute ${ref}`));
  if (isLoading) return <PageLoader />;
  if (error?.status === 404) return <NotFound />;
  if (error) return <div className="container-page py-10"><ErrorAlert error={error} /></div>;
  const d = data.dispute;
  return (
    <div className="container-page max-w-3xl py-8">
      <p className="text-sm text-slate-500"><Link className="link" to={`/market/orders/${d.orderRef}`}>{tr('الطلب', 'Order')} <span className="ltr font-mono">{d.orderRef}</span></Link></p>
      <h1 className="mt-1 flex items-center gap-2 text-2xl sm:text-3xl"><Scale className="size-7 text-coral-600" /> {tr('نزاع', 'Dispute')} <span className="ltr font-mono">{d.ref}</span></h1>
      <p className="mt-2 text-sm text-slate-600">{tr('إدارة فزعة تراجع ملاحظات الطرفين وأدلتهم، وبعدين تقرر: استرداد كامل أو جزئي للمشتري، أو تحويل المبلغ للبائع، أو تكميل الطلب.', 'The Fazaa team reviews both sides’ notes and evidence, then decides: full or partial refund, release to the seller, or resume the order.')}</p>
      <div className="mt-5"><DisputeView dispute={d} onChange={(x) => qc.setQueryData(key, { dispute: x })} /></div>
    </div>
  );
}
