// إشعارات الجوال حتى والموقع مقفول (Web Push): المتصفح يشترك بخدمة الإشعارات الخاصة فيه،
// والموقع يحفظ الاشتراك (رابط + مفاتيح التشفير) عشان يرسل له. ما يحتاج تطبيق ولا حساب خارجي.
import { del, get, post } from './api.js';

export function pushSupported() {
  return typeof window !== 'undefined' && window.isSecureContext && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

/** عامل الخدمة: في النسخة المرفوعة مسجّل أصلًا، وفي التطوير نسجّله للإشعارات بس (بدون تخزين ملفات) */
async function registration() {
  let reg = await navigator.serviceWorker.getRegistration('/');
  if (!reg) reg = await navigator.serviceWorker.register(import.meta.env.PROD ? '/sw.js' : '/sw.js?mode=push', { scope: '/' });
  await navigator.serviceWorker.ready;
  return reg;
}

function keyBytes(base64url) {
  const pad = '='.repeat((4 - (base64url.length % 4)) % 4);
  const raw = atob((base64url + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

const sameKey = (sub, key) => {
  const a = sub?.options?.applicationServerKey;
  if (!a) return true;
  const b = keyBytes(key);
  const x = new Uint8Array(a);
  return x.length === b.length && x.every((v, i) => v === b[i]);
};

/** الحالة: unsupported | denied | on | off */
export async function pushState() {
  if (!pushSupported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  const reg = await navigator.serviceWorker.getRegistration('/');
  const sub = await reg?.pushManager.getSubscription();
  return sub && Notification.permission === 'granted' ? 'on' : 'off';
}

export async function enablePush() {
  if (!pushSupported()) throw new Error('unsupported');
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return permission === 'denied' ? 'denied' : 'off';
  const { publicKey } = await get('/push/key');
  const reg = await registration();
  let sub = await reg.pushManager.getSubscription();
  // المفتاح تغيّر (مثلًا تغير المفتاح السري للموقع): نشترك من جديد
  if (sub && !sameKey(sub, publicKey)) {
    await sub.unsubscribe().catch(() => {});
    sub = null;
  }
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) });
  await post('/me/push', sub.toJSON());
  return 'on';
}

export async function disablePush() {
  const reg = await navigator.serviceWorker.getRegistration('/');
  const sub = await reg?.pushManager.getSubscription();
  if (sub) {
    await del('/me/push', { endpoint: sub.endpoint }).catch(() => {});
    await sub.unsubscribe().catch(() => {});
  }
  return 'off';
}

/** بعد تسجيل الدخول: لو الإذن موجود من قبل نجدد ربط الجهاز بالحساب الحالي بهدوء */
export async function refreshPush() {
  if (!pushSupported() || Notification.permission !== 'granted') return;
  try {
    const reg = await navigator.serviceWorker.getRegistration('/');
    const sub = await reg?.pushManager.getSubscription();
    if (sub) await post('/me/push', sub.toJSON());
  } catch {
    // ما يهم — يقدر يفعّلها من صفحة الإشعارات
  }
}

/** عند تسجيل الخروج: الجهاز ما يستقبل إشعارات هذا الحساب بعد الحين (الاشتراك يبقى في المتصفح للدخول الجاي) */
export async function unlinkPush() {
  if (!pushSupported()) return;
  try {
    const reg = await navigator.serviceWorker.getRegistration('/');
    const sub = await reg?.pushManager.getSubscription();
    if (sub) await del('/me/push', { endpoint: sub.endpoint });
  } catch {
    // الخروج يكمل حتى لو فشل
  }
}
