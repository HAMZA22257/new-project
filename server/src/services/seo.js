import { publicUrl } from '../integrations/storage.js';
import fs from 'node:fs';
import { sql, one } from '../db/index.js';
import { config } from '../config.js';
import { escapeHtml } from '../lib/text.js';
import { getCatalog } from './catalog.js';
import { siteSetting, publicContactsOn } from './settings.js';
import { priceGuide, bestList, bestCombos, areaPriceCombos } from './discovery.js';
import { serviceFaq, faqJsonLd } from './serviceFaq.js';

const MONTHS_AR = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
export const monthLabelAr = (month) => `${MONTHS_AR[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;

// عناوين ووصف الصفحات لمحركات البحث ومعاينات الروابط (واتساب وغيره) — تُكتب داخل index.html من الخادم،
// لأن برامج المعاينة لا تشغّل JavaScript. المحتوى العربي هو الأساس (جمهور الموقع).

const abs = (p) => `${config.appUrl}${p}`;
const clip = (s, n = 170) => {
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};

const STATIC = {
  '/services': ['كل الخدمات', 'تصفّح كل خدمات فزعة: صيانة وتكييف وسباكة وسيارات ومقاولات وتنظيف وغيرها، وقارن الشركات الموثّقة في مدينتك.'],
  '/search': ['الشركات', 'دوّر على الشركات ومقدمي الخدمات الموثّقين في مدينتك، وقارن الأسعار والتقييمات.'],
  '/now': ['فزعة الآن: سطحة وفتح أقفال ومساعدة على الطريق', 'شركات فاتحة الحين وقريبة منك للسطحة وفتح الأقفال والمساعدة على الطريق والبنشر. اتصل على طول.'],
  '/business': ['فزعة للشركات', 'سجّل شركتك مجانًا في فزعة، اعرض خدماتك وأسعارك، وتجيك الاتصالات والطلبات من عملاء في مدينتك.'],
  '/about': ['عن فزعة', 'فزعة حلقة وصل موثوقة ومنظمة بين العميل ومقدم الخدمة في السعودية.'],
  '/how-it-works': ['كيف تشتغل فزعة؟', 'دوّر، قارن، وبعدين كلّم الشركة المناسبة. وللشركات: سجّل وتجيك العملاء.'],
  '/fazaa-score': ['كيف تنحسب درجة فزعة؟', 'درجة فزعة رقم من 100 لكل شركة وفني من بيانات حقيقية: التقييمات والالتزام وسرعة الرد والتوثيق والخبرة. ما تنشرى ولا تتعدل يدويًا.'],
  '/help': ['مركز المساعدة', 'كل أجوبة أسئلتك عن فزعة: الطلبات، الدفع والاسترداد، النقاط والرصيد، الضمان، وللشركات — ابحث بأي كلام أو اسأل المساعد.'],
  '/deals': ['عروض الحي: خصم جماعي مع جيرانك', 'شركات موثّقة تعطي خصم جماعي لما يشترك عدد من الجيران في نفس الحي — انضم وشارك الرابط.'],
  '/price-calculator': ['حاسبة السعر: كم تكلّف الخدمة؟', 'احسب السعر التقريبي لأي خدمة (تكييف، سباكة، تنظيف، سيارات...) في مدينتك من أسعار حقيقية قدّمتها الشركات في فزعة.'],
  '/ask': ['اسأل فني: أسئلة وأجوبة من فنيين موثّقين', 'اسأل عن مكيفك أو سيارتك أو بيتك، ويجاوبك فنيين من شركات موثّقة في فزعة — ببلاش.'],
  '/faq': ['الأسئلة الشائعة', 'إجابات سريعة لأكثر الأسئلة اللي توصلنا من العملاء والشركات في فزعة.'],
  '/contact': ['تواصل معنا', 'عندك سؤال أو اقتراح أو مشكلة؟ كلّم فريق فزعة.'],
  '/tips': ['نصائح فزعة', 'نصائح قصيرة ومفيدة عن الصيانة والسيارات والبيت واختيار الشركة المناسبة.'],
  '/cities': ['المدن', 'اختر مدينتك وشوف كل الخدمات والشركات الموثّقة فيها: الرياض، جدة، الدمام، مكة، المدينة وغيرها.'],
  '/market': ['فزعة ماركت', 'سوق بين المنشآت تبيع وتشتري فيه الفائض والمواد والمعدات بدفع آمن.'],
  '/terms': ['الشروط والأحكام', 'شروط استخدام منصة فزعة.'],
  '/privacy': ['سياسة الخصوصية', 'كيف نحمي بياناتك في فزعة.'],
  '/accessibility': ['سهولة الوصول', 'التزام فزعة إن الموقع يناسب الكل: قارئ الشاشة، لوحة المفاتيح، والخط الكبير — وكيف تبلغنا عن أي مشكلة.'],
  '/status': ['حالة الخدمة', 'هل الموقع والدفع والإشعارات شغالة الحين؟'],
};

/** عدد الشركات الظاهرة للعامة التي تقدم خدمة في مدينة (لتجنب فهرسة صفحات فارغة) */
async function countCompanies(serviceId, cityId) {
  const [{ n }] = await sql`
    SELECT COUNT(DISTINCT c.id)::int AS n FROM companies c JOIN company_services cs ON cs.company_id = c.id
    WHERE c.status = 'verified' AND cs.service_id = ${serviceId}
      AND (c.city_id = ${cityId} OR EXISTS (SELECT 1 FROM company_service_areas sa WHERE sa.company_id = c.id AND sa.city_id = ${cityId}))`;
  return n;
}

/** مسار الصفحة لجوجل: [[الاسم، الرابط]...] */
const breadcrumbs = (items) => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: items.map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: abs(path) })),
});

// كل المسارات العليا في الواجهة (client/src/App.jsx) — مسار جديد هناك لازم ينضاف هنا
const SPA_ROUTES = new Set(['about', 'accessibility', 'status', 'account', 'admin', 'ask', 'best', 'business', 'c', 'cities', 'companies', 'company', 'compare', 'contact', 'deals', 'faq', 'fazaa-score', 'forgot-password', 'gift', 'help', 'history', 'how-it-works', 'login', 'market', 'now', 'price-calculator', 'prices', 'print', 'privacy', 'register', 'reset-password', 's', 'search', 'services', 'team', 'terms', 'tips', 'track', 'verify-email']);
// صفحات تفاصيل يتحقق pageMeta من وجودها: لو وصل آخره معناها الرابط مو موجود
const DETAIL_ROUTES = new Set(['best', 'c', 'cities', 'companies', 's', 'services', 'tips']);

/** بيانات الصفحة حسب المسار: { title, description, image, noindex, notFound } */
export async function pageMeta(pathname) {
  const [seo, branding] = await Promise.all([siteSetting('seo'), siteSetting('branding')]);
  const brand = branding.nameAr || 'فزعة';
  const site = { title: seo.titleAr, description: seo.descriptionAr, image: '/og/default.jpg' };
  const page = (title, description, extra = {}) => ({ ...site, title: title.includes(brand) ? title : `${title} | ${brand}`, description: clip(description), ...extra });
  const parts = pathname.replace(/\/+$/, '').split('/').filter(Boolean).map((p) => decodeURIComponent(p));

  if (!parts.length) {
    return {
      ...site,
      jsonLd: [
        { '@context': 'https://schema.org', '@type': 'Organization', name: brand, url: abs('/'), logo: abs('/brand/apple-touch-icon.png') },
        { '@context': 'https://schema.org', '@type': 'WebSite', name: brand, url: abs('/'), inLanguage: 'ar', potentialAction: { '@type': 'SearchAction', target: `${abs('/search')}?q={search_term_string}`, 'query-input': 'required name=search_term_string' } },
      ],
    };
  }
  if (parts[0] === 's' && parts.length === 2) return { ...(await pageMeta(`/companies/${parts[1]}`)), canonical: `/companies/${encodeURIComponent(parts[1])}` };
  if (parts[0] === 'c' && parts.length === 2 && /^[a-z0-9-]{3,50}$/.test(parts[1])) {
    const c = await one(sql`SELECT title, subtitle FROM campaign_pages WHERE slug = ${parts[1]} AND is_active`);
    if (c) return page(c.title, c.subtitle || c.title);
  }
  if (parts[0] === 'history') return page('سجل صيانة', 'سجل خدمات موثّق من فزعة', { noindex: true });
  if (parts[0] === 'track') return page('متابعة طلب', 'حالة الطلب على فزعة', { noindex: true });
  if (parts[0] === 'faq' && parts.length === 1) {
    const faq = await siteSetting('faq');
    const items = (faq?.items || []).filter((x) => x.qAr && x.aAr).slice(0, 50);
    return page(...STATIC['/faq'], {
      jsonLd: items.length
        ? {
            '@context': 'https://schema.org',
            '@type': 'FAQPage',
            mainEntity: items.map((x) => ({ '@type': 'Question', name: x.qAr, acceptedAnswer: { '@type': 'Answer', text: x.aAr } })),
          }
        : undefined,
    });
  }
  if (STATIC[`/${parts[0]}`] && parts.length === 1) return page(...STATIC[`/${parts[0]}`]);

  if (parts[0] === 'services' && parts.length <= 3) {
    const { categories, cities } = await getCatalog();
    const service = categories.flatMap((c) => c.services).find((s) => s.slug === parts[1]);
    const city = parts[2] ? cities.find((c) => c.slug === parts[2]) : null;
    if (service && (!parts[2] || city)) {
      const types = service.types.slice(0, 3).map((t) => t.nameAr).join('، ');
      if (!city) {
        // أسئلة وأجوبة الصفحة (نفس اللي ظاهر فيها) ← تطلع في نتيجة جوجل
        const faq = await serviceFaq(service).catch(() => []);
        return page(`${service.nameAr} في السعودية`, `قارن الشركات الموثّقة لخدمة ${service.nameAr} في مدن السعودية${types ? ` (${types})` : ''}: الأسعار والتقييمات وشارات التوثيق، وكلّمهم على طول.`, {
          jsonLd: faq.length ? faqJsonLd(faq) : undefined,
        });
      }
      const empty = (await countCompanies(service.id, city.id)) === 0;
      const crumbs = breadcrumbs([[brand, '/'], ['الخدمات', '/services'], [service.nameAr, `/services/${service.slug}`], [`${service.nameAr} في ${city.nameAr}`, `/services/${service.slug}/${city.slug}`]]);
      // دليل الأسعار في الوصف (يطلع في نتيجة جوجل)
      const guide = await priceGuide(service.id, city.id).catch(() => null);
      const prices = guide ? ` السعر عادةً من ${guide.low} لـ ${guide.high} ريال.` : '';
      const faq = await serviceFaq(service, city).catch(() => []);
      return page(`${service.nameAr} في ${city.nameAr}`, `دوّر على الشركات الموثّقة لخدمة ${service.nameAr} في ${city.nameAr}${types ? ` (${types})` : ''}.${prices} قارن الأسعار والتقييمات وكلّمهم على طول عن طريق فزعة.`, {
        noindex: empty,
        jsonLd: faq.length ? [crumbs, faqJsonLd(faq)] : crumbs,
      });
    }
  }

  // "أسعار [خدمة] في حي [حي]، [مدينة]"
  if (parts[0] === 'prices' && parts.length === 4) {
    const { categories, cities } = await getCatalog();
    const service = categories.flatMap((c) => c.services).find((s) => s.slug === parts[1]);
    const city = cities.find((c) => c.slug === parts[2]);
    const area = city?.areas?.find((a) => a.slug === parts[3]);
    if (service && city && area) {
      const guide = await priceGuide(service.id, city.id, area.id).catch(() => null);
      const prices = guide ? ` السعر عادةً من ${guide.low} لـ ${guide.high} ريال حسب ${guide.count} عرض سعر حقيقي.` : '';
      const crumbs = breadcrumbs([[brand, '/'], ['الخدمات', '/services'], [service.nameAr, `/services/${service.slug}`], [`${service.nameAr} في ${city.nameAr}`, `/services/${service.slug}/${city.slug}`], [`حي ${area.nameAr}`, `/prices/${service.slug}/${city.slug}/${area.slug}`]]);
      return page(`أسعار ${service.nameAr} في حي ${area.nameAr}، ${city.nameAr}`, `كم سعر ${service.nameAr} في حي ${area.nameAr} بـ${city.nameAr}؟${prices} قارن الشركات اللي تخدم الحي واطلب عروض أسعار ببلاش.`, {
        // بدون بيانات خاصة بالحي الصفحة تكرار لصفحة المدينة: ما تنفهرس
        noindex: !guide,
        jsonLd: crumbs,
      });
    }
  }

  // صفحة المدينة: "خدمات الرياض"
  if (parts[0] === 'cities' && parts.length === 2) {
    const { cities } = await getCatalog();
    const city = cities.find((c) => c.slug === parts[1]);
    if (city) {
      const [{ n }] = await sql`
        SELECT COUNT(*)::int AS n FROM companies c WHERE c.status = 'verified'
          AND (c.city_id = ${city.id} OR EXISTS (SELECT 1 FROM company_service_areas sa WHERE sa.company_id = c.id AND sa.city_id = ${city.id}))`;
      return page(`خدمات ${city.nameAr}`, `كل الخدمات والشركات الموثّقة في ${city.nameAr}: صيانة وتكييف وسباكة وكهرباء وسيارات ونظافة وغيرها. قارن الأسعار والتقييمات واطلب على طول.`, {
        noindex: n === 0,
        jsonLd: breadcrumbs([[brand, '/'], ['المدن', '/cities'], [`خدمات ${city.nameAr}`, `/cities/${city.slug}`]]),
      });
    }
  }

  // "أفضل شركات سباكة في الرياض" (تتحدث كل شهر)
  if (parts[0] === 'best' && parts.length === 3) {
    const { categories, cities } = await getCatalog();
    const service = categories.flatMap((c) => c.services).find((x) => x.slug === parts[1]);
    const city = cities.find((c) => c.slug === parts[2]);
    if (service && city) {
      const list = await bestList(service.id, city.id).catch(() => null);
      if (list) {
        const path = `/best/${service.slug}/${city.slug}`;
        return page(`أفضل شركات ${service.nameAr} في ${city.nameAr} (${monthLabelAr(list.month)})`, `قائمة أفضل ${list.companies.length} شركات ${service.nameAr} في ${city.nameAr} حسب التقييمات الموثّقة والطلبات المنجزة على فزعة — تتحدث كل شهر.`, {
          jsonLd: [
            {
              '@context': 'https://schema.org',
              '@type': 'ItemList',
              name: `أفضل شركات ${service.nameAr} في ${city.nameAr}`,
              itemListElement: list.companies.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.name, url: abs(`/companies/${c.slug}`) })),
            },
            breadcrumbs([[brand, '/'], [`خدمات ${city.nameAr}`, `/cities/${city.slug}`], [`أفضل شركات ${service.nameAr}`, path]]),
          ],
        });
      }
      return { ...page(`شركات ${service.nameAr} في ${city.nameAr}`, `دوّر على شركات ${service.nameAr} في ${city.nameAr}.`), noindex: true };
    }
  }

  if (parts[0] === 'companies' && parts.length === 2) {
    const c = await one(sql`
      SELECT c.*, ci.name_ar AS city_ar,
             (SELECT string_agg(DISTINCT s.name_ar, '، ') FROM company_services cs JOIN services s ON s.id = cs.service_id WHERE cs.company_id = c.id) AS services_ar
      FROM companies c LEFT JOIN cities ci ON ci.id = c.city_id
      WHERE c.slug = ${parts[1]} AND c.status = 'verified' AND EXISTS (SELECT 1 FROM company_services cs WHERE cs.company_id = c.id)`);
    if (c) {
      const rating = c.rating_count > 0 ? ` ★ ${Number(c.rating_avg).toFixed(1)} (${c.rating_count} تقييم)` : '';
      const lead = [c.services_ar, c.city_ar && `في ${c.city_ar}`].filter(Boolean).join(' ');
      const badges = [c.cr_verified_at && 'سجل تجاري موثّق', c.phone_verified_at && 'تواصل موثّق'].filter(Boolean).join(' · ');
      const jsonLd = {
        '@context': 'https://schema.org',
        '@type': 'LocalBusiness',
        name: c.name,
        url: abs(`/companies/${c.slug}`),
        image: abs(`/og/company/${c.slug}.jpg`),
        description: clip(c.description, 300) || undefined,
        // الرقم يظهر بس لو أرقام الشركات مفتوحة للعامة (نفس قاعدة صفحة الشركة)
        telephone: (publicContactsOn() && c.phone) || undefined,
        address: { '@type': 'PostalAddress', addressLocality: c.city_ar || undefined, streetAddress: c.address || undefined, addressCountry: 'SA' },
        ...(c.lat != null && c.lng != null ? { geo: { '@type': 'GeoCoordinates', latitude: Number(c.lat), longitude: Number(c.lng) } } : {}),
        ...(c.rating_count > 0
          ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: Number(c.rating_avg).toFixed(1), reviewCount: c.rating_count, bestRating: 5, worstRating: 1 } }
          : {}),
      };
      return page(`${c.name}${rating}`, [lead, badges, c.description].filter(Boolean).join('. '), {
        image: `/og/company/${c.slug}.jpg?v=${new Date(c.updated_at).getTime()}-${c.rating_count}`,
        jsonLd: [jsonLd, breadcrumbs([[brand, '/'], ['الشركات', '/search'], [c.name, `/companies/${c.slug}`]])],
      });
    }
  }

  if (parts[0] === 'ask' && parts.length === 2 && /^\d{1,9}$/.test(parts[1])) {
    const q = await one(sql`SELECT id, title, body, created_at FROM questions WHERE id = ${Number(parts[1])} AND status = 'visible'`);
    if (q) {
      const answers = await sql`
        SELECT a.body, a.helpful_count, a.created_at, c.name FROM question_answers a JOIN companies c ON c.id = a.company_id AND c.status = 'verified'
        WHERE a.question_id = ${q.id} AND a.status = 'visible' ORDER BY a.helpful_count DESC, a.created_at LIMIT 5`;
      const answer = (a) => ({ '@type': 'Answer', text: a.body, upvoteCount: a.helpful_count, dateCreated: new Date(a.created_at).toISOString(), author: { '@type': 'Organization', name: a.name } });
      return page(q.title, answers[0]?.body || q.body || q.title, {
        type: 'article',
        noindex: !answers.length,
        jsonLd: answers.length
          ? { '@context': 'https://schema.org', '@type': 'QAPage', mainEntity: { '@type': 'Question', name: q.title, text: q.body || q.title, answerCount: answers.length, dateCreated: new Date(q.created_at).toISOString(), acceptedAnswer: answer(answers[0]), suggestedAnswer: answers.slice(1).map(answer) } }
          : undefined,
      });
    }
  }
  if (parts[0] === 'tips' && parts.length === 2) {
    const a = await one(sql`SELECT title_ar, excerpt_ar, body_ar, updated_at FROM articles WHERE slug = ${parts[1]} AND status = 'published'`);
    if (a) {
      const jsonLd = { '@context': 'https://schema.org', '@type': 'Article', headline: a.title_ar, description: clip(a.excerpt_ar || a.body_ar), dateModified: new Date(a.updated_at).toISOString(), inLanguage: 'ar', author: { '@type': 'Organization', name: brand }, publisher: { '@type': 'Organization', name: brand } };
      return page(a.title_ar, a.excerpt_ar || a.body_ar, { type: 'article', jsonLd });
    }
  }
  // رابط شركة أو خدمة أو مدينة أو مقال مو موجود، أو مسار ما تعرفه الواجهة: 404 حقيقي عشان جوجل ما يأرشفها كصفحات مكررة
  const known = SPA_ROUTES.has(parts[0]) && !(DETAIL_ROUTES.has(parts[0]) && parts.length > 1);
  return known ? site : { ...page('الصفحة مو موجودة', site.description), noindex: true, notFound: true };
}

/** يكتب العنوان والوصف ووسوم المعاينة داخل قالب index.html */
export function renderIndex(template, meta) {
  const image = abs(meta.image);
  const tags = [
    `<link rel="canonical" href="${escapeHtml(abs(meta.path || '/'))}" />`,
    `<meta property="og:type" content="${meta.type || 'website'}" />`,
    `<meta property="og:site_name" content="فزعة" />`,
    `<meta property="og:locale" content="ar_SA" />`,
    `<meta property="og:title" content="${escapeHtml(meta.title)}" />`,
    `<meta property="og:description" content="${escapeHtml(meta.description)}" />`,
    `<meta property="og:url" content="${escapeHtml(abs(meta.path || '/'))}" />`,
    `<meta property="og:image" content="${escapeHtml(image)}" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    meta.noindex ? `<meta name="robots" content="noindex, follow" />` : '',
    // بيانات منظمة (JSON-LD) — بيانات فقط وليست كودًا ينفّذ؛ نهرّب "<" حتى ما ينكسر الوسم
    ...[meta.jsonLd].flat().filter(Boolean).map((block) => `<script type="application/ld+json">${JSON.stringify(block).replace(/</g, '\\u003c')}</script>`),
    // بيانات أول فتح (الإعدادات + الخدمات) — الواجهة تقراها بدل ما تطلبها (client/src/lib/boot.js)
    meta.boot ? `<script type="application/json" id="boot-data">${JSON.stringify(meta.boot).replace(/</g, '\\u003c')}</script>` : '',
  ].filter(Boolean);
  // دوال بدل نصوص في replace: اسم شركة فيه "$'" أو "$&" ما يتفسر كنمط استبدال
  return template
    .replace(/<title>[\s\S]*?<\/title>/, () => `<title>${escapeHtml(meta.title)}</title>`)
    .replace(/<meta name="description" content="[^"]*"\s*\/?>/, () => `<meta name="description" content="${escapeHtml(meta.description)}" />`)
    .replace('</head>', () => `    ${tags.join('\n    ')}\n  </head>`);
}

