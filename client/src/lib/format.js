// تنسيق الأرقام والأسعار والتواريخ (أرقام لاتينية 0-9 كما يتوقعها المستخدم في الخليج)
import { prettyPhone } from './countries.js';

// منسّقات الأرقام والتواريخ تنحفظ وتنعاد (إنشاء منسّق عربي جديد مع كل رقم كان يبطّئ القوائم الطويلة)
const formatters = new Map();
export function intl(kind, locale, opts = {}) {
  const key = `${kind}|${locale}|${JSON.stringify(opts)}`;
  let fmt = formatters.get(key);
  if (!fmt) {
    fmt = new Intl[kind](locale, opts);
    formatters.set(key, fmt);
  }
  return fmt;
}

export function formatNumber(n, locale = 'ar') {
  if (n == null) return '';
  return intl('NumberFormat', locale === 'ar' ? 'ar-SA-u-nu-latn' : 'en-SA', { maximumFractionDigits: 1 }).format(n);
}

/** تمييز العدد بالعربي: من 3 إلى 10 بالجمع (5 خدمات)، وغير ذلك بالمفرد (12 خدمة) */
export const arCount = (n, one, few) => (n >= 3 && n <= 10 ? few : one);

/** العدد مع كلمته كاملة: 1 «تقييم واحد»، 2 «تقييمين»، 3–10 «3 تقييمات»، وغيرها «11 تقييم» (بدل «1 تقييم» و«2 طلب») */
export function arPlural(n, { one, two, few, many }, locale = 'ar') {
  if (n === 1) return one;
  if (n === 2) return two;
  return `${formatNumber(n, locale)} ${arCount(n, many, few)}`;
}

/** مدة قراءة المقال: "دقيقة قراءة"، "دقيقتان قراءة"، "5 دقائق قراءة" */
export function readTime(n, isAr) {
  if (!isAr) return `${n} min read`;
  if (n <= 1) return 'دقيقة قراءة';
  if (n === 2) return 'دقيقتان قراءة';
  return `${n} ${arCount(n, 'دقيقة', 'دقائق')} قراءة`;
}

export function formatPrice(n, locale = 'ar') {
  if (n == null) return '';
  const num = intl('NumberFormat', locale === 'ar' ? 'ar-SA-u-nu-latn' : 'en-SA', { maximumFractionDigits: 2 }).format(n);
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
  return intl('DateTimeFormat', locale === 'ar' ? 'ar-SA-u-ca-gregory-nu-latn' : 'en-GB', {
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
  const rtf = intl('RelativeTimeFormat', locale === 'ar' ? 'ar-SA-u-nu-latn' : 'en', { numeric: 'auto' });
  if (diff < 60) return rtf.format(-Math.round(diff), 'second');
  if (diff < 3600) return rtf.format(-Math.round(diff / 60), 'minute');
  if (diff < 86400) return rtf.format(-Math.round(diff / 3600), 'hour');
  if (diff < 30 * 86400) return rtf.format(-Math.round(diff / 86400), 'day');
  return formatDate(iso, locale);
}

/** +966551234567 ← 055 123 4567 */
/** السعودي بصيغته المحلية (055 123 4567)، والدولي بكود دولته (+20 101 234 5678) */
export function displayPhone(p) {
  if (!p) return '';
  return prettyPhone(p);
}

export function telHref(p) {
  return `tel:${String(p || '').replace(/\s/g, '')}`;
}

/** رقم دولي لروابط wa.me: يقبل 05XXXXXXXX (سعودي) و 01XXXXXXXXX (مصري) أو أي رقم دولي — نفس منطق الخادم */
export function whatsappNumber(p) {
  const digits = String(p || '').replace(/\D/g, '');
  if (/^05\d{8}$/.test(digits)) return `966${digits.slice(1)}`;
  if (/^5\d{8}$/.test(digits)) return `966${digits}`;
  if (/^01[0125]\d{8}$/.test(digits)) return `20${digits.slice(1)}`;
  if (/^00\d{8,15}$/.test(digits)) return digits.slice(2);
  return digits;
}

export function whatsappHref(p, text) {
  return `https://wa.me/${whatsappNumber(p)}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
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

/** وقت فتح الشركة بتوقيت الرياض: "اليوم 8:00 ص" / "بكرة 9:30 ص" / "الأحد 8:00 ص" */
export function formatOpensAt(iso, locale = 'ar') {
  if (!iso) return '';
  const d = new Date(iso);
  const tz = 'Asia/Riyadh';
  const ymd = (x) => intl('DateTimeFormat', 'en-CA', { timeZone: tz }).format(x);
  const time = formatTime(intl('DateTimeFormat', 'en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d), locale);
  const today = ymd(new Date());
  const tomorrow = ymd(new Date(Date.now() + 86_400_000));
  const day = ymd(d);
  if (day === today) return `${locale === 'ar' ? 'اليوم' : 'Today'} ${time}`;
  if (day === tomorrow) return `${locale === 'ar' ? 'بكرة' : 'Tomorrow'} ${time}`;
  return `${intl('DateTimeFormat', locale === 'ar' ? 'ar-SA-u-ca-gregory-nu-latn' : 'en-GB', { timeZone: tz, weekday: 'long' }).format(d)} ${time}`;
}

/** نص مترجم تلقائيًا (وصف الشركة، الإعلان): الإنجليزي/الأردو لو موجود، وإلا النص الأصلي */
export const localText = (obj, field, locale) => (obj ? (locale === 'en' ? obj[`${field}En`] : locale === 'ur' ? obj[`${field}Ur`] : null) || obj[field] : '');

/** التاريخ الهجري (أم القرى) مثل "14 رجب" — السعوديين يستخدمونه كثير */
export function hijriDate(date) {
  try {
    return intl('DateTimeFormat', 'ar-SA-u-ca-islamic-umalqura-nu-latn', { day: 'numeric', month: 'long' }).format(new Date(`${date}T12:00:00+03:00`));
  } catch {
    return '';
  }
}
