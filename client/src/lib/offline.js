import { useEffect, useState } from 'react';

/*
  وضع بدون إنترنت: نحفظ في الجهاز آخر نسخة من بيانات مختارة (طلباتي وتفاصيلها، بيتي، شغلاتي، التصنيفات...)،
  ولو فتح الموقع وهو بدون نت تطلع الصفحات بآخر نسخة بدل صفحة فاضية. ما نسترجعها لما يكون فيه نت (البيانات من الخادم دايمًا)،
  وتنمسح عند تسجيل الخروج.
*/
const KEY = 'fazaa-offline-v1';
const KEEP = new Set(['me', 'catalog', 'site-settings', 'requests', 'request', 'my-jobs', 'my-job', 'my-assets', 'favorites', 'notifications', 'staff-jobs', 'my-company', 'plus', 'past-companies']);
const MAX_ENTRIES = 40;
const MAX_CHARS = 1_500_000;

export function initOfflineCache(qc) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
      for (const [key, data, at] of saved?.entries || []) if (qc.getQueryData(key) === undefined) qc.setQueryData(key, data, { updatedAt: at });
    } catch {
      // التخزين مقفول أو تالف: نكمل عادي
    }
  }
  let timer;
  const save = () => {
    try {
      const entries = qc
        .getQueryCache()
        .getAll()
        .filter((q) => KEEP.has(q.queryKey[0]) && q.state.status === 'success' && q.state.data !== undefined)
        .sort((a, b) => b.state.dataUpdatedAt - a.state.dataUpdatedAt)
        .slice(0, MAX_ENTRIES)
        .map((q) => [q.queryKey, q.state.data, q.state.dataUpdatedAt]);
      // ما نحفظ شي لزائر بدون حساب غير البيانات العامة
      if (!qc.getQueryData(['me'])?.user) return clearOfflineCache();
      let json = JSON.stringify({ entries });
      while (json.length > MAX_CHARS && entries.length > 1) {
        entries.pop();
        json = JSON.stringify({ entries });
      }
      localStorage.setItem(KEY, json);
    } catch {
      // المساحة خلصت أو التخزين مقفول
    }
  };
  qc.getQueryCache().subscribe((e) => {
    if (e.type !== 'updated' || e.action?.type !== 'success' || !KEEP.has(e.query.queryKey[0])) return;
    clearTimeout(timer);
    timer = setTimeout(save, 1500);
  });
}

export function clearOfflineCache() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // ما فيه تخزين
  }
}

/** متصل بالنت؟ (يتحدث لحاله) */
export function useOnline() {
  const [online, setOnline] = useState(() => typeof navigator === 'undefined' || navigator.onLine !== false);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}
