import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Crown, Heart, MapPin, BadgeCheck, PhoneCall, MessageCircle, Sparkle, CircleCheck, Star, FileText, Scale, Check, Zap, Palmtree, Wrench, Moon, Users } from 'lucide-react';
import Icon from './Icon.jsx';
import { Avatar, Badge, Button, cx } from './ui.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useAuth } from '../lib/auth.jsx';
import { useCatalog } from '../lib/catalog.js';
import { useSite } from '../lib/site.jsx';
import { useToast } from '../lib/toast.jsx';
import { api } from '../lib/api.js';
import { errorMessage } from '../lib/messages.js';
import { arCount, formatNumber, formatPrice, whatsappHref, telHref, formatDate } from '../lib/format.js';
import { useCompare, COMPARE_MAX } from '../lib/compare.js';
import { ScoreBadge } from './FazaaScore.jsx';
import WarrantyBadge from './WarrantyBadge.jsx';
import { OfferBadge } from './Offers.jsx';

const SLOT_NAMES = { morning: ['الصبح', 'morning'], afternoon: ['العصر', 'afternoon'], evening: ['المسا', 'evening'] };
/** "أقرب موعد: اليوم العصر" / "بكرة الصبح" / "الخميس المسا" */
function earliestText({ date, time }, tr, locale) {
  const today = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);
  const tomorrow = new Date(Date.now() + 27 * 3600_000).toISOString().slice(0, 10);
  const slot = SLOT_NAMES[time] || ['', ''];
  const day = date === today ? tr('اليوم', 'today') : date === tomorrow ? tr('بكرة', 'tomorrow') : new Date(`${date}T12:00:00+03:00`).toLocaleDateString(locale === 'ar' ? 'ar-SA-u-ca-gregory' : 'en', { weekday: 'long' });
  return tr(`أقرب موعد: ${day} ${slot[0]}`, `Next: ${day} ${slot[1]}`);
}

/** حفظ الشركات للعملاء فقط (والزائر يُطلب منه الدخول) — حساب الشركة أو الإدارة لا يحفظ شركات */
export function useCanSave() {
  const { user } = useAuth();
  return !user || user.role === 'customer';
}

export function useFavoriteToggle() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const qc = useQueryClient();
  const toast = useToast();
  const { tr, locale } = useI18n();

  return async (companyId, isFav) => {
    if (!user) {
      navigate(`/login?next=${encodeURIComponent(location.pathname + location.search)}`);
      return null;
    }
    try {
      await api(`/me/favorites/${companyId}`, { method: isFav ? 'DELETE' : 'PUT' });
      qc.invalidateQueries({ queryKey: ['favorites'] });
      toast.success(isFav ? tr('شلناها من المحفوظة', 'Removed from saved') : tr('انحفظت في شركاتي المحفوظة', 'Saved to your list'));
      return !isFav;
    } catch (err) {
      toast.error(errorMessage(err, locale));
      return null;
    }
  };
}

export function trackEvent(slug, type) {
  // لا ننتظر الرد؛ التتبع لا يؤثر على تجربة المستخدم
  api(`/companies/${slug}/events`, { method: 'POST', body: { type } }).catch(() => {});
}

/** شارات التحقق — لا تظهر أي شارة إلا إذا تم التحقق فعليًا في الخادم */
export function VerificationBadges({ company: c, className }) {
  const { tr } = useI18n();
  return (
    <div className={cx('flex flex-wrap gap-1.5', className)}>
      {c.kind === 'individual' && <Badge tone="amber" icon={Wrench}>{tr('فني مستقل', 'Independent technician')}</Badge>}
      {c.crVerified && <Badge tone="green" icon={BadgeCheck}>{tr('سجل تجاري موثّق', 'CR verified')}</Badge>}
      {c.contactVerified && <Badge tone="brand" icon={PhoneCall}>{tr('تواصل موثّق', 'Contact verified')}</Badge>}
      {(c.verifiedReviews ?? c.ratingCount > 0) && <Badge tone="amber" icon={CircleCheck}>{tr('تقييمات عملاء موثّقة', 'Verified customer reviews')}</Badge>}
    </div>
  );
}

