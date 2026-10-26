import { api } from './api.js';

// "فين الناس بتقف": كل خطوة تنرسل مرة بالجلسة (رقم بس — بدون أي بيانات عن الشخص)
export function trackStep(step) {
  try {
    const key = `fazaa.funnel.${step}`;
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, '1');
  } catch {
    return;
  }
  api('/funnel', { method: 'POST', body: { step } }).catch(() => {});
}
