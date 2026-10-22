import crypto from 'node:crypto';
import sharp from 'sharp';
import { badRequest, HttpError } from '../lib/errors.js';
import { storage, thumbKey } from '../integrations/storage.js';
import { scanBuffer } from '../integrations/antivirus.js';
import { config } from '../config.js';
import { log } from '../lib/logger.js';

// معالجة الملفات المرفوعة قبل تخزينها. لا يُحفظ أي ملف كما أُرسل:
//  - الصور يُعاد ترميزها بالكامل إلى WebP (يكشف الملفات المتنكرة، يحذف EXIF والموقع الجغرافي، يحد الأبعاد)
//  - ملفات PDF تُفحص بنيتها وتُرفض إن احتوت أكوادًا أو ملفات مضمّنة، وتُفحص بمضاد الفيروسات إن كان مُعدًا
//  - أسماء الملفات عشوائية بالكامل ولا يُستخدم اسم الملف الأصلي في التخزين

const ALLOWED_IMAGE_FORMATS = new Set(['jpeg', 'png', 'webp', 'gif', 'avif', 'heif']);
const MAX_PIXELS = 40_000_000;
sharp.cache(false);

function randomName() {
  return crypto.randomBytes(16).toString('hex');
}

export async function processImage(buffer, { maxSize = 1600, quality = 80 } = {}) {
  let meta;
  try {
    meta = await sharp(buffer, { limitInputPixels: MAX_PIXELS }).metadata();
  } catch {
    throw badRequest('invalid_image');
  }
  if (!ALLOWED_IMAGE_FORMATS.has(meta.format)) throw badRequest('invalid_image');
  try {
    const { data, info } = await sharp(buffer, { limitInputPixels: MAX_PIXELS, animated: false })
      .rotate()
      .resize({ width: maxSize, height: maxSize, fit: 'inside', withoutEnlargement: true })
      .webp({ quality })
      .toBuffer({ resolveWithObject: true });
    return { buffer: data, width: info.width, height: info.height };
  } catch {
    throw badRequest('invalid_image');
  }
}

/** يحفظ صورة ويعيد { key, width, height }. visibility: public (شعارات ومعرض) أو private (مرفقات طلبات) */
export async function saveImage(buffer, folder, { visibility = 'public', thumb = false, ...opts } = {}) {
  const img = await processImage(buffer, opts);
  const key = `${visibility}/${folder}/${randomName()}.webp`;
  await storage.put(key, img.buffer, { contentType: 'image/webp' });
  // نسخة صغيرة وخفيفة للكروت وشبكات الصور (العرض الكامل يستخدم الأصلية)
  if (thumb) await storage.put(thumbKey(key), (await makeThumb(img.buffer)), { contentType: 'image/webp' });
  return { key, width: img.width, height: img.height, size: img.buffer.length };
}

/** النسخة الصغيرة: 640 بكسل بجودة أقل شوي (حجمها عادة أقل من ربع الأصلية) */
export async function makeThumb(webpBuffer) {
  return sharp(webpBuffer).resize({ width: 640, height: 640, fit: 'inside', withoutEnlargement: true }).webp({ quality: 70 }).toBuffer();
}

// ——— وثائق السجل التجاري ———
const MAX_PDF_BYTES = 10 * 1024 * 1024;
// عناصر PDF الخطرة التي لا تحتاجها شهادة سجل تجاري (أكواد، تشغيل برامج، ملفات مضمّنة، نماذج ترسل بيانات)
const DANGEROUS_PDF = /\/(JavaScript|JS|Launch|EmbeddedFiles?|RichMedia|XFA|SubmitForm|ImportData|GoToR|GoToE)\b/;

function isPdf(buf) {
  return buf.subarray(0, 5).toString('latin1') === '%PDF-';
}

function inspectPdf(buf) {
  if (buf.length > MAX_PDF_BYTES) throw new HttpError(413, 'file_too_large');
  // فك ترميز أسماء PDF المشفرة (#xx) حتى لا يُخفى /JavaScript بكتابته /J#61vaScript
  const text = buf.toString('latin1').replace(/#([0-9a-fA-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
  if (!/%%EOF\s*$/.test(text.slice(-1024))) throw badRequest('invalid_document');
  if (DANGEROUS_PDF.test(text)) throw badRequest('unsafe_document');
}

async function scanOrReject(buffer) {
  const result = await scanBuffer(buffer);
  if (result.status === 'infected') {
    log.warn('upload rejected by antivirus', { signature: result.signature });
    throw badRequest('unsafe_document');
  }
  if (result.status === 'error') {
    if (config.clamav.failClosed) throw new HttpError(503, 'scanner_unavailable');
    return 'not_scanned';
  }
  return result.status; // clean | not_scanned
}

/** يحفظ مستندًا خاصًا (PDF أو صورة) ويعيد { key, mime, size, sha256, scanStatus } */
export async function saveCompanyDocument(buffer, { folder = 'documents' } = {}) {
  if (isPdf(buffer)) {
    inspectPdf(buffer);
    const scanStatus = await scanOrReject(buffer);
    const key = `private/${folder}/${randomName()}.pdf`;
    await storage.put(key, buffer, { contentType: 'application/pdf' });
    return { key, mime: 'application/pdf', size: buffer.length, sha256: sha256(buffer), scanStatus };
  }
  // الصور تُعاد ترميزها بالكامل (لا يبقى أي محتوى مخفي من الملف الأصلي)
  const img = await processImage(buffer, { maxSize: 2400, quality: 85 });
  const scanStatus = await scanOrReject(buffer);
  const key = `private/${folder}/${randomName()}.webp`;
  await storage.put(key, img.buffer, { contentType: 'image/webp' });
  return { key, mime: 'image/webp', size: img.buffer.length, sha256: sha256(img.buffer), scanStatus };
}

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

/** إرسال ملف خاص بأمان بعد التحقق من الصلاحية: الصور تُعرض، وملفات PDF تُنزَّل فقط */
export async function sendPrivateFile(res, key, { mime, downloadName }) {
  const file = await storage.get(key);
  if (!file) throw new HttpError(404, 'not_found');
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox");
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  if (mime === 'application/pdf') {
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${downloadName || 'document'}.pdf"`);
  } else {
    res.setHeader('Content-Type', 'image/webp');
    res.setHeader('Content-Disposition', 'inline');
  }
  if (file.size != null) res.setHeader('Content-Length', String(file.size));
  file.stream.on('error', () => res.destroy());
  file.stream.pipe(res);
}
