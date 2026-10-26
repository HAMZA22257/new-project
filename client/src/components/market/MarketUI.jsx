import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Store, Search, ClipboardList, MessagesSquare, Heart, Factory, BadgeCheck, ShieldCheck, PhoneCall, MapPin, Package, Check, Truck,
  Warehouse, X, AlertTriangle, ImageOff, Boxes, BadgePercent, Megaphone,
} from 'lucide-react';
import { Badge, cx } from '../ui.jsx';
import { useI18n } from '../../lib/i18n.jsx';
import { useAuth } from '../../lib/auth.jsx';
import { useCatalog } from '../../lib/catalog.js';
import { useToast } from '../../lib/toast.jsx';
import { get, post, del } from '../../lib/api.js';
import { errorMessage } from '../../lib/messages.js';
import { ORDER_STATUS, LISTING_STATUS, money, formatQty, unitLabel, conditionLabel, useMarketMeta } from '../../lib/market.js';
import { useEnterClass } from '../../lib/motion.js';
import { formatDate, localText } from '../../lib/format.js';

/** شريط تنقل فزعة ماركت (تحت الترويسة الرئيسية) + محتوى الصفحة */
export function MarketShell() {
  const { tr } = useI18n();
  const { user } = useAuth();
  const { pathname } = useLocation();
  const marketKey = pathname.startsWith('/market/seller') ? 'seller' : pathname;
  const enterClass = useEnterClass(marketKey);
  const { data: unread } = useQuery({
    queryKey: ['market-unread'],
    queryFn: () => get('/market/unread'),
    enabled: !!user?.emailVerified,
    refetchInterval: 30_000,
  });
  const items = [
    { to: '/market', end: true, label: tr('السوق', 'Market'), icon: Store },
    { to: '/market/search', label: tr('تصفّح المواد', 'Browse'), icon: Search },
    { to: '/market/wanted', label: tr('مطلوب', 'Wanted'), icon: Megaphone },
    user && { to: '/market/orders', label: tr('الطلبات', 'Orders'), icon: ClipboardList },
    user && { to: '/market/messages', label: tr('الرسائل', 'Messages'), icon: MessagesSquare, badge: unread?.messages },
    user && { to: '/market/saved', label: tr('المحفوظة', 'Saved'), icon: Heart },
    user?.role === 'company' && { to: '/market/seller', label: tr('لوحة البائع', 'Seller dashboard'), icon: Factory },
  ].filter(Boolean);

  return (
    // market-scope: كل ألوان الهوية داخل السوق تتحول للكهرماني (هوية مستقلة عن فزعة للخدمات)
    <div className="market-scope min-h-[60vh]">
      <div className="market-bar under-header">
        <div className="container-page flex items-center gap-3">
          <MarketLockup className="hidden py-2.5 sm:flex" />
          <nav className="no-scrollbar -mx-4 flex flex-1 gap-1 overflow-x-auto px-4 py-2 sm:mx-0 sm:justify-end sm:px-0" aria-label={tr('قائمة السوق', 'Market menu')}>
            {items.map((it) => (
              <NavLink
                key={it.to}
                to={it.to}
                end={it.end}
                className={({ isActive }) =>
                  cx(
                    'flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-semibold transition',
                    isActive ? 'bg-[var(--market-glow)] text-[#221a11] shadow-[0_6px_16px_-8px_var(--market-glow)]' : 'text-slate-700 hover:bg-brand-50 hover:text-brand-800'
                  )
                }
              >
                <it.icon className="size-4" aria-hidden="true" />
                {it.label}
                {it.badge > 0 && <span className="rounded-full bg-red-600 px-1.5 text-xs text-white">{it.badge}</span>}
              </NavLink>
            ))}
            {!user && (
              <Link to="/register?type=company" className="flex shrink-0 items-center gap-1.5 rounded-full bg-brand-600 px-3.5 py-2 text-sm font-bold text-white transition hover:bg-brand-700">
                {tr('بِع فائض منشأتك', 'Sell your surplus')}
              </Link>
            )}
          </nav>
        </div>
        <div className="market-stripe h-[3px] opacity-80" aria-hidden="true" />
      </div>
      {/* صفحات السوق تظهر بنعومة عند التنقل (شريط السوق يبقى ثابتًا) — لوحة البائع لها حركتها الخاصة */}
      <div key={marketKey} className={enterClass}>
        <Outlet />
      </div>
    </div>
  );
}

