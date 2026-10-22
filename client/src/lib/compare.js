import { useCallback, useSyncExternalStore } from 'react';

// مقارنة الشركات: العميل يختار لين 3 شركات من نتائج البحث ويقارنها جنب بعض (/compare).
// تنحفظ في هذي الجلسة فقط (sessionStorage) — ما تحتاج حساب.
const KEY = 'fazaa-compare';
export const COMPARE_MAX = 3;
const listeners = new Set();
let items = read();

function read() {
  try {
    const v = JSON.parse(sessionStorage.getItem(KEY) || '[]');
    return Array.isArray(v) ? v.slice(0, COMPARE_MAX) : [];
  } catch {
    return [];
  }
}
function write(next) {
  items = next;
  try {
    sessionStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* بدون تخزين: تبقى في الذاكرة */
  }
  listeners.forEach((l) => l());
}
const subscribe = (l) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function useCompare() {
  const list = useSyncExternalStore(subscribe, () => items, () => []);
  const has = useCallback((slug) => list.some((c) => c.slug === slug), [list]);
  /** يضيف أو يشيل الشركة — يرجع false إذا القائمة مليانة */
  const toggle = useCallback((company) => {
    if (items.some((c) => c.slug === company.slug)) {
      write(items.filter((c) => c.slug !== company.slug));
      return true;
    }
    if (items.length >= COMPARE_MAX) return false;
    write([...items, { slug: company.slug, name: company.name, logo: company.logo || null }]);
    return true;
  }, []);
  const remove = useCallback((slug) => write(items.filter((c) => c.slug !== slug)), []);
  const clear = useCallback(() => write([]), []);
  return { items: list, has, toggle, remove, clear };
}