/**
 * بطاقة شركة في نتائج البحث والرئيسية: البطاقة كلها تفتح صفحة الشركة (رابط الاسم ممدود على البطاقة)،
 * وأزرار الحفظ والواتساب والاتصال فوقه وتعمل لوحدها.
 */
export default function CompanyCard({ company: c, comparable = false }) {
  const { tr, L, locale } = useI18n();
  const qc = useQueryClient();
  const { cityById } = useCatalog();
  const { brandName } = useSite();
  const toggleFav = useFavoriteToggle();
  const canSave = useCanSave();
  const [fav, setFav] = useState(!!c.isFavorite);
  const city = cityById(c.cityId);
  const contact = c.whatsapp || c.phone;
  const years = c.foundedYear ? new Date().getFullYear() - c.foundedYear : 0;
  const compare = useCompare();
  const toast = useToast();
  const inCompare = comparable && compare.has(c.slug);

  return (
    <article className={cx('panel spot group relative isolate flex h-full flex-col p-4 transition duration-300 hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-[var(--shadow-lift)] sm:p-5', c.featured && 'ring-1 ring-accent-400')}>
      <div className="flex items-start gap-3.5">
        <Avatar src={c.logo} name={c.name} size="size-14" className="rounded-2xl" />
        <div className="min-w-0 flex-1">
          {c.featured && (
            <p className="mb-0.5 flex items-center gap-1 text-xs font-bold text-accent-800">
              <Sparkle className="size-3.5 fill-accent-400 text-accent-500" aria-hidden="true" />
              {tr('شركة مميزة (Pro)', 'Featured (Pro)')}
            </p>
          )}
          <h3 className="text-[1.0625rem] font-bold leading-snug">
            <Link to={`/companies/${c.slug}`} onPointerDown={() => qc.prefetchQuery({ queryKey: ['company', c.slug], queryFn: () => api(`/companies/${c.slug}`) })} className="outline-none after:absolute after:inset-0 after:rounded-[inherit] after:content-[''] focus-visible:after:ring-4 focus-visible:after:ring-brand-200 group-hover:text-brand-700">
              {c.name}
            </Link>
          </h3>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-600">
            {c.ratingCount > 0 ? (
              <span className="inline-flex items-center gap-1">
                <Star className="size-4 fill-accent-400 text-accent-400" aria-hidden="true" />
                <span className="font-bold tabular-nums text-slate-900">{formatNumber(c.rating, locale)}</span>
                <span className="text-slate-500">({formatNumber(c.ratingCount, locale)})</span>
              </span>
            ) : (
              <span className="text-slate-500">{tr('ما فيه تقييمات للحين', 'No reviews yet')}</span>
            )}
            <ScoreBadge score={c.fazaaScore} />
            {c.instant && (
              <span className="inline-flex items-center gap-1 rounded-full bg-accent-100 px-2 py-0.5 text-xs font-bold text-ink-700" title={tr('تقدر تحجز موعد متأكد على طول', 'Book a confirmed visit right away')}>
                <Zap className="size-3.5" aria-hidden="true" /> {c.earliest ? earliestText(c.earliest, tr, locale) : tr('حجز فوري', 'Instant')}
              </span>
            )}
            <WarrantyBadge days={c.warrantyDays} />
            {c.femaleTeam && <span className="inline-flex items-center gap-1 rounded-full bg-coral-50 px-2 py-0.5 text-xs font-bold text-coral-700"><Users className="size-3.5" aria-hidden="true" /> {tr('فريق نسائي', 'Female team')}</span>}
            {c.specialHours?.current && <span className="inline-flex items-center gap-1 rounded-full bg-accent-100 px-2 py-0.5 text-xs font-bold text-ink-700" title={c.specialHours.text}><Moon className="size-3.5" aria-hidden="true" /> {c.specialHours.text}</span>}
            <OfferBadge offer={c.offer} />
            {c.pro && (
              <span className="inline-flex items-center gap-1 rounded-full bg-brand-600 px-2 py-0.5 text-xs font-bold text-white" title="شركة مشتركة في فزعة Pro">
                <Crown className="size-3.5" aria-hidden="true" /> Pro
              </span>
            )}
            {c.fastReply && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[color-mix(in_oklab,var(--sun)_22%,var(--surface))] px-2 py-0.5 text-xs font-bold text-ink-700">
                <Zap className="size-3.5 fill-[var(--sun)] text-amber-600" aria-hidden="true" /> {tr('يرد خلال ساعة', 'Replies in 1h')}
              </span>
            )}
            {city && (
              <span className="inline-flex items-center gap-1">
                <MapPin className="size-3.5 text-slate-400" aria-hidden="true" /> {L(city)}
                {c.distanceKm != null && (
                  <span className="text-slate-500" title={c.distanceApprox ? tr('تقريبية: من وسط مدينة الشركة', 'Approximate: from the city center') : undefined}>
                    {/* أقل من كيلو: «قريب منك» بدل «≈ 0 كم» */}
                    · {c.distanceKm < 1 ? tr('قريب منك', 'Nearby') : <>{c.distanceApprox ? '≈ ' : ''}{formatNumber(c.distanceKm, locale)} {tr('كم', 'km')}</>}
                  </span>
                )}
              </span>
            )}
          </div>
        </div>
        {canSave && (
          <button
            type="button"
            onClick={async (e) => {
              e.currentTarget.classList.add('fav-clicked');
              const next = await toggleFav(c.id, fav);
              if (next !== null) setFav(next);
            }}
            className={cx('relative z-10 rounded-full p-2 transition', fav ? 'text-coral-500 hover:bg-coral-50' : 'text-slate-400 hover:bg-slate-100 hover:text-slate-600')}
            aria-pressed={fav}
            aria-label={fav ? tr('شيلها من المحفوظة', 'Unsave') : tr('حفظ', 'Save')}
          >
            <Heart className={cx('size-5', fav && 'fill-current')} />
          </button>
        )}
      </div>

      {c.vacationUntil && (
        <p className="mt-3 flex items-center gap-1.5 rounded-xl bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-900">
          <Palmtree className="size-4 shrink-0" aria-hidden="true" /> {tr(`في إجازة لين ${formatDate(c.vacationUntil, locale, { year: undefined })}`, `On vacation until ${formatDate(c.vacationUntil, locale, { year: undefined })}`)}
        </p>
      )}
      {/* الفني المستقل: بدل السجل التجاري — جواله موثّق */}
      {c.kind === 'individual' && (
        <p className="mt-3.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-600">
          <Wrench className="size-4 shrink-0 text-slate-400" aria-hidden="true" />
          {tr('فني مستقل — يشتغل لحاله', 'Independent technician — works on their own')}
          {c.contactVerified && (
            <span className="ms-auto inline-flex items-center gap-1 text-xs font-bold text-emerald-700">
              <BadgeCheck className="size-4" aria-hidden="true" /> {tr('جوال موثّق', 'Verified mobile')}
            </span>
          )}
        </p>
      )}
      {/* رقم السجل التجاري ظاهر في البطاقة نفسها (الصور والتفاصيل في صفحة الشركة) */}
      {c.kind !== 'individual' && c.crNumber && (
        <p className="mt-3.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-600">
          <FileText className="size-4 shrink-0 text-slate-400" aria-hidden="true" />
          {tr('السجل التجاري', 'CR number')}
          <bdi className="font-bold tabular-nums tracking-wide text-slate-800">{c.crNumber}</bdi>
          {c.crVerified && (
            <span className="ms-auto inline-flex items-center gap-1 text-xs font-bold text-emerald-700">
              <BadgeCheck className="size-4" aria-hidden="true" /> {tr('موثّق', 'Verified')}
            </span>
          )}
        </p>
      )}

      {c.description && <p className="mt-3 line-clamp-3 text-[0.9375rem] leading-relaxed text-slate-600">{c.description}</p>}

      {c.services?.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-1.5" aria-label={tr('خدمات الشركة', 'Services')}>
          {c.services.slice(0, 3).map((s) => (
            <li key={s.slug} className="inline-flex items-center gap-1 rounded-full bg-brand-50/70 px-2.5 py-1 text-xs font-semibold text-slate-700 ring-1 ring-brand-100">
              <Icon name={s.icon} className="size-3.5 text-brand-600" /> {L(s)}
            </li>
          ))}
          {c.services.length > 3 && <li className="px-1.5 py-1 text-xs font-semibold text-slate-500">+{c.services.length - 3}</li>}
        </ul>
      )}

      {/* باقي الشارات (السجل ظاهر فوق مع رقمه) */}
      {(c.contactVerified || c.ratingCount > 0) && <VerificationBadges company={{ ...c, crVerified: false }} className="mt-3" />}

      <div className="mt-auto flex flex-wrap items-center gap-2 pt-4">
        <div className="me-auto flex flex-wrap items-center gap-2 text-sm">
          {c.priceFrom != null && (
            <span className="rounded-full bg-brand-50 px-3 py-1 font-bold text-brand-800">
              {tr('يبدأ من', 'From')} {formatPrice(c.priceFrom, locale)}
            </span>
          )}
          {c.openNow && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-700">
              <span className="size-1.5 rounded-full bg-emerald-500" aria-hidden="true" /> {tr('فاتحين الحين', 'Open now')}
            </span>
          )}
          {years > 1 && <span className="text-slate-500">{tr(`${years} ${arCount(years, 'سنة', 'سنوات')} خبرة`, `${years} yrs`)}</span>}
        </div>
        {comparable && (
          <button
            type="button"
            onClick={() => {
              if (!compare.toggle(c)) toast.error(tr(`تقدر تقارن ${COMPARE_MAX} شركات بالكثير`, `You can compare up to ${COMPARE_MAX} companies`));
            }}
            aria-pressed={inCompare}
            className={cx('relative z-10 inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-sm font-semibold ring-1 transition', inCompare ? 'bg-brand-600 text-white ring-brand-600' : 'text-slate-700 ring-[var(--line)] hover:bg-brand-50 hover:text-brand-800')}
          >
            {inCompare ? <Check className="size-4" /> : <Scale className="size-4" />} {tr('قارن', 'Compare')}
          </button>
        )}
        {c.whatsapp ? (
          <Button
            href={whatsappHref(c.whatsapp, tr(`السلام عليكم ${c.name}، لقيتكم عن طريق ${brandName}.`, `Hello ${c.name}, I found you on ${brandName}.`))}
            target="_blank"
            rel="noopener noreferrer"
            variant="whatsapp"
            size="sm"
            onClick={() => trackEvent(c.slug, 'whatsapp')}
            className="relative z-10"
            aria-label={tr('كلّمهم واتساب', 'Contact on WhatsApp')}
          >
            <MessageCircle className="size-4" /> {tr('واتساب', 'WhatsApp')}
          </Button>
        ) : contact ? (
          <Button href={telHref(contact)} variant="soft" size="sm" onClick={() => trackEvent(c.slug, 'call')} className="relative z-10" aria-label={tr('اتصال', 'Call')}>
            <PhoneCall className="size-4" /> {tr('اتصال', 'Call')}
          </Button>
        ) : c.acceptsRequests ? (
          // الأرقام مخفية (التواصل داخل فزعة): الزر يفتح نموذج الطلب عند الشركة على طول
          <Button to={`/companies/${c.slug}?resume=1`} variant="soft" size="sm" className="relative z-10">
            <FileText className="size-4" /> {tr('اطلب', 'Request')}
          </Button>
        ) : null}
      </div>
    </article>
  );
}
