import { sql } from '../db/index.js';
import { z, zText, cleanText } from '../lib/validation.js';

// إعدادات المنصة التي يتحكم بها المالك من لوحة الإدارة (تُحفظ في platform_settings وتنعكس على الموقع فورًا).
// لا تُخزن هنا أي أسرار — كل المفاتيح وكلمات المرور في متغيرات البيئة فقط.

const CACHE_MS = 15_000; // مدة قصيرة حتى تتزامن عدة نسخ من الخادم
const cache = new Map();

export async function getSetting(key) {
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return hit.value;
  const [row] = await sql`SELECT value FROM platform_settings WHERE key = ${key}`;
  const value = row ? row.value : null;
  cache.set(key, { value, expires: Date.now() + CACHE_MS });
  return value;
}

export async function setSetting(key, value, userId = null, q = sql) {
  await q`
    INSERT INTO platform_settings (key, value, updated_by, updated_at) VALUES (${key}, ${q.json(value)}, ${userId}, now())
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`;
  cache.set(key, { value, expires: Date.now() + CACHE_MS });
}

export function clearSettingsCache() {
  cache.clear();
}

// ——— الألوان الجاهزة (فاتحة ومتناسقة، بعيدة عن قالب الأزرق والأبيض التقليدي) ———
// palm (الافتراضي) = نخيل + أحمر السدو + زعفران على خلفية مريمية فاتحة
export const THEME_PRESETS = {
  palm: { brand: '#0e6b57', pop: '#b4363c', sun: '#e0a12a', canvas: '#f5f7f3' },
  oasis: { brand: '#13708a', pop: '#b8423d', sun: '#e6b13f', canvas: '#f3f7f8' },
  najd: { brand: '#4b3f8f', pop: '#b4363c', sun: '#e2a83c', canvas: '#f6f5fa' },
  clay: { brand: '#7a4127', pop: '#2c7d6c', sun: '#d9a441', canvas: '#f6f5f1' },
  forest: { brand: '#2e6f45', pop: '#a8433a', sun: '#e0a63a', canvas: '#f3f6f1' },
  rose: { brand: '#9c3d63', pop: '#2a877a', sun: '#e3a43d', canvas: '#f9f6f8' },
};

export const HOME_SECTIONS = ['trust', 'categories', 'featured', 'how', 'companiesCta'];

const DEFAULTS = {
  theme: { preset: 'palm', ...THEME_PRESETS.palm },
  branding: {
    nameAr: 'صلّح',
    nameEn: 'Sallah',
    taglineAr: 'منصة تجمعك بأفضل الشركات ومقدمي الخدمات الموثّقين في السعودية',
    taglineEn: 'Connecting you with verified service companies across Saudi Arabia',
    // شعار مرفوع من لوحة الإدارة (فارغ = الشعار الافتراضي). logoHasName = الشعار يتضمن اسم المنصة فلا يُكرر النص بجانبه
    logo: '',
    logoHasName: false,
  },
  content: {
    heroBadgeAr: 'شركات موثّقة بسجل تجاري',
    heroBadgeEn: 'Companies verified by commercial registration',
    heroTitleAr: 'محتاج خدمة؟',
    heroTitleEn: 'Need a service?',
    heroHighlightAr: 'خلّ البحث على صلّح.',
    heroHighlightEn: 'Let Sallah handle the search.',
    heroSubtitleAr: 'ابحث عن الشركات ومقدمي الخدمات في مدينتك وحيّك، قارن الأسعار والتقييمات وشارات التحقق، واختر الأنسب لك.',
    heroSubtitleEn: 'Find companies and service providers in your city and district, compare prices, reviews and verification badges, and choose what suits you.',
    ctaTitleAr: 'عملاؤك يبحثون عنك الآن. خلّهم يلقونك.',
    ctaTitleEn: 'Customers are searching right now. Let them find you.',
    ctaTextAr: 'سجّل شركتك برقم السجل التجاري، أضف خدماتك وأسعارك، واستقبل الطلبات والاتصالات مباشرة. التسجيل مجاني.',
    ctaTextEn: 'Register with your CR number, add your services and prices, and receive requests and calls directly. Free to join.',
    aboutAr: '',
    aboutEn: '',
    termsAr: '',
    termsEn: '',
    privacyAr: '',
    privacyEn: '',
  },
  home: {
    sections: HOME_SECTIONS.map((key) => ({ key, enabled: true })),
    quickServices: ['ac', 'plumbing', 'electricity', 'cleaning', 'towing', 'car-maintenance'],
  },
  contact: { email: '', phone: '', whatsapp: '', addressAr: '', addressEn: '', x: '', instagram: '', snapchat: '', tiktok: '', linkedin: '' },
  announcement: { enabled: false, textAr: '', textEn: '', tone: 'brand', link: '' },
  features: {
    serviceRequests: true,
    reviews: true,
    reports: true,
    featuredListings: true,
    subscriptions: true,
    customerRegistration: true,
    companyRegistration: true,
  },
  seo: {
    titleAr: 'صلّح — ابحث وقارن واختر مقدم الخدمة المناسب',
    titleEn: 'Sallah — find, compare and choose the right service provider',
    descriptionAr: 'صلّح منصة سعودية للبحث عن الشركات ومقدمي الخدمات الموثّقين ومقارنة الأسعار والتقييمات.',
    descriptionEn: 'Sallah is a Saudi platform to find verified service companies and compare prices and reviews.',
  },
};