/** شعار فزعة ماركت النصي: مربع كهرماني بأيقونة الصناديق + الاسم + وسم B2B */
export function MarketLockup({ className }) {
  const { tr } = useI18n();
  return (
    <Link to="/market" className={cx('shrink-0 items-center gap-2.5', className)}>
      <span className="flex size-9 items-center justify-center rounded-xl bg-[var(--market-glow)] text-[#221a11]">
        <Boxes className="size-5" aria-hidden="true" />
      </span>
      <span className="leading-tight">
        <span className="block font-display text-[17px] font-extrabold text-ink-700">{tr('فزعة ماركت', 'Fazaa Market')}</span>
        <span className="block font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-brand-700">B2B · {tr('مواد وفائض', 'Surplus')}</span>
      </span>
    </Link>
  );
}

/** شارات البائع — تظهر فقط إذا أكدها الخادم */
export function SellerBadges({ seller, className }) {
  const { tr } = useI18n();
  if (!seller) return null;
  return (
    <span className={cx('flex flex-wrap gap-1.5', className)}>
      {seller.verifiedBusiness && <Badge tone="green" icon={BadgeCheck}>{tr('منشأة موثّقة', 'Verified business')}</Badge>}
      {seller.crVerified && <Badge tone="brand" icon={ShieldCheck}>{tr('سجل تجاري موثّق', 'CR verified')}</Badge>}
      {seller.contactVerified && <Badge tone="slate" icon={PhoneCall}>{tr('تواصل موثّق', 'Contact verified')}</Badge>}
    </span>
  );
}

export function OrderStatusBadge({ status }) {
  const { tr } = useI18n();
  const [ar, en, tone] = ORDER_STATUS[status] || [status, status, 'slate'];
  return <Badge tone={tone}>{tr(ar, en)}</Badge>;
}

export function ListingStatusBadge({ status }) {
  const { tr } = useI18n();
  const [ar, en, tone] = LISTING_STATUS[status] || [status, status, 'slate'];
  return <Badge tone={tone}>{tr(ar, en)}</Badge>;
}

export function FavoriteButton({ listingId, initial, className }) {
  const { tr, locale } = useI18n();
  const { user } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const [on, setOn] = useState(!!initial);
  const [busy, setBusy] = useState(false);
  if (!user) return null;
  return (
    <button
      type="button"
      disabled={busy}
      aria-pressed={on}
      aria-label={on ? tr('شيله من المحفوظة', 'Remove from saved') : tr('احفظ الإعلان', 'Save listing')}
      onClick={async (e) => {
        e.preventDefault();
        e.stopPropagation();
        setBusy(true);
        try {
          await (on ? del(`/market/listings/${listingId}/favorite`) : post(`/market/listings/${listingId}/favorite`));
          setOn(!on);
          qc.invalidateQueries({ queryKey: ['market-favorites'] });
        } catch (err) {
          toast.error(errorMessage(err, locale));
        } finally {
          setBusy(false);
        }
      }}
      className={cx('flex size-9 items-center justify-center rounded-full bg-white/95 shadow ring-1 ring-ink-100 transition hover:scale-105', className)}
    >
      <Heart className={cx('size-4.5', on ? 'fill-coral-500 text-coral-500' : 'text-slate-600')} />
    </button>
  );
}

