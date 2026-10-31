import { lazy, useEffect } from 'react';

/*
  صفحات تتحمّل عند الحاجة — ولو كودها وصل مسبقًا تنعرض فورًا بدون أي انتظار.
  React.lazy حتى لو الكود جاهز يوقف الصفحة لحظة، وReact يأخّر ظهورها لين ~300ms عشان يمنع الوميض
  = إحساس "تعليق" لما تضغط أي رابط. هنا: الكود الجاهز ينعرض على طول، وغير الجاهز يتحمّل عادي.
*/
const loaded = new Map();

export const loadModule = (loader) =>
  loader().then((m) => {
    loaded.set(loader, m);
    return m;
  });

/** فشل تحميل ملف صفحة (غالبًا بعد تحديث الموقع: ملفات النسخة القديمة انحذفت) */
export const isChunkError = (err) => /dynamically imported module|Importing a module script failed|error loading dynamically|Unable to preload|Loading chunk/i.test(String(err?.message || err));

/** يعيد تحميل الصفحة مرة وحدة عشان يجيب النسخة الجديدة — وما يكررها خلال 30 ثانية (بدون حلقة لو النت مقطوع) */
export function reloadForNewVersion() {
  try {
    if (Date.now() - Number(sessionStorage.getItem('fazaa-chunk-reload') || 0) < 30_000) return false;
    sessionStorage.setItem('fazaa-chunk-reload', String(Date.now()));
  } catch {
    return false;
  }
  window.location.reload();
  return true;
}

export function page(loader, name = 'default') {
  const Lazy = lazy(() =>
    loadModule(loader)
      .then((m) => ({ default: m[name] }))
      // ننتظر إعادة التحميل بدل ما نعرض شاشة خطأ لحظة
      .catch((err) => (isChunkError(err) && reloadForNewVersion() ? new Promise(() => {}) : Promise.reject(err)))
  );
  function Page(props) {
    const Ready = loaded.get(loader)?.[name];
    return Ready ? <Ready {...props} /> : <Lazy {...props} />;
  }
  return Page;
}

// آخر مرة المستخدم مرّر أو ضغط أو كتب — التحميل المسبق ما يشتغل وقتها (تجهيز كود صفحة وسط التمرير يقطّع)
let lastInput = 0;
if (typeof window !== 'undefined') {
  const mark = () => (lastInput = performance.now());
  for (const type of ['scroll', 'wheel', 'pointerdown', 'touchstart', 'keydown']) window.addEventListener(type, mark, { passive: true, capture: true });
}
const idle = (fn) => (window.requestIdleCallback ? window.requestIdleCallback(fn) : setTimeout(fn, 1000));
const QUIET_MS = 1200;

/** يحمّل كود الصفحات بالدور في أوقات الفراغ وما المستخدم يتفاعل — إلا لو موفّر بيانات أو نته بطيء */
export function usePreload(loaders, key = '') {
  useEffect(() => {
    const net = navigator.connection;
    if (net?.saveData || /(^|-)2g$/.test(net?.effectiveType || '')) return undefined;
    const queue = loaders.filter((l) => l && !loaded.has(l));
    let stopped = false;
    let timer = 0;
    const next = () => {
      if (stopped || !queue.length) return;
      const busy = performance.now() - lastInput;
      if (busy < QUIET_MS) {
        timer = setTimeout(() => idle(next), QUIET_MS - busy);
        return;
      }
      loadModule(queue.shift())
        .catch(() => {})
        .finally(() => idle(next));
    };
    const start = () => (timer = setTimeout(() => idle(next), 1500));
    if (document.readyState === 'complete') start();
    else window.addEventListener('load', start, { once: true });
    return () => {
      stopped = true;
      clearTimeout(timer);
      window.removeEventListener('load', start);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
}
