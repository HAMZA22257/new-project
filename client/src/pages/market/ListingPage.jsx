import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { MapPin, Truck, Warehouse, FileText, Flag, MessagesSquare, ShoppingCart, CalendarDays, Factory, ChevronLeft, ChevronRight, Lock, Info, Eye, Pencil, Images, HandCoins } from 'lucide-react';
import { Alert, Avatar, Button, ErrorAlert, Modal, PageLoader, SelectField, TextArea, TextField, useForm, cx } from '../../components/ui.jsx';
import { ListingCard, SellerBadges, FavoriteButton, SpecRow, ProtectionNote, ListingStatusBadge } from '../../components/market/MarketUI.jsx';
import NotFound from '../NotFound.jsx';
import { useI18n } from '../../lib/i18n.jsx';
import { useAuth } from '../../lib/auth.jsx';
import { useCatalog } from '../../lib/catalog.js';
import { useToast } from '../../lib/toast.jsx';
import { get, post } from '../../lib/api.js';
import { formatDate, formatNumber } from '../../lib/format.js';
import { useMarketMeta, unitLabel, conditionLabel, formatQty, money, REPORT_REASONS } from '../../lib/market.js';
import { usePageTitle } from '../../lib/usePageTitle.js';
import { srcSet } from '../../lib/images.js';

/** معرض صور الإعلان: صورة كبيرة وأربع صغيرة (مثل معرض الشركة)، وعرض كامل بالتنقل والأسهم */
function Gallery({ images, title }) {
  const { tr } = useI18n();
  const [open, setOpen] = useState(null);
  if (!images.length) {
    return (
      <div className="flex aspect-[16/10] flex-col items-center justify-center gap-2 rounded-[26px] border border-dashed border-[var(--line)] bg-brand-50/50 text-brand-300">
        <Factory className="size-14" strokeWidth={1.4} />
        <span className="text-sm text-slate-500">{tr('البائع ما أضاف صور للحين', 'No photos yet')}</span>
      </div>
    );
  }
  const shown = images.slice(0, 3);
  const bento = shown.length >= 3;
  return (
    <>
      <div className={cx('grid gap-2', bento ? 'grid-cols-4 grid-rows-2' : shown.length === 2 ? 'grid-cols-2' : 'grid-cols-1')}>
        {shown.map((img, i) => (
          <button
            key={img.id}
            type="button"
            onClick={() => setOpen(i)}
            className={cx(
              'group relative overflow-hidden bg-slate-100',
              bento && i === 0 ? 'col-span-4 row-span-2 aspect-[16/10] rounded-[26px] sm:col-span-3' : bento ? 'hidden rounded-2xl sm:block' : 'aspect-[16/10] rounded-[26px]',
              bento && i > 2 && 'sm:hidden'
            )}
            aria-label={tr(`افتح الصورة ${i + 1}`, `Open photo ${i + 1}`)}
          >
            <img
              src={i === 0 ? img.url : img.thumb || img.url}
              srcSet={srcSet(img)}
              sizes={i === 0 ? '(min-width: 1024px) 720px, 100vw' : '(min-width: 1024px) 240px, 25vw'}
              alt={i === 0 ? title : ''}
              loading={i === 0 ? 'eager' : 'lazy'}
              className="size-full object-cover transition duration-500 group-hover:scale-[1.03]" />
            {i === 0 && images.length > 1 && (
              <span className="absolute bottom-3 end-3 flex items-center gap-1.5 rounded-full bg-[#221a11]/75 px-3 py-1 text-sm font-semibold text-white backdrop-blur-sm sm:hidden">
                <Images className="size-4" /> {images.length}
              </span>
            )}
            {images.length > 3 && i === 2 && (
              <span className="absolute inset-0 flex items-center justify-center gap-1.5 bg-black/50 text-lg font-bold text-white">+{images.length - 3}</span>
            )}
          </button>
        ))}
      </div>
      <PhotoLightbox images={images} index={open} onIndex={setOpen} onClose={() => setOpen(null)} title={title} />
    </>
  );
}

