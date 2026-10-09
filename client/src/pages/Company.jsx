import { useEffect, useMemo, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  BadgeCheck, PhoneCall, MessageCircle, MapPin, Heart, Flag, Clock, Globe, Mail, ClipboardList, Calendar,
  Award, Wallet, Info, Star as StarIcon, ExternalLink, Eye, CircleCheck,
} from 'lucide-react';
import { Alert, Avatar, Badge, Button, EmptyState, Modal, PageLoader, Pagination, Stars, cx } from '../components/ui.jsx';
import { trackEvent, useFavoriteToggle, VerificationBadges } from '../components/CompanyCard.jsx';
import { RequestModal, ReportModal } from '../components/CompanyModals.jsx';
import { SaduBand } from '../components/Logo.jsx';
import Icon from '../components/Icon.jsx';
import NotFound from './NotFound.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useCatalog, describeAreas } from '../lib/catalog.js';
import { useSite } from '../lib/site.jsx';
import { get } from '../lib/api.js';
import { DAYS, displayPhone, formatDate, formatNumber, formatTime, priceLabel, telHref, whatsappHref } from '../lib/format.js';
import { usePageTitle } from '../lib/usePageTitle.js';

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
    {
      on: company.crVerified,
      icon: BadgeCheck,
      title: tr('سجل تجاري موثّق', 'CR verified'),
      text: company.crVerified
        ? company.crVerifyMethod === 'wathq'
          ? tr('تم التحقق من السجل عبر منصة واثق الرسمية (وزارة التجارة).', 'Verified through the official Wathq platform (Ministry of Commerce).')
          : tr(`راجع فريق ${brandName} وثيقة السجل التجاري وطابقها مع بيانات الشركة.`, `The ${brandName} team reviewed the CR document against the company details.`)
        : tr('لم يتم التحقق من السجل التجاري بعد.', 'Commercial registration not verified yet.'),
    },
    {
      on: company.contactVerified,
      icon: PhoneCall,
      title: tr('تواصل موثّق', 'Contact verified'),
      text: company.contactVerified
        ? tr('تأكدنا أن رقم التواصل يعمل ويعود للشركة (رمز SMS أو اتصال من فريقنا).', 'We confirmed the contact number belongs to the company (SMS code or a call from our team).')
        : tr('لم يتم التحقق من رقم التواصل بعد.', 'Contact number not verified yet.'),
    },
    {
      on: company.verifiedReviews,
      icon: CircleCheck,
      title: tr('تقييمات عملاء موثّقة', 'Verified customer reviews'),
      text: tr(`كل تقييم مرتبط بطلب خدمة مكتمل عبر ${brandName}، ومرة واحدة لكل طلب.`, `Every review is tied to a completed request on ${brandName}, once per request.`),
    },
  ];
  return (
    <ul className="space-y-3">
      {items.map((it) => (
        <li key={it.title} className="flex gap-3">
          <span className={cx('flex size-9 shrink-0 items-center justify-center rounded-xl', it.on ? 'bg-brand-50 text-brand-600' : 'bg-slate-100 text-slate-400')}>
            <it.icon className="size-4.5" />
          </span>
          <div>
            <p className={cx('font-semibold', !it.on && 'text-slate-500')}>{it.title}</p>
            <p className="text-sm text-slate-600">{it.text}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

function Reviews({ slug, company, onReport }) {
  const { tr, L, locale } = useI18n();
  const { brandName } = useSite();
  const [page, setPage] = useState(1);
  const { data } = useQuery({ queryKey: ['reviews', slug, page], queryFn: () => get(`/companies/${slug}/reviews?page=${page}`) });
  const b = company.ratingBreakdown;
  const dist = company.ratingDistribution || {};

  return (
    <section id="reviews" className="card p-5 sm:p-6">
      <h2 className="text-xl">{tr('تقييمات العملاء', 'Customer reviews')}</h2>
      {company.ratingCount === 0 ? (
        <p className="mt-3 text-slate-600">{tr(`لا توجد تقييمات بعد. التقييمات تظهر فقط من عملاء أنجزوا طلبًا عبر ${brandName}.`, `No reviews yet. Only customers with completed requests on ${brandName} can review.`)}</p>
      ) : (
        <>
          <div className="mt-5 grid gap-6 sm:grid-cols-[180px_1fr_1fr]">
            <div className="text-center sm:text-start">
              <p className="font-display text-5xl font-bold text-ink-700 tabular-nums">{formatNumber(company.rating, locale)}</p>
              <Stars value={company.rating} size="size-5" className="mt-1" />
              <p className="mt-1 text-sm text-slate-600">{tr(`${formatNumber(company.ratingCount, locale)} تقييم موثّق`, `${company.ratingCount} verified reviews`)}</p>
            </div>
            <div className="space-y-1.5">
              {[5, 4, 3, 2, 1].map((s) => {
                const n = dist[s] || 0;
                const pct = company.ratingCount ? (n / company.ratingCount) * 100 : 0;
                return (
                  <div key={s} className="flex items-center gap-2 text-sm">
                    <span className="w-3 tabular-nums">{s}</span>
                    <StarIcon className="size-3.5 fill-accent-400 text-accent-400" />
                    <span className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                      <span className="block h-full rounded-full bg-accent-400" style={{ width: `${pct}%` }} />
                    </span>
                    <span className="w-6 text-end text-slate-500 tabular-nums">{n}</span>
                  </div>
                );
              })}
            </div>
            <dl className="grid grid-cols-2 gap-2 text-sm">
              {[
                ['quality', tr('جودة الخدمة', 'Quality')],
                ['punctuality', tr('الالتزام بالموعد', 'Punctuality')],
                ['conduct', tr('التعامل', 'Conduct')],
                ['value', tr('السعر مقابل الخدمة', 'Value for money')],
              ].map(([k, label]) => (
                <div key={k} className="rounded-xl bg-slate-50 p-2.5">
                  <dt className="text-slate-600">{label}</dt>
                  <dd className="font-bold tabular-nums">{b[k] != null ? formatNumber(b[k], locale) : '—'} / 5</dd>
                </div>
              ))}
            </dl>
          </div>
          <ul className="mt-6 divide-y divide-slate-100">
            {data?.reviews.map((r) => (
              <li key={r.id} className="py-4">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="font-semibold">{r.customerName}</span>
                  <Stars value={r.rating} />
                  <Badge tone="green" icon={BadgeCheck}>{tr('طلب مكتمل', 'Completed request')}</Badge>
                  <span className="text-sm text-slate-500">{L({ nameAr: r.serviceAr, nameEn: r.serviceEn })}</span>
                  <span className="text-sm text-slate-500">{formatDate(r.createdAt, locale)}</span>
                  <button type="button" onClick={() => onReport({ targetType: 'review', reviewId: r.id })} className="ms-auto rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600" aria-label={tr('الإبلاغ عن هذا التقييم', 'Report this review')}>
                    <Flag className="size-4" />
                  </button>
                </div>
                {r.comment && <p className="mt-2 whitespace-pre-line text-slate-700">{r.comment}</p>}
                {r.reply && (
                  <div className="mt-3 rounded-xl border-s-4 border-brand-300 bg-brand-50/60 p-3">
                    <p className="text-sm font-semibold text-brand-800">{tr('رد الشركة', 'Company reply')}</p>
                    <p className="mt-0.5 whitespace-pre-line text-[15px] text-slate-700">{r.reply}</p>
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

export default function CompanyPage() {
  const { slug } = useParams();
  const { tr, L, locale } = useI18n();
  const { cityById, serviceById } = useCatalog();
  const { brandName, features } = useSite();
  const { data, isLoading, error } = useQuery({ queryKey: ['company', slug], queryFn: () => get(`/companies/${slug}`) });
  const toggleFav = useFavoriteToggle();
  const [fav, setFav] = useState(null);
  const [requestOpen, setRequestOpen] = useState(false);
  const [report, setReport] = useState(null);
  const [lightbox, setLightbox] = useState(null);

  usePageTitle(data?.company.name);
  useEffect(() => {
    if (data && !data.preview) trackEvent(slug, 'view');
  }, [slug, !!data]); // eslint-disable-line react-hooks/exhaustive-deps

  const grouped = useMemo(() => {
    const map = new Map();
    for (const o of data?.offerings || []) {
      if (!map.has(o.serviceId)) map.set(o.serviceId, []);
      map.get(o.serviceId).push(o);
    }
    return [...map.entries()];
  }, [data]);

  if (isLoading) return <PageLoader />;
  if (error?.status === 404) return <NotFound />;
  if (error || !data) return <div className="container-page py-10"><Alert tone="error">{tr('تعذر تحميل صفحة الشركة.', 'Could not load this company.')}</Alert></div>;

  const c = data.company;
  const isFav = fav ?? data.isFavorite;
  const city = cityById(c.cityId);
  const areaLines = describeAreas(c.areas, cityById, L, tr);
  const todayIdx = new Date().getDay();
  const waText = tr(`مرحبًا ${c.name}، وصلت لكم عبر منصة ${brandName}.`, `Hello ${c.name}, I found you on ${brandName}.`);
  const canRequest = features?.serviceRequests !== false && c.acceptsRequests && data.offerings.length > 0 && !data.preview;

  const contactButtons = (
    <>
      {c.phone && (
        <Button href={telHref(c.phone)} variant="secondary" onClick={() => trackEvent(slug, 'call')} className="flex-1 px-2.5">
          <PhoneCall className="size-4.5" /> {tr('اتصال', 'Call')}
        </Button>
      )}
      {c.whatsapp && (
        <Button href={whatsappHref(c.whatsapp, waText)} target="_blank" rel="noopener noreferrer" variant="whatsapp" onClick={() => trackEvent(slug, 'whatsapp')} className="flex-1 px-2.5">
          <MessageCircle className="size-4.5" /> {tr('واتساب', 'WhatsApp')}
        </Button>
      )}
      {canRequest && (
        <Button onClick={() => setRequestOpen(true)} className="flex-1 px-2.5">
          <ClipboardList className="size-4.5" /> {tr('طلب خدمة', 'Request')}
        </Button>
      )}
    </>
  );

  return (
    <div className="pb-28 lg:pb-0">
      {data.preview && (
        <div className="border-b border-amber-200 bg-amber-50">
          <div className="container-page flex items-center gap-2 py-2.5 text-[15px] text-amber-900">
            <Eye className="size-5" />
            {tr('معاينة: هذه الصفحة غير ظاهرة للعامة حتى تتحقق الإدارة من الشركة وتوافق عليها.', 'Preview: this page is not public until the company is verified and approved.')}
          </div>
        </div>
      )}

      <div className="container-page py-6 sm:py-8">
        <nav className="mb-4 text-sm text-slate-500" aria-label={tr('مسار التنقل', 'Breadcrumb')}>
          <Link to="/" className="hover:text-brand-700">{tr('الرئيسية', 'Home')}</Link>
          <span className="mx-2" aria-hidden="true">{locale === 'ar' ? '‹' : '›'}</span>
          <Link to={city ? `/search?city=${city.slug}` : '/search'} className="hover:text-brand-700">{city ? tr(`شركات ${L(city)}`, `${L(city)} companies`) : tr('الشركات', 'Companies')}</Link>
        </nav>

        {/* رأس الصفحة */}
        <section className="card overflow-hidden">
          <SaduBand className="h-3" />
          <div className="p-5 sm:p-7">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
              <Avatar src={c.logo} name={c.name} size="size-20 sm:size-24" className="text-3xl" />
              <div className="min-w-0 flex-1">
                <h1 className="text-2xl sm:text-3xl">{c.name}</h1>
                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-[15px]">
                  {c.ratingCount > 0 ? (
                    <a href="#reviews" className="flex items-center gap-1.5">
                      <Stars value={c.rating} />
                      <span className="font-bold tabular-nums">{formatNumber(c.rating, locale)} / 5</span>
                      <span className="text-slate-500">({tr(`${formatNumber(c.ratingCount, locale)} تقييم`, `${c.ratingCount} reviews`)})</span>
                    </a>
                  ) : (
                    <span className="text-slate-500">{tr('لا توجد تقييمات بعد', 'No reviews yet')}</span>
                  )}
                  {city && (
                    <span className="flex items-center gap-1 text-slate-600">
                      <MapPin className="size-4" /> {L(city)}
                    </span>
                  )}
                  <span className={cx('flex items-center gap-1 font-medium', data.openNow ? 'text-emerald-700' : 'text-slate-500')}>
                    <Clock className="size-4" /> {data.openNow ? tr('مفتوح الآن', 'Open now') : tr('مغلق الآن', 'Closed now')}
                  </span>
                  {c.yearsExperience > 0 && (
                    <span className="flex items-center gap-1 text-slate-600">
                      <Award className="size-4" /> {tr(`خبرة ${c.yearsExperience} سنة`, `${c.yearsExperience} years experience`)}
                    </span>
                  )}
                </div>
                <VerificationBadges company={c} className="mt-3" />
              </div>
              <div className="flex gap-2 sm:flex-col">
                <Button
                  variant={isFav ? 'danger-soft' : 'secondary'}
                  onClick={async () => {
                    const next = await toggleFav(c.id, isFav);
                    if (next !== null) setFav(next);
                  }}
                  aria-pressed={isFav}
                >
                  <Heart className={cx('size-4.5', isFav && 'fill-current')} /> {isFav ? tr('محفوظة', 'Saved') : tr('حفظ', 'Save')}
                </Button>
                {features?.reports !== false && (
                  <Button variant="ghost" onClick={() => setReport({ targetType: 'company' })} className="text-slate-500">
                    <Flag className="size-4.5" /> {tr('إبلاغ', 'Report')}
                  </Button>
                )}
              </div>
            </div>
            <div id="contact" className="mt-6 hidden gap-2 border-t border-slate-100 pt-5 lg:flex">{contactButtons}</div>
          </div>
        </section>

        <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="min-w-0 space-y-6">
            <section className="card p-5 sm:p-6">
              <h2 className="text-xl">{tr('عن الشركة', 'About')}</h2>
              <p className="mt-3 whitespace-pre-line text-slate-700">{c.description || tr('لم تضف الشركة وصفًا بعد.', 'No description yet.')}</p>
            </section>

            <section className="card p-5 sm:p-6" aria-labelledby="prices">
              <h2 id="prices" className="text-xl">{tr('الخدمات والأسعار', 'Services & prices')}</h2>
              {grouped.length === 0 ? (
                <p className="mt-3 text-slate-600">{tr('لم تُضف الشركة خدمات بعد.', 'No services listed yet.')}</p>
              ) : (
                <div className="mt-4 space-y-5">
                  {grouped.map(([serviceId, items]) => {
                    const svc = serviceById(serviceId);
                    return (
                      <div key={serviceId}>
                        <h3 className="mb-2 flex items-center gap-2 font-bold text-brand-800">
                          <Icon name={svc?.icon} className="size-4.5" /> {svc ? L(svc) : L({ nameAr: items[0].serviceAr, nameEn: items[0].serviceEn })}
                        </h3>
                        <div className="overflow-hidden rounded-xl border border-slate-200">
                          <table className="w-full text-[15px]">
                            <thead className="bg-slate-50 text-sm text-slate-600">
                              <tr>
                                <th className="px-4 py-2.5 text-start font-semibold">{tr('الخدمة', 'Service')}</th>
                                <th className="px-4 py-2.5 text-end font-semibold">{tr('السعر التقديري', 'Estimated price')}</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {items.map((o) => (
                                <tr key={o.id}>
                                  <td className="px-4 py-3 align-top">
                                    <p className="font-medium text-slate-900">{o.title}</p>
                                    {o.description && <p className="text-sm text-slate-600">{o.description}</p>}
                                    {o.duration && <p className="mt-0.5 text-sm text-slate-500"><Clock className="me-1 inline size-3.5" />{o.duration}</p>}
                                  </td>
                                  <td className="px-4 py-3 text-end align-top">
                                    <ul className="space-y-0.5">
                                      {o.prices.map((p) => (
                                        <li key={p.id} className="sm:whitespace-nowrap">
                                          {p.label && <span className="text-sm text-slate-500">{p.label}: </span>}
                                          <span className="font-bold text-slate-900">{priceLabel(p, locale)}</span>
                                        </li>
                                      ))}
                                    </ul>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    );
                  })}
                  <p className="flex gap-2 rounded-xl bg-accent-50 p-3 text-sm text-accent-800">
                    <Info className="mt-0.5 size-4 shrink-0" />
                    {tr(
                      'الأسعار تقديرية وقد يختلف السعر النهائي حسب حجم العمل وحالته والموقع وقطع الغيار. اتفق مع الشركة على السعر النهائي قبل التنفيذ.',
                      'Prices are estimates; the final price may vary depending on the job, its condition, location and parts. Agree on the final price with the company before work starts.'
                    )}
                  </p>
                </div>
              )}
            </section>

            {data.gallery.length > 0 && (
              <section className="card p-5 sm:p-6">
                <h2 className="text-xl">{tr('معرض الأعمال', 'Portfolio')}</h2>
                <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {data.gallery.map((g) => (
                    <button key={g.id} type="button" onClick={() => setLightbox(g)} className="group relative aspect-square overflow-hidden rounded-xl bg-slate-100">
                      <img src={g.url} alt={g.caption || ''} loading="lazy" className="size-full object-cover transition duration-300 group-hover:scale-105" />
                      {g.kind !== 'work' && (
                        <span className="absolute start-2 top-2 rounded-full bg-ink-700/80 px-2 py-0.5 text-xs font-semibold text-white">
                          {g.kind === 'before' ? tr('قبل', 'Before') : tr('بعد', 'After')}
                        </span>
                      )}
                      {g.caption && <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-ink-900/80 to-transparent p-2 text-start text-sm text-white">{g.caption}</span>}
                    </button>
                  ))}
                </div>
              </section>
            )}

            <Reviews slug={slug} company={c} onReport={setReport} />
          </div>

          <aside className="space-y-6">
            <section className="card p-5">
              <h2 className="mb-4 font-sans text-lg font-bold">{tr('ماذا تعني الشارات؟', 'What the badges mean')}</h2>
              <VerificationLegend company={c} />
            </section>

            <section className="card p-5">
              <h2 className="mb-4 font-sans text-lg font-bold">{tr('بيانات الشركة', 'Company details')}</h2>
              <dl className="space-y-3 text-[15px]">
                {c.legalName && (
                  <div>
                    <dt className="text-sm text-slate-500">{tr('الاسم الرسمي في السجل', 'Registered name')}</dt>
                    <dd className="font-medium">{c.legalName}</dd>
                  </div>
                )}
                <div>
                  <dt className="text-sm text-slate-500">{tr('رقم السجل التجاري', 'CR number')}</dt>
                  <dd className="font-medium tabular-nums"><bdi>{c.crNumber}</bdi></dd>
                </div>
                {areaLines.length > 0 && (
                  <div>
                    <dt className="text-sm text-slate-500">{tr('مناطق الخدمة', 'Service areas')}</dt>
                    <dd className="space-y-0.5 font-medium">
                      {areaLines.map((line) => <p key={line}>{line}</p>)}
                    </dd>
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
                {c.completedCount > 0 && (
                  <div>
                    <dt className="text-sm text-slate-500">{tr('طلبات منجزة عبر المنصة', 'Requests completed on the platform')}</dt>
                    <dd className="font-medium tabular-nums">{formatNumber(c.completedCount, locale)}</dd>
                  </div>
                )}
                {c.paymentMethods.length > 0 && (
                  <div>
                    <dt className="mb-1 flex items-center gap-1 text-sm text-slate-500"><Wallet className="size-4" /> {tr('طرق الدفع', 'Payment methods')}</dt>
                    <dd className="flex flex-wrap gap-1.5">
                      {c.paymentMethods.map((p) => <Badge key={p}>{tr(...(PAYMENT_LABELS[p] || [p, p]))}</Badge>)}
                    </dd>
                  </div>
                )}
                <div>
                  <dt className="text-sm text-slate-500"><Calendar className="me-1 inline size-4" />{tr(`عضو في ${brandName} منذ`, `On ${brandName} since`)}</dt>
                  <dd className="font-medium">{formatDate(c.joinedAt, locale, { day: undefined })}</dd>
                </div>
              </dl>
            </section>

            <section className="card p-5">
              <h2 className="mb-1 font-sans text-lg font-bold">{tr('ساعات العمل', 'Working hours')}</h2>
              <p className="mb-3 text-xs text-slate-500">{tr('بتوقيت الرياض', 'Riyadh time')}</p>
              <table className="w-full text-[15px]">
                <tbody>
                  {[0, 1, 2, 3, 4, 5, 6].map((d) => {
                    const h = data.hours.find((x) => x.day === d);
                    return (
                      <tr key={d} className={cx(d === todayIdx && 'font-bold text-brand-800')}>
                        <td className="py-1.5">{tr(...DAYS[d])}</td>
                        <td className="py-1.5 text-end tabular-nums">
                          {!h || h.isClosed ? (
                            <span className="text-slate-400">{tr('مغلق', 'Closed')}</span>
                          ) : h.opens === '00:00' && h.closes === '24:00' ? (
                            tr('24 ساعة', '24 hours')
                          ) : (
                            <bdi>{formatTime(h.opens, locale)} – {formatTime(h.closes, locale)}</bdi>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </section>

            <section className="card p-5">
              <h2 className="mb-3 font-sans text-lg font-bold">{tr('وسائل التواصل', 'Contact')}</h2>
              <ul className="space-y-2.5 text-[15px]">
                {c.phone && (
                  <li>
                    <a href={telHref(c.phone)} onClick={() => trackEvent(slug, 'call')} className="flex items-center gap-2 hover:text-brand-700">
                      <PhoneCall className="size-4.5 text-slate-400" /> <bdi dir="ltr">{displayPhone(c.phone)}</bdi>
                    </a>
                  </li>
                )}
                {c.whatsapp && (
                  <li>
                    <a href={whatsappHref(c.whatsapp, waText)} target="_blank" rel="noopener noreferrer" onClick={() => trackEvent(slug, 'whatsapp')} className="flex items-center gap-2 hover:text-brand-700">
                      <MessageCircle className="size-4.5 text-slate-400" /> {tr('واتساب', 'WhatsApp')}
                    </a>
                  </li>
                )}
                {c.email && (
                  <li>
                    <a href={`mailto:${c.email}`} onClick={() => trackEvent(slug, 'email')} className="flex items-center gap-2 hover:text-brand-700">
                      <Mail className="size-4.5 text-slate-400" /> <bdi className="truncate">{c.email}</bdi>
                    </a>
                  </li>
                )}
                {c.website && (
                  <li>
                    <a href={c.website} target="_blank" rel="noopener noreferrer nofollow" onClick={() => trackEvent(slug, 'website')} className="flex items-center gap-2 hover:text-brand-700">
                      <Globe className="size-4.5 text-slate-400" /> {tr('الموقع الإلكتروني', 'Website')} <ExternalLink className="size-3.5" />
                    </a>
                  </li>
                )}
                {c.hasLocation && (
                  <li>
                    <a href={`https://www.google.com/maps?q=${c.lat},${c.lng}`} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 hover:text-brand-700">
                      <MapPin className="size-4.5 text-slate-400" /> {tr('الموقع على الخريطة', 'View on map')} <ExternalLink className="size-3.5" />
                    </a>
                  </li>
                )}
                {Object.entries(c.socials || {}).map(([k, url]) => (
                  <li key={k}>
                    <a href={url} target="_blank" rel="noopener noreferrer nofollow" className="flex items-center gap-2 capitalize hover:text-brand-700">
                      <Globe className="size-4.5 text-slate-400" /> {k === 'x' ? 'X' : k} <ExternalLink className="size-3.5" />
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          </aside>
        </div>
      </div>

      {/* أزرار ثابتة أسفل الشاشة على الجوال */}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white/95 px-4 pt-3 backdrop-blur safe-bottom lg:hidden">
        <div className="mx-auto flex max-w-xl gap-2">{contactButtons}</div>
      </div>

      {canRequest && requestOpen && <RequestModal open onClose={() => setRequestOpen(false)} company={c} offerings={data.offerings} />}
      <ReportModal open={!!report} onClose={() => setReport(null)} company={c} target={report} />
      <Modal open={!!lightbox} onClose={() => setLightbox(null)} title={lightbox?.caption || tr('معرض الأعمال', 'Portfolio')} size="max-w-4xl"
        footer={lightbox && features?.reports !== false && (
          <Button variant="ghost" size="sm" className="text-slate-500" onClick={() => { const id = lightbox.id; setLightbox(null); setReport({ targetType: 'photo', photoId: id }); }}>
            <Flag className="size-4" /> {tr('الإبلاغ عن هذه الصورة', 'Report this photo')}
          </Button>
        )}
      >
        {lightbox && <img src={lightbox.url} alt={lightbox.caption || ''} className="mx-auto max-h-[75vh] rounded-xl" />}
      </Modal>
      {!data.offerings.length && data.isOwner && (
        <div className="container-page">
          <EmptyState title={tr('أضف خدماتك', 'Add your services')} action={<Button to="/company/offerings">{tr('إدارة الخدمات', 'Manage services')}</Button>} />
        </div>
      )}
    </div>
  );
}
