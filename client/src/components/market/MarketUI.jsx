import { useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Store, Search, ClipboardList, MessagesSquare, Heart, Factory, BadgeCheck, ShieldCheck, PhoneCall, MapPin, Package, Check, Truck,
  Warehouse, X, AlertTriangle, ImageOff,
} from 'lucide-react';
import { Badge, cx } from '../ui.jsx';
import { useI18n } from '../../lib/i18n.jsx';
import { useAuth } from '../../lib/auth.jsx';
import { useCatalog } from '../../lib/catalog.js';
import { useToast } from '../../lib/toast.jsx';
import { get, post, del } from '../../lib/api.js';
import { errorMessage } from '../../lib/messages.js';
import { ORDER_STATUS, LISTING_STATUS, money, formatQty, unitLabel, conditionLabel, useMarketMeta } from '../../lib/market.js';

/** شريط تنقل صلّح Market (تحت الترويسة الرئيسية) + محتوى الصفحة */
export function MarketShell() {
  const { tr } = useI18n();
  const { user } = useAuth();
  const { data: unread } = useQuery({
    queryKey: ['market-unread'],
    queryFn: () => get('/market/unread'),
    enabled: !!user?.emailVerified,
    refetchInterval: 30_000,
  });
  const items = [
    { to: '/market', end: true, label: tr('السوق', 'Market'), icon: Store },
    { to: '/market/search', label: tr('تصفح المواد', 'Browse'), icon: Search },
    user && { to: '/market/orders', label: tr('الطلبات', 'Orders'), icon: ClipboardList },
    user && { to: '/market/messages', label: tr('الرسائل', 'Messages'), icon: MessagesSquare, badge: unread?.messages },
    user && { to: '/market/saved', label: tr('المحفوظة', 'Saved'), icon: Heart },
    user?.role === 'company' && { to: '/market/seller', label: tr('لوحة البائع', 'Seller dashboard'), icon: Factory },
  ].filter(Boolean);

  return (
    <div className="min-h-[60vh]">
      <div className="market-bar text-white">
        <div className="container-page flex items-center gap-3">
          <Link to="/market" className="hidden shrink-0 items-center gap-2 py-3 font-display text-lg font-bold sm:flex">
            <span className="rounded-md bg-accent-400 px-1.5 py-0.5 text-sm font-bold text-ink-900">B2B</span>
            {tr('صلّح Market', 'Sallah Market')}
          </Link>
          <nav className="no-scrollbar -mx-4 flex flex-1 gap-1 overflow-x-auto px-4 py-2 sm:mx-0 sm:justify-end sm:px-0" aria-label={tr('قائمة السوق', 'Market menu')}>
            {items.map((it) => (
              <NavLink
                key={it.to}
                to={it.to}
                end={it.end}
                className={({ isActive }) =>
                  cx(
                    'flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold transition',
                    isActive ? 'bg-white text-ink-900' : 'text-white/80 hover:bg-white/10 hover:text-white'
                  )
                }
              >
                <it.icon className="size-4" aria-hidden="true" />
                {it.label}
                {it.badge > 0 && <span className="rounded-full bg-coral-500 px-1.5 text-xs text-white">{it.badge}</span>}
              </NavLink>
            ))}
            {!user && (
              <Link to="/register?type=company" className="flex shrink-0 items-center gap-1.5 rounded-lg bg-accent-400 px-3 py-2 text-sm font-bold text-ink-900 hover:brightness-95">
                {tr('بِع فائض منشأتك', 'Sell your surplus')}
              </Link>
            )}
          </nav>
        </div>
      </div>
      <Outlet />
    </div>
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
      aria-label={on ? tr('إزالة من المحفوظة', 'Remove from saved') : tr('حفظ الإعلان', 'Save listing')}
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
    <Link to={to || `/market/l/${listing.id}`} className="card group flex flex-col overflow-hidden transition hover:-translate-y-0.5 hover:shadow-lift">
      <div className="relative aspect-[4/3] bg-ink-50">
        {listing.image ? (
          <img src={listing.image} alt="" loading="lazy" className="size-full object-cover" />
        ) : (
          <span className="flex size-full items-center justify-center text-ink-200">
            <ImageOff className="size-10" aria-hidden="true" />
          </span>
        )}
        <span className="absolute start-2 top-2 flex flex-wrap gap-1">
          {cat && <span className="rounded-md bg-ink-900/80 px-2 py-0.5 text-xs font-semibold text-white">{L(cat)}</span>}
          {listing.status === 'sold_out' && <span className="rounded-md bg-coral-600 px-2 py-0.5 text-xs font-semibold text-white">{tr('نفدت الكمية', 'Sold out')}</span>}
        </span>
        <span className="absolute end-2 top-2">
          <FavoriteButton listingId={listing.id} initial={listing.isFavorite} />
        </span>
      </div>
      <div className="flex flex-1 flex-col gap-2 p-4">
        {showStatus && <ListingStatusBadge status={listing.status} />}
        <h3 className="line-clamp-2 font-bold leading-snug text-ink-700 group-hover:text-brand-700">{listing.title}</h3>
        <p className="flex items-baseline gap-1.5">
          <span className="text-lg font-bold tabular-nums text-ink-900">{money(listing.unitPrice, locale)}</span>
          <span className="text-sm text-slate-500">/ {unitLabel(listing.unit, tr)}</span>
          {listing.priceNegotiable && <span className="ms-auto rounded-full bg-accent-50 px-2 py-0.5 text-xs font-semibold text-accent-800">{tr('قابل للتفاوض', 'Negotiable')}</span>}
        </p>
        <dl className="grid grid-cols-2 gap-2 rounded-xl bg-ink-50/70 p-2.5 text-xs">
          <div>
            <dt className="text-slate-500">{tr('المتاح', 'Available')}</dt>
            <dd className="font-semibold tabular-nums text-ink-700">{formatQty(listing.quantityAvailable, listing.unit, locale, tr)}</dd>
          </div>
          <div>
            <dt className="text-slate-500">{tr('أقل طلب', 'Min. order')}</dt>
            <dd className="font-semibold tabular-nums text-ink-700">{formatQty(listing.minOrderQty, listing.unit, locale, tr)}</dd>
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
          <div className="mt-auto flex items-center gap-2 border-t border-ink-100 pt-2.5 text-sm">
            {listing.seller.logo ? <img src={listing.seller.logo} alt="" className="size-6 rounded-md object-cover" /> : <Factory className="size-5 text-slate-400" aria-hidden="true" />}
            <span className="min-w-0 flex-1 truncate font-medium text-slate-700">{listing.seller.name}</span>
            {listing.seller.crVerified && <BadgeCheck className="size-4.5 shrink-0 text-brand-600" aria-label={tr('سجل تجاري موثّق', 'CR verified')} />}
          </div>
        )}
        {listing.unavailable && <p className="text-xs font-semibold text-coral-600">{tr('الإعلان غير متاح حاليًا', 'Listing no longer available')}</p>}
      </div>
    </Link>
  );
}

