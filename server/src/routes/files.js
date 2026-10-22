import { Router } from 'express';
import { storage, isValidKey } from '../integrations/storage.js';
import { makeThumb } from '../services/media.js';

// الملفات العامة فقط (الشعارات وصور الأعمال وإعلانات السوق وصور التقييمات وأغلفة المقالات) — الملفات الخاصة لا تُخدم من هنا أبدًا
const r = Router();
const PUBLIC_FOLDERS = ['logos', 'portfolio', 'market', 'branding', 'reviews', 'articles'];

r.get('/:folder/:file', async (req, res) => {
  const { folder, file } = req.params;
  if (!PUBLIC_FOLDERS.includes(folder)) return res.status(404).end();
  const key = `public/${folder}/${file}`;
  if (!isValidKey(key) || !file.endsWith('.webp')) return res.status(404).end();
  let obj = await storage.get(key);
  // نسخة صغيرة لصورة قديمة (قبل ميزة الصور الخفيفة): نولّدها مرة وحدة من الأصلية ونحفظها
  if (!obj && file.endsWith('-t.webp')) {
    const original = await storage.get(key.replace(/-t\.webp$/, '.webp'));
    if (original) {
      const chunks = [];
      for await (const chunk of original.stream) chunks.push(chunk);
      await storage.put(key, await makeThumb(Buffer.concat(chunks)), { contentType: 'image/webp' });
      obj = await storage.get(key);
    }
  }
  if (!obj) return res.status(404).end();
  res.setHeader('Content-Type', 'image/webp');
  res.setHeader('Cache-Control', 'public, max-age=2592000, immutable');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
  res.setHeader('Cross-Origin-Resource-Policy', 'same-site');
  if (obj.size != null) res.setHeader('Content-Length', String(obj.size));
  obj.stream.on('error', () => res.destroy());
  obj.stream.pipe(res);
});

export default r;
