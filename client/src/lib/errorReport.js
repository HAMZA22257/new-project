// أخطاء المتصفح غير المتوقعة توصل لسجل الأخطاء في لوحة الإدارة (بدون أي بيانات شخصية)
import { post } from './api.js';

const sent = new Set();
let count = 0;

export function reportError(message, stack) {
  if (import.meta.env.DEV && !import.meta.env.VITE_REPORT_ERRORS) return;
  const key = String(message).slice(0, 200);
  // حد معقول لكل فتحة صفحة، وما نكرر نفس الخطأ
  if (!message || sent.has(key) || count >= 5) return;
  // إضافات المتصفح (رسائل بين النوافذ أو ملفات chrome-extension://) مو أعطال في الموقع
  if (/^Window message "|chrome: call method/.test(key) || /(chrome|moz)-extension:\/\//.test(String(stack || ''))) return;
  sent.add(key);
  count++;
  post('/client-errors', { message: key, stack: stack ? String(stack).slice(0, 4000) : undefined, path: window.location.pathname.slice(0, 300) }).catch(() => {});
}

export function installErrorReporting() {
  if (import.meta.env.DEV && !import.meta.env.VITE_REPORT_ERRORS) return;
  window.addEventListener('error', (e) => {
    // أخطاء تحميل ملفات من إضافات المتصفح أو مواقع ثانية ما تهمنا
    if (!e.message || (e.filename && !e.filename.startsWith(window.location.origin))) return;
    reportError(e.message, e.error?.stack);
  });
  window.addEventListener('unhandledrejection', (e) => {
    const r = e.reason;
    // أخطاء الـ API المعروفة (رموز مثل validation_failed) مو أعطال
    if (r?.status && r.status < 500) return;
    reportError(r?.message || String(r), r?.stack);
  });
}
