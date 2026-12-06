import crypto from 'node:crypto';
import zlib from 'node:zlib';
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

// فك صورة مرفوعة: وحدة في نفس اللحظة. صورة 40 ميجابكسل ملفها أقل من 200 ك.ب تأخذ ~300 ميجا ذاكرة وقت فكها،
// وأربع مع بعض (عدد خيوط sharp) كانت تأخذ 1.2 جيجا وتطيّح الخادم. كل من يفك صورة من مستخدم يمر من هنا.
let decodeQueue = Promise.resolve();
export function oneAtATime(fn) {
  const run = decodeQueue.then(() => fn());
  decodeQueue = run.catch(() => {});
  return run;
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
    const { data, info } = await oneAtATime(() =>
      sharp(buffer, { limitInputPixels: MAX_PIXELS, animated: false })
        .rotate()
        .resize({ width: maxSize, height: maxSize, fit: 'inside', withoutEnlargement: true })
        .webp({ quality })
        .toBuffer({ resolveWithObject: true })
    );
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

/** شعار مضبوط: نشيل الحواف الفاضية حوله، ونوسّطه داخل مربع 400×400 بهامش ثابت وخلفية شفافة */
export async function processLogo(buffer) {
  let meta;
  try {
    meta = await sharp(buffer, { limitInputPixels: MAX_PIXELS }).metadata();
  } catch {
    throw badRequest('invalid_image');
  }
  if (!ALLOWED_IMAGE_FORMATS.has(meta.format)) throw badRequest('invalid_image');
  // الشعار يطلع 344px: نصغّره لـ2000px أولًا، فما ننشئ نسخة PNG بحجم الأصل (لحد 40 ميجابكسل) قبل القص
  let work;
  try {
    work = await oneAtATime(() =>
      sharp(buffer, { limitInputPixels: MAX_PIXELS, animated: false })
        .rotate()
        .resize({ width: 2000, height: 2000, fit: 'inside', withoutEnlargement: true })
        .png()
        .toBuffer()
    );
  } catch {
    throw badRequest('invalid_image');
  }
  const base = () => sharp(work);
  let trimmed;
  try {
    trimmed = await base().trim({ threshold: 18 }).png().toBuffer();
  } catch {
    trimmed = await base().png().toBuffer(); // صورة لون واحد (ما فيه شي يتقص)
  }
  try {
    return await sharp(trimmed)
      .resize(344, 344, { fit: 'contain', background: { r: 255, g: 255, b: 255, alpha: 0 } })
      .extend({ top: 28, bottom: 28, left: 28, right: 28, background: { r: 255, g: 255, b: 255, alpha: 0 } })
      .webp({ quality: 88 })
      .toBuffer();
  } catch {
    throw badRequest('invalid_image');
  }
}

export async function saveLogo(buffer, folder = 'logos') {
  const key = `public/${folder}/${randomName()}.webp`;
  await storage.put(key, await processLogo(buffer), { contentType: 'image/webp' });
  return { key };
}

/** نسخة AVIF من صورة WebP (أخف بحوالي 30%) — تنعمل أول مرة تنطلب (files.js) */
export async function makeAvif(webpBuffer) {
  return sharp(webpBuffer).avif({ quality: 50, effort: 4 }).toBuffer();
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

const unhashNames = (s) => s.replace(/#([0-9a-fA-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
const MAX_OBJSTM_TOTAL = 60 * 1024 * 1024;
// كل محاولة فك فاشلة تكلف ~0.05 مللي ثانية والفحص متزامن: 20 ألف ≈ ثانية (الشهادات والفواتير فيها عشرات إلى مئات الستريمات)
const MAX_PDF_STREAMS = 20_000;

/** الـPDF الحديث يخزّن الكائنات مضغوطة داخل /ObjStm، فنفكّها ونفحصها بنفس القائمة (وإلا يختبئ /JavaScript داخلها) */
function inspectObjectStreams(raw, buf) {
  // «stream» ثم نهاية السطر بأي شكل: القرّاء المتساهلون يقبلون CR لحاله أو مسافات بعدها أو تعليقًا قبلها، والصيغة الصارمة كانت تخفي الستريم عن الفحص
  const re = /(?<!end)stream[^\r\n]*(?:\r\n|\r|\n)/g;
  let seen = 0;
  let budget = MAX_OBJSTM_TOTAL;
  // المسح خطّي: كان كل ستريم يعيد البحث في الملف كله، فملف فيه آلاف «stream» الوهمية يوقف الخادم دقائق
  let prev = 0;
  let end = -1;
  for (let m; (m = re.exec(raw)); ) {
    if (++seen > MAX_PDF_STREAMS) throw badRequest('unsafe_document');
    const start = m.index + m[0].length;
    if (end < start) {
      end = raw.indexOf('endstream', start);
      if (end < 0) end = raw.length; // بدون endstream القارئ يعتمد على /Length: نفحص لآخر الملف
    }
    // القاموس = كل ما بين الستريم السابق وهذا (البحث عن « obj» قبله كان ينخدع بنص « obj» داخل القاموس نفسه)
    const isObjStm = /\/ObjStm\b/.test(unhashNames(raw.slice(prev, m.index)));
    prev = start;
    let inner;
    try {
      inner = zlib.inflateSync(buf.subarray(start, end), { maxOutputLength: Math.min(budget, 20 * 1024 * 1024) });
    } catch (err) {
      // تضخيم مقصود (تجاوز الحد) أو ObjStm مضغوط بطريقة ما نقدر نفحصها: نرفض بدل ما نمرر بدون فحص.
      // غير كذا ستريم مو zlib (صور JPEG وغيرها) وما فيه أسماء أوامر: نتخطاه
      if (isObjStm || err?.code === 'ERR_BUFFER_TOO_LARGE' || /maxOutputLength|buffer/i.test(String(err?.message))) throw badRequest('unsafe_document');
      continue;
    }
    budget -= inner.length;
    if (budget <= 0) throw badRequest('unsafe_document');
    // كل ستريم مضغوط ينفحص (مو بس اللي نعرف إنه ObjStm) — الأوامر الخطرة ما تقدر تختبي في أي ستريم
    if (DANGEROUS_PDF.test(unhashNames(inner.toString('latin1')))) throw badRequest('unsafe_document');
  }
}

function inspectPdf(buf) {
  if (buf.length > MAX_PDF_BYTES) throw new HttpError(413, 'file_too_large');
  const raw = buf.toString('latin1');
  // فك ترميز أسماء PDF المشفرة (#xx) حتى لا يُخفى /JavaScript بكتابته /J#61vaScript
  const text = unhashNames(raw);
  if (!/%%EOF\s*$/.test(text.slice(-1024))) throw badRequest('invalid_document');
  if (DANGEROUS_PDF.test(text)) throw badRequest('unsafe_document');
  // كل الستريمات المضغوطة تنفحص (مو بس لو فيه كلمة ObjStm): الأوامر الخطرة ممكن تنضغط في أي ستريم
  inspectObjectStreams(raw, buf);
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

// البصمات: نتأكد من توقيع الملف (WebM من كروم وأندرويد، Ogg من فايرفوكس، MP4/M4A من آيفون)
const VOICE_TYPES = [
  { mime: 'audio/webm', ext: 'webm', test: (b) => b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3 },
  { mime: 'audio/ogg', ext: 'ogg', test: (b) => b.subarray(0, 4).toString('latin1') === 'OggS' },
  { mime: 'audio/mp4', ext: 'm4a', test: (b) => b.subarray(4, 8).toString('latin1') === 'ftyp' },
];
export const VOICE_MAX_BYTES = 4 * 1024 * 1024;
export const VOICE_MIMES = VOICE_TYPES.map((t) => t.mime);

/** نوع البصمة الحقيقي من أول بايتات الملف (بدون حفظ) — يرمي invalid_audio لو مو صوت */
export function voiceMime(buffer) {
  if (buffer.length > VOICE_MAX_BYTES) throw new HttpError(413, 'voice_too_long');
  const type = buffer.length > 16 && VOICE_TYPES.find((t) => t.test(buffer));
  if (!type) throw badRequest('invalid_audio');
  return type.mime;
}

/** يحفظ رسالة صوتية خاصة ويعيد { key, mime } */
export async function saveVoice(buffer, folder = 'voice') {
  if (buffer.length > VOICE_MAX_BYTES) throw new HttpError(413, 'voice_too_long');
  const type = buffer.length > 16 && VOICE_TYPES.find((t) => t.test(buffer));
  if (!type) throw badRequest('invalid_audio');
  await scanOrReject(buffer);
  const key = `private/${folder}/${randomName()}.${type.ext}`;
  await storage.put(key, buffer, { contentType: type.mime });
  return { key, mime: type.mime };
}

// فيديو المشكلة: نتأكد من نوعه من أول بايتات الملف (مو من اسمه)
const VIDEO_TYPES = [
  { mime: 'video/webm', ext: 'webm', test: (b) => b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3 },
  { mime: 'video/quicktime', ext: 'mov', test: (b) => b.subarray(4, 8).toString('latin1') === 'ftyp' && b.subarray(8, 10).toString('latin1') === 'qt' },
  { mime: 'video/mp4', ext: 'mp4', test: (b) => b.subarray(4, 8).toString('latin1') === 'ftyp' },
];
export const VIDEO_MAX_BYTES = 25 * 1024 * 1024;
export async function saveVideo(buffer, folder = 'video') {
  if (buffer.length > VIDEO_MAX_BYTES) throw new HttpError(413, 'video_too_large');
  const type = buffer.length > 16 && VIDEO_TYPES.find((t) => t.test(buffer));
  if (!type) throw badRequest('invalid_video');
  await scanOrReject(buffer);
  const key = `private/${folder}/${randomName()}.${type.ext}`;
  await storage.put(key, buffer, { contentType: type.mime });
  return { key, mime: type.mime };
}
/** الفيديو الخاص: يدعم طلب جزء من الملف (Range) — بدونه الآيفون ما يشغّل الفيديو */
export async function sendPrivateVideo(req, res, key, mime) {
  // الجزء المطلوب ينقرا من التخزين ويتبث مباشرة: ما يتحمّل الفيديو كله (لين 25 ميجا) في الذاكرة لكل طلب
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  const range = m && (m[1] || m[2]) ? (m[1] ? { start: Number(m[1]), end: m[2] ? Number(m[2]) : undefined } : { suffix: Number(m[2]) }) : undefined;
  const file = await storage.get(key, range);
  if (!file) throw new HttpError(404, 'not_found');
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'none'; media-src 'self'; sandbox");
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('Content-Type', mime);
  res.setHeader('Content-Disposition', 'inline');
  res.setHeader('Accept-Ranges', 'bytes');
  if (file.invalid) {
    res.setHeader('Content-Range', `bytes */${file.total ?? '*'}`);
    return res.status(416).end();
  }
  if (range && file.total != null) {
    res.status(206);
    res.setHeader('Content-Range', `bytes ${file.start}-${file.end}/${file.total}`);
  }
  if (file.size != null) res.setHeader('Content-Length', String(file.size));
  file.stream.on('error', () => res.destroy());
  // الزائر قفل قبل ما يخلص: نقفل قراءة الملف
  res.on('close', () => file.stream.destroy());
  file.stream.pipe(res);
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
  } else if (VOICE_MIMES.includes(mime)) {
    res.setHeader('Content-Type', mime);
    res.setHeader('Content-Disposition', 'inline');
  } else {
    res.setHeader('Content-Type', 'image/webp');
    res.setHeader('Content-Disposition', 'inline');
  }
  if (file.size != null) res.setHeader('Content-Length', String(file.size));
  file.stream.on('error', () => res.destroy());
  res.on('close', () => file.stream.destroy());
  file.stream.pipe(res);
}

/** مهمة: ضبط الشعارات اللي انرفعت قبل ميزة الضبط التلقائي */
export async function fitOldLogos(limit = 20) {
  const { sql } = await import('../db/index.js');
  const rows = await sql`SELECT id, logo FROM companies WHERE logo IS NOT NULL AND NOT logo_fitted ORDER BY id LIMIT ${limit}`;
  let fitted = 0;
  for (const r of rows) {
    try {
      const obj = await storage.get(r.logo);
      if (!obj) {
        await sql`UPDATE companies SET logo_fitted = true WHERE id = ${r.id}`;
        continue;
      }
      const chunks = [];
      for await (const ch of obj.stream) chunks.push(ch);
      const { key } = await saveLogo(Buffer.concat(chunks));
      const [u] = await sql`UPDATE companies SET logo = ${key}, logo_fitted = true WHERE id = ${r.id} AND logo = ${r.logo} RETURNING id`;
      if (u) {
        await storage.delete(r.logo);
        fitted++;
      } else await storage.delete(key);
    } catch {
      await sql`UPDATE companies SET logo_fitted = true WHERE id = ${r.id}`;
    }
  }
  return fitted;
}