/** بطاقة إعلان: صورة، المادة، السعر للوحدة، الكمية والحد الأدنى، الموقع، البائع وشاراته */
export function ListingCard({ listing, to, showStatus = false }) {
  const { tr, L, locale } = useI18n();
  const { cityById } = useCatalog();
  const { categoryById } = useMarketMeta();
  const city = cityById(listing.cityId);
  const cat = categoryById(listing.categoryId);
  return (
    <Link to={to || `/market/l/${listing.id}`} className="lift group flex flex-col overflow-hidden rounded-[22px] border border-[var(--line)] bg-[var(--surface)] hover:border-[var(--market-glow)]">
      <div className="relative aspect-[4/3] bg-ink-50">
        {listing.image ? (
          <img src={listing.imageThumb || listing.image} alt="" loading="lazy" className="size-full object-cover transition duration-500 group-hover:scale-[1.03]" />
        ) : (
          <span className="flex size-full items-center justify-center text-ink-200">
            <ImageOff className="size-10" aria-hidden="true" />
          </span>
        )}
        <span className="absolute start-2 top-2 flex flex-wrap gap-1">
          {cat && <span className="rounded-full bg-[#221a11]/85 px-2.5 py-0.5 text-xs font-semibold text-white">{L(cat)}</span>}
          {listing.status === 'sold_out' && <span className="rounded-full bg-coral-600 px-2.5 py-0.5 text-xs font-semibold text-white">{tr('نفدت الكمية', 'Sold out')}</span>}
        </span>
        <span className="absolute end-2 top-2">
          <FavoriteButton listingId={listing.id} initial={listing.isFavorite} />
        </span>
        {/* بطاقة السعر بشكل ملصق المستودعات */}
        <span className="absolute bottom-0 start-0 flex items-baseline gap-1 rounded-se-2xl bg-[var(--market-glow)] px-3 py-1.5 text-[#221a11]">
          <span className="price-tag text-lg font-extrabold">{money(listing.unitPrice, locale)}</span>
          <span className="text-xs font-semibold opacity-80">/ {unitLabel(listing.unit, tr)}</span>
        </span>
      </div>
      <div className="flex flex-1 flex-col gap-2.5 p-4">
        {showStatus && <ListingStatusBadge status={listing.status} />}
        <h3 className="line-clamp-2 font-bold leading-snug text-ink-700 group-hover:text-brand-700">{localText(listing, 'title', locale)}</h3>
        {(listing.fairPrice || listing.priceNegotiable) && (
          <div className="flex flex-wrap gap-1.5">
            {listing.fairPrice && <span className="inline-flex w-fit items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-700 ring-1 ring-emerald-200" title={tr('أقل من متوسط سعر نفس التصنيف بـ 10% أو أكثر', '10%+ below the average for this category')}><BadgePercent className="size-3.5" aria-hidden="true" />{tr('سعر مناسب', 'Good price')}</span>}
            {listing.priceNegotiable && <span className="w-fit rounded-full bg-accent-50 px-2.5 py-0.5 text-xs font-semibold text-accent-800">{tr('السعر قابل للتفاوض', 'Negotiable price')}</span>}
          </div>
        )}
        <dl className="grid grid-cols-2 divide-x divide-[var(--line)] rounded-xl border border-dashed border-[var(--line)] bg-brand-50/40 text-xs rtl:divide-x-reverse">
          <div className="px-2.5 py-2">
            <dt className="font-mono text-[10px] uppercase tracking-wider text-slate-500">{tr('المتاح', 'Available')}</dt>
            <dd className="price-tag mt-0.5 font-bold text-ink-700">{formatQty(listing.quantityAvailable, listing.unit, locale, tr)}</dd>
          </div>
          <div className="px-2.5 py-2">
            <dt className="font-mono text-[10px] uppercase tracking-wider text-slate-500">{tr('أقل طلب', 'MOQ')}</dt>
            <dd className="price-tag mt-0.5 font-bold text-ink-700">{formatQty(listing.minOrderQty, listing.unit, locale, tr)}</dd>
          </div>
        </dl>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-600">
          <span className="flex items-center gap-1"><MapPin className="size-3.5" aria-hidden="true" />{city ? L(city) : '—'}</span>
          <span className="flex items-center gap-1"><Package className="size-3.5" aria-hidden="true" />{conditionLabel(listing.condition, tr)}</span>
          {listing.deliveryAvailable && <span className="flex items-center gap-1"><Truck className="size-3.5" aria-hidden="true" />{tr('توصيل', 'Delivery')}</span>}
          {listing.pickupAvailable && <span className="flex items-center gap-1"><Warehouse className="size-3.5" aria-hidden="true" />{tr('استلام', 'Pickup')}</span>}
          {listing.distanceKm != null && <span className="tabular-nums">{tr(`${listing.distanceKm} كم`, `${listing.distanceKm} km`)}</span>}
        </p>
        {listing.seller?.name && (
          <div className="mt-auto flex items-center gap-2 border-t border-[var(--line)] pt-2.5 text-sm">
            {listing.seller.logo ? <img src={listing.seller.logo} alt="" className="size-6 rounded-md object-cover" /> : <Factory className="size-5 text-slate-400" aria-hidden="true" />}
            <span className="min-w-0 flex-1 truncate font-medium text-slate-700">{listing.seller.name}</span>
            {listing.seller.crVerified && <BadgeCheck className="size-4.5 shrink-0 text-brand-600" aria-label={tr('سجل تجاري موثّق', 'CR verified')} />}
          </div>
        )}
        {listing.unavailable && <p className="text-xs font-semibold text-coral-600">{tr('الإعلان مو متاح حاليًا', 'Listing no longer available')}</p>}
      </div>
    </Link>
  );
}

