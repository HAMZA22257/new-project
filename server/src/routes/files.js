import { Router } from 'express';
import { storage, isValidKey, contentTypeFor } from '../integrations/storage.js';
import { makeThumb, makeAvif } from '../services/media.js';

// الملفات العامة فقط (الشعارات وصور الحسابات وصور الأعمال وإعلانات السوق وصور التقييمات وأغلفة المقالات) — الملفات الخاصة لا تُخدم من هنا أبدًا
const r = Router();
const PUBLIC_FOLDERS = ['logos', 'avatars', 'portfolio', 'market', 'branding', 'reviews', 'articles'];

async function read(obj) {
  const chunks = [];
  for await (const chunk of obj.stream) chunks.push(chunk);
  return Buffer.concat(chunks);
}

/**
 * يجيب الملف، أو يصنعه أول مرة من الأصلية ويحفظه:
 *   X-t.webp ← من X.webp (صور قديمة قبل ميزة الصور الخفيفة)
 *   X.avif / X-t.avif ← من X.webp / X-t.webp (المتصفحات اللي تدعم AVIF — sw.js يطلبها)
 */
const making = new Map();
let active = 0;
const waiting = [];
async function limited(fn) {
  while (active >= 2) await new Promise((r) => waiting.push(r));
  active++;
  try {
    return await fn();
  } finally {
    active--;
    waiting.shift()?.();
  }
}

async function loadOrMake(key) {
  const obj = await storage.get(key);
  if (obj) return obj;
  if (!key.endsWith('.avif') && !key.endsWith('-t.webp')) return null;
  // طلبات كثيرة لنفس الصورة بنفس اللحظة: وحدة بس تصنعها والباقي ينتظرون نتيجتها
  if (!making.has(key)) making.set(key, limited(() => make(key)).finally(() => making.delete(key)));
  return (await making.get(key)) ? storage.get(key) : null;
}

async function make(key) {
  let made = null;
  if (key.endsWith('.avif')) {
    const sourceKey = key.replace(/\.avif$/, '.webp');
    const source = (await storage.get(sourceKey)) || (sourceKey.endsWith('-t.webp') && (await make(sourceKey)) ? await storage.get(sourceKey) : null);
    if (source) made = await makeAvif(await read(source));
  } else if (key.endsWith('-t.webp')) {
    const original = await storage.get(key.replace(/-t\.webp$/, '.webp'));
    if (original) made = await makeThumb(await read(original));
  }
  if (!made) return false;
  await storage.put(key, made, { contentType: contentTypeFor(key) });
  return true;
}

r.get('/:folder/:file', async (req, res) => {
  const { folder, file } = req.params;
  if (!PUBLIC_FOLDERS.includes(folder)) return res.status(404).end();
  const key = `public/${folder}/${file}`;
  if (!isValidKey(key) || !/\.(webp|avif)$/.test(file)) return res.status(404).end();
  const obj = await loadOrMake(key);
  if (!obj) return res.status(404).end();
  res.setHeader('Content-Type', contentTypeFor(key));
  res.setHeader('Cache-Control', 'public, max-age=2592000, immutable');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
  res.setHeader('Cross-Origin-Resource-Policy', 'same-site');
  if (obj.size != null) res.setHeader('Content-Length', String(obj.size));
  obj.stream.on('error', () => res.destroy());
  // الزائر قفل قبل ما يخلص: نقفل قراءة الملف (وإلا يظل الملف أو اتصال S3 مفتوح)
  res.on('close', () => obj.stream.destroy());
  obj.stream.pipe(res);
});

export default r;