// القالب يُقرأ مرة ويُعاد قراءته فقط عند تغيّر الملف (بعد بناء جديد للواجهة)
let templateCache = { mtime: 0, html: '' };
export function indexTemplate(file) {
  const { mtimeMs } = fs.statSync(file);
  if (mtimeMs !== templateCache.mtime) templateCache = { mtime: mtimeMs, html: fs.readFileSync(file, 'utf8') };
  return templateCache.html;
}

// ——— خريطة الموقع وملف robots ———
let sitemapCache = { at: 0, xml: '' };
export async function sitemapXml() {
  if (Date.now() - sitemapCache.at < 60 * 60_000 && sitemapCache.xml) return sitemapCache.xml;
  const { categories } = await getCatalog();
  const services = categories.flatMap((c) => c.services);
  const { cities } = await getCatalog();
  const [companies, combos, articles, best, cityRows, areaPrices, questions] = await Promise.all([
    sql`SELECT slug, updated_at, name, logo FROM companies c WHERE status = 'verified' AND EXISTS (SELECT 1 FROM company_services cs WHERE cs.company_id = c.id)`,
    // صفحات "خدمة في مدينة" التي فيها شركات فعلًا فقط (الفارغة لا تُفهرس)
    sql`
      SELECT DISTINCT s.slug AS service, ci.slug AS city FROM companies c
      JOIN company_services cs ON cs.company_id = c.id JOIN services s ON s.id = cs.service_id AND s.is_active
      JOIN cities ci ON ci.is_active AND (ci.id = c.city_id OR EXISTS (SELECT 1 FROM company_service_areas sa WHERE sa.company_id = c.id AND sa.city_id = ci.id))
      WHERE c.status = 'verified'`,
    sql`SELECT slug, updated_at FROM articles WHERE status = 'published'`,
    bestCombos(),
    // صفحات المدن اللي فيها شركات
    sql`
      SELECT DISTINCT ci.slug FROM cities ci JOIN companies c ON c.status = 'verified'
        AND (c.city_id = ci.id OR EXISTS (SELECT 1 FROM company_service_areas sa WHERE sa.company_id = c.id AND sa.city_id = ci.id))
      WHERE ci.is_active`,
    // أسعار الأحياء اللي فيها عروض حقيقية كفاية
    areaPriceCombos(),
    // "اسأل فني": الأسئلة اللي لها أجوبة بس
    sql`SELECT id, answered_at FROM questions WHERE status = 'visible' AND answers_count > 0 ORDER BY answered_at DESC LIMIT 5000`,
  ]);
  const url = (p, lastmod) => `<url><loc>${escapeHtml(abs(p))}</loc>${lastmod ? `<lastmod>${new Date(lastmod).toISOString().slice(0, 10)}</lastmod>` : ''}</url>`;
  const urls = [
    url('/'),
    ...Object.keys(STATIC).filter((p) => !['/search', '/terms', '/privacy'].includes(p)).map((p) => url(p)),
    ...services.map((s) => url(`/services/${s.slug}`)),
    ...combos.map((x) => url(`/services/${x.service}/${x.city}`)),
    // صورة الشركة (شعارها) تطلع في بحث الصور في جوجل
    ...companies.map((c) => url(`/companies/${c.slug}`, c.updated_at).replace('</url>', publicUrl(c.logo) ? `<image:image><image:loc>${escapeHtml(abs(publicUrl(c.logo)))}</image:loc><image:title>${escapeHtml(c.name)}</image:title></image:image></url>` : '</url>')),
    ...articles.map((a) => url(`/tips/${a.slug}`, a.updated_at)),
    ...(cities.length ? [url('/cities')] : []),
    ...cityRows.map((c) => url(`/cities/${c.slug}`)),
    ...best.map((x) => url(`/best/${x.service}/${x.city}`)),
    ...areaPrices.map((x) => url(`/prices/${x.service}/${x.city}/${x.area}`)),
    ...questions.map((q) => url(`/ask/${q.id}`, q.answered_at)),
  ];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${urls.join('\n')}\n</urlset>\n`;
  sitemapCache = { at: Date.now(), xml };
  return xml;
}

export function robotsTxt() {
  if (config.noindex) return 'User-agent: *\nDisallow: /\n';
  return [
    'User-agent: *',
    'Allow: /',
    // "/company/" بشرطة (وليس "/company") حتى لا تُمنع صفحات الشركات العامة "/companies/..."
    ...['/api/', '/account', '/company/', '/company$', '/admin', '/market/seller', '/market/orders', '/market/messages', '/login', '/register', '/company-login', '/company-register', '/tech-login', '/tech-register', '/verify-email', '/reset-password', '/forgot-password', '/track/', '/team', '/print/', '/history/', '/market/saved'].map(
      (p) => `Disallow: ${p}`
    ),
    '',
    `Sitemap: ${abs('/sitemap.xml')}`,
    '',
  ].join('\n');
}

/** llms.txt: ملخص الموقع لمساعدات الذكاء الاصطناعي (ChatGPT وغيره) عشان تفهمه وترشّحه */
export async function llmsTxt() {
  const { categories, cities } = await getCatalog();
  const [{ n }] = await sql`SELECT COUNT(*)::int AS n FROM companies WHERE status = 'verified'`;
  const lines = [
    '# فزعة (Fazaa)',
    '',
    '> منصة سعودية تدوّر فيها على شركات ومقدمي خدمات موثّقين بالسجل التجاري، وتقارن الأسعار والتقييمات، وتطلب الخدمة وتدفع بأمان. Saudi marketplace for verified home, car and business service providers.',
    '',
    `- الشركات الموثّقة: ${n}`,
    `- المدن: ${cities.map((c) => c.nameAr).join('، ')}`,
    '',
    '## الصفحات المهمة',
    `- [كل الخدمات](${abs('/services')})`,
    `- [دوّر على شركة](${abs('/search')})`,
    `- [فزعة الآن: طوارئ قريبة منك](${abs('/now')})`,
    `- [كيف تشتغل فزعة](${abs('/how-it-works')})`,
    `- [الأسئلة الشائعة](${abs('/faq')})`,
    `- [حاسبة السعر](${abs('/price-calculator')})`,
    `- [نصائح](${abs('/tips')})`,
    `- [للشركات: سجّل شركتك](${abs('/business')})`,
    '',
    '## الخدمات',
    ...categories.flatMap((c) => c.services.map((s) => `- [${s.nameAr} (${s.nameEn})](${abs(`/services/${s.slug}`)})`)),
    '',
  ];
  return lines.join('\n');
}