/** مراحل الصفقة: طلب ← تأكيد ← دفع ← تجهيز ← تسليم ← اكتمال — نفس شكل متابعة طلبات الخدمات (خط يمتلئ ومراحل تضيء بالتتابع) */
export function OrderProgress({ status, statusBeforeDispute, events = [] }) {
  const { tr, locale } = useI18n();
  const steps = [
    [tr('الطلب', 'Request'), ['inquiry']],
    [tr('تأكيد البائع', 'Confirmed'), ['order_created', 'payment_pending']],
    [tr('الدفع عن طريق فزعة', 'Paid via Fazaa'), ['paid']],
    [tr('التجهيز', 'Preparing'), ['processing', 'ready']],
    [tr('التسليم', 'Delivered'), ['delivered']],
    [tr('الاكتمال', 'Completed'), ['completed', 'paid_out']],
  ];
  const stopped = status === 'cancelled' || status === 'refunded';
  const effective = status === 'disputed' ? statusBeforeDispute : status;
  // عند الإلغاء: آخر مرحلة وصلتها الصفقة قبله (من سجل الأحداث إن وُجد)
  const reachedFromEvents = Math.max(-1, ...events.map((e) => steps.findIndex(([, list]) => list.includes(e.status))));
  const current = Math.max(0, stopped ? reachedFromEvents : steps.findIndex(([, list]) => list.includes(effective)));
  const pct = (current / (steps.length - 1)) * 100;
  const dateOf = (i) => events.find((e) => steps[i][1].includes(e.status))?.createdAt;
  const disputed = status === 'disputed';

  return (
    <div data-animate className="relative">
      {disputed && (
        <p className="mb-4 flex items-center gap-2 rounded-2xl bg-red-50 px-4 py-2.5 text-sm font-semibold text-red-700">
          <AlertTriangle className="size-4.5" aria-hidden="true" /> {tr('الطلب موقّف بسبب نزاع مفتوح لين تقرر الإدارة', 'The order is frozen by an open dispute until the admin decides')}
        </p>
      )}
      <div className="relative">
        <div className="absolute inset-x-[8.33%] top-[16px] h-1 overflow-hidden rounded-full bg-slate-200" aria-hidden="true">
          <span className={cx('track-progress block h-full rounded-full', stopped || disputed ? 'bg-slate-400' : 'bg-linear-to-l from-brand-600 to-[var(--market-glow)] ltr:bg-linear-to-r')} style={{ width: `${pct}%` }} />
        </div>
        <ol className="relative grid grid-cols-6">
          {steps.map(([label], i) => {
            const done = i <= current;
            const isCurrent = !stopped && !disputed && i === current && i < steps.length - 1;
            const when = dateOf(i);
            return (
              <li key={label} className="flex flex-col items-center text-center" style={{ '--i': i }}>
                <span
                  className={cx(
                    'step-dot relative flex size-8 items-center justify-center rounded-full text-sm font-bold ring-4 ring-[var(--surface)]',
                    done ? (stopped || disputed ? 'bg-slate-400 text-white' : 'bg-brand-600 text-white') : 'bg-slate-100 text-slate-400',
                    isCurrent && 'step-current'
                  )}
                >
                  {done ? <Check className="size-4" strokeWidth={3} /> : i + 1}
                </span>
                <span className={cx('mt-2 text-[11px] font-semibold leading-tight sm:text-sm', isCurrent ? 'text-brand-800' : done ? 'text-slate-800' : 'text-slate-500')}>{label}</span>
                {when && done && <span className="mt-0.5 hidden text-xs text-slate-500 sm:block">{formatDate(when, locale, { year: undefined })}</span>}
              </li>
            );
          })}
        </ol>
      </div>
      {stopped && (
        <p className="mt-4 flex items-center justify-center gap-2 text-sm font-bold text-rose-700">
          <span className="flex size-5 items-center justify-center rounded-full bg-rose-100"><X className="size-3.5" /></span>
          {status === 'refunded' ? tr('انلغى الطلب ورجع المبلغ للمشتري', 'Order cancelled and refunded to the buyer') : tr('الطلب ملغي', 'This order was cancelled')}
        </p>
      )}
    </div>
  );
}

