// أكواد الدول لحقول الجوال: السعودية افتراضيًا، ثم الخليج، ثم الدول العربية، ثم الجنسيات الأكثر في المملكة.
// التحقق النهائي من صحة الرقم يتم في الخادم (libphonenumber) — هذه القائمة لاختيار الكود فقط.
// [ISO, كود الاتصال, الاسم عربي, الاسم إنجليزي, مثال للرقم المحلي]
const LIST = [
  ['SA', '966', 'السعودية', 'Saudi Arabia', '05XXXXXXXX'],
  ['AE', '971', 'الإمارات', 'UAE', '05XXXXXXXX'],
  ['KW', '965', 'الكويت', 'Kuwait', 'XXXXXXXX'],
  ['QA', '974', 'قطر', 'Qatar', 'XXXXXXXX'],
  ['BH', '973', 'البحرين', 'Bahrain', 'XXXXXXXX'],
  ['OM', '968', 'عُمان', 'Oman', 'XXXXXXXX'],
  ['EG', '20', 'مصر', 'Egypt', '01XXXXXXXXX'],
  ['JO', '962', 'الأردن', 'Jordan', '07XXXXXXXX'],
  ['IQ', '964', 'العراق', 'Iraq', '07XXXXXXXXX'],
  ['YE', '967', 'اليمن', 'Yemen', '7XXXXXXXX'],
  ['SD', '249', 'السودان', 'Sudan', '09XXXXXXXX'],
  ['SY', '963', 'سوريا', 'Syria', '09XXXXXXXX'],
  ['LB', '961', 'لبنان', 'Lebanon', '7XXXXXXX'],
  ['PS', '970', 'فلسطين', 'Palestine', '05XXXXXXXX'],
  ['LY', '218', 'ليبيا', 'Libya', '09XXXXXXXX'],
  ['TN', '216', 'تونس', 'Tunisia', 'XXXXXXXX'],
  ['DZ', '213', 'الجزائر', 'Algeria', '05XXXXXXXX'],
  ['MA', '212', 'المغرب', 'Morocco', '06XXXXXXXX'],
  ['MR', '222', 'موريتانيا', 'Mauritania', 'XXXXXXXX'],
  ['SO', '252', 'الصومال', 'Somalia', '6XXXXXXX'],
  ['TR', '90', 'تركيا', 'Türkiye', '05XXXXXXXXX'],
  ['PK', '92', 'باكستان', 'Pakistan', '03XXXXXXXXX'],
  ['IN', '91', 'الهند', 'India', 'XXXXXXXXXX'],
  ['BD', '880', 'بنغلاديش', 'Bangladesh', '01XXXXXXXXX'],
  ['PH', '63', 'الفلبين', 'Philippines', '09XXXXXXXXX'],
  ['ID', '62', 'إندونيسيا', 'Indonesia', '08XXXXXXXXX'],
  ['NP', '977', 'نيبال', 'Nepal', '98XXXXXXXX'],
  ['LK', '94', 'سريلانكا', 'Sri Lanka', '07XXXXXXXX'],
  ['ET', '251', 'إثيوبيا', 'Ethiopia', '09XXXXXXXX'],
  ['GB', '44', 'المملكة المتحدة', 'United Kingdom', '07XXXXXXXXX'],
  ['US', '1', 'الولايات المتحدة / كندا', 'USA / Canada', 'XXXXXXXXXX'],
];

export const COUNTRIES = LIST.map(([iso, dial, ar, en, example]) => ({ iso, dial, ar, en, example }));
export const DEFAULT_COUNTRY = COUNTRIES[0];
export const countryByIso = (iso) => COUNTRIES.find((c) => c.iso === iso) || DEFAULT_COUNTRY;

// الأطول أولًا حتى لا يلتقط +1 رقمًا يبدأ بـ +1xx لدولة أخرى
const BY_DIAL_LENGTH = [...COUNTRIES].sort((a, b) => b.dial.length - a.dial.length);

export const latinDigits = (s) => String(s ?? '').replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d));

/** يقسم رقمًا محفوظًا (+201012345678 أو 05XXXXXXXX) إلى دولة + رقم محلي للعرض في الحقل */
export function splitPhone(value) {
  const v = latinDigits(value).replace(/[\s\-().]/g, '');
  if (!v) return { country: DEFAULT_COUNTRY, national: '' };
  const intl = v.startsWith('+') ? v.slice(1) : v.startsWith('00') ? v.slice(2) : null;
  if (intl != null) {
    const c = BY_DIAL_LENGTH.find((x) => intl.startsWith(x.dial));
    if (c) {
      const rest = intl.slice(c.dial.length);
      // السعودية والدول التي يبدأ رقمها المحلي بصفر: نعرضه كما يكتبه الناس (05...، 010...)
      const withTrunk = c.example.startsWith('0') && rest && !rest.startsWith('0') ? `0${rest}` : rest;
      return { country: c, national: withTrunk };
    }
    return { country: DEFAULT_COUNTRY, national: v };
  }
  return { country: DEFAULT_COUNTRY, national: v };
}

/** يكوّن الرقم الدولي من الدولة المختارة والرقم المكتوب (يحذف صفر البداية المحلي) */
export function joinPhone(country, national) {
  const v = latinDigits(national).replace(/[\s\-().]/g, '');
  if (!v) return '';
  if (v.startsWith('+')) return `+${v.slice(1).replace(/\D/g, '')}`;
  if (v.startsWith('00')) return `+${v.slice(2).replace(/\D/g, '')}`;
  const digits = v.replace(/\D/g, '');
  if (country.iso === 'SA') {
    // الأرقام السعودية الموحدة والمجانية تُحفظ كما هي، ومن لصق الرقم بكوده بدون + (9665...) نفهمه
    if (/^(920|800)\d+$/.test(digits)) return digits;
    if (/^9665\d{8}$/.test(digits)) return `+${digits}`;
  }
  return `+${country.dial}${digits.replace(/^0/, '')}`;
}

/** عرض أي رقم محفوظ بشكل مقروء: السعودي بالصيغة المحلية، والدولي بكود دولته */
export function prettyPhone(value) {
  const v = String(value || '');
  const sa = v.match(/^\+966(\d{9})$/);
  if (sa) {
    const local = `0${sa[1]}`;
    return `${local.slice(0, 3)} ${local.slice(3, 6)} ${local.slice(6)}`;
  }
  if (!v.startsWith('+')) return v;
  const c = BY_DIAL_LENGTH.find((x) => v.slice(1).startsWith(x.dial));
  if (!c) return v;
  const rest = v.slice(1 + c.dial.length);
  return `+${c.dial} ${rest.replace(/(\d{3})(?=\d{4,})/g, '$1 ')}`;
}
