import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useParams, Link, useLocation, useSearchParams } from 'react-router-dom';
import { safeHref } from '../lib/safeHref.js';
import { useQuery } from '@tanstack/react-query';
import {
  BadgeCheck, PhoneCall, MessageCircle, MapPin, Heart, Flag, Share2, Clock, Globe, Mail, ClipboardList, Calendar, Award, Wallet, Info, Star as StarIcon, ExternalLink, Eye, CircleCheck, ChevronLeft, Images, ShieldCheck, Zap, Palmtree, ShoppingBag, Check,
  Crown,
  Wrench,
  Moon,
  Users,
} from 'lucide-react';
import { Alert, Avatar, Badge, Button, EmptyState, Pagination, Stars, cx } from '../components/ui.jsx';
import { trackEvent, useCanSave, useFavoriteToggle, VerificationBadges } from '../components/CompanyCard.jsx';
import { RequestModal, ReportModal } from '../components/CompanyModals.jsx';
import ReviewPhotos from '../components/ReviewPhotos.jsx';
import Icon from '../components/Icon.jsx';
import NotFound from './NotFound.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useCatalog, describeAreas } from '../lib/catalog.js';
import { useSite } from '../lib/site.jsx';
import { get, put } from '../lib/api.js';
import { errorMessage } from '../lib/messages.js';
import { useAuth } from '../lib/auth.jsx';
import { DAYS, arCount, arPlural, displayPhone, formatDate, formatNumber, formatPrice, formatTime, localText, priceLabel, telHref, whatsappHref } from '../lib/format.js';
import { usePageTitle } from '../lib/usePageTitle.js';
import BeforeAfter, { splitGallery } from '../components/BeforeAfter.jsx';
import { srcSet } from '../lib/images.js';
import { ScoreBreakdown } from '../components/FazaaScore.jsx';
import InstantBook from '../components/InstantBook.jsx';
import WarrantyBadge from '../components/WarrantyBadge.jsx';
import PhotoViewer from '../components/PhotoViewer.jsx';
import { PlanCards } from '../components/MaintenancePlans.jsx';
import { trackStep } from '../lib/funnel.js';
import { IdentityBadge } from '../components/Identity.jsx';
import { OffersBanner } from '../components/Offers.jsx';
import { rememberCompany, shareLink } from '../lib/share.js';
import { rememberCompanyInvite } from '../lib/referral.js';
import { useToast } from '../lib/toast.jsx';
import { CompanyFaqs, FeesNote, IntroVideo, WhenVisible } from '../components/CompanyExtras.jsx';

// الخريطة تُحمّل فقط إذا كان للشركة موقع (مكتبة الخرائط ثقيلة)
const LocationMap = lazy(() => import('../components/LocationMap.jsx'));

export const PAYMENT_LABELS = {
  cash: ['نقدًا', 'Cash'],
  mada: ['مدى', 'mada'],
  card: ['بطاقة ائتمانية', 'Credit card'],
  apple_pay: ['Apple Pay', 'Apple Pay'],
  stc_pay: ['STC Pay', 'STC Pay'],
  bank_transfer: ['تحويل بنكي', 'Bank transfer'],
  tabby: ['تابي', 'Tabby'],
  tamara: ['تمارا', 'Tamara'],
};

