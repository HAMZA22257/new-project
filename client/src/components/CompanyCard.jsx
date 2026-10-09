import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Heart, MapPin, BadgeCheck, PhoneCall, MessageCircle, Navigation, Sparkle, CircleCheck } from 'lucide-react';
import { Avatar, Badge, Button, Stars, cx } from './ui.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useAuth } from '../lib/auth.jsx';
import { useCatalog } from '../lib/catalog.js';
import { useSite } from '../lib/site.jsx';
import { useToast } from '../lib/toast.jsx';
import { api } from '../lib/api.js';
import { errorMessage } from '../lib/messages.js';
import { formatNumber, formatPrice, whatsappHref, telHref } from '../lib/format.js';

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
      toast.success(isFav ? tr('أُزيلت من المحفوظة', 'Removed from saved') : tr('حُفظت في شركاتي المحفوظة', 'Saved to your list'));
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
      {c.crVerified && <Badge tone="green" icon={BadgeCheck}>{tr('سجل تجاري موثّق', 'CR verified')}</Badge>}
      {c.contactVerified && <Badge tone="brand" icon={PhoneCall}>{tr('تواصل موثّق', 'Contact verified')}</Badge>}
      {(c.verifiedReviews ?? c.ratingCount > 0) && <Badge tone="amber" icon={CircleCheck}>{tr('تقييمات عملاء موثّقة', 'Verified customer reviews')}</Badge>}
    </div>
  );
}

export default function CompanyCard({ company: c }) {
  const { tr, L, locale } = useI18n();
  const { cityById } = useCatalog();
  const { brandName } = useSite();
  const toggleFav = useFavoriteToggle();
  const [fav, setFav] = useState(!!c.isFavorite);
  const city = cityById(c.cityId);
  const contact = c.whatsapp || c.phone;

  return (
    <article className={cx('card flex flex-col p-4 sm:p-5', c.featured && 'ring-1 ring-accent-400')}>
      {c.featured && (
        <p className="-mt-1 mb-3 flex items-center gap-1.5 text-xs font-semibold text-accent-800">
          <Sparkle className="size-3.5 fill-accent-400 text-accent-500" aria-hidden="true" />
          {tr('مميز — مشترك في باقة Pro', 'Featured — Pro subscriber')}
        </p>
      )}
      <div className="flex items-start gap-3.5">
        <Avatar src={c.logo} name={c.name} />
        <div className="min-w-0 flex-1">
          <h3 className="text-lg font-bold leading-snug">
            <Link to={`/companies/${c.slug}`} className="hover:text-brand-700">{c.name}</Link>
          </h3>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            {c.ratingCount > 0 ? (
              <span className="flex items-center gap-1.5">
                <Stars value={c.rating} />
                <span className="font-bold tabular-nums text-slate-900">{formatNumber(c.rating, locale)}</span>
                <span className="text-slate-500">({formatNumber(c.ratingCount, locale)})</span>
              </span>
            ) : (
              <span className="text-slate-500">{tr('لا توجد تقييمات بعد', 'No reviews yet')}</span>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={async () => {
            const next = await toggleFav(c.id, fav);
            if (next !== null) setFav(next);
          }}
          className={cx('rounded-full p-2 transition', fav ? 'text-coral-500 hover:bg-coral-50' : 'text-slate-400 hover:bg-slate-100 hover:text-slate-600')}
          aria-pressed={fav}
          aria-label={fav ? tr('إزالة من المحفوظة', 'Unsave') : tr('حفظ', 'Save')}
        >
          <Heart className={cx('size-5.5', fav && 'fill-current')} />
        </button>
      </div>

      <VerificationBadges company={c} className="mt-3" />
      {c.openNow && <p className="mt-2 text-sm font-medium text-emerald-700">{tr('مفتوح الآن', 'Open now')}</p>}

      <p className="mt-3 line-clamp-2 text-[15px] text-slate-600">{c.description}</p>

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-600">
        {city && (
          <span className="flex items-center gap-1">
            <MapPin className="size-4 text-slate-400" /> {L(city)}
          </span>
        )}
        {c.distanceKm != null && (
          <span className="flex items-center gap-1" title={c.distanceApprox ? tr('تقريبية: من مركز مدينة الشركة', 'Approximate: from the city center') : undefined}>
            <Navigation className="size-4 text-slate-400" /> {c.distanceApprox ? '≈ ' : ''}{formatNumber(c.distanceKm, locale)} {tr('كم', 'km')}
          </span>
        )}
        {c.priceFrom != null && (
          <span className="font-semibold text-slate-900">
            {tr('يبدأ من', 'From')} {formatPrice(c.priceFrom, locale)}
          </span>
        )}
      </div>

      <div className="mt-auto flex gap-2 pt-4">
        <Button to={`/companies/${c.slug}`} className="flex-1">{tr('عرض الشركة', 'View company')}</Button>
        {c.whatsapp ? (
          <Button
            href={whatsappHref(c.whatsapp, tr(`مرحبًا ${c.name}، وصلت لكم عبر منصة ${brandName}.`, `Hello ${c.name}, I found you on ${brandName}.`))}
            target="_blank"
            rel="noopener noreferrer"
            variant="whatsapp"
            onClick={() => trackEvent(c.slug, 'whatsapp')}
            aria-label={tr('تواصل عبر واتساب', 'Contact on WhatsApp')}
          >
            <MessageCircle className="size-4.5" /> <span className="hidden sm:inline">{tr('واتساب', 'WhatsApp')}</span>
          </Button>
        ) : contact ? (
          <Button href={telHref(contact)} variant="soft" onClick={() => trackEvent(c.slug, 'call')} aria-label={tr('اتصال', 'Call')}>
            <PhoneCall className="size-4.5" /> <span className="hidden sm:inline">{tr('اتصال', 'Call')}</span>
          </Button>
        ) : null}
      </div>
    </article>
  );
}
