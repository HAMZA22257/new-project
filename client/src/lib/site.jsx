import { createContext, useContext, useEffect, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { get } from './api.js';
import { useI18n } from './i18n.jsx';
import { loadFont, loadLatinFont } from './fonts.js';
import { boot, bootAt } from './boot.js';

// إعدادات الموقع من لوحة الإدارة (الألوان، الهوية، المحتوى، الأقسام، المزايا) — تُطبق بدون تعديل الكود
const SiteContext = createContext(null);

const FALLBACK = {
  theme: { brand: '#12b76a', pop: '#ff5a3c', sun: '#ffc53d', canvas: '#f5fbf8', font: 'rubik', latinFont: 'rubik' },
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
  auth: { google: false },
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

/** إضاءة اللون (0 أسود — 1 أبيض) */
function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function applyTheme(theme) {
  const root = document.documentElement.style;
  for (const key of ['brand', 'pop', 'sun', 'canvas']) {
    if (HEX.test(theme?.[key] || '')) root.setProperty(`--${key}`, theme[key]);
  }
  if (FONT_FAMILIES[theme?.font]) {
    loadFont(theme.font);
    root.setProperty('--app-font', FONT_FAMILIES[theme.font]);
  }
  if (LATIN_FONT_FAMILIES[theme?.latinFont]) {
    loadLatinFont(theme.latinFont);
    root.setProperty('--latin-font', LATIN_FONT_FAMILIES[theme.latinFont]);
  }
  // لون أساسي غامق (مثل حبر «فخامة»): في الوضع الليلي الأزرار والروابط تاخذ لون رملي فاتح بدله
  if (HEX.test(theme?.brand || '') && luminance(theme.brand) < 0.08) root.setProperty('--brand-night', '#eadbbd');
  else root.removeProperty('--brand-night');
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

  useEffect(() => {
    const desc = isAr ? site.seo?.descriptionAr : site.seo?.descriptionEn;
    const meta = document.querySelector('meta[name="description"]');
    if (meta && desc) meta.setAttribute('content', desc);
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
    return v && String(v).trim() ? v : isAr ? fallbackAr : fallbackEn ?? fallbackAr;
  };
}
