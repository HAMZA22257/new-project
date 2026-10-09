// تنسيق الأرقام والأسعار والتواريخ (أرقام لاتينية 0-9 كما يتوقعها المستخدم في الخليج)

export function formatNumber(n, locale = 'ar') {
  if (n == null) return '';
  return new Intl.NumberFormat(locale === 'ar' ? 'ar-SA-u-nu-latn' : 'en-SA', { maximumFractionDigits: 1 }).format(n);
}

export function formatPrice(n, locale = 'ar') {
  if (n == null) return '';
  const num = new Intl.NumberFormat(locale === 'ar' ? 'ar-SA-u-nu-latn' : 'en-SA', { maximumFractionDigits: 2 }).format(n);
  return locale === 'ar' ? `${num} ريال` : `SAR ${num}`;
}

/** نص بند السعر: { priceType, min, max, unit } */
export function priceLabel(p, locale = 'ar') {
  const ar = locale === 'ar';
  const min = p.min ?? p.priceMin;
  const max = p.max ?? p.priceMax;
  const unit = p.unit ? ` / ${p.unit}` : '';
  switch (p.priceType) {
    case 'fixed':
      return `${formatPrice(min, locale)}${unit}`;
    case 'from':
      return `${ar ? 'من' : 'From'} ${formatPrice(min, locale)}${unit}`;
    case 'range':
      return `${formatNumber(min, locale)} – ${formatPrice(max, locale)}${unit}`;
    default:
      return ar ? 'حسب المعاينة' : 'On inspection';
  }
}

/** ملخص أسعار خدمة فيها عدة بنود (أقل سعر) */
export function offeringPriceSummary(o, locale = 'ar') {
  const prices = o.prices || [];
  if (prices.length === 1) return priceLabel(prices[0], locale);
  const priced = prices.filter((p) => p.priceType !== 'quote');
  if (!priced.length) return priceLabel({ priceType: 'quote' }, locale);
  const lowest = Math.min(...priced.map((p) => p.min));
  return priceLabel({ priceType: 'from', min: lowest }, locale);
}

export function formatDate(iso, locale = 'ar', opts = {}) {
  if (!iso) return '';
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso);
  return new Intl.DateTimeFormat(locale === 'ar' ? 'ar-SA-u-ca-gregory-nu-latn' : 'en-GB', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    ...opts,
  }).format(d);
}

export function formatDateTime(iso, locale = 'ar') {
  return formatDate(iso, locale, { hour: '2-digit', minute: '2-digit' });
}

export function timeAgo(iso, locale = 'ar') {
  if (!iso) return '';
  const diff = (Date.now() - Date.parse(iso)) / 1000;
  const rtf = new Intl.RelativeTimeFormat(locale === 'ar' ? 'ar-SA-u-nu-latn' : 'en', { numeric: 'auto' });
  if (diff < 60) return rtf.format(-Math.round(diff), 'second');
  if (diff < 3600) return rtf.format(-Math.round(diff / 60), 'minute');
  if (diff < 86400) return rtf.format(-Math.round(diff / 3600), 'hour');
  if (diff < 30 * 86400) return rtf.format(-Math.round(diff / 86400), 'day');
  return formatDate(iso, locale);
}

/** +966551234567 ← 055 123 4567 */
export function displayPhone(p) {
  if (!p) return '';
  const m = String(p).match(/^\+966(\d{9})$/);
  if (!m) return p;
  const local = `0${m[1]}`;
  return `${local.slice(0, 3)} ${local.slice(3, 6)} ${local.slice(6)}`;
}

export function telHref(p) {
  return `tel:${String(p || '').replace(/\s/g, '')}`;
}

export function whatsappHref(p, text) {
  const digits = String(p || '').replace(/\D/g, '');
  return `https://wa.me/${digits}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
}

export function initials(name) {
  return String(name || '?').trim().slice(0, 1);
}

export const DAYS = [
  ['الأحد', 'Sunday'],
  ['الإثنين', 'Monday'],
  ['الثلاثاء', 'Tuesday'],
  ['الأربعاء', 'Wednesday'],
  ['الخميس', 'Thursday'],
  ['الجمعة', 'Friday'],
  ['السبت', 'Saturday'],
];

export function formatTime(t, locale = 'ar') {
  if (!t) return '';
  if (t === '24:00') return locale === 'ar' ? '12:00 م' : '12:00 AM';
  const [h, m] = t.split(':').map(Number);
  const suffix = locale === 'ar' ? (h < 12 ? 'ص' : 'م') : h < 12 ? 'AM' : 'PM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}