function VerificationLegend({ company }) {
  const { tr } = useI18n();
  const { brandName } = useSite();
  const items = [
    company.kind === 'individual' && {
      on: true,
      icon: Wrench,
      title: tr('فني مستقل', 'Independent technician'),
      text: company.freelanceDoc
        ? tr(`يشتغل لحاله بدون شركة. رقم وثيقة العمل الحر: ${company.freelanceDoc} (كتبه الفني بنفسه).`, `Works independently. Freelance document number: ${company.freelanceDoc} (added by the technician).`)
        : tr('يشتغل لحاله بدون شركة ولا سجل تجاري — توثيقه برقم جواله.', 'Works independently, without a company or CR — verified by mobile number.'),
    },
    company.kind !== 'individual' && {
      on: company.crVerified,
      icon: BadgeCheck,
      title: tr('سجل تجاري موثّق', 'CR verified'),
      text: company.crVerified
        ? company.crVerifyMethod === 'wathq'
          ? tr('تحققنا من السجل عن طريق منصة واثق الرسمية (وزارة التجارة).', 'Verified through the official Wathq platform (Ministry of Commerce).')
          : tr(`فريق ${brandName} راجع وثيقة السجل التجاري وطابقها مع بيانات الشركة.`, `The ${brandName} team reviewed the CR document against the company details.`)
        : tr('ما تحققنا من السجل التجاري للحين.', 'Commercial registration not verified yet.'),
    },
    {
      on: company.contactVerified,
      icon: PhoneCall,
      title: tr('تواصل موثّق', 'Contact verified'),
      text: company.contactVerified
        ? tr('تأكدنا إن رقم التواصل شغّال ويرجع للشركة (رمز SMS أو اتصال من فريقنا).', 'We confirmed the contact number belongs to the company (SMS code or a call from our team).')
        : tr('ما تحققنا من رقم التواصل للحين.', 'Contact number not verified yet.'),
    },
    {
      on: company.verifiedReviews,
      icon: CircleCheck,
      title: tr('تقييمات عملاء موثّقة', 'Verified customer reviews'),
      text: tr(`كل تقييم مربوط بطلب خدمة مكتمل عن طريق ${brandName}، ومرة وحدة لكل طلب.`, `Every review is tied to a completed request on ${brandName}, once per request.`),
    },
  ].filter(Boolean);
  return (
    <ul className="space-y-3.5">
      {items.map((it) => (
        <li key={it.title} className="flex gap-3">
          <span className={cx('flex size-9 shrink-0 items-center justify-center rounded-xl', it.on ? 'bg-brand-50 text-brand-600' : 'bg-slate-100 text-slate-400')}>
            <it.icon className="size-4.5" />
          </span>
          <div>
            <p className={cx('font-semibold', !it.on && 'text-slate-500')}>{it.title}</p>
            <p className="text-sm leading-relaxed text-slate-600">{it.text}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

/** شريط تقييم يمتلئ بحركة عند الظهور */
function ScoreBar({ value, max = 5, tone = 'bg-accent-400' }) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  return (
    <span className="block h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
      <span className={cx('bar-x block h-full rounded-full', tone)} style={{ width: `${pct}%` }} />
    </span>
  );
}

/** "وش يقول العملاء": ملخص التقييمات بالذكاء الاصطناعي (مميزات وملاحظات) */
function ReviewsSummary({ s }) {
  const { tr, isAr, locale } = useI18n();
  const v = isAr ? s.ar : s.en;
  return (
    <div className="mt-4 rounded-[22px] bg-[var(--mist)] p-4 ring-1 ring-[var(--line)]">
      <p className="flex items-center gap-1.5 text-sm font-bold text-brand-800"><MessageCircle className="size-4 text-amber-500" /> {tr('وش يقول العملاء', 'What customers say')}</p>
      <p className="mt-1.5 leading-7 text-slate-700">{v.text}</p>
      {(v.pros?.length > 0 || v.cons?.length > 0) && (
        <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
          {v.pros?.map((x) => <span key={x} className="rounded-full bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-800">✓ {x}</span>)}
          {v.cons?.map((x) => <span key={x} className="rounded-full bg-amber-50 px-2.5 py-1 font-semibold text-amber-900">• {x}</span>)}
        </div>
      )}
      <p className="mt-2 text-[0.6875rem] text-slate-500">{tr(`ملخص تلقائي من ${arPlural(s.count, { one: 'تقييم حقيقي واحد', two: 'تقييمين حقيقيين', few: 'تقييمات حقيقية', many: 'تقييم حقيقي' }, locale)}`, `Auto-summary of ${s.count} real reviews`)}</p>
    </div>
  );
}

function Reviews({ slug, company, summary, onReport }) {
  const { tr, L, locale } = useI18n();
  const { brandName } = useSite();
  const [page, setPage] = useState(1);
  const { data } = useQuery({ queryKey: ['reviews', slug, page], queryFn: () => get(`/companies/${slug}/reviews?page=${page}`) });
  const b = company.ratingBreakdown || {};
  const dist = company.ratingDistribution || {};
  const criteria = [
    ['quality', tr('جودة الخدمة', 'Quality')],
    ['punctuality', tr('الالتزام بالموعد', 'Punctuality')],
    ['conduct', tr('التعامل', 'Conduct')],
    ['value', tr('السعر مقابل الخدمة', 'Value for money')],
  ];

  return (
    <section id="reviews" className="panel scroll-mt-36 p-5 sm:p-7" data-reveal>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-xl font-bold">{tr('تقييمات العملاء', 'Customer reviews')}</h2>
        {company.ratingCount > 0 && <span className="flex items-center gap-1.5 text-sm text-emerald-700"><ShieldCheck className="size-4" /> {tr('كلها من طلبات مكتملة', 'All from completed requests')}</span>}
      </div>
      {summary && <ReviewsSummary s={summary} />}
      {company.ratingCount === 0 ? (
        <p className="mt-3 text-slate-600">{tr(`ما فيه تقييمات للحين. التقييمات تطلع بس من عملاء خلّصوا طلب عن طريق ${brandName}.`, `No reviews yet. Only customers who complete a job through ${brandName} can leave one.`)}</p>
      ) : (
        <>
          <div className="mt-6 grid gap-6 rounded-[22px] bg-[var(--mist)] p-5 md:grid-cols-[170px_1fr_1fr] md:gap-8">
            <div className="text-center md:text-start">
              <p className="text-6xl font-extrabold leading-none text-ink-700 tabular-nums">{formatNumber(company.rating, locale)}</p>
              <Stars value={company.rating} size="size-5" className="mt-3 justify-center md:justify-start" />
              <p className="mt-2 text-sm text-slate-600">{tr(`${formatNumber(company.ratingCount, locale)} تقييم موثّق`, `${company.ratingCount} verified reviews`)}</p>
            </div>
            <div className="space-y-2">
              {[5, 4, 3, 2, 1].map((s) => {
                const n = dist[s] || 0;
                return (
                  <div key={s} className="flex items-center gap-2.5 text-sm">
                    <span className="flex w-7 items-center gap-0.5 tabular-nums text-slate-600">{s}<StarIcon className="size-3 fill-accent-400 text-accent-400" /></span>
                    <ScoreBar value={n} max={company.ratingCount || 1} />
                    <span className="w-6 text-end tabular-nums text-slate-500">{n}</span>
                  </div>
                );
              })}
            </div>
            <dl className="space-y-2.5">
              {criteria.map(([k, label]) => (
                <div key={k}>
                  <div className="flex items-baseline justify-between text-sm">
                    <dt className="text-slate-600">{label}</dt>
                    <dd className="font-bold tabular-nums text-slate-900">{b[k] != null ? formatNumber(b[k], locale) : '—'}</dd>
                  </div>
                  <ScoreBar value={b[k] || 0} tone="bg-brand-600" />
                </div>
              ))}
            </dl>
          </div>
          <ul className="mt-6 space-y-3">
            {data?.reviews.map((r) => (
              <li key={r.id} className="rounded-2xl border border-[var(--line)] p-4 sm:p-5">
                <div className="flex items-start gap-3">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-50 font-bold text-brand-700">{(r.customerName || '?').slice(0, 1)}</span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="font-bold text-slate-900">{r.customerName}</span>
                      <Badge tone="green" icon={BadgeCheck}>{tr('طلب مكتمل', 'Completed request')}</Badge>
                      {r.warrantyHonored && <WarrantyHonored />}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-500">
                      <Stars value={r.rating} />
                      <span>{L({ nameAr: r.serviceAr, nameEn: r.serviceEn })}</span>
                      <span>{formatDate(r.createdAt, locale)}</span>
                    </div>
                  </div>
                  <button type="button" onClick={() => onReport({ targetType: 'review', reviewId: r.id })} className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600" aria-label={tr('بلّغ عن هذا التقييم', 'Report this review')}>
                    <Flag className="size-4" />
                  </button>
                </div>
                {r.comment && <p className="mt-3 whitespace-pre-line leading-relaxed text-slate-700">{r.comment}</p>}
                <ReviewPhotos photos={r.photos} />
                {r.reply && (
                  <div className="mt-3 rounded-2xl bg-brand-50/70 p-3.5 ps-4 ring-1 ring-brand-100">
                    <p className="text-sm font-bold text-brand-800">{tr('رد الشركة', 'Company reply')}</p>
                    <p className="mt-1 whitespace-pre-line text-[0.9375rem] text-slate-700">{r.reply}</p>
                  </div>
                )}
              </li>
            ))}
          </ul>
          {data && <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onChange={setPage} />}
        </>
      )}
    </section>
  );
}

/** معرض الأعمال: صورة كبيرة وأربع صغيرة، وعرض كامل بالتنقل بين الصور */
function Gallery({ items: all, onOpen }) {
  const { tr } = useI18n();
  const { pairs, rest: items } = splitGallery(all);
  const shown = items.slice(0, 5);
  const extra = items.length - shown.length;
  const kindLabel = (g) => (g.kind === 'before' ? tr('قبل', 'Before') : g.kind === 'after' ? tr('بعد', 'After') : null);
  return (
    <section id="gallery" className="panel scroll-mt-36 p-5 sm:p-7" data-reveal>
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-xl font-bold">{tr('معرض الأعمال', 'Portfolio')}</h2>
        <span className="text-sm text-slate-500">{tr(`${all.length} صورة`, `${all.length} photos`)}</span>
      </div>
      {pairs.length > 0 && (
        <div className="mt-5">
          <h3 className="mb-2 text-sm font-bold text-slate-500">{tr('قبل وبعد — اسحب للمقارنة', 'Before & after — drag to compare')}</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            {pairs.map((p) => <BeforeAfter key={p.id} before={p.before.url} after={p.after.url} caption={p.caption} />)}
          </div>
        </div>
      )}
      {shown.length > 0 && (
      <div className={cx('mt-5 grid gap-2.5', shown.length >= 3 ? 'grid-cols-2 sm:grid-cols-4 sm:grid-rows-2' : 'grid-cols-2')}>
        {shown.map((g, i) => (
          <button
            key={g.id}
            type="button"
            onClick={() => onOpen(all.indexOf(g))}
            className={cx('group relative overflow-hidden rounded-2xl bg-slate-100', shown.length >= 3 && i === 0 ? 'col-span-2 row-span-2 aspect-square sm:aspect-auto' : 'aspect-square')}
          >
            <img
              src={g.thumb && !(shown.length >= 3 && i === 0) ? g.thumb : g.url}
              srcSet={srcSet(g)}
              sizes={shown.length >= 3 && i === 0 ? '(min-width: 1024px) 560px, (min-width: 640px) 50vw, 100vw' : '(min-width: 1024px) 280px, (min-width: 640px) 25vw, 50vw'}
              alt={g.caption || ''}
              loading="lazy"
              className="size-full object-cover transition duration-500 group-hover:scale-105" />
            {kindLabel(g) && <span className="absolute start-2 top-2 rounded-full bg-black/60 px-2 py-0.5 text-xs font-semibold text-white">{kindLabel(g)}</span>}
            {g.caption && <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent p-2.5 text-start text-sm text-white">{g.caption}</span>}
            {extra > 0 && i === shown.length - 1 && (
              <span className="absolute inset-0 flex items-center justify-center gap-2 bg-black/55 text-lg font-bold text-white">
                <Images className="size-5" /> +{extra}
              </span>
            )}
          </button>
        ))}
      </div>
      )}
    </section>
  );
}

function Lightbox({ items, index, onClose, onIndex, onReport }) {
  const { tr } = useI18n();
  const { features } = useSite();
  const g = index != null ? items[index] : null;
  return (
    <PhotoViewer
      items={items}
      index={index}
      onClose={onClose}
      onIndex={onIndex}
      actions={
        g && features?.reports !== false && (
          <button type="button" onClick={() => onReport(g.id)} className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm text-white/75 hover:bg-white/10 hover:text-white">
            <Flag className="size-4" /> {tr('بلّغ', 'Report')}
          </button>
        )
      }
    />
  );
}

/** شارة في التقييم: رجع العطل والشركة صلحته مجانًا ضمن الضمان */
function WarrantyHonored() {
  const { tr } = useI18n();
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-2 py-0.5 text-xs font-bold text-brand-800 ring-1 ring-brand-200" title={tr('العطل رجع والشركة رجعت صلحته مجانًا', 'The issue came back and the company fixed it for free')}>
      <ShieldCheck className="size-3.5" aria-hidden="true" /> {tr('التزمت بالضمان', 'Honored the guarantee')}
    </span>
  );
}

/** جا من رسالة "ذكّر عملاءك": يقدر يوقف رسايل هالشركة */
function CampaignMute({ companyId }) {
  const { tr, locale } = useI18n();
  const toast = useToast();
  const { user } = useAuth();
  const { data, refetch } = useQuery({ queryKey: ['company-mute', companyId], queryFn: () => get(`/me/company-mute/${companyId}`), enabled: user?.role === 'customer' });
  if (!data || user?.role !== 'customer') return null;
  async function toggle() {
    try {
      await put(`/me/company-mute/${companyId}`, { muted: !data.muted });
      refetch();
    } catch (err) {
      toast.error(errorMessage(err, locale));
    }
  }
  return (
    <p className="mt-4 flex flex-wrap items-center gap-2 rounded-2xl bg-[var(--mist)] px-4 py-2.5 text-sm">
      {data.muted ? tr('وقّفت رسايل العروض من هالشركة.', 'You turned off offers from this company.') : tr('وصلتك رسالة من هالشركة لأنك تعاملت معها قبل.', 'You got this message because you used this company before.')}
      <button type="button" onClick={toggle} className="link font-semibold">{data.muted ? tr('رجّعها', 'Turn back on') : tr('ما أبي رسايلها', 'Stop these messages')}</button>
    </p>
  );
}

/** هيكل بنفس شكل صفحة الشركة: الصفحة ما تنط لما توصل البيانات */
function CompanySkeleton() {
  const { tr } = useI18n();
  return (
    <div className="container-page py-6 sm:py-8" role="status" aria-busy="true">
      <span className="sr-only">{tr('جاري التحميل', 'Loading')}</span>
      <div className="flex items-center gap-4">
        <div className="skeleton size-20 shrink-0 rounded-2xl sm:size-24" />
        <div className="flex-1 space-y-3">
          <div className="skeleton h-8 w-2/3 rounded-xl" />
          <div className="skeleton h-4 w-1/2 rounded-lg" />
        </div>
      </div>
      <div className="skeleton mt-6 h-24 rounded-[24px]" />
      <div className="mt-6 grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="skeleton h-64 rounded-[24px]" />
        <div className="skeleton h-48 rounded-[24px] max-lg:hidden" />
      </div>
    </div>
  );
}

export default function CompanyPage({ mini = false }) {
  const toast = useToast();
  const { user } = useAuth();
  useEffect(() => trackStep('company_view'), []);
  const { slug } = useParams();
  const { tr, L, locale } = useI18n();
  const { cityById, serviceById } = useCatalog();
  const { brandName, features } = useSite();
  const { data, isLoading, error } = useQuery({ queryKey: ['company', slug], queryFn: () => get(`/companies/${slug}`) });
  const toggleFav = useFavoriteToggle();
  // حفظ الشركات وطلب الخدمة للعملاء فقط (الزائر يُطلب منه الدخول) — حساب الشركة للشركة
  const canSave = useCanSave();
  const [fav, setFav] = useState(null);
  // "اطلبها تاني" من صفحة الطلب: يفتح نموذج الطلب معبّى
  const location = useLocation();
  // أو من تذكير الصيانة الدورية: ?again=رقم الطلب القديم (نجيب بياناته ونعبي النموذج)
  const [params] = useSearchParams();
  const againRef = params.get('again');
  const again = useQuery({
    queryKey: ['request', againRef],
    queryFn: () => get(`/requests/${againRef}`),
    enabled: !!againRef && /^SL-[A-Z0-9]{8}$/.test(againRef),
    retry: false,
  });
  const fromAgain = again.data?.request
    ? (({ service, serviceType, details, cityId, areaId, district, budget }) => ({ serviceId: service?.id, serviceTypeId: serviceType?.id, details, cityId, areaId, district, budget }))(again.data.request)
    : null;
  const reorder = location.state?.reorder || fromAgain;
  // ?resume=1 من تذكير "ما كمّلت طلبك": النموذج يفتح بالمسودة
  const [requestOpen, setRequestOpen] = useState(!!location.state?.reorder || params.get('resume') === '1');
  useEffect(() => {
    if (fromAgain) setRequestOpen(true);
  }, [!!fromAgain]); // eslint-disable-line react-hooks/exhaustive-deps
  const [report, setReport] = useState(null);
  const [lightbox, setLightbox] = useState(null);
  const [packageOrder, setPackageOrder] = useState(null);
  // الحجز الفوري: { o, p }
  const [instant, setInstant] = useState(null);

  usePageTitle(data?.company.name);
  useEffect(() => {
    if (data && !data.preview) {
      trackEvent(slug, 'view');
      // زيارة جت من الـ QR المطبوع (بوستر المحل أو ستيكر السيارة)
      if (params.get('src') === 'qr') trackEvent(slug, 'qr');
      rememberCompany(data.company);
      if (params.get('invite') === '1') rememberCompanyInvite(slug);
    }
  }, [slug, !!data]); // eslint-disable-line react-hooks/exhaustive-deps

  const grouped = useMemo(() => {
    const map = new Map();
    for (const o of data?.offerings || []) {
      if (!map.has(o.serviceId)) map.set(o.serviceId, []);
      map.get(o.serviceId).push(o);
    }
    return [...map.entries()];
  }, [data]);

  if (isLoading) return <CompanySkeleton />;
  if (error?.status === 404) return <NotFound />;
  if (error || !data) return <div className="container-page py-10"><Alert tone="error">{tr('ما قدرنا نفتح صفحة الشركة.', 'Could not load this company.')}</Alert></div>;

  const c = data.company;
  const isFav = fav ?? data.isFavorite;
  const city = cityById(c.cityId);
  const areaLines = describeAreas(c.areas, cityById, L, tr);
  const todayIdx = new Date().getDay();
  const waText = tr(`السلام عليكم ${c.name}، لقيتكم عن طريق ${brandName}.`, `Hello ${c.name}, I found you on ${brandName}.`);
  const canRequest = canSave && features?.serviceRequests !== false && c.acceptsRequests && !c.vacationUntil && data.offerings.length > 0 && !data.preview;
  // طلب باقة من قائمة الأسعار: النموذج يفتح معبّى بالخدمة والباقة
  const orderPackage = (o, p) => {
    setPackageOrder({ serviceId: o.serviceId, serviceTypeId: o.serviceTypeId, priceId: p.id, packageLabel: [o.title, p.label].filter(Boolean).join(' — '), packagePrice: priceLabel(p, locale) });
    setRequestOpen(true);
  };
  // اشتراك في باقة صيانة سنوية: نفس نموذج الطلب، معبّى بالباقة
  const orderPlan = (p) => {
    setPackageOrder({ serviceId: p.serviceId, planId: p.id, packageLabel: tr(`${p.title} (${formatNumber(p.visits, locale)} زيارات في السنة)`, `${p.title} (${p.visits} visits a year)`), packagePrice: formatPrice(p.price, locale) });
    setRequestOpen(true);
  };
  // طلب بعرض من عروض الشركة: نفس النموذج، معبّى بالعرض
  const orderOffer = (o) => {
    setPackageOrder({ serviceId: o.serviceId, offerId: o.id, packageLabel: o.title, packagePrice: o.percent ? tr(`خصم ${o.percent}%`, `${o.percent}% off`) : formatPrice(o.price, locale) });
    setRequestOpen(true);
  };
  const sections = [
    ['about', tr('نظرة عامة', 'Overview')],
    grouped.length > 0 && ['prices', tr('الخدمات والأسعار', 'Services & prices')],
    data.gallery.length > 0 && ['gallery', tr('معرض الأعمال', 'Portfolio')],
    ['reviews', tr('التقييمات', 'Reviews')],
  ].filter(Boolean);

  const contactButtons = (
    <>
      {c.whatsapp && (
        <Button href={whatsappHref(c.whatsapp, waText)} target="_blank" rel="noopener noreferrer" variant="whatsapp" onClick={() => trackEvent(slug, 'whatsapp')} className="flex-1 px-3">
          <MessageCircle className="size-4.5" /> {tr('واتساب', 'WhatsApp')}
        </Button>
      )}
      {c.phone && (
        <Button href={telHref(c.phone)} variant="secondary" onClick={() => trackEvent(slug, 'call')} className="flex-1 px-3">
          <PhoneCall className="size-4.5" /> {tr('اتصال', 'Call')}
        </Button>
      )}
      {canRequest && (
        <Button onClick={() => setRequestOpen(true)} className="flex-1 px-3">
          <ClipboardList className="size-4.5" /> {tr('اطلب خدمة', 'Request')}
        </Button>
      )}
    </>
  );

  const stats = [
    c.ratingCount > 0 && [formatNumber(c.rating, locale), tr(`من ${arPlural(c.ratingCount, { one: 'تقييم واحد', two: 'تقييمين', few: 'تقييمات', many: 'تقييم' }, locale)}`, `from ${c.ratingCount} reviews`)],
    c.completedCount > 0 && [formatNumber(c.completedCount, locale), tr('طلب خلص عن طريق المنصة', 'jobs done on the platform')],
    c.yearsExperience > 0 && [formatNumber(c.yearsExperience, locale), tr(`${arCount(c.yearsExperience, 'سنة', 'سنوات')} خبرة`, 'years of experience')],
    data.offerings.length > 0 && [formatNumber(data.offerings.length, locale), tr('خدمة بأسعارها', 'priced services')],
  ].filter(Boolean);

  return (
    <div className="pb-28 lg:pb-0">
      {data.preview && (
        <div className="relative z-10 border-b border-amber-200 bg-amber-50">
          <div className="container-page flex items-center gap-2 py-2.5 text-[0.9375rem] text-amber-900">
            <Eye className="size-5 shrink-0" />
            {data.hiddenNoServices
              ? tr('معاينة: الصفحة مخفية عن الناس لأن الشركة ما تقدم أي خدمة حاليًا. أضف خدمة وحدة على الأقل وترجع تطلع.', 'Preview: this page is hidden because the company offers no services. Add at least one service to show it again.')
              : tr('معاينة: هذي الصفحة ما تطلع للناس لين تتحقق الإدارة من الشركة وتوافق عليها.', 'Preview: this page is not public until the company is verified and approved.')}
          </div>
        </div>
      )}

      {/* رأس الصفحة */}
      <section className={cx('page-top', !data.preview && 'under-header')}>
        <div className="street-grid" aria-hidden="true" />
        <div className="container-page relative pb-8 pt-6 sm:pt-8">
          <nav className="text-sm text-slate-500" aria-label={tr('مسار التنقل', 'Breadcrumb')}>
            <Link to="/" className="hover:text-brand-700">{tr('الرئيسية', 'Home')}</Link>
            <span className="mx-2" aria-hidden="true">{locale === 'ar' ? '‹' : '›'}</span>
            <Link to={city ? `/search?city=${city.slug}` : '/search'} className="hover:text-brand-700">{city ? tr(`شركات ${L(city)}`, `${L(city)} companies`) : tr('الشركات', 'Companies')}</Link>
          </nav>

          <div className="mt-5 flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div className="animate-rise flex items-start gap-4 sm:gap-5">
              <Avatar src={c.logo} name={c.name} size="size-20 sm:size-24" className="rounded-[24px] text-3xl shadow-[var(--shadow-float)] ring-4 ring-[var(--surface)]" />
              <div className="min-w-0">
                <h1 className="h-section">{c.name}</h1>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-[0.9375rem]">
                  {c.ratingCount > 0 ? (
                    <a href="#reviews" className="inline-flex items-center gap-1.5 rounded-full bg-[var(--surface)] px-3 py-1 ring-1 ring-[var(--line)] transition hover:ring-accent-400">
                      <StarIcon className="size-4 fill-accent-400 text-accent-400" />
                      <span className="font-bold tabular-nums text-slate-900">{formatNumber(c.rating, locale)}</span>
                      <span className="text-slate-500">({formatNumber(c.ratingCount, locale)})</span>
                    </a>
                  ) : (
                    <span className="rounded-full bg-[var(--surface)] px-3 py-1 text-sm text-slate-500 ring-1 ring-[var(--line)]">{tr('ما فيه تقييمات للحين', 'No reviews yet')}</span>
                  )}
                  <span className={cx('inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm font-semibold', data.openNow ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600')}>
                    {data.openNow ? <span className="live-dot bg-emerald-500! after:bg-emerald-500!" aria-hidden="true" /> : <Clock className="size-4" />}
                    {data.openNow ? tr('فاتحين الحين', 'Open now') : tr('مسكّرين الحين', 'Closed now')}
                  </span>
                  {data.specialHours && <span className="inline-flex items-center gap-1.5 rounded-full bg-accent-100 px-3 py-1 text-sm font-semibold text-ink-700"><Moon className="size-4" aria-hidden="true" /> {tr(`${data.specialHours.label === 'ramadan' ? 'دوام رمضان' : data.specialHours.label === 'eid' ? 'دوام العيد' : 'دوام خاص'}: ${data.specialHours.text} (${formatDate(data.specialHours.from, locale)} – ${formatDate(data.specialHours.to, locale)})`, `Special hours: ${data.specialHours.text}`)}</span>}
                  {c.pro && (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-600 px-3 py-1 text-sm font-bold text-white">
                      <Crown className="size-4" aria-hidden="true" /> {tr('شركة Pro', 'Pro company')}
                    </span>
                  )}
                  <WarrantyBadge days={c.warrantyDays} large />
                  {c.femaleTeam && <span className="inline-flex items-center gap-1.5 rounded-full bg-coral-50 px-3 py-1 text-sm font-bold text-coral-700"><Users className="size-4" aria-hidden="true" /> {tr('فريق نسائي', 'Female team')}</span>}
                  {c.fastReply && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[color-mix(in_oklab,var(--sun)_22%,var(--surface))] px-3 py-1 text-sm font-bold text-ink-700 ring-1 ring-[color-mix(in_oklab,var(--sun)_55%,transparent)]">
                      <Zap className="size-4 fill-[var(--sun)] text-amber-600" /> {tr('يرد خلال ساعة', 'Replies within an hour')}
                    </span>
                  )}
                  {city && (
                    <span className="inline-flex items-center gap-1 text-slate-600">
                      <MapPin className="size-4 text-slate-400" /> {L(city)}
                    </span>
                  )}
                  {c.yearsExperience > 0 && (
                    <span className="inline-flex items-center gap-1 text-slate-600">
                      <Award className="size-4 text-slate-400" /> {tr(`خبرة ${c.yearsExperience} سنة`, `${c.yearsExperience} years`)}
                    </span>
                  )}
                </div>
                <FeesNote className="mt-3" urgentFee={c.urgentFee} nightFee={c.nightFee} />
                <VerificationBadges company={c} className="mt-3" />
              </div>
            </div>

            <div className="animate-rise flex flex-wrap items-center gap-2" style={{ '--delay': '90ms' }}>
              <div className="hidden gap-2 lg:flex">{contactButtons}</div>
              {canSave && (
                <Button
                  variant={isFav ? 'danger-soft' : 'secondary'}
                  size="icon"
                  onClick={async (e) => {
                    e.currentTarget.classList.add('fav-clicked');
                    const next = await toggleFav(c.id, isFav);
                    if (next !== null) setFav(next);
                  }}
                  aria-pressed={isFav}
                  aria-label={isFav ? tr('محفوظة — يوصلك عروضها', 'Saved — you get its offers') : tr('احفظ وتابع عروضها', 'Save and follow offers')}
                  title={isFav ? tr('محفوظة — يوصلك عروضها', 'Saved — you get its offers') : tr('احفظ وتابع عروضها', 'Save and follow offers')}
                >
                  <Heart className={cx('size-4.5', isFav && 'fill-current')} />
                </Button>
              )}
              <Button
                variant="secondary"
                size="icon"
                onClick={async () => {
                  const done = await shareLink({ title: c.name, text: tr(`${c.name} على فزعة`, `${c.name} on Fazaa`), url: `/companies/${c.slug}` });
                  if (done === 'copied') toast.success(tr('نسخنا الرابط — الصقه لمن تبي', 'Link copied — paste it anywhere')); else if (done === 'failed') toast.error(tr('ما قدرنا ننسخ — انسخ الرابط من شريط المتصفح', "Couldn't copy — copy the link from the address bar"));
                }}
                aria-label={tr('شارك', 'Share')}
                title={tr('شارك', 'Share')}
              >
                <Share2 className="size-4.5" />
              </Button>
              {features?.reports !== false && !mini && (
                <Button variant="ghost" size="icon" onClick={() => setReport({ targetType: 'company' })} className="text-slate-500" aria-label={tr('بلّغ', 'Report')} title={tr('بلّغ', 'Report')}>
                  <Flag className="size-4.5" />
                </Button>
              )}
            </div>
          </div>

          {params.get('from') === 'campaign' && <CampaignMute companyId={c.id} />}
          {params.get('invite') === '1' && !user && (
            <p className="mt-4 flex flex-wrap items-center gap-2 rounded-2xl bg-brand-50 px-4 py-3 text-[0.9375rem] font-semibold text-brand-800 ring-1 ring-brand-100">
              🎁 {tr(`${c.name} عازمتك على فزعة — سجّل الحين وخذ 50 نقطة هدية`, `${c.name} invited you to Fazaa — sign up and get 50 points`)}
              <Link to={`/register?next=${encodeURIComponent(`/companies/${c.slug}`)}`} className="link">{tr('سجّل', 'Sign up')}</Link>
            </p>
          )}
          {stats.length > 0 && (
            <dl className={cx('animate-rise mt-7 grid gap-px overflow-hidden rounded-[20px] bg-[var(--line)] ring-1 ring-[var(--line)]', stats.length === 1 ? 'grid-cols-1' : 'grid-cols-2', { 3: 'sm:grid-cols-3', 4: 'sm:grid-cols-4' }[stats.length])} style={{ '--delay': '150ms' }}>
              {stats.map(([value, label], i) => (
                <div key={label} className={cx('bg-[var(--surface)] px-5 py-4', stats.length % 2 === 1 && i === stats.length - 1 && stats.length > 1 && 'max-sm:col-span-2')}>
                  <dt className="sr-only">{label}</dt>
                  <dd className="text-2xl font-extrabold tabular-nums text-ink-700">{value}</dd>
                  <dd className="text-sm text-slate-500">{label}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      </section>

      {c.vacationUntil && (
        <div className="container-page mt-4">
          <p className="flex flex-wrap items-center gap-2 rounded-[22px] bg-amber-50 px-4 py-3 text-[0.9375rem] text-amber-900 ring-1 ring-amber-200">
            <Palmtree className="size-5 shrink-0" />
            <b>{tr(`الشركة في إجازة لين ${formatDate(c.vacationUntil, locale)}`, `On vacation until ${formatDate(c.vacationUntil, locale)}`)}</b>
            <span>{c.vacationNote || tr('الطلبات موقفة لين ترجع. تقدر تحفظها وترجع لها بعدين.', 'Requests are paused until they return. Save them and come back later.')}</span>
          </p>
        </div>
      )}

      {/* تنقل سريع بين أقسام الصفحة */}
      <nav className="sticky top-[var(--header-h)] z-10 border-b border-[var(--line)] bg-[color-mix(in_oklab,var(--color-canvas)_97%,transparent)] lg:bg-[color-mix(in_oklab,var(--color-canvas)_88%,transparent)] lg:backdrop-blur" aria-label={tr('أقسام الصفحة', 'Page sections')}>
        <div className="container-page no-scrollbar flex gap-1 overflow-x-auto py-2">
          {sections.map(([id, label]) => (
            <a key={id} href={`#${id}`} className="shrink-0 rounded-full px-4 py-2 text-[0.9375rem] font-semibold text-slate-600 transition hover:bg-[var(--surface)] hover:text-slate-900">{label}</a>
          ))}
        </div>
      </nav>

      <div className="container-page grid grid-cols-[minmax(0,1fr)] gap-6 py-8 lg:grid-cols-[minmax(0,1fr)_350px] lg:gap-8">
        <div className="min-w-0 space-y-6">
          <section id="about" className="panel scroll-mt-36 p-5 sm:p-7">
            <h2 className="text-xl font-bold">{tr('عن الشركة', 'About')}</h2>
            <p className="mt-3 max-w-[70ch] whitespace-pre-line leading-relaxed text-slate-700">{localText(c, 'description', locale) || tr('الشركة ما أضافت وصف للحين.', 'No description yet.')}</p>
          </section>

          {grouped.length > 0 && (
            <section id="prices" className="panel scroll-mt-36 p-5 sm:p-7" data-reveal>
              <h2 className="text-xl font-bold">{tr('الخدمات والأسعار', 'Services & prices')}</h2>
              <div className="mt-5 space-y-6">
                {grouped.map(([serviceId, items]) => {
                  const svc = serviceById(serviceId);
                  return (
                    <div key={serviceId}>
                      <h3 className="mb-2 flex items-center gap-2.5 font-bold text-slate-900">
                        <span className="service-icon size-9! rounded-[11px]!"><Icon name={svc?.icon} className="size-4.5" /></span>
                        {svc ? L(svc) : L({ nameAr: items[0].serviceAr, nameEn: items[0].serviceEn })}
                      </h3>
                      <ul className="divide-y divide-[var(--line)] rounded-2xl border border-[var(--line)]">
                        {items.map((o) => (
                          <li key={o.id} className="flex flex-wrap items-start justify-between gap-x-6 gap-y-1.5 px-4 py-3.5">
                            <div className="min-w-0">
                              <p className="font-semibold text-slate-900">{o.title}</p>
                              {o.description && <p className="text-sm text-slate-600">{o.description}</p>}
                              {o.duration && <p className="mt-0.5 flex items-center gap-1 text-sm text-slate-500"><Clock className="size-3.5" />{o.duration}</p>}
                            </div>
                            <ul className="space-y-1.5 text-end">
                              {o.prices.map((p) => (
                                <li key={p.id}>
                                  <div className="flex flex-wrap items-center justify-end gap-2 whitespace-nowrap">
                                    {p.label && <span className="text-sm text-slate-500">{p.label}: </span>}
                                    <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-[0.9375rem] font-bold tabular-nums text-brand-800">{priceLabel(p, locale)}</span>
                                    {canRequest && p.instant && (
                                      <Button size="sm" onClick={() => setInstant({ o, p })} aria-label={tr(`احجز الحين ${[o.title, p.label].filter(Boolean).join(' — ')}`, `Book now ${o.title}`)}>
                                        <Zap className="size-4" aria-hidden="true" /> {tr('احجز الحين', 'Book now')}
                                      </Button>
                                    )}
                                    {canRequest && !p.instant && ['fixed', 'from'].includes(p.priceType) && (
                                      <Button size="sm" variant="soft" onClick={() => orderPackage(o, p)} aria-label={tr(`اطلب ${[o.title, p.label].filter(Boolean).join(' — ')}`, `Order ${o.title}`)}>
                                        <ShoppingBag className="size-4" /> {tr('اطلب', 'Order')}
                                      </Button>
                                    )}
                                  </div>
                                  {p.includes && (
                                    <p className="mt-1 flex items-start justify-end gap-1 text-sm text-slate-600 sm:max-w-xs sm:ms-auto">
                                      <Check className="mt-0.5 size-3.5 shrink-0 text-brand-600" /> {p.includes}
                                    </p>
                                  )}
                                </li>
                              ))}
                            </ul>
                          </li>
                        ))}
                      </ul>
                    </div>
                  );
                })}
                <p className="flex gap-2 rounded-2xl bg-accent-50 p-3.5 text-sm leading-relaxed text-accent-800">
                  <Info className="mt-0.5 size-4 shrink-0" />
                  {tr(
                    'الأسعار تقريبية، والسعر النهائي ممكن يختلف حسب حجم الشغل وحالته والموقع وقطع الغيار. اتفق مع الشركة على السعر النهائي قبل التنفيذ.',
                    'Prices are estimates. The final price depends on the job, its condition, location and parts — agree on it with the company before any work starts.'
                  )}
                </p>
              </div>
            </section>
          )}

          {data.offers?.length > 0 && <OffersBanner offers={data.offers} onOrder={canRequest ? orderOffer : null} />}
          {data.plans?.length > 0 && <PlanCards plans={data.plans} onSubscribe={canRequest ? orderPlan : null} />}

          <IntroVideo src={c.introVideo} />
          {data.gallery.length > 0 && <Gallery items={data.gallery} onOpen={setLightbox} />}

          <Reviews slug={slug} company={c} summary={data.reviewsSummary} onReport={setReport} />
          <CompanyFaqs faqs={c.faqs} />
        </div>

        <aside className="space-y-5 lg:sticky lg:top-[calc(var(--header-h)+4.5rem)] lg:self-start">
          <section className="panel p-5">
            <h2 className="mb-4 font-sans text-lg font-bold">{tr('تواصل مع الشركة', 'Contact the company')}</h2>
            {!c.phone && !c.whatsapp && !c.email && (
              // الأرقام مخفية (التواصل داخل فزعة): نشرح ليش ونفتح الطلب
              <div className="space-y-3">
                <p className="text-[0.9375rem] text-slate-600">{tr('اطلب الخدمة وكلّم الشركة من محادثة الطلب داخل فزعة — مبلغك محفوظ لين يخلص الشغل، والضمان يشتغل.', 'Request the service and chat with the company inside Fazaa — your payment is held until the job is done, and the guarantee applies.')}</p>
                {canRequest && <Button className="w-full" onClick={() => setRequestOpen(true)}>{tr('اطلب الخدمة', 'Request the service')}</Button>}
              </div>
            )}
            {c.phone && (
              <a href={telHref(c.phone)} onClick={() => trackEvent(slug, 'call')} className="flex items-center gap-3 rounded-2xl bg-[var(--mist)] p-3.5 transition hover:ring-1 hover:ring-brand-300">
                <span className="flex size-10 items-center justify-center rounded-xl bg-brand-600 text-white"><PhoneCall className="size-4.5" /></span>
                <span>
                  <span className="block text-xs text-slate-500">{tr('اتصل على', 'Call')}</span>
                  <bdi dir="ltr" className="block text-lg font-bold tabular-nums text-slate-900">{displayPhone(c.phone)}</bdi>
                </span>
              </a>
            )}
            <ul className="mt-3 space-y-1 text-[0.9375rem]">
              {c.whatsapp && (
                <li>
                  <a href={whatsappHref(c.whatsapp, waText)} target="_blank" rel="noopener noreferrer" onClick={() => trackEvent(slug, 'whatsapp')} className="flex items-center gap-2.5 rounded-xl px-2 py-2 transition hover:bg-slate-50 hover:text-brand-700">
                    <MessageCircle className="size-4.5 text-whatsapp" /> {tr('راسلهم واتساب', 'Message on WhatsApp')}
                  </a>
                </li>
              )}
              {c.email && (
                <li>
                  <a href={`mailto:${c.email}`} onClick={() => trackEvent(slug, 'email')} className="flex items-center gap-2.5 rounded-xl px-2 py-2 transition hover:bg-slate-50 hover:text-brand-700">
                    <Mail className="size-4.5 text-slate-400" /> <bdi className="truncate">{c.email}</bdi>
                  </a>
                </li>
              )}
              {c.website && (
                <li>
                  <a href={safeHref(c.website)} target="_blank" rel="noopener noreferrer nofollow" onClick={() => trackEvent(slug, 'website')} className="flex items-center gap-2.5 rounded-xl px-2 py-2 transition hover:bg-slate-50 hover:text-brand-700">
                    <Globe className="size-4.5 text-slate-400" /> {tr('الموقع الإلكتروني', 'Website')} <ExternalLink className="size-3.5" />
                  </a>
                </li>
              )}
              {Object.entries(c.socials || {}).map(([k, url]) => (
                <li key={k}>
                  <a href={safeHref(url)} target="_blank" rel="noopener noreferrer nofollow" className="flex items-center gap-2.5 rounded-xl px-2 py-2 capitalize transition hover:bg-slate-50 hover:text-brand-700">
                    <Globe className="size-4.5 text-slate-400" /> {k === 'x' ? 'X' : k} <ExternalLink className="size-3.5" />
                  </a>
                </li>
              ))}
            </ul>
          </section>

          <section className="panel p-5">
            <div className="mb-3 flex items-baseline justify-between">
              <h2 className="font-sans text-lg font-bold">{tr('ساعات العمل', 'Working hours')}</h2>
              <span className="text-xs text-slate-500">{tr('بتوقيت الرياض', 'Riyadh time')}</span>
            </div>
            <ul className="space-y-0.5 text-[0.9375rem]">
              {[0, 1, 2, 3, 4, 5, 6].map((d) => {
                const h = data.hours.find((x) => x.day === d);
                const today = d === todayIdx;
                return (
                  <li key={d} className={cx('flex items-center justify-between rounded-xl px-3 py-1.5', today && 'bg-brand-50 font-bold text-brand-800')}>
                    <span className="flex items-center gap-2">{tr(...DAYS[d])}{today && <span className="text-xs font-semibold text-brand-700">{tr('اليوم', 'Today')}</span>}</span>
                    <span className="tabular-nums">
                      {!h || h.isClosed ? (
                        <span className="text-slate-500">{tr('مسكّر', 'Closed')}</span>
                      ) : h.opens === '00:00' && h.closes === '24:00' ? (
                        tr('24 ساعة', '24 hours')
                      ) : (
                        <bdi>{formatTime(h.opens, locale)} – {formatTime(h.closes, locale)}</bdi>
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>

          {c.hasLocation && (
            <section className="panel overflow-hidden">
              <WhenVisible placeholder={<div className="h-48 bg-slate-100" />}>
                <Suspense fallback={<div className="h-48 animate-pulse bg-slate-100" />}>
                  <LocationMap lat={c.lat} lng={c.lng} label={c.name} className="fazaa-map h-48 w-full" />
                </Suspense>
              </WhenVisible>
              <a href={`https://www.google.com/maps?q=${c.lat},${c.lng}`} target="_blank" rel="noopener noreferrer" className="flex items-center justify-between gap-2 px-5 py-3 text-[0.9375rem] font-semibold text-brand-700 transition hover:bg-slate-50">
                <span className="flex items-center gap-2"><MapPin className="size-4.5" /> {tr('افتح الموقع في الخرائط', 'Open in Maps')}</span>
                <ExternalLink className="size-4" />
              </a>
            </section>
          )}

          <section className="panel p-5">
            <h2 className="mb-4 font-sans text-lg font-bold">{tr('بيانات الشركة', 'Company details')}</h2>
            <dl className="space-y-3 text-[0.9375rem]">
              {c.legalName && (
                <div>
                  <dt className="text-sm text-slate-500">{tr('الاسم الرسمي في السجل', 'Registered name')}</dt>
                  <dd className="font-medium">{c.legalName}</dd>
                </div>
              )}
              {c.kind === 'individual' ? (
                <div>
                  <dt className="text-sm text-slate-500">{tr('نوع الحساب', 'Account type')}</dt>
                  <dd className="font-medium">{tr('فني مستقل', 'Independent technician')}{c.identityVerified && <IdentityBadge className="ms-2" />}{c.freelanceDoc && <span className="text-slate-500"> · {tr('وثيقة عمل حر', 'Freelance doc')} <bdi dir="ltr">{c.freelanceDoc}</bdi></span>}</dd>
                </div>
              ) : (
                <div>
                  <dt className="text-sm text-slate-500">{tr('رقم السجل التجاري', 'CR number')}</dt>
                  <dd className="font-medium tabular-nums"><bdi>{c.crNumber}</bdi></dd>
                </div>
              )}
              {areaLines.length > 0 && (
                <div>
                  <dt className="text-sm text-slate-500">{tr('مناطق الخدمة', 'Service areas')}</dt>
                  <dd className="space-y-0.5 font-medium">{areaLines.map((line) => <p key={line}>{line}</p>)}</dd>
                </div>
              )}
              {c.address && (
                <div>
                  <dt className="text-sm text-slate-500">{tr('العنوان', 'Address')}</dt>
                  <dd className="font-medium">{c.address}</dd>
                </div>
              )}
              {c.foundedYear && (
                <div>
                  <dt className="text-sm text-slate-500">{tr('سنة التأسيس (كما ذكرتها الشركة)', 'Founded (as stated by the company)')}</dt>
                  <dd className="font-medium tabular-nums">{c.foundedYear}</dd>
                </div>
              )}
              {c.paymentMethods.length > 0 && (
                <div>
                  <dt className="mb-1 flex items-center gap-1 text-sm text-slate-500"><Wallet className="size-4" /> {tr('طرق الدفع', 'Payment methods')}</dt>
                  <dd className="flex flex-wrap gap-1.5">{c.paymentMethods.map((p) => <Badge key={p}>{tr(...(PAYMENT_LABELS[p] || [p, p]))}</Badge>)}</dd>
                </div>
              )}
              <div>
                <dt className="flex items-center gap-1 text-sm text-slate-500"><Calendar className="size-4" />{tr(`عضو في ${brandName} منذ`, `On ${brandName} since`)}</dt>
                <dd className="font-medium">{formatDate(c.joinedAt, locale, { day: undefined })}</dd>
              </div>
            </dl>
          </section>

          <ScoreBreakdown score={c.fazaaScore} parts={c.fazaaScoreParts} />
          <details className="panel group p-5">
            <summary className="flex cursor-pointer list-none items-center justify-between font-sans text-lg font-bold">
              {tr('وش تعني الشارات؟', 'What the badges mean')}
              <ChevronLeft className="size-5 text-slate-400 transition group-open:-rotate-90 ltr:rotate-180 ltr:group-open:rotate-90" />
            </summary>
            <div className="mt-4"><VerificationLegend company={c} /></div>
          </details>
        </aside>
      </div>

      {/* أزرار ثابتة أسفل الشاشة على الجوال (تُرسم في body حتى لا تتأثر بحركة دخول الصفحة) */}
      {createPortal(
        <div className="fixed inset-x-0 bottom-0 z-20 rounded-t-[26px] border-t border-[var(--line)] bg-[var(--surface)] px-3 pt-2.5 shadow-[0_-12px_30px_-18px_rgb(16_36_28/0.35)] safe-bottom lg:hidden">
          <div className="mx-auto flex max-w-xl items-center gap-2">
            {canRequest ? (
              <Button onClick={() => setRequestOpen(true)} size="lg" className="flex-1">
                <ClipboardList className="size-5" /> {tr('اطلب الخدمة', 'Request service')}
              </Button>
            ) : (
              <span className="min-w-0 flex-1 truncate ps-1 text-sm font-bold text-slate-800">{c.name}</span>
            )}
            {c.phone && (
              <Button href={telHref(c.phone)} variant="secondary" size="lg" onClick={() => trackEvent(slug, 'call')} className={canRequest ? 'px-4' : 'flex-1'} aria-label={tr('اتصال', 'Call')}>
                <PhoneCall className="size-5" /> {!canRequest && tr('اتصال', 'Call')}
              </Button>
            )}
            {c.whatsapp && (
              <Button href={whatsappHref(c.whatsapp, waText)} target="_blank" rel="noopener noreferrer" variant="whatsapp" size="lg" onClick={() => trackEvent(slug, 'whatsapp')} className="px-4" aria-label={tr('واتساب', 'WhatsApp')}>
                <MessageCircle className="size-5" />
              </Button>
            )}
          </div>
        </div>,
        document.body
      )}

      {canRequest && instant && <InstantBook company={c} offering={instant.o} price={instant.p} onClose={() => setInstant(null)} />}
      {canRequest && requestOpen && (
        <RequestModal
          open
          onClose={() => {
            setRequestOpen(false);
            setPackageOrder(null);
          }}
          company={c}
          offerings={data.offerings}
          initial={packageOrder || reorder}
        />
      )}
      <ReportModal open={!!report} onClose={() => setReport(null)} company={c} target={report} />
      <Lightbox
        items={data.gallery}
        index={lightbox}
        onClose={() => setLightbox(null)}
        onIndex={setLightbox}
        onReport={(id) => {
          setLightbox(null);
          setReport({ targetType: 'photo', photoId: id });
        }}
      />
      {!data.offerings.length && data.isOwner && (
        <div className="container-page">
          <EmptyState title={tr('أضف خدماتك', 'Add your services')} action={<Button to="/company/offerings">{tr('إدارة الخدمات', 'Manage services')}</Button>} />
        </div>
      )}
    </div>
  );
}