/** عرض الصور كاملة: أسهم الكيبورد والشاشة، وشريط مصغرات للتنقل السريع */
function PhotoLightbox({ images, index, onIndex, onClose, title }) {
  const { tr, isAr } = useI18n();
  const img = index != null ? images[index] : null;
  const go = (d) => onIndex((index + d + images.length) % images.length);
  useEffect(() => {
    if (img == null) return undefined;
    const key = (e) => {
      if (e.key === 'ArrowLeft') go(isAr ? 1 : -1);
      if (e.key === 'ArrowRight') go(isAr ? -1 : 1);
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  });
  const Prev = isAr ? ChevronRight : ChevronLeft;
  const Next = isAr ? ChevronLeft : ChevronRight;
  return (
    <Modal open={!!img} onClose={onClose} title={img ? tr(`${title} — صورة ${index + 1} من ${images.length}`, `${title} — photo ${index + 1} of ${images.length}`) : ''} size="max-w-4xl">
      {img && (
        <div>
          <div className="relative">
            <img key={img.id} src={img.url} alt="" className="page-enter mx-auto max-h-[64vh] rounded-2xl" />
            {images.length > 1 && (
              <>
                <button type="button" onClick={() => go(-1)} className="absolute inset-y-0 start-2 my-auto flex size-11 items-center justify-center rounded-full bg-white/90 text-slate-800 shadow-lg transition hover:scale-105" aria-label={tr('السابقة', 'Previous')}><Prev className="size-5" /></button>
                <button type="button" onClick={() => go(1)} className="absolute inset-y-0 end-2 my-auto flex size-11 items-center justify-center rounded-full bg-white/90 text-slate-800 shadow-lg transition hover:scale-105" aria-label={tr('التالية', 'Next')}><Next className="size-5" /></button>
              </>
            )}
          </div>
          {images.length > 1 && (
            <div className="no-scrollbar mt-3 flex justify-center gap-2 overflow-x-auto pb-1">
              {images.map((im, i) => (
                <button key={im.id} type="button" onClick={() => onIndex(i)} className={cx('shrink-0 overflow-hidden rounded-xl ring-2 transition', i === index ? 'ring-brand-600' : 'opacity-60 ring-transparent hover:opacity-100')} aria-label={tr(`الصورة ${i + 1}`, `Photo ${i + 1}`)}>
                  <img src={im.thumb || im.url} alt="" className="size-14 object-cover" loading="lazy" />
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

function OrderForm({ listing }) {
  const { tr, L, locale } = useI18n();
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { cities, cityById } = useCatalog();
  const minQ = Math.min(listing.minOrderQty, listing.quantityAvailable);
  const f = useForm({
    quantity: String(minQ),
    fulfillment: listing.pickupAvailable ? 'pickup' : 'delivery',
    deliveryCityId: String(listing.cityId),
    deliveryAreaId: '',
    deliveryAddress: '',
    proposedUnitPrice: '',
    note: '',
  });
  const qty = Number(f.values.quantity) || 0;
  // "قدّم سعرك": العرض يبان بوضوح، والتقدير يتحسب على سعر المشتري
  const [offering, setOffering] = useState(false);
  const offer = listing.priceNegotiable && offering ? Number(f.values.proposedUnitPrice) || 0 : 0;
  const estimate = qty * (offer || listing.unitPrice);
  const city = cityById(f.values.deliveryCityId);

  if (!user) {
    return (
      <div className="space-y-3">
        <p className="flex items-start gap-2 text-sm text-slate-600"><Lock className="mt-0.5 size-4 shrink-0" /> {tr('سجّل دخولك عشان تطلب أو تراسل البائع. التصفح متاح للكل.', 'Sign in to order or message the seller. Browsing is open to everyone.')}</p>
        <Button className="w-full" to={`/login?next=${encodeURIComponent(location.pathname)}`}>{tr('سجّل دخولك واطلب', 'Sign in to order')}</Button>
        <Button className="w-full" variant="secondary" to="/register">{tr('إنشاء حساب', 'Create an account')}</Button>
      </div>
    );
  }
  if (listing.isOwner) return <Alert tone="info">{tr('هذا إعلان منشأتك.', 'This is your business’s listing.')}</Alert>;
  if (listing.status !== 'published') return <Alert tone="warning">{tr('هذا الإعلان مو متاح للطلب حاليًا.', 'This listing is not available to order right now.')}</Alert>;
  if (user.role === 'admin') return <Alert tone="info">{tr('حسابات الإدارة ما تشتري من السوق.', 'Admin accounts cannot buy.')}</Alert>;

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        f.submit(async (v) => {
          const res = await post(`/market/listings/${listing.id}/inquiries`, {
            quantity: v.quantity,
            fulfillment: v.fulfillment,
            deliveryCityId: v.fulfillment === 'delivery' ? v.deliveryCityId : null,
            deliveryAreaId: v.fulfillment === 'delivery' ? v.deliveryAreaId || null : null,
            deliveryAddress: v.fulfillment === 'delivery' ? v.deliveryAddress : null,
            proposedUnitPrice: listing.priceNegotiable && offering && v.proposedUnitPrice ? v.proposedUnitPrice : null,
            note: v.note,
          });
          navigate(`/market/orders/${res.ref}`);
        });
      }}
    >
      <ErrorAlert error={f.error} />
      <TextField
        label={tr(`الكمية (${unitLabel(listing.unit, tr)})`, `Quantity (${unitLabel(listing.unit, tr)})`)}
        type="number"
        inputMode="decimal"
        min={minQ}
        max={listing.quantityAvailable}
        step="any"
        required
        value={f.values.quantity}
        onChange={f.set('quantity')}
        error={f.errors.quantity}
        hint={tr(`من ${formatNumber(minQ, locale)} إلى ${formatNumber(listing.quantityAvailable, locale)}`, `From ${minQ} to ${listing.quantityAvailable}`)}
      />
      <fieldset>
        <legend className="label">{tr('طريقة الاستلام', 'Fulfillment')}</legend>
        <div className="grid grid-cols-2 gap-2">
          {listing.pickupAvailable && (
            <label className={cx('flex cursor-pointer items-center gap-2 rounded-xl border p-3 text-sm font-semibold', f.values.fulfillment === 'pickup' ? 'border-brand-600 bg-brand-50' : 'border-slate-300')}>
              <input type="radio" name="ff" className="accent-brand-600" checked={f.values.fulfillment === 'pickup'} onChange={() => f.set('fulfillment')('pickup')} />
              <Warehouse className="size-4" /> {tr('استلام', 'Pickup')}
            </label>
          )}
          {listing.deliveryAvailable && (
            <label className={cx('flex cursor-pointer items-center gap-2 rounded-xl border p-3 text-sm font-semibold', f.values.fulfillment === 'delivery' ? 'border-brand-600 bg-brand-50' : 'border-slate-300')}>
              <input type="radio" name="ff" className="accent-brand-600" checked={f.values.fulfillment === 'delivery'} onChange={() => f.set('fulfillment')('delivery')} />
              <Truck className="size-4" /> {tr('توصيل', 'Delivery')}
            </label>
          )}
        </div>
      </fieldset>
      {f.values.fulfillment === 'delivery' && (
        <div className="space-y-3 rounded-xl bg-slate-50 p-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <SelectField label={tr('مدينة التوصيل', 'Delivery city')} value={f.values.deliveryCityId} onChange={(e) => f.setValues((s) => ({ ...s, deliveryCityId: e.target.value, deliveryAreaId: '' }))} error={f.errors.deliveryCityId}>
              {cities.map((c) => <option key={c.id} value={c.id}>{L(c)}</option>)}
            </SelectField>
            {city?.areas?.length > 0 && (
              <SelectField label={tr('الحي (اختياري)', 'District (optional)')} value={f.values.deliveryAreaId} onChange={f.set('deliveryAreaId')} error={f.errors.deliveryAreaId}>
                <option value="">—</option>
                {city.areas.map((a) => <option key={a.id} value={a.id}>{L(a)}</option>)}
              </SelectField>
            )}
          </div>
          <TextArea rows={2} label={tr('عنوان التوصيل', 'Delivery address')} value={f.values.deliveryAddress} onChange={f.set('deliveryAddress')} error={f.errors.deliveryAddress} maxLength={300} hint={tr('يطلع للبائع بعد الدفع بس. لا تكتب أرقام تواصل.', 'Shown to the seller only after payment. Don’t include phone numbers.')} />
        </div>
      )}
      {listing.priceNegotiable && (
        <div className={cx('rounded-2xl p-3 transition', offering ? 'bg-accent-50 ring-1 ring-accent-200' : 'bg-[var(--mist)] ring-1 ring-[var(--line)]')}>
          {offering ? (
            <div className="space-y-2">
              <TextField
                label={tr(`سعرك للوحدة (سعر الإعلان ${money(listing.unitPrice, locale)})`, `Your unit price (listed at ${money(listing.unitPrice, locale)})`)}
                type="number"
                inputMode="decimal"
                min="0.01"
                step="any"
                autoFocus
                value={f.values.proposedUnitPrice}
                onChange={f.set('proposedUnitPrice')}
                error={f.errors.proposedUnitPrice}
                hint={tr('البائع يقبل عرضك بضغطة، أو يرد عليك بسعر ثاني، أو يعتذر.', 'The seller can accept, counter, or decline.')}
              />
              <button type="button" onClick={() => { setOffering(false); f.setValues((x) => ({ ...x, proposedUnitPrice: '' })); }} className="link text-sm">{tr('اطلب بسعر الإعلان', 'Order at the listed price')}</button>
            </div>
          ) : (
            <button type="button" onClick={() => setOffering(true)} className="flex w-full items-center gap-2 text-start font-bold text-accent-800">
              <HandCoins className="size-5" /> {tr('قدّم سعرك — السعر قابل للتفاوض', 'Make an offer — price is negotiable')}
            </button>
          )}
        </div>
      )}
      <TextArea rows={2} label={tr('ملاحظة للبائع (اختياري)', 'Note to the seller (optional)')} value={f.values.note} onChange={f.set('note')} error={f.errors.note} maxLength={1000} />
      <div className="rounded-xl bg-ink-50 p-3 text-sm">
        <p className="flex justify-between"><span className="text-slate-600">{tr('القيمة التقديرية', 'Estimated value')}</span><span className="font-bold tabular-nums">{money(Math.round(estimate * 100) / 100, locale)}</span></p>
        <p className="mt-1 text-xs text-slate-500">{tr('السعر النهائي ورسوم التوصيل (إذا فيه) يأكدها البائع، والمبلغ ينحسب في خادم فزعة.', 'The seller confirms the final price and any delivery fee; the amount is calculated by Fazaa’s server.')}</p>
      </div>
      <Button type="submit" className="w-full" loading={f.submitting} disabled={offering && !offer}>
        {offering ? <HandCoins className="size-4.5" /> : <ShoppingCart className="size-4.5" />} {offering ? tr('أرسل عرضك للبائع', 'Send your offer') : tr('أرسل طلب الشراء', 'Send order request')}
      </Button>
    </form>
  );
}

function MessageModal({ listing, open, onClose }) {
  const { tr } = useI18n();
  const navigate = useNavigate();
  const f = useForm({ body: '' });
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={tr('راسل البائع', 'Message the seller')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{tr('إلغاء', 'Cancel')}</Button>
          <Button loading={f.submitting} onClick={() => f.submit(async (v) => {
            const res = await post(`/market/listings/${listing.id}/messages`, { body: v.body });
            navigate(`/market/messages/${res.threadId}`);
          })}>{tr('أرسل', 'Send')}</Button>
        </>
      }
    >
      <ErrorAlert error={f.error} className="mb-3" />
      <TextArea rows={4} label={tr('رسالتك', 'Your message')} value={f.values.body} onChange={f.set('body')} error={f.errors.body} maxLength={2000} />
      <p className="mt-2 text-xs text-slate-500">{tr('المحادثة تبقى داخل فزعة عشان تحمي الطرفين. أرقام الجوال والإيميل والروابط ما تنرسل قبل ما تكتمل الصفقة.', 'Conversations stay on Fazaa to protect both sides. Phone numbers, emails and links are blocked until the deal completes.')}</p>
    </Modal>
  );
}

export function ReportModal({ open, onClose, target }) {
  const { tr } = useI18n();
  const toast = useToast();
  const f = useForm({ reason: 'misleading', details: '' });
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={tr('بلّغ الإدارة', 'Report to the admin')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{tr('إلغاء', 'Cancel')}</Button>
          <Button variant="danger" loading={f.submitting} onClick={() => f.submit(async (v) => {
            await post('/market/reports', { ...target, reason: v.reason, details: v.details });
            toast.success(tr('وصل بلاغك وفريق فزعة بيراجعه.', 'Your report was received.'));
            onClose();
          })}>{tr('أرسل البلاغ', 'Send report')}</Button>
        </>
      }
    >
      <ErrorAlert error={f.error} className="mb-3" />
      <div className="space-y-3">
        <SelectField label={tr('السبب', 'Reason')} value={f.values.reason} onChange={f.set('reason')}>
          {Object.entries(REPORT_REASONS).map(([k, [ar, en]]) => <option key={k} value={k}>{tr(ar, en)}</option>)}
        </SelectField>
        <TextArea rows={3} label={tr('تفاصيل (اختياري)', 'Details (optional)')} value={f.values.details} onChange={f.set('details')} maxLength={2000} />
      </div>
    </Modal>
  );
}

export default function ListingPage() {
  const { id } = useParams();
  const { tr, L, locale } = useI18n();
  const { user } = useAuth();
  const { cityById, areaById } = useCatalog();
  const { categoryById } = useMarketMeta();
  const [msgOpen, setMsgOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const { data, isLoading, error } = useQuery({ queryKey: ['market-listing', id], queryFn: () => get(`/market/listings/${id}`), retry: false });
  const listing = data?.listing;
  usePageTitle(listing ? `${listing.title} — Market` : 'Market');

  if (isLoading) return <PageLoader />;
  if (error?.status === 404) return <NotFound />;
  if (error) return <div className="container-page py-10"><ErrorAlert error={error} /></div>;

  const city = cityById(listing.cityId);
  const area = areaById(listing.cityId, listing.areaId);
  const cat = categoryById(listing.categoryId);
  const notYet = listing.availableFrom && listing.availableFrom > new Date().toISOString().slice(0, 10);

  return (
    <div className="container-page py-6 sm:py-8">
      <nav className="mb-4 flex flex-wrap items-center gap-1 text-sm text-slate-500" aria-label={tr('مسار التصفح', 'Breadcrumb')}>
        <Link to="/market" className="hover:text-brand-700">{tr('السوق', 'Market')}</Link>
        {cat?.parent && <><span>/</span><Link to={`/market/search?category=${cat.parent.slug}`} className="hover:text-brand-700">{L(cat.parent)}</Link></>}
        {cat && <><span>/</span><Link to={`/market/search?category=${cat.slug}`} className="hover:text-brand-700">{L(cat)}</Link></>}
      </nav>

      {listing.isOwner && (
        <Alert tone="info" className="mb-4" action={<Button size="sm" variant="secondary" to={`/market/seller/listings/${listing.id}`}><Pencil className="size-4" /> {tr('عدّل الإعلان', 'Edit listing')}</Button>}>
          <span className="flex flex-wrap items-center gap-2">{tr('معاينة إعلانك — الحالة:', 'Previewing your listing — status:')} <ListingStatusBadge status={listing.status} />
            {listing.views != null && <span className="flex items-center gap-1 text-sm"><Eye className="size-4" /> {formatNumber(listing.views, locale)}</span>}</span>
        </Alert>
      )}

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-6">
          <Gallery images={listing.images} title={listing.title} />
          <div>
            <div className="flex items-start justify-between gap-3">
              <h1 className="text-2xl sm:text-3xl">{listing.title}</h1>
              <FavoriteButton listingId={listing.id} initial={listing.isFavorite} className="shrink-0" />
            </div>
            {listing.material && <p className="mt-1 text-slate-600">{listing.material}</p>}
            <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-600">
              <span className="flex items-center gap-1"><MapPin className="size-4" />{[area && L(area), city && L(city)].filter(Boolean).join(tr('، ', ', '))}</span>
              {listing.publishedAt && <span className="flex items-center gap-1"><CalendarDays className="size-4" />{tr('نُشر', 'Listed')} {formatDate(listing.publishedAt, locale)}</span>}
            </p>
          </div>

          <section className="panel p-5">
            <h2 className="mb-2 font-sans text-lg font-bold">{tr('المواصفات', 'Specifications')}</h2>
            <dl>
              <SpecRow label={tr('التصنيف', 'Category')}>{cat ? (cat.parent ? `${L(cat.parent)} ← ${L(cat)}` : L(cat)) : '—'}</SpecRow>
              <SpecRow label={tr('الحالة', 'Condition')}>{conditionLabel(listing.condition, tr)}</SpecRow>
              {listing.grade && <SpecRow label={tr('الجودة / الدرجة', 'Quality / grade')}>{listing.grade}</SpecRow>}
              <SpecRow label={tr('الكمية المتاحة', 'Available quantity')}><span className="tabular-nums">{formatQty(listing.quantityAvailable, listing.unit, locale, tr)}</span></SpecRow>
              <SpecRow label={tr('أقل كمية للطلب', 'Minimum order')}><span className="tabular-nums">{formatQty(listing.minOrderQty, listing.unit, locale, tr)}</span></SpecRow>
              {listing.specs.map((s, i) => <SpecRow key={i} label={s.label}>{s.value}</SpecRow>)}
              <SpecRow label={tr('التوفر', 'Availability')}>
                {listing.availableFrom || listing.availableUntil
                  ? [listing.availableFrom && tr(`من ${formatDate(listing.availableFrom, locale)}`, `from ${formatDate(listing.availableFrom, locale)}`), listing.availableUntil && tr(`حتى ${formatDate(listing.availableUntil, locale)}`, `until ${formatDate(listing.availableUntil, locale)}`)].filter(Boolean).join(' ')
                  : tr('متاح الحين', 'Available now')}
              </SpecRow>
              <SpecRow label={tr('الاستلام والتوصيل', 'Pickup & delivery')}>
                {[listing.pickupAvailable && tr('استلام من موقع البائع', 'Pickup from seller'), listing.deliveryAvailable && tr('توصيل', 'Delivery')].filter(Boolean).join(' · ')}
              </SpecRow>
            </dl>
            {listing.deliveryNotes && <p className="mt-3 rounded-xl bg-slate-50 p-3 text-sm text-slate-700"><Truck className="me-1 inline size-4" /> {listing.deliveryNotes}</p>}
          </section>

          {listing.description && (
            <section className="panel p-5">
              <h2 className="mb-2 font-sans text-lg font-bold">{tr('الوصف', 'Description')}</h2>
              <p className="whitespace-pre-line text-slate-700">{listing.description}</p>
            </section>
          )}

          {listing.documents.length > 0 && (
            <section className="panel p-5">
              <h2 className="mb-3 font-sans text-lg font-bold">{tr('الشهادات والمستندات', 'Certificates & documents')}</h2>
              <ul className="space-y-2">
                {listing.documents.map((d) => (
                  <li key={d.id}>
                    {user ? (
                      <a className="link flex items-center gap-2" href={`/api/market/listings/${listing.id}/documents/${d.id}`}><FileText className="size-4" /> {d.title}</a>
                    ) : (
                      <span className="flex items-center gap-2 text-slate-600"><Lock className="size-4" /> {d.title} — {tr('سجّل دخولك عشان تنزّل', 'sign in to download')}</span>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        <aside className="min-w-0 space-y-4 lg:sticky lg:top-20 lg:self-start">
          <div className="panel p-5">
            <p className="flex flex-wrap items-baseline gap-2">
              <span className="text-3xl font-bold tabular-nums text-ink-900">{money(listing.unitPrice, locale)}</span>
              <span className="text-slate-500">/ {unitLabel(listing.unit, tr)}</span>
            </p>
            <p className="mt-1 flex flex-wrap gap-2 text-sm">
              <span className="text-slate-600">{listing.vatIncluded ? tr('شامل ضريبة القيمة المضافة', 'VAT included') : tr('غير شامل الضريبة', 'Excluding VAT')}</span>
              {listing.priceNegotiable && <span className="rounded-full bg-accent-50 px-2 font-semibold text-accent-800">{tr('قابل للتفاوض', 'Negotiable')}</span>}
            </p>
            {notYet && <Alert tone="warning" className="mt-3">{tr(`متاح ابتداءً من ${formatDate(listing.availableFrom, locale)}`, `Available from ${formatDate(listing.availableFrom, locale)}`)}</Alert>}
            <div className="mt-4"><OrderForm listing={listing} /></div>
            {user && !listing.isOwner && listing.status === 'published' && user.role !== 'admin' && (
              listing.threadId
                ? <Button variant="secondary" className="mt-2 w-full" to={`/market/messages/${listing.threadId}`}><MessagesSquare className="size-4.5" /> {tr('كمّل المحادثة مع البائع', 'Continue the conversation')}</Button>
                : <Button variant="secondary" className="mt-2 w-full" onClick={() => setMsgOpen(true)}><MessagesSquare className="size-4.5" /> {tr('استفسار من البائع', 'Ask the seller')}</Button>
            )}
          </div>

          <div className="panel p-5">
            <div className="flex items-center gap-3">
              <Avatar src={listing.seller.logo} name={listing.seller.name} size="size-12" />
              <div className="min-w-0">
                <p className="truncate font-bold text-ink-700">{listing.seller.name}</p>
                {listing.seller.memberSince && <p className="text-xs text-slate-500">{tr('موثّقة منذ', 'Verified since')} {formatDate(listing.seller.memberSince, locale)}</p>}
              </div>
            </div>
            <SellerBadges seller={listing.seller} className="mt-3" />
            <dl className="mt-3 grid grid-cols-2 gap-2 text-center text-sm">
              <div className="rounded-xl bg-slate-50 p-2"><dt className="text-slate-500">{tr('صفقات مكتملة', 'Completed deals')}</dt><dd className="font-bold tabular-nums">{formatNumber(listing.seller.completedOrders, locale)}</dd></div>
              <div className="rounded-xl bg-slate-50 p-2"><dt className="text-slate-500">{tr('إعلانات نشطة', 'Active listings')}</dt><dd className="font-bold tabular-nums">{formatNumber(listing.seller.activeListings, locale)}</dd></div>
            </dl>
            {listing.seller.slug && <Link to={`/companies/${listing.seller.slug}`} className="link mt-3 block text-sm">{tr('صفحة المنشأة في فزعة', 'Business page on Fazaa')}</Link>}
            <p className="mt-3 flex items-start gap-2 text-xs text-slate-500"><Info className="mt-0.5 size-3.5 shrink-0" /> {tr('بيانات التواصل المباشر تطلع للطرفين بعد ما تكتمل الصفقة.', 'Direct contact details are shared after the deal completes.')}</p>
          </div>

          <ProtectionNote compact />
          {user && !listing.isOwner && (
            <button type="button" onClick={() => setReportOpen(true)} className="flex items-center gap-1.5 text-sm text-slate-500 hover:text-red-600">
              <Flag className="size-4" /> {tr('بلّغ عن هذا الإعلان', 'Report this listing')}
            </button>
          )}
        </aside>
      </div>

      {data.similar.length > 0 && (
        <section className="mt-12">
          <h2 className="mb-4 text-xl">{tr('إعلانات مشابهة', 'Similar listings')}</h2>
          <div className="reveal-items grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{data.similar.map((l) => <ListingCard key={l.id} listing={l} />)}</div>
        </section>
      )}

      <MessageModal listing={listing} open={msgOpen} onClose={() => setMsgOpen(false)} />
      <ReportModal open={reportOpen} onClose={() => setReportOpen(false)} target={{ targetType: 'listing', listingId: listing.id }} />
    </div>
  );
}
