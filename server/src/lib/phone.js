// تطبيع أرقام الهواتف السعودية إلى صيغة موحدة

/**
 * يقبل: 05XXXXXXXX، 5XXXXXXXX، +9665XXXXXXXX، 9665XXXXXXXX، 009665XXXXXXXX
 * والأرقام الأرضية 01XXXXXXXX، والموحدة 920XXXXXX، والمجانية 800XXXXXXX
 */
export function normalizeSaudiPhone(input) {
  if (input == null) return null;
  const digits = String(input)
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[\s\-()+.]/g, '');
  if (!/^\d+$/.test(digits)) return null;

  let m = digits.match(/^(?:00966|966|0)?(5\d{8})$/);
  if (m) return { value: `+966${m[1]}`, type: 'mobile' };

  m = digits.match(/^(?:00966|966|0)?(1[1-7]\d{7})$/);
  if (m) return { value: `+966${m[1]}`, type: 'landline' };

  if (/^920\d{6}$/.test(digits)) return { value: digits, type: 'unified' };
  if (/^800\d{7}$/.test(digits)) return { value: digits, type: 'tollfree' };

  return null;
}

export function isSaudiMobile(value) {
  return /^\+9665\d{8}$/.test(String(value ?? ''));
}
