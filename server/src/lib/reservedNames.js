import { normalizeArabic } from './text.js';
import { detectContactInfo } from './contactGuard.js';
import { zText } from './validation.js';

// أسماء تنتحل فزعة أو فريقها ("دعم فزعة"، "Fazaa Support"، "الإدارة") — يستغلها النصاب يكلم الناس باسم المنصة
const RESERVED = /فزعه|فزعة|fazaa|faz3a|الدعم|الاداره|الاداري|خدمه العملاء|admin|support|official|رسمي/;

/** هل الاسم ينتحل فزعة؟ (يتجاهل المسافات والتشكيل والتطويل والرموز بين الحروف) */
export function isReservedName(name) {
  const flat = normalizeArabic(name).replace(/\s+/g, '');
  return RESERVED.test(normalizeArabic(name)) || RESERVED.test(flat);
}

/** اسم شخص أو منشأة يظهر للطرف الثاني: لا ينتحل فزعة ولا يحمل رقم أو وسيلة تواصل */
export const zPublicName = (min = 2, max = 80) =>
  zText(min, max)
    .refine((v) => !isReservedName(v), { message: 'reserved_name' })
    .refine((v) => !detectContactInfo(v).found, { message: 'contact_info_not_allowed' });

