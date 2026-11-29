import { createContext, useContext, useEffect, useMemo, useState, useCallback } from 'react';

// نظام اللغات: العربية (الأساسية، من اليمين لليسار) والإنجليزية والأردو.
// النصوص تُكتب بجانب بعضها: tr('نص عربي', 'English text')
// الأردو: ترجمة للشاشات الأساسية في lib/ur.js (مفتاحها النص الإنجليزي)، وأي نص ما له ترجمة يطلع بالإنجليزي.
// isAr = النص العربي، isRtl = اتجاه الصفحة (العربي والأردو من اليمين لليسار).

const I18nContext = createContext(null);
const STORAGE_KEY = 'salah_locale';
export const LOCALES = ['ar', 'en', 'ur'];

function initialLocale() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (LOCALES.includes(saved)) return saved;
  } catch {}
  return 'ar';
}

/** لغة الصفحة واتجاهها على <html> */
function applyDocumentLocale(locale) {
  document.documentElement.lang = locale;
  document.documentElement.dir = locale === 'en' ? 'ltr' : 'rtl';
}

export function I18nProvider({ children }) {
  const [locale, setLocaleState] = useState(initialLocale);
  // قاموس الأردو يتحمّل بس لما يختاره المستخدم (ما يثقّل الموقع على الباقي)
  const [ur, setUr] = useState(null);

  useEffect(() => {
    applyDocumentLocale(locale);
    try {
      localStorage.setItem(STORAGE_KEY, locale);
    } catch {}
    if (locale === 'ur' && !ur) import('./ur.js').then((m) => setUr(m.default)).catch(() => {});
  }, [locale, ur]);

  // الاتجاه يتغير فورًا (قبل رسم الواجهة باللغة الجديدة)، حتى تقيس العناصر — مثل مؤشر الهيدر — أماكنها في الاتجاه الصحيح
  const setLocale = useCallback((l) => {
    const next = LOCALES.includes(l) ? l : 'ar';
    applyDocumentLocale(next);
    setLocaleState(next);
  }, []);

  const value = useMemo(() => {
    const isAr = locale === 'ar';
    const isUr = locale === 'ur';
    const isRtl = locale !== 'en';
    const toUr = (en) => (en == null ? en : (ur?.[en] ?? en));
    return {
      locale,
      isAr,
      isUr,
      isRtl,
      dir: isRtl ? 'rtl' : 'ltr',
      setLocale,
      tr: (ar, en) => tidy(isAr ? ar : isUr ? (toUr(en) ?? ar) : (en ?? ar)),
      // اختيار الاسم المناسب من كائن فيه nameAr / nameEn
      L: (obj, base = 'name') => (obj ? (isAr ? obj[`${base}Ar`] : (isUr ? toUr(obj[`${base}En`]) : obj[`${base}En`]) || obj[`${base}Ar`]) : ''),
    };
  }, [locale, setLocale, ur]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

/** ترقيم خفيف (طلب المالك): بدون نقطة آخر النص ولا تعجب ولا شرطة طويلة ولا إيموجي — علامة الاستفهام والـ… تبقى */
export function tidy(text) {
  if (typeof text !== 'string') return text;
  return text
    .replace(/ ?(👋|🎁|🎉|✨|🚀)/gu, '')
    .replace(/ — /g, ' ')
    .replace(/!+/g, '')
    .replace(/(?<![.\s])\.(?=\s*$)/, '');
}

export function useI18n() {
  return useContext(I18nContext);
}
