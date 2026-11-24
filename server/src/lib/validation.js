import { z } from 'zod';
import { HttpError } from './errors.js';
import { normalizePhone } from './phone.js';

// رسائل التحقق تُعاد كرموز ثابتة (مثل too_short:8) وتترجمها الواجهة للغة المستخدم
// (zod 4: الرسائل المكتوبة صراحة في المخطط — مثل refine أو addIssue — تبقى كما هي)
z.config({
  customError: (issue) => {
    switch (issue.code) {
      case 'invalid_type':
        return issue.input === undefined || issue.input === null ? 'required' : 'invalid';
      case 'too_small':
        if (issue.origin === 'string') return Number(issue.minimum) === 1 ? 'required' : `too_short:${issue.minimum}`;
        if (issue.origin === 'array' || issue.origin === 'set') return `too_few:${issue.minimum}`;
        return `too_small:${issue.minimum}`;
      case 'too_big':
        if (issue.origin === 'string') return `too_long:${issue.maximum}`;
        if (issue.origin === 'array' || issue.origin === 'set') return `too_many:${issue.maximum}`;
        return `too_big:${issue.maximum}`;
      case 'invalid_format':
        if (issue.format === 'email') return 'invalid_email';
        if (issue.format === 'url') return 'invalid_url';
        return 'invalid';
      default:
        return 'invalid';
    }
  },
});

// إزالة محارف التحكم ومحارف اتجاه النص الخفية (تُستخدم أحيانًا للتضليل)
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F​‪-‮⁦-⁩﻿]/g;
export function cleanText(value) {
  return String(value).replace(CONTROL, '').replace(/\r\n?/g, '\n').trim();
}

/** نص إلزامي بعد التنظيف */
export const zText = (min, max) =>
  z.string().transform(cleanText).pipe(z.string().min(min).max(max));

/** نص اختياري: الفراغ يتحول إلى null */
export const zOptText = (max) =>
  z
    .union([z.string(), z.null()])
    .optional()
    .transform((v) => (v == null ? null : cleanText(v) || null))
    .pipe(z.string().max(max).nullable());

export const zEmail = z.string().trim().toLowerCase().max(254).email();

export const zPassword = z.string().min(8).max(128);

// رقم سعودي بأي صيغة (الافتراضي) أو دولي بكود دولته؛ يُحفظ دائمًا بصيغة +كود الدولة
function phoneSchema({ mobileOnly }) {
  return z
    .string()
    .max(25)
    .transform((v, ctx) => {
      // خانة فاضية = «مطلوب» مو «الرقم غلط»
      if (!v.trim()) {
        ctx.addIssue({ code: 'custom', message: 'required' });
        return z.NEVER;
      }
      const p = normalizePhone(v);
      if (!p || (mobileOnly && p.type !== 'mobile')) {
        ctx.addIssue({ code: 'custom', message: mobileOnly ? 'invalid_mobile' : 'invalid_phone' });
        return z.NEVER;
      }
      return p.value;
    });
}
export const zPhone = phoneSchema({ mobileOnly: false });
export const zMobile = phoneSchema({ mobileOnly: true });

// preprocess مو union: الـ union كان يخفي سبب الخطأ الحقيقي (مثل invalid_mobile) ويرجّع «القيمة غلط»
export const optional = (schema) =>
  z.preprocess((v) => (v === '' || v === null ? undefined : v), schema.optional()).transform((v) => (v === undefined ? null : v));

export const zId = z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER);
export const zPage = z.coerce.number().int().min(1).max(10_000).default(1);
export const zBool = z
  .union([z.boolean(), z.enum(['1', '0', 'true', 'false', 'on', 'off'])])
  .transform((v) => v === true || v === '1' || v === 'true' || v === 'on');

export const zUrl = z
  .string()
  .trim()
  .max(300)
  .url()
  .refine((u) => /^https?:\/\//i.test(u), { message: 'invalid_url' });

export const zRef = z.string().regex(/^SL-[23456789A-HJKMNP-Z]{8}$/);

export function zodFields(error) {
  const fields = {};
  for (const issue of error.issues) {
    const key = issue.path.join('.') || '_';
    if (!fields[key]) fields[key] = issue.message;
  }
  return fields;
}

/** وسيط للتحقق من المدخلات: يضع النتيجة في req.v.body / req.v.query / req.v.params */
export function validate(schemas) {
  const mw = (req, _res, next) => {
    req.v = req.v || {};
    for (const key of ['params', 'query', 'body']) {
      if (!schemas[key]) continue;
      const result = schemas[key].safeParse(req[key] ?? {});
      // رابط فيه رقم أو كود مو صحيح: الصفحة مو موجودة، مو خطأ في نموذج
      if (!result.success && key === 'params') return next(new HttpError(404, 'not_found'));
      if (!result.success) return next(new HttpError(422, 'validation_failed', { fields: zodFields(result.error) }));
      req.v[key] = result.data;
    }
    next();
  };
  // تُستخدم لتوليد توثيق OpenAPI تلقائيًا من المسارات الفعلية
  mw.schemas = schemas;
  return mw;
}

/** للتحقق داخل المعالج نفسه (مثل حقول multipart بعد رفع الملفات) */
export function parseOrThrow(schema, data) {
  const result = schema.safeParse(data);
  if (!result.success) throw new HttpError(422, 'validation_failed', { fields: zodFields(result.error) });
  return result.data;
}

export { z };
