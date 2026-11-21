// فحص الأمان (2026-11-16): إغلاق قراءة الملف لما الزائر يقطع التحميل، وضبط الشعار الكبير بدون نسخة كاملة الحجم.
import http from 'node:http';
import crypto from 'node:crypto';
import { test, before, after } from 'node:test';
import { setup, assert } from './helpers.js';

let ctx;
before(async () => {
  ctx = await setup();
});
after(async () => {
  await ctx.close();
});

test('a public image download that the visitor aborts closes the file stream', async () => {
  const { storage } = await import('../src/integrations/storage.js');
  const key = `public/logos/${crypto.randomBytes(16).toString('hex')}.webp`;
  // ملف كبير يبقى مفتوحًا لما الزائر يقطع (الصور الصغيرة تخلص قبل القطع)
  await storage.put(key, Buffer.alloc(60 * 1024 * 1024, 1), { contentType: 'image/webp' });
  const realGet = storage.get;
  let source = null;
  storage.get = async (...args) => {
    const obj = await realGet.apply(storage, args);
    if (obj) source = obj.stream;
    return obj;
  };
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('no response data')), 8000);
      const req = http.get(`${ctx.base}/uploads/${key.slice('public/'.length)}`, (res) => {
        res.once('data', () => {
          clearTimeout(timer);
          req.destroy();
          resolve();
        });
      });
      req.on('error', () => {});
    });
    await new Promise((r) => setTimeout(r, 300));
    assert.ok(source, 'the server opened the file');
    assert.equal(source.destroyed, true, 'the file stream is closed after the visitor aborted');
  } finally {
    storage.get = realGet;
    await storage.delete(key);
  }
});

test('a large logo is fitted to 400x400, and a flat-colour one still works', async () => {
  const sharp = (await import('sharp')).default;
  const { processLogo } = await import('../src/services/media.js');
  const box = await sharp({ create: { width: 800, height: 600, channels: 3, background: { r: 20, g: 120, b: 200 } } }).png().toBuffer();
  const big = await sharp({ create: { width: 4000, height: 3000, channels: 3, background: '#ffffff' } })
    .composite([{ input: box, left: 1600, top: 1200 }])
    .png()
    .toBuffer();
  const out = await sharp(await processLogo(big)).metadata();
  assert.equal(out.format, 'webp');
  assert.deepEqual([out.width, out.height], [400, 400]);
  const flat = await sharp({ create: { width: 3000, height: 3000, channels: 3, background: '#12b76a' } }).png().toBuffer();
  assert.equal((await sharp(await processLogo(flat)).metadata()).width, 400);
});
