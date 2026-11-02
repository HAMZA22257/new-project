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

/** بصمة واحدة (للمساعد) — المحتوى الحقيقي يُفحص في services/media.js (voiceMime) */
export function voiceUpload({ field = 'voice', maxSizeMb = 4 } = {}) {
  return multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxSizeMb * MB, files: 1, fields: 10, fieldSize: 20 * 1024, parts: 11 },
    fileFilter: (_req, file, cb) => {
      if (/^audio\/(webm|ogg|mp4|x-m4a|aac)(;.*)?$/.test(file.mimetype)) return cb(null, true);
      cb(new HttpError(400, 'invalid_audio'));
    },
  }).single(field);
}

/** مرفق رسالة المحادثة: صورة أو رسالة صوتية (بصمة) — ملف واحد. المحتوى الحقيقي يُفحص في services/media.js */
export function chatUpload({ maxSizeMb = 8 } = {}) {
  return multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxSizeMb * MB, files: 1, fields: 30, fieldSize: 20 * 1024, parts: 31 },
    fileFilter: (_req, file, cb) => {
      if (file.fieldname === 'photo' && /^image\/(jpeg|png|webp|gif|avif|heic|heif)$/.test(file.mimetype)) return cb(null, true);
      if (file.fieldname === 'voice' && /^audio\/(webm|ogg|mp4|x-m4a|aac)(;.*)?$/.test(file.mimetype)) return cb(null, true);
      if (file.fieldname === 'video' && /^video\/(mp4|webm|quicktime)$/.test(file.mimetype)) return cb(null, true);
      cb(new HttpError(400, file.fieldname === 'voice' ? 'invalid_audio' : file.fieldname === 'video' ? 'invalid_video' : 'invalid_image'));
    },
  }).fields([{ name: 'photo', maxCount: 1 }, { name: 'voice', maxCount: 1 }, { name: 'video', maxCount: 1 }]);
}
