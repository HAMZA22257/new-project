import { createContext, useContext, useEffect, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { get } from './api.js';
import { useI18n } from './i18n.jsx';

// إعدادات الموقع من لوحة الإدارة (الألوان، الهوية، المحتوى، الأقسام، المزايا) — تُطبق بدون تعديل الكود
const SiteContext = createContext(null);

const FALLBACK = {
  theme: { brand: '#0e6b57', pop: '#b4363c', sun: '#e0a12a', canvas: '#f5f7f3' },
  branding: { nameAr: 'صلّح', nameEn: 'Sallah', taglineAr: '', taglineEn: '' },
  content: {},
  home: { sections: [], quickServices: [] },
  contact: {},
  announcement: { enabled: false },
  features: { serviceRequests: true, reviews: true, reports: true, featuredListings: true, subscriptions: true, customerRegistration: true, companyRegistration: true },
  seo: {},
  registration: { customers: true, companies: true, emailReady: true },
  payments: { enabled: false, testMode: false },
};

const HEX = /^#[0-9a-f]{6}$/i;

function applyTheme(theme) {
  const root = document.documentElement.style;
  for (const key of ['brand', 'pop', 'sun', 'canvas']) {
    if (HEX.test(theme?.[key] || '')) root.setProperty(`--${key}`, theme[key]);
  }
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta && HEX.test(theme?.brand || '')) meta.setAttribute('content', theme.brand);
}

export function SiteProvider({ children }) {
  const { data } = useQuery({ queryKey: ['site-settings'], queryFn: () => get('/settings'), staleTime: 60_000, refetchOnWindowFocus: true });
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
      brandName: isAr ? site.branding?.nameAr || 'صلّح' : site.branding?.nameEn || 'Sallah',
    }),
    [site, data, isAr]
  );
  return <SiteContext.Provider value={value}>{children}</SiteContext.Provider>;
}

export function useSite() {
  return useContext(SiteContext) || { ...FALLBACK, loaded: false, brandName: 'صلّح' };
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
