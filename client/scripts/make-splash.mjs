// صور الشاشة الافتتاحية للآيفون (apple-touch-startup-image): خلفية فزعة والشعار في النص، لكل مقاس آيفون شائع.
// شغّلها لما يتغير الشعار: node scripts/make-splash.mjs — وتطبع وسوم <link> لـ index.html
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const sharp = createRequire(new URL('../../server/package.json', import.meta.url))('sharp');
const root = new URL('../public/', import.meta.url);
const logo = fs.readFileSync(new URL('brand/fazaa-logo.webp', root));
const out = new URL('brand/splash/', root);
fs.mkdirSync(out, { recursive: true });
// [عرض, طول, نسبة البكسل] بمقاس الشاشة الحقيقي
const devices = [
  [430, 932, 3], [393, 852, 3], [428, 926, 3], [390, 844, 3], [414, 896, 3], [375, 812, 3], [414, 896, 2], [375, 667, 2], [320, 568, 2],
];
const tags = [];
for (const [w, h, r] of devices) {
  const W = w * r, H = h * r;
  const lw = Math.round(W * 0.5);
  const mark = await sharp(logo).resize(lw).toBuffer();
  const file = `splash-${W}x${H}.png`;
  await sharp({ create: { width: W, height: H, channels: 3, background: '#f5fbf8' } })
    .composite([{ input: mark, gravity: 'center' }])
    .png({ compressionLevel: 9 })
    .toFile(path.join(fileURLToPath(out), file));
  tags.push(`    <link rel="apple-touch-startup-image" href="/brand/splash/${file}" media="(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${r}) and (orientation: portrait)" />`);
}
console.log(tags.join('\n'));
