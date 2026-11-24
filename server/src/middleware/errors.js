import multer from 'multer';
import { HttpError } from '../lib/errors.js';
import { PG } from '../db/index.js';
import { log } from '../lib/logger.js';
import { recordError } from '../services/errorLog.js';

export function notFoundApi(_req, res) {
  res.status(404).json({ error: { code: 'not_found' } });
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, _next) {
  if (res.headersSent) return res.destroy();
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: { code: err.code, ...err.extra } });
  }
  if (err instanceof multer.MulterError) {
    const map = {
      LIMIT_FILE_SIZE: [413, 'file_too_large'],
      LIMIT_FILE_COUNT: [400, 'too_many_files'],
      LIMIT_UNEXPECTED_FILE: [400, 'too_many_files'],
    };
    const [status, code] = map[err.code] || [400, 'upload_failed'];
    return res.status(status).json({ error: { code } });
  }
  if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: { code: 'invalid_json' } });
  // رابط فيه ترميز % مكسور: طلب غلط من الزائر، مو عطل يملأ سجل الأخطاء
  if (err instanceof URIError) return res.status(400).json({ error: { code: 'bad_request' } });
  if (err?.type === 'entity.too.large') return res.status(413).json({ error: { code: 'payload_too_large' } });
  if (err?.type === 'encoding.unsupported' || err?.type === 'charset.unsupported') {
    return res.status(415).json({ error: { code: 'unsupported_media_type' } });
  }
  // قيود قاعدة البيانات (تكرار، مرجع غير موجود...) — بدون كشف أسماء الجداول أو الأعمدة
  if (err?.code === PG.uniqueViolation) return res.status(409).json({ error: { code: 'conflict' } });
  if (err?.code === PG.foreignKeyViolation || err?.code === PG.restrictViolation) {
    return res.status(409).json({ error: { code: 'in_use_or_missing_reference' } });
  }
  if (err?.code === PG.checkViolation || PG.badInput.includes(err?.code)) return res.status(422).json({ error: { code: 'validation_failed' } });

  // خطأ غير متوقع: يُسجل في الخادم فقط، ولا تُرسل تفاصيله للمستخدم
  log.error('unhandled error', { id: req.id, method: req.method, path: req.originalUrl.split('?')[0], err });
  recordError({ source: 'server', message: err?.message, stack: err?.stack, path: req.originalUrl, method: req.method, status: 500, requestId: req.id, userId: req.user?.id ?? null });
  res.status(500).json({ error: { code: 'server_error', requestId: req.id } });
}
