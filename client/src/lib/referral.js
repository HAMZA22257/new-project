// كود دعوة الشركات: يجي في الرابط (/business?ref=CODE)، ينحفظ 30 يوم، ويروح مع تسجيل الشركة
const KEY = 'fazaa.ref';
const TTL = 30 * 86_400_000;

export function rememberReferral(code) {
  if (!code || !/^[A-Za-z0-9]{6,12}$/.test(code)) return;
  try {
    localStorage.setItem(KEY, JSON.stringify({ code: code.toUpperCase(), at: Date.now() }));
  } catch {
    // التخزين مقفل — الدعوة ما تنحسب، عادي
  }
}

export function storedReferral() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || 'null');
    return v && Date.now() - v.at < TTL ? v.code : null;
  } catch {
    return null;
  }
}

/** يلتقط ?ref= من أي صفحة */
export function captureReferral(search = typeof window !== 'undefined' ? window.location.search : '') {
  const code = new URLSearchParams(search).get('ref');
  if (code) rememberReferral(code);
}

/** بعد ما ينربط الكود بالحساب ما نحتاجه */
export function forgetReferral() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // عادي
  }
}

// "جيب عملاءك": رابط صفحة الشركة مع ?invite=1 ← نحفظ اسم الشركة (30 يوم) ونربطه أول ما يسجّل كعميل
const CO_KEY = 'fazaa.company-invite';
export function rememberCompanyInvite(slug) {
  try {
    localStorage.setItem(CO_KEY, JSON.stringify({ slug, at: Date.now() }));
  } catch {
    // عادي
  }
}
export function storedCompanyInvite() {
  try {
    const v = JSON.parse(localStorage.getItem(CO_KEY) || 'null');
    return v && Date.now() - v.at < TTL ? v.slug : null;
  } catch {
    return null;
  }
}
export function forgetCompanyInvite() {
  try {
    localStorage.removeItem(CO_KEY);
  } catch {
    // عادي
  }
}
