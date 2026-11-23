import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import { config } from '../config.js';

/**
 * تخزين الملفات (الشعارات، صور الأعمال، وثائق السجل التجاري، مرفقات الطلبات).
 * لا تُخزن الملفات في قاعدة البيانات — فقط مفتاح الملف.
 *
 *   STORAGE_DRIVER=local  مجلد على الخادم (STORAGE_DIR)
 *   STORAGE_DRIVER=s3     أي تخزين متوافق مع S3: AWS S3، Cloudflare R2، MinIO، DigitalOcean Spaces...
 *
 * المفاتيح لها صيغة ثابتة:  public/<folder>/<32hex>.<ext>  أو  private/<folder>/<32hex>.<ext>
 *  - public  : تُعرض للعامة عبر /uploads/<folder>/<file>
 *  - private : لا تُعرض أبدًا إلا عبر مسارات API تتحقق من الصلاحية (وثائق السجل، مرفقات الطلبات)
 * الحاوية (bucket) نفسها تبقى خاصة بالكامل في وضع S3، وكل الوصول يمر عبر الخادم.
 */

// -t = النسخة الصغيرة من الصورة (للكروت والشبكات). البصمات (webm/ogg/m4a) خاصة فقط
const KEY_RE = /^(?:(public|private)\/[a-z0-9_-]{1,30}\/[a-f0-9]{32}(-t)?\.(webp|avif|pdf)|private\/[a-z0-9_-]{1,30}\/[a-f0-9]{32}\.(webm|ogg|m4a|mp4|mov))$/;

export function isValidKey(key) {
  return KEY_RE.test(String(key ?? ''));
}

function assertKey(key) {
  if (!isValidKey(key)) throw new Error('invalid storage key');
}

// ——— محرك التخزين المحلي ———
function localDriver() {
  const root = path.resolve(config.storage.localDir);
  fs.mkdirSync(root, { recursive: true });
  const resolve = (key) => {
    assertKey(key);
    const full = path.resolve(root, key);
    if (!full.startsWith(root + path.sep)) throw new Error('invalid storage key');
    return full;
  };
  return {
    name: 'local',
    async put(key, buffer) {
      const full = resolve(key);
      await fs.promises.mkdir(path.dirname(full), { recursive: true });
      await fs.promises.writeFile(full, buffer, { mode: 0o600, flag: 'wx' });
    },
    // range = { start, end? } أو { suffix } (آخر N بايت): يرجع الجزء المطلوب بس، بدون تحميل الملف كله في الذاكرة
    async get(key, range) {
      const full = resolve(key);
      try {
        const stat = await fs.promises.stat(full);
        if (!range) return { stream: fs.createReadStream(full), size: stat.size };
        const total = stat.size;
        const start = range.start ?? Math.max(0, total - range.suffix);
        const end = range.start == null ? total - 1 : Math.min(range.end ?? total - 1, total - 1);
        if (start > end || start >= total) return { invalid: true, total };
        return { stream: fs.createReadStream(full, { start, end }), size: end - start + 1, start, end, total };
      } catch {
        return null;
      }
    },
    async delete(key) {
      // ويندوز: مكافح الفيروسات/الفهرسة يمسك الملف الجديد لحظة فيفشل الحذف (EBUSY/EPERM) والملف يبقى يتيم —
      // rm يعيد المحاولة بنفسه في هالحالات، وforce يتجاهل الملف المحذوف أصلًا
      await fs.promises.rm(resolve(key), { force: true, maxRetries: 5, retryDelay: 60 }).catch(() => {});
    },
    async check() {
      // اسم مختلف لكل فحص: فحصين بنفس اللحظة (الصحة + صفحة الحالة) كانوا يحذفون ملف بعض فيطلع «التخزين واقف» مرة
      const probe = path.join(root, `.probe-${process.pid}-${crypto.randomUUID()}`);
      await fs.promises.writeFile(probe, 'ok');
      await fs.promises.rm(probe, { force: true, maxRetries: 5, retryDelay: 60 });
      return { ok: true };
    },
  };
}

