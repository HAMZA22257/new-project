// حجم الخط (لكبار السن وضعاف النظر): عادي / كبير / أكبر — ينحفظ في الجهاز ويتطبق على كل الموقع
const KEY = 'fazaa-text-size';
export const TEXT_SIZES = { normal: '100%', large: '112.5%', xlarge: '125%' };

export function savedTextSize() {
  try {
    const v = localStorage.getItem(KEY);
    return TEXT_SIZES[v] ? v : 'normal';
  } catch {
    return 'normal';
  }
}

export function applyTextSize(size = savedTextSize()) {
  document.documentElement.style.fontSize = TEXT_SIZES[size] || TEXT_SIZES.normal;
  document.documentElement.toggleAttribute('data-big-text', !!TEXT_SIZES[size] && size !== 'normal');
}

export function setTextSize(size) {
  try {
    localStorage.setItem(KEY, size);
  } catch {
    // التخزين مقفول: يتطبق بس لين يسكّر الصفحة
  }
  applyTextSize(size);
}
