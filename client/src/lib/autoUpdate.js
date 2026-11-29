/*
  التحديث التلقائي (طلب المالك): التطبيق المثبّت يبقى فاتح في الذاكرة بالنسخة القديمة، فنسأل الخادم
  كل ما يرجع له المستخدم (وكل ٥ دقايق) هل تغيّرت ملفات الواجهة، ونحدّث الصفحة لحاله بدون حذف وتثبيت.
  ما نحدّث وهو يعبّي نموذج: ننتظر لين يرجع للتطبيق والنموذج فاضي، أو ينتقل لصفحة ثانية.
*/
const EVERY_MS = 5 * 60_000;

/** اسم ملف الواجهة الرئيسي داخل الصفحة (يتغيّر مع كل نسخة) */
export const bundleName = (text) => String(text ?? '').match(/\/assets\/index-[\w-]+\.js/)?.[0] ?? null;

let waiting = false;

/** يحدّث الصفحة لو فيه نسخة جديدة مستنية — يُستدعى بعد الانتقال لصفحة ثانية */
export function applyUpdateIfWaiting() {
  if (waiting) window.location.reload();
}

/** فيه شي مكتوب أو نافذة مفتوحة؟ التحديث الحين يضيّعه */
export function isBusy(doc = document) {
  if (doc.querySelector('[role="dialog"]')) return true;
  return [...doc.querySelectorAll('textarea, input:not([type]), input[type="text"], input[type="search"], input[type="tel"], input[type="email"], input[type="number"], input[type="password"]')].some((el) => el.value);
}

export function initAutoUpdate() {
  const current = [...document.scripts].map((s) => bundleName(s.src)).find(Boolean);
  if (!current) return; // وضع التطوير: Vite يحدّث لحاله
  async function check(returned) {
    if (document.visibilityState !== 'visible') return;
    try {
      const res = await fetch('/', { cache: 'no-store', headers: { Accept: 'text/html' } });
      const text = await res.text();
      const next = res.ok ? bundleName(text) : null;
      if (next && next !== current) {
        waiting = true;
        if (returned && !isBusy()) window.location.reload();
      }
      const reg = await navigator.serviceWorker?.getRegistration();
      await reg?.update();
    } catch {
      // بدون إنترنت: نجرّب المرة الجاية
    }
  }
  document.addEventListener('visibilitychange', () => check(true));
  window.addEventListener('pageshow', (e) => e.persisted && check(true));
  setInterval(() => check(false), EVERY_MS);
}
