import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { config, SERVER_ROOT } from '../config.js';
import { storage } from '../integrations/storage.js';
import { escapeHtml } from '../lib/text.js';
import { log } from '../lib/logger.js';

// صور المعاينة عند مشاركة رابط (واتساب، تويتر...): 1200×630 بهوية فزعة.
// النص العربي يُرسم بخط Almarai المرفق مع الخادم (رخصة OFL) حتى يظهر صحيحًا على أي خادم بدون خطوط مثبتة.
// الأسماء غير العربية لا تُرسم في الصورة (تظهر في عنوان المعاينة نفسه).

const W = 1200;
const H = 630;
const FONT = path.join(SERVER_ROOT, 'assets', 'fonts', 'Almarai-Arabic-ExtraBold.ttf');
const ARABIC_ONLY = /^[؀-ۿ\s]+$/;
const CACHE_MAX = 200;
const cache = new Map();

const brandLogo = [path.join(config.clientDist, 'brand', 'fazaa-logo-dark.webp'), path.resolve(SERVER_ROOT, '../client/public/brand/fazaa-logo-dark.webp')].find((p) =>
  fs.existsSync(p)
);

/** الخلفية: تدرج النعناعي (+ أي أشكال إضافية) */
function background(shapes = '') {
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#052e16"/><stop offset="1" stop-color="#08753a"/></linearGradient>
      <radialGradient id="glow" cx="0.15" cy="0.95" r="0.6"><stop offset="0" stop-color="#ffc53d" stop-opacity="0.18"/><stop offset="1" stop-color="#ffc53d" stop-opacity="0"/></radialGradient>
    </defs>
    <rect width="${W}" height="${H}" fill="url(#g)"/><rect width="${W}" height="${H}" fill="url(#glow)"/>${shapes}
  </svg>`);
}

/** خمس نجوم تمتلئ من اليمين حسب التقييم (نفس اتجاه الموقع العربي) */
function starsSvg(rating, right, top, size = 56, gap = 12) {
  const points = (cx, cy, r) =>
    Array.from({ length: 10 }, (_, i) => {
      const a = (Math.PI / 5) * i - Math.PI / 2;
      const rr = i % 2 ? r * 0.45 : r;
      return `${(cx + rr * Math.cos(a)).toFixed(1)},${(cy + rr * Math.sin(a)).toFixed(1)}`;
    }).join(' ');
  return Array.from({ length: 5 }, (_, i) => {
    const fill = Math.max(0, Math.min(1, rating - i)); // نسبة امتلاء النجمة
    const cx = right - size / 2 - i * (size + gap);
    const id = `s${i}`;
    return `<defs><linearGradient id="${id}" x1="1" x2="0"><stop offset="${fill}" stop-color="#ffc53d"/><stop offset="${fill}" stop-color="rgba(255,255,255,0.22)"/></linearGradient></defs>
      <polygon points="${points(cx, top + size / 2, size / 2)}" fill="url(#${id})"/>`;
  }).join('');
}

async function readStored(key) {
  const file = key ? await storage.get(key) : null;
  if (!file) return null;
  const chunks = [];
  for await (const chunk of file.stream) chunks.push(chunk);
  return Buffer.concat(chunks);
}

/** سطر عربي يُرسم كلمة كلمة ويُصفّ من اليمين (الكلمة الواحدة لا تحتاج مسافة من الخط) — يصغر حتى يتسع */
async function arabicLine(text, { size, maxWidth, color = '#ffffff', minSize = 36 }) {
  const words = String(text).trim().split(/\s+/).filter(Boolean).slice(0, 10);
  for (let s = size; s >= minSize; s -= 6) {
    const parts = await Promise.all(
      words.map((w) => sharp({ text: { text: `<span foreground="${color}">${escapeHtml(w)}</span>`, font: `Almarai ${s}`, fontfile: FONT, rgba: true, dpi: 72 } }).png().toBuffer({ resolveWithObject: true }))
    );
    const gap = Math.round(s * 0.3);
    const width = parts.reduce((sum, p) => sum + p.info.width, 0) + gap * (parts.length - 1);
    if (width > maxWidth && s - 6 >= minSize) continue;
    const height = Math.max(...parts.map((p) => p.info.height));
    let x = width;
    const layers = parts.map((p) => {
      x -= p.info.width;
      const layer = { input: p.data, left: Math.max(0, x), top: height - p.info.height };
      x -= gap;
      return layer;
    });
    const input = await sharp({ create: { width: Math.max(1, width), height, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(layers).png().toBuffer();
    return width <= maxWidth ? { input, width, height } : null;
  }
  return null;
}

async function logoLayer(width, left, top) {
  if (!brandLogo) return [];
  const input = await sharp(brandLogo).resize({ width }).png().toBuffer();
  return [{ input, left, top }];
}

function remember(key, buffer) {
  cache.set(key, buffer);
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
  return buffer;
}

const toJpeg = (base, layers) => sharp(base).composite(layers).flatten({ background: '#052e16' }).jpeg({ quality: 86, mozjpeg: true }).toBuffer();

/** صورة معاينة الموقع العامة (الرئيسية وباقي الصفحات) */
export async function defaultOgImage() {
  if (cache.has('default')) return cache.get('default');
  const layers = await logoLayer(470, Math.round((W - 470) / 2), 90);
  const line = await arabicLine('كل خدماتك في مكان واحد', { size: 64, maxWidth: 1000 }).catch(() => null);
  if (line) layers.push({ input: line.input, left: Math.round((W - line.width) / 2), top: 425 });
  const sub = await arabicLine('شركات موثّقة بسجل تجاري · أسعار وتقييمات حقيقية', { size: 36, maxWidth: 1000, color: '#ffe6a3', minSize: 28 }).catch(() => null);
  if (sub) layers.push({ input: sub.input, left: Math.round((W - sub.width) / 2), top: 525 });
  return remember('default', await toJpeg(background(), layers));
}

/** صورة معاينة صفحة شركة: شعارها، اسمها (إن كان عربيًا)، نجوم التقييم، وشارة السجل الموثّق */
export async function companyOgImage(c) {
  const key = `c:${c.id}:${new Date(c.updated_at).getTime()}:${c.rating_avg}:${c.rating_count}`;
  if (cache.has(key)) return cache.get(key);
  try {
    const right = 790;
    const layers = [];
    let shapes = '';
    let y = 170;

    // بطاقة الشعار البيضاء على اليمين
    shapes += `<rect x="830" y="120" width="280" height="280" rx="40" fill="#ffffff"/>`;
    const logo = await readStored(c.logo);
    const logoImg = logo ? await sharp(logo).resize(220, 220, { fit: 'contain', background: '#ffffff' }).png().toBuffer() : null;
    if (logoImg) layers.push({ input: logoImg, left: 860, top: 150 });
    else if (brandLogo) layers.push({ input: await sharp(brandLogo).resize({ width: 220 }).png().toBuffer(), left: 860, top: 215 });

    if (ARABIC_ONLY.test(c.name)) {
      const name = await arabicLine(c.name, { size: 72, maxWidth: 680 });
      if (name) {
        layers.push({ input: name.input, left: right - name.width, top: y });
        y += name.height + 36;
      }
    }
    if (c.rating_count > 0) {
      shapes += starsSvg(Number(c.rating_avg), right, y);
      y += 56 + 34;
    }
    if (c.cr_verified_at) {
      const label = await arabicLine('سجل تجاري موثّق', { size: 40, maxWidth: 600, color: '#ffffff' });
      if (label) {
        // دائرة صح بلون الهوية قبل النص (يمين)
        shapes += `<circle cx="${right - 22}" cy="${y + label.height / 2}" r="22" fill="#ffc53d"/>
          <path d="M${right - 33} ${y + label.height / 2} l8 8 l15 -16" stroke="#052e16" stroke-width="6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
        layers.push({ input: label.input, left: right - 60 - label.width, top: y });
      }
    }
    layers.push(...(await logoLayer(230, 90, 495)));
    return remember(key, await toJpeg(background(shapes), layers));
  } catch (err) {
    log.error('og image failed', { companyId: c.id, err });
    return defaultOgImage();
  }
}