/** مراحل الصفقة: طلب ← تأكيد ← دفع ← تجهيز ← تسليم ← اكتمال */
export function OrderProgress({ status, statusBeforeDispute }) {
  const { tr } = useI18n();
  const steps = [
    [tr('الطلب', 'Request'), ['inquiry']],
    [tr('تأكيد البائع', 'Confirmed'), ['order_created', 'payment_pending']],
    [tr('الدفع عبر صلّح', 'Paid via Sallah'), ['paid']],
    [tr('التجهيز', 'Preparing'), ['processing', 'ready']],
    [tr('التسليم', 'Delivered'), ['delivered']],
    [tr('الاكتمال', 'Completed'), ['completed', 'paid_out']],
  ];
  if (status === 'cancelled' || status === 'refunded') {
    return (
      <p className="flex items-center gap-2 rounded-xl bg-slate-100 px-4 py-3 text-[15px] font-semibold text-slate-700">
        <X className="size-5" aria-hidden="true" />
        {status === 'refunded' ? tr('تم إلغاء الطلب واسترداد المبلغ للمشتري', 'Order cancelled and refunded to the buyer') : tr('الطلب ملغي', 'This order was cancelled')}
      </p>
    );
  }
  const effective = status === 'disputed' ? statusBeforeDispute : status;
  const current = steps.findIndex(([, list]) => list.includes(effective));
  return (
    <div>
      {status === 'disputed' && (
        <p className="mb-3 flex items-center gap-2 rounded-xl bg-red-50 px-4 py-2.5 text-sm font-semibold text-red-700">
          <AlertTriangle className="size-4.5" aria-hidden="true" /> {tr('الطلب مجمّد بسبب نزاع مفتوح حتى قرار الإدارة', 'The order is frozen by an open dispute until the admin decides')}
        </p>
      )}
      <ol className="flex items-start">
        {steps.map(([label], i) => {
          const done = i <= current;
          return (
            <li key={label} className="relative flex flex-1 flex-col items-center text-center">
              {i > 0 && <span className={cx('absolute top-4 h-0.5', done ? 'bg-brand-600' : 'bg-slate-200')} style={{ insetInlineStart: '-50%', width: '100%' }} aria-hidden="true" />}
              <span className={cx('relative z-10 flex size-8 items-center justify-center rounded-full text-sm font-bold ring-4 ring-white', done ? 'bg-brand-600 text-white' : 'bg-slate-200 text-slate-500', i === current && 'ring-brand-100')}>
                {done ? <Check className="size-4" /> : i + 1}
              </span>
              <span className={cx('mt-2 text-[11px] leading-tight sm:text-sm', i === current ? 'font-bold text-brand-800' : 'text-slate-600')}>{label}</span>
            </li>
          );
        })}
      </ol>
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

/** صندوق "كيف يحميك صلّح" — وصف دقيق لما تقدمه المنصة (بدون ادعاء ضمان أموال مرخص) */
export function ProtectionNote({ compact }) {
  const { tr } = useI18n();
  const { meta } = useMarketMeta();
  const days = meta?.autoCompleteDays ?? 7;
  const points = [
    tr('البائعون منشآت موثّقة بسجل تجاري عبر صلّح.', 'Sellers are businesses verified by commercial registration.'),
    tr('تدفع لصلّح عبر بوابة دفع سعودية، ولا يُحوّل مبلغ البائع إلا بعد تأكيدك للاستلام.', 'You pay Sallah through a Saudi payment gateway; the seller is paid only after you confirm receipt.'),
    tr(`إن لم تؤكد أو تفتح نزاعًا خلال ${days} أيام من التسليم يكتمل الطلب تلقائيًا.`, `If you don't confirm or open a dispute within ${days} days of delivery, the order completes automatically.`),
    tr('عند وجود مشكلة افتح نزاعًا قبل الاكتمال، وتراجع إدارة صلّح الأدلة وتقرر الاسترداد.', 'If something is wrong, open a dispute before completion; the Sallah team reviews the evidence and decides on refunds.'),
  ];
  return (
    <div className={cx('rounded-2xl border border-brand-100 bg-brand-50/60', compact ? 'p-4' : 'p-5')}>
      <p className="mb-2 flex items-center gap-2 font-bold text-brand-800">
        <ShieldCheck className="size-5" aria-hidden="true" /> {tr('الشراء عبر صلّح', 'Buying through Sallah')}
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
