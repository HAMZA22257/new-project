import { useCallback, useSyncExternalStore } from 'react';

// الوضع الليلي/النهاري: يُطبق على <html data-theme> (أول تطبيق في public/theme-init.js قبل ظهور الصفحة).
// الاختيار يُحفظ في هذا المتصفح فقط؛ وبدون اختيار نتبع إعداد الجهاز ونتغير معه.
const KEY = 'fazaa-theme';
const listeners = new Set();

const current = () => (document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light');

function saved() {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

function apply(mode) {
  const root = document.documentElement;
  root.setAttribute('data-theme', mode);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', mode === 'dark' ? '#0d1310' : getComputedStyle(root).getPropertyValue('--brand').trim() || '#6b9071');
  listeners.forEach((l) => l());
}

if (typeof window !== 'undefined' && window.matchMedia) {
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', (e) => {
    if (!saved()) apply(e.matches ? 'dark' : 'light');
  });
}

const subscribe = (l) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function useTheme() {
  const theme = useSyncExternalStore(subscribe, current, () => 'light');
  const toggle = useCallback(() => {
    const next = current() === 'dark' ? 'light' : 'dark';
    try {
      localStorage.setItem(KEY, next);
    } catch {
      /* التخزين غير متاح (وضع التصفح الخاص) — يتغير الوضع لهذه الزيارة فقط */
    }
    // انتقال ناعم بين الوضعين في المتصفحات التي تدعمه
    if (document.startViewTransition && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) document.startViewTransition(() => apply(next));
    else apply(next);
  }, []);
  return { theme, isDark: theme === 'dark', toggle };
}