/** صف مواصفات (عنوان: قيمة) */
export function SpecRow({ label, children }) {
  return (
    <div className="spec-row">
      <dt className="text-slate-600">{label}</dt>
      <dd className="text-end font-semibold text-ink-700">{children}</dd>
    </div>
  );
}

/** صندوق "كيف يحميك فزعة" — وصف دقيق لما تقدمه المنصة (بدون ادعاء ضمان أموال مرخص) */
export function ProtectionNote({ compact }) {
  const { tr } = useI18n();
  const { meta } = useMarketMeta();
  const days = meta?.autoCompleteDays ?? 7;
  const points = [
    tr('البائعين منشآت موثّقة بسجل تجاري عن طريق فزعة.', 'Sellers are businesses verified by commercial registration.'),
    tr('تدفع لفزعة عن طريق بوابة دفع سعودية، ومبلغ البائع ما يتحوّل إلا بعد ما تأكد الاستلام.', 'You pay Fazaa through a Saudi payment gateway; the seller is paid only after you confirm receipt.'),
    tr(`إذا ما أكدت أو فتحت نزاع خلال ${days} أيام من التسليم، الطلب يكتمل تلقائيًا.`, `If you don't confirm or open a dispute within ${days} days of delivery, the order completes automatically.`),
    tr('إذا فيه مشكلة افتح نزاع قبل الاكتمال، وإدارة فزعة تراجع الأدلة وتقرر الاسترداد.', 'If something is wrong, open a dispute before completion; the Fazaa team reviews the evidence and decides on refunds.'),
  ];
  return (
    <div className={cx('rounded-2xl border border-brand-100 bg-brand-50/60', compact ? 'p-4' : 'p-5')}>
      <p className="mb-2 flex items-center gap-2 font-bold text-brand-800">
        <ShieldCheck className="size-5" aria-hidden="true" /> {tr('الشراء عن طريق فزعة', 'Buying through Fazaa')}
      </p>
      <ul className="space-y-1.5 text-sm text-slate-700">
        {points.map((p) => (
          <li key={p} className="flex gap-2">
            <Check className="mt-1 size-3.5 shrink-0 text-brand-600" aria-hidden="true" /> {p}
          </li>
        ))}
      </ul>
    </div>
  );
}
