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
  if (key === 'site.features') contactsPublic = !!value?.publicContacts;
}

// ——— الألوان الجاهزة: هادئة ورسمية (لون أساسي داكن + لون ثانوي خافت + خلفية محايدة) ———
// fazaa (الافتراضي) = ألوان الشعار بروح شبابية: أزرق مخضر أنصع من لون الشعار + برتقالي دافئ + أصفر مشمس + خلفية فاتحة نظيفة
export const THEME_PRESETS = {
  fazaa: { brand: '#12a150', pop: '#ff5a3c', sun: '#ffc53d', canvas: '#f3fcf5' },
  mint: { brand: '#12b76a', pop: '#ff5a3c', sun: '#ffc53d', canvas: '#e2efe5' },
  // ألوان سابقة متاحة للاختيار من لوحة الإدارة
  palm: { brand: '#0f6a4c', pop: '#c0432a', sun: '#e0a43a', canvas: '#ecefe8' },
  teal: { brand: '#0e7f8f', pop: '#c4561e', sun: '#ffc23d', canvas: '#eaf1f2' },
  calm: { brand: '#1d5560', pop: '#9b5c4b', sun: '#c8a24a', canvas: '#f5f6f7' },
  navy: { brand: '#1f3a5f', pop: '#8a5a44', sun: '#c8a24a', canvas: '#f5f6f8' },
  slate: { brand: '#334155', pop: '#8b5e3c', sun: '#c8a24a', canvas: '#f6f7f8' },
  sage: { brand: '#3d5a4c', pop: '#8c5b4a', sun: '#c4a14a', canvas: '#f5f6f3' },
  sand: { brand: '#5f4c3a', pop: '#2f5d62', sun: '#c49a45', canvas: '#f7f5f2' },
  plum: { brand: '#4b3b5c', pop: '#2f5d62', sun: '#c49a45', canvas: '#f6f5f8' },
};

// خطوط الموقع المتاحة (كلها مضمّنة في الواجهة — لا تُحمّل من خوادم خارجية)
// font = خط الواجهة العربية، latinFont = خط الواجهة الإنجليزية (والكلمات الإنجليزية)
export const FONTS = {
  rubik: 'Rubik',
  almarai: 'Almarai',
  plex: 'IBM Plex Sans Arabic',
  tajawal: 'Tajawal',
  cairo: 'Cairo',
  readex: 'Readex Pro',
};
export const LATIN_FONTS = {
  rubik: 'Rubik',
  figtree: 'Figtree',
  jakarta: 'Plus Jakarta Sans',
  inter: 'Inter',
  plex: 'IBM Plex Sans',
};

// urgent = خدمات الطوارئ (فزعة الآن)، cities = المدن التي نغطيها
export const HOME_SECTIONS = ['trust', 'categories', 'urgent', 'featured', 'how', 'cities', 'tips', 'companiesCta'];