export async function siteSetting(section) {
  const stored = (await getSetting(`site.${section}`)) || {};
  return { ...DEFAULTS[section], ...stored };
}

export async function features() {
  return siteSetting('features');
}

// ——— مخططات التحقق (كل ما يُحفظ من لوحة الإدارة يمر من هنا) ———
const hex = z.string().trim().regex(/^#[0-9a-fA-F]{6}$/, { message: 'invalid_color' }).transform((v) => v.toLowerCase());
const longText = (max) => z.union([z.string(), z.null()]).optional().transform((v) => (v == null ? '' : cleanText(v))).pipe(z.string().max(max));
const httpsUrl = z.string().trim().max(300).refine((u) => u === '' || /^https:\/\/[^\s]+$/i.test(u), { message: 'invalid_url' });
const internalOrHttps = z
  .string()
  .trim()
  .max(300)
  .refine((u) => u === '' || /^https:\/\/[^\s]+$/i.test(u) || /^\/(?!\/)[\w\-./?=&%#]*$/.test(u), { message: 'invalid_url' });

export const SITE_SCHEMAS = {
  theme: z.object({ preset: z.enum([...Object.keys(THEME_PRESETS), 'custom']), brand: hex, pop: hex, sun: hex, canvas: hex }),
  branding: z.object({
    nameAr: zText(1, 40),
    nameEn: zText(1, 40),
    taglineAr: zText(0, 160),
    taglineEn: zText(0, 160),
    // يقبل فقط مسار ملف رفعته الإدارة عبر /admin/site/logo (لا روابط خارجية)
    logo: z
      .string()
      .trim()
      .max(120)
      .refine((v) => v === '' || /^\/uploads\/branding\/[a-f0-9]{32}\.webp$/.test(v), { message: 'invalid' })
      .default(''),
    logoHasName: z.boolean().default(false),
  }),
  content: z.object({
    heroBadgeAr: zText(0, 80),
    heroBadgeEn: zText(0, 80),
    heroTitleAr: zText(2, 80),
    heroTitleEn: zText(2, 80),
    heroHighlightAr: zText(0, 80),
    heroHighlightEn: zText(0, 80),
    heroSubtitleAr: zText(0, 300),
    heroSubtitleEn: zText(0, 300),
    ctaTitleAr: zText(0, 120),
    ctaTitleEn: zText(0, 120),
    ctaTextAr: zText(0, 400),
    ctaTextEn: zText(0, 400),
    aboutAr: longText(8000),
    aboutEn: longText(8000),
    termsAr: longText(30000),
    termsEn: longText(30000),
    privacyAr: longText(30000),
    privacyEn: longText(30000),
  }),
  home: z.object({
    sections: z
      .array(z.object({ key: z.enum(HOME_SECTIONS), enabled: z.boolean() }))
      .length(HOME_SECTIONS.length)
      .refine((list) => new Set(list.map((s) => s.key)).size === HOME_SECTIONS.length, { message: 'invalid' }),
    quickServices: z.array(z.string().trim().regex(/^[a-z0-9-]{1,50}$/)).max(10),
  }),
  contact: z.object({
    email: z.string().trim().max(254).refine((v) => v === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), { message: 'invalid_email' }),
    phone: z.string().trim().max(20).refine((v) => v === '' || /^[+\d\s-]{7,20}$/.test(v), { message: 'invalid_phone' }),
    whatsapp: z.string().trim().max(20).refine((v) => v === '' || /^\+?\d{9,15}$/.test(v.replace(/\s/g, '')), { message: 'invalid_phone' }),
    addressAr: zText(0, 200),
    addressEn: zText(0, 200),
    x: httpsUrl,
    instagram: httpsUrl,
    snapchat: httpsUrl,
    tiktok: httpsUrl,
    linkedin: httpsUrl,
  }),
  announcement: z.object({
    enabled: z.boolean(),
    textAr: zText(0, 200),
    textEn: zText(0, 200),
    tone: z.enum(['brand', 'pop', 'sun', 'dark']),
    link: internalOrHttps,
  }),
  features: z.object({
    serviceRequests: z.boolean(),
    reviews: z.boolean(),
    reports: z.boolean(),
    featuredListings: z.boolean(),
    subscriptions: z.boolean(),
    customerRegistration: z.boolean(),
    companyRegistration: z.boolean(),
  }),
  seo: z.object({ titleAr: zText(2, 120), titleEn: zText(2, 120), descriptionAr: zText(0, 300), descriptionEn: zText(0, 300) }),
};

export async function allSiteSettings() {
  const out = {};
  for (const section of Object.keys(SITE_SCHEMAS)) out[section] = await siteSetting(section);
  return out;
}

export { DEFAULTS as SITE_DEFAULTS };
