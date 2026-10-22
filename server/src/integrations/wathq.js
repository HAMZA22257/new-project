import { config } from '../config.js';
import { log } from '../lib/logger.js';

/**
 * التحقق من السجل التجاري عبر منصة "واثق" الرسمية التابعة لوزارة التجارة (developer.wathq.sa).
 * يتطلب اشتراكًا ومفتاح API (WATHQ_API_KEY). بدون المفتاح يتحول التحقق إلى مراجعة يدوية لوثيقة السجل.
 *
 * النتائج:
 *  { mode: 'manual' }                         — التكامل غير مفعّل (لا يوجد ادعاء بأي تحقق)
 *  { mode: 'wathq', found: false, reason? }   — السجل غير موجود / رقم قديم غير مقبول
 *  { mode: 'wathq', found: true, active, legalName, status, expiryDate, activities }
 *  { mode: 'error', reason? }                 — تعذر الاتصال (يُكمل يدويًا)
 */

export function wathqStatus() {
  return config.wathq.apiKey ? { configured: true, baseUrl: config.wathq.baseUrl } : { configured: false };
}

export function wathqConfigured() {
  return !!config.wathq.apiKey;
}

/** نسمح فقط بعناوين واثق الرسمية (حماية من توجيه الخادم لعناوين أخرى) — وخادم وهمي محلي في الاختبارات فقط */
export function isAllowedWathqUrl(url) {
  try {
    const u = new URL(url);
    if (config.env === 'test' && u.protocol === 'http:' && u.hostname === '127.0.0.1') return true;
    return u.protocol === 'https:' && (u.hostname === 'api.wathq.sa' || u.hostname.endsWith('.wathq.sa'));
  } catch {
    return false;
  }
}

/** رقم السجل التجاري السعودي: 10 أرقام (يشمل الرقم الوطني الموحد 7XXXXXXXXX) */
export function isValidCrNumber(value) {
  return /^[1-7]\d{9}$/.test(String(value ?? ''));
}

/** واثق يقبل الرقم الوطني الموحد (يبدأ بـ 7) للسجلات النشطة */
export function isUnifiedNumber(value) {
  return /^7\d{9}$/.test(String(value ?? ''));
}

// كلمات الشكل القانوني لا تميّز المنشأة (شركة، مؤسسة، ذات مسؤولية محدودة...) فلا تدخل في المقارنة
const LEGAL_WORDS = new Set(
  ['شركه', 'موسسه', 'مصنع', 'مكتب', 'ذات', 'مسووليه', 'مسيوليه', 'محدوده', 'شخص', 'واحد', 'مساهمه', 'مقفله', 'فرع', 'و', 'company', 'co', 'est', 'establishment', 'ltd', 'llc', 'limited', 'the', 'and', 'for', 'of']
);

/** كلمات الاسم بعد توحيد الكتابة: بدون تشكيل وتطويل، الألف والتاء المربوطة والياء موحّدة، وبدون "ال" و"لل" في أول الكلمة */
export function nameTokens(value) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .split(' ')
    .filter(Boolean)
    .map((w) => (w.length > 4 ? w.replace(/^(وال|بال|لل|ال)/, '') : w))
    .filter((w) => !LEGAL_WORDS.has(w));
}

/**
 * هل الاسم اللي كتبته المنشأة هو اسمها في السجل التجاري؟
 * يتجاهل الشكل القانوني والهمزات والتشكيل وترتيب الكلمات؛ ويقبل الاسم الكامل أو أغلب كلماته (70% فأكثر).
 */
export function crNameMatches(entered, legal) {
  const a = new Set(nameTokens(entered));
  const b = new Set(nameTokens(legal));
  if (!a.size || !b.size) return false;
  const shared = [...a].filter((w) => b.has(w)).length;
  if (shared === b.size) return true; // كتب الاسم الرسمي كاملًا (ولو زاد عليه)
  if (shared === a.size && a.size >= 2) return true; // كل كلماته من الاسم الرسمي
  return shared / Math.max(a.size, b.size) >= 0.7;
}

export async function lookupCommercialRegistration(crNumber) {
  if (!wathqConfigured()) return { mode: 'manual' };
  const baseUrl = config.wathq.baseUrl;
  if (!isAllowedWathqUrl(baseUrl)) return { mode: 'error', reason: 'invalid_base_url' };
  // لا نستهلك رصيد الاستعلامات على أرقام لن يقبلها واثق
  if (!isUnifiedNumber(crNumber)) return { mode: 'wathq', found: false, reason: 'needs_unified_number' };

  let res;
  try {
    res = await fetch(`${baseUrl}/info/${encodeURIComponent(crNumber)}?language=ar`, {
      headers: { apiKey: config.wathq.apiKey, Accept: 'application/json' },
      signal: AbortSignal.timeout(10_000),
    });
  } catch (err) {
    log.error('wathq unreachable', { message: err.message });
    return { mode: 'error', reason: 'unreachable' };
  }

  if (res.status === 401 || res.status === 403) {
    log.error('wathq rejected the API key or subscription', { status: res.status });
    return { mode: 'error', reason: 'unauthorized' };
  }
  if (res.status === 429) return { mode: 'error', reason: 'quota' };
  if (res.status === 404) return { mode: 'wathq', found: false };
  if (res.status === 400) {
    const body = await res.json().catch(() => ({}));
    const code = String(body?.code || '');
    return { mode: 'wathq', found: false, reason: code.startsWith('400.1.5') ? 'needs_unified_number' : 'invalid_number' };
  }
  if (!res.ok) {
    log.error('wathq unexpected response', { status: res.status });
    return { mode: 'error', reason: 'upstream' };
  }

  let data;
  try {
    data = await res.json();
  } catch {
    return { mode: 'error', reason: 'invalid_response' };
  }

  const statusText = [data?.status?.name, data?.status?.nameEn, typeof data?.status === 'string' ? data.status : null]
    .filter(Boolean)
    .join(' ');
  const s = statusText.toLowerCase();
  const inactive = /inactive|expired|suspend|cancel|struck|غير|منته|موقوف|شطب|ملغ/.test(s);
  const active = !inactive && /active|نشط|قائم|ساري/.test(s);

  const activities = Array.isArray(data?.activities)
    ? data.activities.map((a) => a?.name || a?.description).filter(Boolean).slice(0, 10)
    : [];

  return {
    mode: 'wathq',
    found: true,
    active,
    legalName: String(data?.name || data?.crName || data?.crNameAr || '').slice(0, 200) || null,
    status: statusText.slice(0, 100) || null,
    expiryDate: data?.expiryDate || data?.expiryDateGregorian || null,
    activities,
  };
}
