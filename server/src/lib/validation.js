import { z } from 'zod';
import { HttpError } from './errors.js';
import { normalizePhone } from './phone.js';

// رسائل التحقق تُعاد كرموز ثابتة (مثل too_short:8) وتترجمها الواجهة للغة المستخدم
z.setErrorMap((issue, ctx) => {
  switch (issue.code) {
    case 'invalid_type':
      return { message: issue.received === 'undefined' || issue.received === 'null' ? 'required' : 'invalid' };
    case 'too_small':
      if (issue.type === 'string') return { message: Number(issue.minimum) === 1 ? 'required' : `too_short:${issue.minimum}` };
      if (issue.type === 'array') return { message: `too_few:${issue.minimum}` };
      return { message: `too_small:${issue.minimum}` };
    case 'too_big':
      if (issue.type === 'string') return { message: `too_long:${issue.maximum}` };
      if (issue.type === 'array') return { message: `too_many:${issue.maximum}` };
      return { message: `too_big:${issue.maximum}` };
    case 'invalid_string':
      if (issue.validation === 'email') return { message: 'invalid_email' };
      if (issue.validation === 'url') return { message: 'invalid_url' };
      return { message: 'invalid' };
    case 'invalid_enum_value':
    case 'invalid_literal':
      return { message: 'invalid' };
    default:
      return { message: ctx.defaultError && issue.code === 'custom' ? ctx.defaultError : 'invalid' };
  }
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

export const optional = (schema) =>
  z
    .union([z.literal(''), z.null(), schema])
    .optional()
    .transform((v) => (v === '' || v === undefined ? null : v));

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
