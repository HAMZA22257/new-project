import { csrfToken } from './api.js';

/*
  سرعة الموقع عند الزوار الحقيقيين (Web Vitals): كم ياخذ أكبر جزء في الصفحة عشان يطلع (LCP)،
  سرعة الاستجابة للضغط (INP)، اهتزاز الصفحة (CLS)، وسرعة أول رد من الخادم (TTFB).
  نص الزوار بس، والمكتبة تتحمّل بعد ما تفتح الصفحة (ما تأثر على السرعة نفسها). بدون أي بيانات شخصية.
*/

// الصفحة كنوع (مو الرابط الكامل): /companies/abc ← /companies/:slug
function pageGroup(path) {
  const parts = path.split('/').filter(Boolean);
  if (!parts.length) return '/';
  const [a, b] = parts;
  if (['companies', 'services', 'cities', 'articles', 'best'].includes(a) && b) return `/${a}/:slug`;
  if (['account', 'company', 'admin', 'team', 'market'].includes(a)) return `/${a}${b ? `/${/^SL-|\d/.test(b) ? ':id' : b}` : ''}`;
  return `/${a}`.slice(0, 60);
}

export function initVitals() {
  if (import.meta.env.DEV || Math.random() >= 0.5) return;
  const queue = [];
  const flush = () => {
    if (!queue.length) return;
    const metrics = queue.splice(0, 10);
    const net = navigator.connection?.effectiveType;
    fetch('/api/vitals', {
      method: 'POST',
      keepalive: true,
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', ...(csrfToken() ? { 'X-CSRF-Token': csrfToken() } : {}) },
      body: JSON.stringify({
        metrics,
        page: pageGroup(window.location.pathname).toLowerCase().replace(/[^a-z0-9/:_-]/g, ''),
        mobile: window.matchMedia('(max-width: 640px)').matches,
        ...(['slow-2g', '2g', '3g', '4g'].includes(net) ? { net } : {}),
      }),
    }).catch(() => {});
  };
  const start = () =>
    import('web-vitals').then(({ onLCP, onINP, onCLS, onTTFB, onFCP }) => {
      const add = (m) => queue.push({ name: m.name, value: Math.min(120000, Math.round(m.name === 'CLS' ? m.value * 1000 : m.value)) });
      [onLCP, onINP, onCLS, onTTFB, onFCP].forEach((on) => on(add));
      // بعد تسجيل المكتبة لمستمعيها: لما الزائر يطلع من الصفحة نرسل اللي تجمّع
      document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && flush());
    });
  if ('requestIdleCallback' in window) window.requestIdleCallback(start, { timeout: 5000 });
  else setTimeout(start, 3000);
}
