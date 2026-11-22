import { useSyncExternalStore } from 'react';

// تثبيت فزعة كتطبيق (PWA): المتصفح يرسل beforeinstallprompt مبكرًا، فنحتفظ به حتى يضغط المستخدم "ثبّت".
// آيفون (Safari) لا يدعم هذا الحدث، فنعرض له طريقة الإضافة من زر المشاركة.
let deferred = null;
let installed = false;
const listeners = new Set();
const emit = () => listeners.forEach((l) => l());

export function initInstall() {
  if (typeof window === 'undefined') return;
  // مفتوح كتطبيق مثبّت: كلاس «app» على الصفحة (التنسيقات في index.css تخفي شكل الموقع)
  const markApp = () => document.documentElement.classList.toggle('app', standalone());
  markApp();
  window.matchMedia?.('(display-mode: standalone)').addEventListener?.('change', markApp);
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e;
    emit();
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    installed = true;
    emit();
  });
  // تسجيل عامل الخدمة في النسخة المرفوعة فقط (أثناء التطوير قد يخزن ملفات قديمة)
  if (import.meta.env.PROD && 'serviceWorker' in navigator && window.isSecureContext) {
    window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
  }
}

const standalone = () => window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;
// آيفون: كل المتصفحات فيها «إضافة إلى الشاشة الرئيسية» من زر المشاركة — سفاري تحت، وكروم فوق جنب العنوان
const ios = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const iosBrowser = () => (!ios() ? null : /crios/i.test(navigator.userAgent) ? 'chrome' : /fxios|edgios/i.test(navigator.userAgent) ? 'other' : 'safari');

let snapshot = null;
function getSnapshot() {
  const next = { canPrompt: !!deferred, isInstalled: installed || standalone(), iosHint: ios() && !standalone() };
  if (!snapshot || snapshot.canPrompt !== next.canPrompt || snapshot.isInstalled !== next.isInstalled || snapshot.iosHint !== next.iosHint) snapshot = next;
  return snapshot;
}
const subscribe = (l) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const SERVER = { canPrompt: false, isInstalled: false, iosHint: false };

export function useInstall() {
  const state = useSyncExternalStore(subscribe, getSnapshot, () => SERVER);
  async function install() {
    if (!deferred) return false;
    deferred.prompt();
    const { outcome } = await deferred.userChoice;
    deferred = null;
    emit();
    return outcome === 'accepted';
  }
  return { ...state, install };
}
