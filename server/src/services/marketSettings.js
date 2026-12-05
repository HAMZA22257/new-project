import { getSetting, setSetting } from './settings.js';
import { z, zText, cleanText } from '../lib/validation.js';
import { normalizeSaudiIban } from '../lib/money.js';

// إعدادات فزعة ماركت — يتحكم بها المالك من لوحة الإدارة (لا تحتوي أي أسرار).
// نسبة العمولة تُقرأ من هنا عند تأكيد كل طلب وتُحفظ مع الطلب (تغييرها لاحقًا لا يغير الطلبات القائمة).

const KEY = 'market.settings';

export const MARKET_DEFAULTS = {
  enabled: true,
  commissionPercent: 7,
  requireListingReview: true,
  paymentWindowHours: 72,
  inquiryExpiryDays: 7,
  autoCompleteDays: 7,
  // متى تظهر بيانات التواصل للطرفين: بعد اكتمال الصفقة (الافتراضي) أو بعد الدفع أو لا تظهر أبدًا
  contactReveal: 'never', // المالك: ما فيه تبادل أرقام أبدًا في ماركت (حتى بعد الصفقة) — كل التواصل والدفع داخل فزعة
  maxImages: 10,
  maxListingsPerSeller: 200,
  minOrderAmount: 50,
  maxOnlinePaymentAmount: 100000,
  bankTransferEnabled: false,
  bankName: '',
  bankBeneficiary: '',
  bankIban: '',
  rulesAr:
    'البيع بس للمواد والمنتجات المسموحة نظامًا، ومن منشآت موثّقة بسجل تجاري.\n' +
    'لازم الصور والمواصفات والكميات تطابق المادة المعروضة فعلًا.\n' +
    'الدفع يكون داخل فزعة، ومبلغ البائع يتحوّل بعد ما يأكد المشتري الاستلام (أو بعد ما تنتهي مهلة التأكيد بدون نزاع).\n' +
    'ممنوع تبادل أرقام الجوال أو الإيميل أو الروابط قبل ما تكتمل الصفقة، والمحادثة تبقى موثّقة عشان تحمي الطرفين.\n' +
    'إذا صار فيه مشكلة تقدر تفتح نزاع قبل ما يكتمل الطلب، وإدارة فزعة تراجعه وتقرر.',
  rulesEn:
    'Only legally permitted materials and products may be sold, by businesses verified with a commercial registration.\n' +
    'Photos, specifications and quantities must match the actual material.\n' +
    'Payment happens inside Fazaa; the seller is paid after the buyer confirms receipt (or after the confirmation window passes without a dispute).\n' +
    'Sharing phone numbers, emails or links before the deal completes is not allowed; conversations stay on record to protect both sides.\n' +
    'If something goes wrong, open a dispute before the order completes and the Fazaa team will review it and decide.',
};

const longText = (max) => z.union([z.string(), z.null()]).optional().transform((v) => (v == null ? '' : cleanText(v))).pipe(z.string().max(max));

export const MARKET_SETTINGS_SCHEMA = z
  .object({
    enabled: z.boolean(),
    commissionPercent: z.coerce.number().min(0).max(50).multipleOf(0.01),
    requireListingReview: z.boolean(),
    paymentWindowHours: z.coerce.number().int().min(6).max(24 * 14),
    inquiryExpiryDays: z.coerce.number().int().min(1).max(60),
    autoCompleteDays: z.coerce.number().int().min(2).max(60),
    contactReveal: z.enum(['completed', 'paid', 'never']),
    maxImages: z.coerce.number().int().min(1).max(30),
    maxListingsPerSeller: z.coerce.number().int().min(1).max(5000),
    minOrderAmount: z.coerce.number().min(1).max(1_000_000),
    maxOnlinePaymentAmount: z.coerce.number().min(10).max(10_000_000),
    bankTransferEnabled: z.boolean(),
    bankName: zText(0, 80),
    bankBeneficiary: zText(0, 150),
    bankIban: z.string().trim().max(40),
    rulesAr: longText(6000),
    rulesEn: longText(6000),
  })
  .superRefine((v, ctx) => {
    if (v.bankIban && !normalizeSaudiIban(v.bankIban)) ctx.addIssue({ code: 'custom', path: ['bankIban'], message: 'invalid_iban' });
    if (v.bankTransferEnabled && (!v.bankIban || !v.bankBeneficiary || !v.bankName)) {
      ctx.addIssue({ code: 'custom', path: ['bankIban'], message: 'bank_details_required' });
    }
    if (v.maxOnlinePaymentAmount < v.minOrderAmount) ctx.addIssue({ code: 'custom', path: ['maxOnlinePaymentAmount'], message: 'invalid_range' });
  })
  .transform((v) => ({ ...v, bankIban: v.bankIban ? normalizeSaudiIban(v.bankIban) : '' }));

export async function marketSettings() {
  const stored = (await getSetting(KEY)) || {};
  return { ...MARKET_DEFAULTS, ...stored };
}

export async function saveMarketSettings(value, userId, q) {
  await setSetting(KEY, value, userId, q);
}

/** الحالات التي تُكشف عندها بيانات التواصل بين الطرفين */
export function revealStatuses(settings) {
  if (settings.contactReveal === 'never') return [];
  if (settings.contactReveal === 'paid') return ['paid', 'processing', 'ready', 'delivered', 'completed', 'paid_out'];
  return ['completed', 'paid_out'];
}
