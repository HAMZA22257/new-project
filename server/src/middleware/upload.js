import multer from 'multer';
import { HttpError } from '../lib/errors.js';

const MB = 1024 * 1024;

/**
 * الرفع في الذاكرة فقط (لا يُكتب أي شيء على القرص قبل الفحص وإعادة الترميز).
 * النوع المعلن من المتصفح يُفحص هنا مبدئيًا، والفحص الحقيقي لمحتوى الملف يتم في services/media.js
 * (الملفات التنفيذية والسكربتات تُرفض لأنها ليست صورًا أو PDF حقيقية).
 */
export function imageUpload({ field, maxFiles = 1, maxSizeMb = 5 }) {
  const m = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxSizeMb * MB, files: maxFiles, fields: 30, fieldSize: 20 * 1024, parts: maxFiles + 30 },
    fileFilter: (_req, file, cb) => {
      if (!/^image\/(jpeg|png|webp|gif|avif|heic|heif)$/.test(file.mimetype)) return cb(new HttpError(400, 'invalid_image'));
      cb(null, true);
    },
  });
  return maxFiles === 1 ? m.single(field) : m.array(field, maxFiles);
}

/** رفع مستند رسمي واحد (PDF أو صورة) */
export function documentUpload({ field = 'file', maxSizeMb = 10 } = {}) {
  return multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxSizeMb * MB, files: 1, fields: 10, fieldSize: 2 * 1024, parts: 12 },
    fileFilter: (_req, file, cb) => {
      if (!/^(application\/pdf|image\/(jpeg|png|webp|heic|heif))$/.test(file.mimetype)) return cb(new HttpError(400, 'invalid_document'));
      cb(null, true);
    },
  }).single(field);
}
