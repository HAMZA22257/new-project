import { createContext, useContext, useEffect, useMemo, useState, useCallback } from 'react';

// نظام اللغتين: العربية (الأساسية، من اليمين لليسار) والإنجليزية.
// النصوص تُكتب بجانب بعضها: tr('نص عربي', 'English text')

const I18nContext = createContext(null);
const STORAGE_KEY = 'salah_locale';

function initialLocale() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'ar' || saved === 'en') return saved;
  } catch {}
  return 'ar';
}

/** لغة الصفحة واتجاهها على <html> */
function applyDocumentLocale(locale) {
  document.documentElement.lang = locale;
  document.documentElement.dir = locale === 'ar' ? 'rtl' : 'ltr';
}

export function I18nProvider({ children }) {
  const [locale, setLocaleState] = useState(initialLocale);

  useEffect(() => {
    applyDocumentLocale(locale);
    try {
      localStorage.setItem(STORAGE_KEY, locale);
    } catch {}
  }, [locale]);

  // الاتجاه يتغير فورًا (قبل رسم الواجهة باللغة الجديدة)، حتى تقيس العناصر — مثل مؤشر الهيدر — أماكنها في الاتجاه الصحيح
  const setLocale = useCallback((l) => {
    const next = l === 'en' ? 'en' : 'ar';
    applyDocumentLocale(next);
    setLocaleState(next);
  }, []);

  const value = useMemo(() => {
    const isAr = locale === 'ar';
    return {
      locale,
      isAr,
      dir: isAr ? 'rtl' : 'ltr',
      setLocale,
      tr: (ar, en) => (isAr ? ar : en ?? ar),
      // اختيار الاسم المناسب من كائن فيه nameAr / nameEn
      L: (obj, base = 'name') => (obj ? (isAr ? obj[`${base}Ar`] : obj[`${base}En`] || obj[`${base}Ar`]) : ''),
    };
  }, [locale, setLocale]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  return useContext(I18nContext);
}
