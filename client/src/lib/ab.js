import { useEffect, useState } from 'react';
import { api } from './api.js';

/*
  تجربة نسختين (A/B): كل زائر ياخذ نسخة ثابتة (تنحفظ في متصفحه)، ونعدّ مرة وحدة بالجلسة «شاف»، و«ضغط» عند التحويل.
  النتايج في لوحة الإدارة (نبض المنصة). التجارب المسموحة معرّفة في الخادم (EXPERIMENTS في routes/public.js).
*/
function pick(experiment) {
  try {
    const key = `fazaa.ab.${experiment}`;
    let v = localStorage.getItem(key);
    if (v !== 'a' && v !== 'b') {
      v = Math.random() < 0.5 ? 'a' : 'b';
      localStorage.setItem(key, v);
    }
    return v;
  } catch {
    return 'a';
  }
}

function send(experiment, variant, event) {
  try {
    const key = `fazaa.ab.${experiment}.${event}`;
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, '1');
  } catch {
    return;
  }
  api('/ab', { method: 'POST', body: { experiment, variant, event } }).catch(() => {});
}

/** يرجع 'a' أو 'b' ويسجّل إن الزائر شاف النسخة */
export function useVariant(experiment) {
  const [variant] = useState(() => pick(experiment));
  useEffect(() => send(experiment, variant, 'view'), [experiment, variant]);
  return variant;
}

export const abConvert = (experiment) => send(experiment, pick(experiment), 'convert');