const DEFAULTS = {
  theme: { preset: 'mint', ...THEME_PRESETS.mint, font: 'rubik', latinFont: 'rubik' },
  branding: {
    nameAr: 'فزعة',
    nameEn: 'Fazaa',
    taglineAr: 'منصة تجمعك بأفضل الشركات ومقدمي الخدمات الموثّقين في السعودية',
    taglineEn: 'Connecting you with verified service companies across Saudi Arabia',
    // شعار مرفوع من لوحة الإدارة (فارغ = الشعار الافتراضي). logoHasName = الشعار يتضمن اسم المنصة فلا يُكرر النص بجانبه
    logo: '',
    logoHasName: false,
  },
  content: {
    heroBadgeAr: 'شركات موثّقة بسجل تجاري',
    heroBadgeEn: 'Every business verified by commercial registration',
    heroTitleAr: 'محتاج خدمة؟',
    heroTitleEn: 'Need something done?',
    heroHighlightAr: 'خلّ البحث على فزعة.',
    heroHighlightEn: 'Fazaa has you covered.',
    heroSubtitleAr: 'دوّر على الشركات ومقدمي الخدمات في مدينتك وحيّك، قارن الأسعار والتقييمات وشارات التوثيق، واختر اللي يناسبك.',
    heroSubtitleEn: 'Find trusted, verified service companies in your city. Compare prices, reviews and credentials — then choose the one that’s right for you.',
    ctaTitleAr: 'عملاؤك يدوّرون عليك الحين. خلّهم يلقونك.',
    ctaTitleEn: 'Customers are looking for you. Make sure they find you.',
    ctaTextAr: 'سجّل شركتك برقم السجل التجاري، أضف خدماتك وأسعارك، وتجيك الطلبات والاتصالات على طول. التسجيل مجاني.',
    ctaTextEn: 'Sign up with your CR number, list your services and prices, and start receiving calls and requests directly. It’s free to join.',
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
  contact: { email: '', phone: '', whatsapp: '', addressAr: '', addressEn: '', legalName: '', crNumber: '', vatNumber: '', ecomUrl: '', x: '', instagram: '', snapchat: '', tiktok: '', linkedin: '' },
  announcement: { enabled: false, textAr: '', textEn: '', tone: 'brand', link: '' },
  // وضع الصيانة: الزوار يشوفون "نرجع بعد دقايق" (503)، والإدارة تكمل عادي، وإشعارات الدفع تظل تشتغل
  maintenance: { enabled: false, messageAr: '', messageEn: '' },
  features: {
    serviceRequests: true,
    reviews: true,
    reports: true,
    featuredListings: true,
    subscriptions: true,
    customerRegistration: true,
    companyRegistration: true,
    // مساعد فزعة يرد على رقم الواتساب المربوط (مقفول افتراضيًا: الرقم ممكن يكون شخصي)
    whatsappBot: false,
    // أرقام وواتساب وإيميل ومواقع الشركات للعامة: مقفولة افتراضيًا — التواصل والدفع داخل فزعة (عشان العمولة وحماية العميل)
    publicContacts: false,
  },
  // الأسئلة الشائعة (تُعدّل من لوحة الإدارة). audience: customers أو companies
  faq: {
    items: [
      {
        audience: 'customers',
        qAr: 'فزعة مجانية؟',
        aAr: 'إيه. البحث والمقارنة مجانًا وما تحتاج لها حساب. تحتاج حساب بس لما ترسل طلب أو تحفظ شركة.',
        qEn: 'Is Fazaa free to use?',
        aEn: 'Yes. Searching and comparing are free and don’t require an account. You only need one to send a request or save a company.',
      },
      {
        audience: 'customers',
        qAr: 'كيف أعرف إن الشركة موثوقة؟',
        aAr: 'نتحقق من السجل التجاري لكل شركة قبل ما تطلع. والفني المستقل (اللي يشتغل لحاله بدون سجل) يوثّق جواله وتطلع عليه شارة «فني مستقل»، ولو وثّق هويته تطلع له شارة زيادة. الشارات في كل صفحة توضح بالضبط وش تحققنا منه، والتقييمات ما يكتبها إلا عميل خلّص طلب حقيقي.',
        qEn: 'How do I know a company is trustworthy?',
        aEn: 'We verify every company’s commercial registration before it goes live. Independent technicians (working on their own, without a CR) verify their phone and carry an “Independent technician” badge, plus an extra badge once their ID is verified. The badges on each page show exactly what we verified, and only customers who completed a real job can leave a review.',
      },
      {
        audience: 'customers',
        qAr: 'الأسعار اللي تطلع نهائية؟',
        aAr: 'الأسعار تقريبية يحطها مقدم الخدمة، والسعر النهائي يعتمد على الشغل والموقع وقطع الغيار. اتفق على السعر النهائي مع الشركة قبل ما يبدأ الشغل.',
        qEn: 'Are the listed prices final?',
        aEn: 'They’re estimates set by the provider. The final price depends on the job, location and parts — agree on it with the company before any work starts.',
      },
      {
        audience: 'customers',
        qAr: 'كيف أدفع؟ وفلوسي مضمونة؟',
        aAr: 'لما الشركة تحدد السعر تدفع عن طريق فزعة (مدى، فيزا، ماستركارد، أبل باي). المبلغ ينحفظ عندنا وما يوصل الشركة إلا بعد ما يخلص الشغل وتأكد أنت، أو تلقائيًا بعد أيام من انتهائه. ولو انلغى الطلب يرجع لك المبلغ كامل.',
        qEn: 'How do I pay, and is my money safe?',
        aEn: 'Once the company sets a price you pay through Fazaa (mada, Visa, Mastercard, Apple Pay). We hold the money and release it to the company only after the job is done and you confirm, or automatically a few days after it ends. If the request is cancelled you get a full refund.',
      },
      {
        audience: 'customers',
        qAr: 'كيف أبلّغ عن شركة أو مشكلة؟',
        aAr: 'اضغط "بلّغ" في صفحة الشركة، أو راسلنا من صفحة تواصل معنا. فريقنا يراجع كل بلاغ وياخذ الإجراء المناسب.',
        qEn: 'How do I report a company or a problem?',
        aEn: 'Tap “Report” on the company’s page, or message us from the Contact page. Our team reviews every report and takes action.',
      },
      {
        audience: 'customers',
        qAr: 'بياناتي محمية؟',
        aAr: 'إيه. ما نشارك بياناتك إلا مع الشركة اللي ترسل لها طلب، وما نخزن بيانات البطاقات، وتقدر تحذف حسابك متى ما تبي.',
        qEn: 'Is my data safe?',
        aEn: 'Yes. We only share your details with the company you send a request to, we never store card details, and you can delete your account at any time.',
      },
      {
        audience: 'companies',
        qAr: 'كيف أسجّل شركتي؟',
        aAr: 'سوّ حساب شركة وأدخل رقم السجل التجاري (نتحقق منه من وزارة التجارة)، وكمّل ملفك (الشعار والخدمات والأسعار ومناطق الخدمة) وأرسله. ما عندك سجل؟ سجّل كفني مستقل من صفحة «سجّل كفني» وتوثّق برقم جوالك.',
        qEn: 'How do I list my company?',
        aEn: 'Create a business account, enter your CR number (checked with the Ministry of Commerce), complete your profile (logo, services, prices and service areas) and submit it. No CR? Join as an independent technician and verify with your phone number.',
      },
      {
        audience: 'companies',
        qAr: 'أقدر أسجّل بدون سجل تجاري؟',
        aAr: 'إيه، كفني مستقل: توثّق رقم جوالك برمز، ورقم وثيقة العمل الحر اختياري، وتوثيق هويتك يعطيك شارة زيادة. تستقبل الطلبات وتقدّم عروض أسعار مثل الشركات وتطلع بشارة «فني مستقل». البيع في فزعة ماركت للمنشآت اللي عندها سجل بس، والشراء متاح لك.',
        qEn: 'Can I join without a commercial registration?',
        aEn: 'Yes, as an independent technician: verify your phone with a code; a freelance document number is optional and verifying your ID adds a badge. You get requests and send quotes like companies, with an “Independent technician” badge. Selling on Fazaa Market is for businesses with a CR only — you can still buy.',
      },
      {
        audience: 'companies',
        qAr: 'التسجيل مجاني؟',
        aAr: 'إيه، التسجيل والظهور في البحث مجانًا. باقة Pro اختيارية وتضيف مزايا مثل الظهور في قسم الشركات المميزة. وتقدر تدفع بالبطاقة أو بالتحويل البنكي.',
        qEn: 'Is listing free?',
        aEn: 'Yes — listing your company and appearing in search are free. The optional Pro plan adds extras, such as a spot in the Featured section.',
      },
      {
        audience: 'companies',
        qAr: 'متى تطلع شركتي للعملاء؟',
        aAr: 'بعد ما ترسل ملفك: أول ما يتوثّق سجلك التجاري (أو جوالك لو فني مستقل) ويكون ملفك مكتمل — فيه خدمة وحدة على الأقل — تطلع للعملاء تلقائيًا ويوصلك إشعار وإيميل.',
        qEn: 'When will customers see my company?',
        aEn: 'After you submit your profile: as soon as your CR (or your phone, for independent technicians) is verified and your profile is complete — with at least one service — you go live automatically and we notify you by email.',
      },
      {
        audience: 'companies',
        qAr: 'أقدر أشتري ترتيب أعلى في نتائج البحث؟',
        aAr: 'لا. الترتيب الأساسي بدرجة فزعة (التقييمات، الالتزام، سرعة الرد، التوثيق) وهذي ما تنشرى. مشتركين Pro ياخذون دفعة صغيرة في الترتيب (4 نقاط من 100) ويطلعون كمان في قسم الشركات المميزة عليه علامة واضحة — فالشركة اللي درجتها أعلى بفرق واضح تبقى قدّام.',
        qEn: 'Can I pay to rank higher in search?',
        aEn: 'Not really. Ranking is based mainly on the Fazaa score (ratings, reliability, reply speed, verification), which can’t be bought. Pro members get a small boost (4 points out of 100) and also appear in a clearly labeled featured section — so a company with a clearly higher score still ranks ahead.',
      },
    ],
  },
  seo: {
    titleAr: 'فزعة — دوّر وقارن واختر مقدم الخدمة المناسب',
    titleEn: 'Fazaa — Trusted service providers across Saudi Arabia',
    descriptionAr: 'فزعة منصة سعودية تدوّر فيها على الشركات ومقدمي الخدمات الموثّقين وتقارن الأسعار والتقييمات.',
    descriptionEn: 'Fazaa helps you find verified service companies across Saudi Arabia and compare their prices, reviews and credentials.',
  },
};

// نسخة متزامنة من «أرقام الشركات للعامة» (بطاقات الشركات تنبني بدون await) — تتحدث مع كل قراءة/حفظ للمزايا
let contactsPublic = false;
export const publicContactsOn = () => contactsPublic;

export async function siteSetting(section) {
  const stored = (await getSetting(`site.${section}`)) || {};
  const value = { ...DEFAULTS[section], ...stored };
  if (section === 'features') contactsPublic = !!value.publicContacts;
  if (section === 'theme') {
    // مجموعة ألوان جاهزة = ألوانها الحالية دائمًا (تحسين ألوان المجموعة يصل للموقع بدون إعادة الحفظ من لوحة الإدارة)
    if (THEME_PRESETS[value.preset]) Object.assign(value, THEME_PRESETS[value.preset]);
    // ألوان محفوظة من نسخة سابقة باسم مجموعة لم تعد موجودة تُعامل كألوان مخصصة
    else if (value.preset !== 'custom') value.preset = 'custom';
    if (!FONTS[value.font]) value.font = DEFAULTS.theme.font;
    if (!LATIN_FONTS[value.latinFont]) value.latinFont = DEFAULTS.theme.latinFont;
  }
  if (section === 'home') {
    // ترتيب محفوظ من نسخة أقدم: كل قسم جديد يُضاف (مفعّلًا) بعد القسم الذي يسبقه في الترتيب الافتراضي، والأقسام التي لم تعد موجودة تُحذف
    const list = (value.sections || []).filter((s) => HOME_SECTIONS.includes(s.key));
    HOME_SECTIONS.forEach((key, i) => {
      if (list.some((s) => s.key === key)) return;
      const prev = HOME_SECTIONS.slice(0, i).reverse().find((k) => list.some((s) => s.key === k));
      const at = prev ? list.findIndex((s) => s.key === prev) + 1 : 0;
      list.splice(at, 0, { key, enabled: true });
    });
    value.sections = list;
  }
  return value;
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
  theme: z.object({
    preset: z.enum([...Object.keys(THEME_PRESETS), 'custom']),
    brand: hex,
    pop: hex,
    sun: hex,
    canvas: hex,
    font: z.enum(Object.keys(FONTS)).default('rubik'),
    latinFont: z.enum(Object.keys(LATIN_FONTS)).default('rubik'),
  }),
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
    // بيانات المنشأة النظامية (نظام التجارة الإلكترونية + هيئة الزكاة): تظهر في الفوتر
    legalName: zText(0, 150).default(''),
    crNumber: z.string().trim().refine((v) => v === '' || /^[0-9]{10}$/.test(v), { message: 'invalid' }).default(''),
    vatNumber: z.string().trim().refine((v) => v === '' || /^3[0-9]{13}3$/.test(v), { message: 'invalid' }).default(''),
    ecomUrl: httpsUrl.default(''),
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
  maintenance: z.object({
    enabled: z.boolean(),
    messageAr: zText(0, 300),
    messageEn: zText(0, 300),
  }),
  features: z.object({
    serviceRequests: z.boolean(),
    reviews: z.boolean(),
    reports: z.boolean(),
    featuredListings: z.boolean(),
    subscriptions: z.boolean(),
    customerRegistration: z.boolean(),
    companyRegistration: z.boolean(),
    whatsappBot: z.boolean().default(false),
    publicContacts: z.boolean().default(false),
  }),
  seo: z.object({ titleAr: zText(2, 120), titleEn: zText(2, 120), descriptionAr: zText(0, 300), descriptionEn: zText(0, 300) }),
  faq: z.object({
    items: z
      .array(
        z.object({
          audience: z.enum(['customers', 'companies']),
          qAr: zText(3, 200),
          aAr: longText(2000).pipe(z.string().min(3)),
          qEn: zText(0, 200),
          aEn: longText(2000),
        })
      )
      .max(40),
  }),
};

export async function allSiteSettings() {
  const out = {};
  for (const section of Object.keys(SITE_SCHEMAS)) out[section] = await siteSetting(section);
  return out;
}

export { DEFAULTS as SITE_DEFAULTS };
