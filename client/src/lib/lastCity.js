// آخر مدينة اختارها الزائر: ينحفظ في متصفحه بس، عشان ما يعيد اختيارها كل زيارة
const KEY = 'fazaa_last_city';

export function lastCity() {
  try {
    return localStorage.getItem(KEY) || '';
  } catch {
    return '';
  }
}

export function saveLastCity(slug) {
  try {
    if (slug) localStorage.setItem(KEY, slug);
    else localStorage.removeItem(KEY);
  } catch {
    // التخزين مقفول (تصفح خاص): نكمل بدونه
  }
}
