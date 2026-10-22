import { parsePhoneNumberFromString } from 'libphonenumber-js/max';

// تطبيع أرقام الهواتف إلى صيغة موحدة (E.164: +كود الدولة ثم الرقم).
// السعودية هي الافتراضي: الرقم المكتوب بدون كود دولة يُعامل كرقم سعودي.
// أي دولة أخرى يجب أن تُكتب بكودها (+20... أو 0020...) — الواجهة تضيفه من قائمة الدول تلقائيًا.

const toLatinDigits = (s) => String(s ?? '').replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d));

/**
 * يقبل: 05XXXXXXXX، 5XXXXXXXX، +9665XXXXXXXX، 9665XXXXXXXX، 009665XXXXXXXX
 * والأرقام الأرضية 01XXXXXXXX، والموحدة 920XXXXXX، والمجانية 800XXXXXXX
 */
export function normalizeSaudiPhone(input) {
  if (input == null) return null;
  const digits = toLatinDigits(input).replace(/[\s\-()+.]/g, '');
  if (!/^\d+$/.test(digits)) return null;

  let m = digits.match(/^(?:00966|966|0)?(5\d{8})$/);
  if (m) return { value: `+966${m[1]}`, type: 'mobile', country: 'SA' };

  m = digits.match(/^(?:00966|966|0)?(1[1-7]\d{7})$/);
  if (m) return { value: `+966${m[1]}`, type: 'landline', country: 'SA' };

  if (/^920\d{6}$/.test(digits)) return { value: digits, type: 'unified', country: 'SA' };
  if (/^800\d{7}$/.test(digits)) return { value: digits, type: 'tollfree', country: 'SA' };

  return null;
}

/** أي رقم: سعودي بأي صيغة، أو دولي بكود دولته. يعيد { value: '+...', type: mobile|landline|unified|tollfree, country } أو null */
export function normalizePhone(input) {
  if (input == null) return null;
  const raw = toLatinDigits(input).replace(/[\s\-().]/g, '');
  const international = /^(\+|00)/.test(raw);
  // رقم بكود دولة غير السعودية: لا نجرب عليه صيغ السعودية المحلية
  if (!international || /^(\+|00)966/.test(raw)) {
    const sa = normalizeSaudiPhone(raw);
    if (sa || !international) return sa;
  }
  if (!/^(\+|00)\d{6,15}$/.test(raw)) return null;
  const parsed = parsePhoneNumberFromString(raw.replace(/^00/, '+'));
  if (!parsed?.isValid()) return null;
  const kind = parsed.getType();
  return {
    value: parsed.number,
    type: kind === 'MOBILE' || kind === 'FIXED_LINE_OR_MOBILE' ? 'mobile' : 'landline',
    country: parsed.country || null,
  };
}

export function isSaudiMobile(value) {
  return /^\+9665\d{8}$/.test(String(value ?? ''));
}

/** جوال (من أي دولة) — يصلح للتوثيق برسالة واتساب */
export function isMobilePhone(value) {
  const v = String(value ?? '');
  if (isSaudiMobile(v)) return true;
  if (!v.startsWith('+') || v.startsWith('+966')) return false;
  return normalizePhone(v)?.type === 'mobile';
}

/**
 * رقم واتساب بصيغة روابط wa.me (أرقام فقط بدون + أو 00).
 * يقبل: الجوال السعودي المحلي 05XXXXXXXX، المصري 01XXXXXXXXX، أو أي رقم دولي (+ أو 00).
 */
export function toWhatsappNumber(input) {
  const digits = toLatinDigits(input).replace(/\D/g, '');
  if (/^05\d{8}$/.test(digits)) return `966${digits.slice(1)}`;
  if (/^5\d{8}$/.test(digits)) return `966${digits}`;
  if (/^01[0125]\d{8}$/.test(digits)) return `20${digits.slice(1)}`;
  if (/^00\d{8,15}$/.test(digits)) return digits.slice(2);
  if (/^\d{10,15}$/.test(digits)) return digits;
  return '';
}
