import { Router } from 'express';
import { storage, isValidKey } from '../integrations/storage.js';

// الملفات العامة فقط (الشعارات وصور الأعمال وصور إعلانات السوق) — الملفات الخاصة لا تُخدم من هنا أبدًا
const r = Router();

r.get('/:folder/:file', async (req, res) => {
  const { folder, file } = req.params;
  if (!['logos', 'portfolio', 'market', 'branding'].includes(folder)) return res.status(404).end();
  const key = `public/${folder}/${file}`;
  if (!isValidKey(key) || !file.endsWith('.webp')) return res.status(404).end();
  const obj = await storage.get(key);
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