// ——— محرك S3 ———
async function s3Driver() {
  const { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand, HeadBucketCommand } = await import('@aws-sdk/client-s3');
  const s = config.storage.s3;
  const client = new S3Client({
    region: s.region,
    endpoint: s.endpoint || undefined,
    forcePathStyle: s.forcePathStyle,
    credentials: { accessKeyId: s.accessKeyId, secretAccessKey: s.secretAccessKey },
  });
  return {
    name: 's3',
    async put(key, buffer, { contentType }) {
      assertKey(key);
      await client.send(
        new PutObjectCommand({
          Bucket: s.bucket,
          Key: key,
          Body: buffer,
          ContentType: contentType,
          CacheControl: key.startsWith('public/') ? 'public, max-age=31536000, immutable' : 'private, no-store',
        })
      );
    },
    async get(key, range) {
      assertKey(key);
      try {
        const Range = range ? (range.start == null ? `bytes=-${range.suffix}` : `bytes=${range.start}-${range.end ?? ''}`) : undefined;
        const out = await client.send(new GetObjectCommand({ Bucket: s.bucket, Key: key, Range }));
        const body = out.Body;
        const stream = body instanceof Readable ? body : Readable.fromWeb(body.transformToWebStream());
        const part = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(out.ContentRange || '');
        return { stream, size: out.ContentLength ?? null, ...(part ? { start: Number(part[1]), end: Number(part[2]), total: Number(part[3]) } : {}) };
      } catch (err) {
        if (range && (err?.name === 'InvalidRange' || err?.$metadata?.httpStatusCode === 416)) return { invalid: true };
        if (err?.name === 'NoSuchKey' || err?.$metadata?.httpStatusCode === 404) return null;
        throw err;
      }
    },
    async delete(key) {
      assertKey(key);
      await client.send(new DeleteObjectCommand({ Bucket: s.bucket, Key: key })).catch(() => {});
    },
    async check() {
      await client.send(new HeadBucketCommand({ Bucket: s.bucket }));
      return { ok: true };
    },
  };
}

let driverPromise = null;
function driver() {
  if (!driverPromise) driverPromise = config.storage.driver === 's3' ? s3Driver() : Promise.resolve(localDriver());
  return driverPromise;
}

export const storage = {
  async put(key, buffer, { contentType }) {
    return (await driver()).put(key, buffer, { contentType });
  },
  async get(key, range) {
    return (await driver()).get(key, range);
  },
  async delete(key) {
    if (!key) return;
    const d = await driver();
    // الصورة تنحذف مع كل نسخها (المصغرة ونسخ AVIF اللي انعملت لها) — ما يبقى منها شي عام
    const variants = key.endsWith('.webp') ? [key, key.replace(/(-t)?\.webp$/, '$1.avif'), ...(key.endsWith('-t.webp') ? [] : [key.replace(/\.webp$/, '-t.webp'), key.replace(/\.webp$/, '-t.avif')])] : [key];
    await Promise.all(variants.map((k) => d.delete(k)));
  },
  async check() {
    try {
      return await (await driver()).check();
    } catch (err) {
      return { ok: false, error: err?.name || 'storage_error' };
    }
  },
  status() {
    return { driver: config.storage.driver, bucket: config.storage.driver === 's3' ? config.storage.s3.bucket : undefined };
  },
};

/** رابط عام لملف عام فقط (الملفات الخاصة لا يكون لها رابط عام أبدًا) */
export function publicUrl(key) {
  if (!key || !key.startsWith('public/')) return null;
  return `/uploads/${key.slice('public/'.length)}`;
}

/** مفتاح النسخة الصغيرة من صورة (نفس الاسم + -t) */
export const thumbKey = (key) => (key ? key.replace(/\.webp$/, '-t.webp') : key);

/** رابط النسخة الصغيرة — إذا ما كانت موجودة (صور قديمة) تتولّد أول مرة تنطلب */
export function thumbUrl(key) {
  return publicUrl(thumbKey(key));
}

export function contentTypeFor(key) {
  return key.endsWith('.pdf') ? 'application/pdf' : key.endsWith('.avif') ? 'image/avif' : 'image/webp';
}
