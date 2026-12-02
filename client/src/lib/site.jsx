import { createContext, useContext, useEffect, useMemo, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { get } from './api.js';
import { tidy, useI18n } from './i18n.jsx';
import { loadFont, loadLatinFont } from './fonts.js';
import { boot, bootAt } from './boot.js';

// إعدادات الموقع من لوحة الإدارة (الألوان، الهوية، المحتوى، الأقسام، المزايا) — تُطبق بدون تعديل الكود
const SiteContext = createContext(null);

const FALLBACK = {
  theme: { brand: '#12a150', pop: '#ff5a3c', sun: '#ffc53d', canvas: '#f0f5ee', font: 'rubik', latinFont: 'rubik' },
  branding: { nameAr: 'فزعة', nameEn: 'Fazaa', taglineAr: '', taglineEn: '' },
  content: {},
  home: { sections: [], quickServices: [] },
  contact: {},
  announcement: { enabled: false },
  features: { serviceRequests: true, reviews: true, reports: true, featuredListings: true, subscriptions: true, customerRegistration: true, companyRegistration: true },
  seo: {},
  faq: { items: [] },
  registration: { customers: true, companies: true, emailReady: true },
  payments: { enabled: false, testMode: false },
  auth: { google: false, turnstileSiteKey: '' },
};

const HEX = /^#[0-9a-f]{6}$/i;

// أسماء الخطوط المضمّنة في الموقع (نفس القائمة في إعدادات الخادم)
export const FONT_FAMILIES = {
  rubik: '"Rubik Variable"',
  almarai: '"Almarai"',
  plex: '"IBM Plex Sans Arabic"',
  tajawal: '"Tajawal"',
  cairo: '"Cairo"',
  readex: '"Readex Pro"',
};
// خط الواجهة الإنجليزية (والكلمات والأرقام الإنجليزية داخل الصفحات العربية)
export const LATIN_FONT_FAMILIES = {
  rubik: '"Rubik Variable"',
  figtree: '"Figtree Variable"',
  jakarta: '"Plus Jakarta Sans Variable"',
  inter: '"Inter Variable"',
  plex: '"IBM Plex Sans"',
};

function applyTheme(theme) {
  const root = document.documentElement.style;
  for (const key of ['brand', 'pop', 'sun', 'canvas']) {
    // اللون الافتراضي يسيبه للـ CSS عشان النهاري ياخد درجته الهادية والليلي يفضل زي ما هو
    if (HEX.test(theme?.[key] || '') && theme[key].toLowerCase() !== FALLBACK.theme[key]) root.setProperty(`--${key}`, theme[key]);
    else root.removeProperty(`--${key}`);
  }
  if (FONT_FAMILIES[theme?.font]) {
    loadFont(theme.font);
    root.setProperty('--app-font', FONT_FAMILIES[theme.font]);
  }
  if (LATIN_FONT_FAMILIES[theme?.latinFont]) {
    loadLatinFont(theme.latinFont);
    root.setProperty('--latin-font', LATIN_FONT_FAMILIES[theme.latinFont]);
  }
  document.documentElement.toggleAttribute('data-custom-brand', HEX.test(theme?.brand || '') && theme.brand.toLowerCase() !== FALLBACK.theme.brand);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta && HEX.test(theme?.brand || '')) meta.setAttribute('content', theme.brand);
}

// ألوان وخط الموقع من بيانات أول فتح قبل أول رسم (بدل ما تتغير بعد ما يوصل طلب الإعدادات)
if (boot.settings?.theme) applyTheme(boot.settings.theme);

export function SiteProvider({ children }) {
  // أول فتح: الإعدادات جاية داخل الصفحة (lib/boot.js) فالصفحة ترتسم مرة وحدة بألوانها الصح
  const { data } = useQuery({ queryKey: ['site-settings'], queryFn: () => get('/settings'), staleTime: 60_000, refetchOnWindowFocus: true, initialData: boot.settings, initialDataUpdatedAt: bootAt });
  const { isAr } = useI18n();
  const site = data || FALLBACK;

  useEffect(() => {
    if (data?.theme) applyTheme(data.theme);
  }, [data]);

  // أيقونة تبويب المتصفح = الشعار المرفوع (إن وُجد)
  useEffect(() => {
    const logo = data?.branding?.logo;
    if (!data) return;
    let link = document.querySelector('link[rel="icon"]');
    if (!link) {
      link = document.createElement('link');
      link.rel = 'icon';
      document.head.appendChild(link);
    }
    link.type = logo ? 'image/webp' : 'image/svg+xml';
    link.href = logo || '/favicon.svg';
  }, [data]);

  // الخادم يكتب وصف كل صفحة بالعربي (شركة، خدمة، مدينة…) — نبدّله بس لو الزائر حوّل للإنجليزي
  const pageDescription = useRef(null);
  useEffect(() => {
    const meta = document.querySelector('meta[name="description"]');
    if (!meta) return;
    pageDescription.current ??= meta.getAttribute('content');
    meta.setAttribute('content', (!isAr && site.seo?.descriptionEn) || pageDescription.current);
  }, [site, isAr]);

  const value = useMemo(
    () => ({
      ...site,
      loaded: !!data,
      brandName: isAr ? site.branding?.nameAr || 'فزعة' : site.branding?.nameEn || 'Fazaa',
    }),
    [site, data, isAr]
  );
  return <SiteContext.Provider value={value}>{children}</SiteContext.Provider>;
}

export function useSite() {
  return useContext(SiteContext) || { ...FALLBACK, loaded: false, brandName: 'فزعة' };
}

/** نص من المحتوى حسب اللغة، مع نص افتراضي */
export function useContent() {
  const { content } = useSite();
  const { isAr } = useI18n();
  return (key, fallbackAr, fallbackEn) => {
    const v = content?.[`${key}${isAr ? 'Ar' : 'En'}`];
    return tidy(v && String(v).trim() ? v : isAr ? fallbackAr : fallbackEn ?? fallbackAr);
  };
}
