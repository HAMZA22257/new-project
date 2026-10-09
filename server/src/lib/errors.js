/**
 * خطأ HTTP برمز ثابت يفهمه الواجهة الأمامية وتترجمه للغة المستخدم.
 * مثال: throw new HttpError(404, 'not_found')
 */
export class HttpError extends Error {
  constructor(status, code, extra = {}) {
    super(code);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

export const badRequest = (code = 'bad_request', extra) => new HttpError(400, code, extra);
export const unauthorized = (code = 'unauthorized') => new HttpError(401, code);
export const forbidden = (code = 'forbidden') => new HttpError(403, code);
export const notFound = (code = 'not_found') => new HttpError(404, code);
export const conflict = (code = 'conflict', extra) => new HttpError(409, code, extra);
export const tooMany = (code = 'too_many_requests', extra) => new HttpError(429, code, extra);
