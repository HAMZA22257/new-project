import { normalizeArabic } from './text.js';
import { detectContactInfo, foldLookalikes } from './contactGuard.js';
import { zText } from './validation.js';

// أسماء تنتحل فزعة أو فريقها ("دعم فزعة"، "Fazaa Support"، "الإدارة"، "ادمن") — يستغلها النصاب يكلم الناس باسم المنصة
const RESERVED =
  /فزعه|فزعة|fazaa|faz3a|الدعم|الاداره|الاداري|(?:خدمه|دعم)\s*(?:ال)?عملا|اداره\s*(?:ال)?(?:موقع|منصه|تطبيق)|(?<![ء-ي])(?:ال)?ادمن(?![ء-ي])|admin|support|official|customer\s*(?:service|care)|help\s*desk|moderator|رسمي/;

/** هل الاسم ينتحل فزعة؟ (يتجاهل المسافات والتشكيل والتطويل والرموز بين الحروف، والحروف الروسية اللي شكلها لاتيني) */
export function isReservedName(name) {
  const text = foldLookalikes(normalizeArabic(name));
  return RESERVED.test(text) || RESERVED.test(text.replace(/\s+/g, ''));
}

/** اسم شخص أو منشأة يظهر للطرف الثاني: لا ينتحل فزعة ولا يحمل رقم أو وسيلة تواصل */
export const zPublicName = (min = 2, max = 80) =>
  zText(min, max)
    .refine((v) => !isReservedName(v), { message: 'reserved_name' })
    .refine((v) => !detectContactInfo(v).found, { message: 'contact_info_not_allowed' });

