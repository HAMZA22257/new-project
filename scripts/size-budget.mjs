// حد حجم الموقع: يتأكد إن أول فتح للموقع على الجوال يبقى خفيف (يشتغل بعد البناء داخل "افحص فزعة").
//   node scripts/size-budget.mjs
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'client', 'dist');
// الحدود (بعد ضغط Brotli = اللي ينزل فعلًا على جوال الزائر)
const FIRST_LOAD_KB = 200; // كل ملفات أول فتح (سكربت + تنسيق)
const ONE_FILE_KB = 120; // أي ملف لوحده (الصفحات اللي تتحمّل لما تنفتح)

const kb = (n) => Math.round(n / 1024);
const brSize = (file) => (fs.existsSync(file + '.br') ? fs.statSync(file + '.br').size : zlib.brotliCompressSync(fs.readFileSync(file)).length);

const html = path.join(DIST, 'index.html');
if (!fs.existsSync(html)) {
  console.error('client/dist/index.html not found — build the site first');
  process.exit(1);
}
const firstLoad = [...new Set(fs.readFileSync(html, 'utf8').match(/assets\/[^"']+\.(js|css)/g) || [])];
const problems = [];
let total = 0;
for (const f of firstLoad) total += brSize(path.join(DIST, f));
console.log(`First load: ${kb(total)} KB (limit ${FIRST_LOAD_KB} KB) in ${firstLoad.length} files`);
if (kb(total) > FIRST_LOAD_KB) problems.push(`first load ${kb(total)} KB > ${FIRST_LOAD_KB} KB`);

const assets = fs.readdirSync(path.join(DIST, 'assets')).filter((f) => /\.(js|css)$/.test(f));
const biggest = assets.map((f) => [f, brSize(path.join(DIST, 'assets', f))]).sort((a, b) => b[1] - a[1]);
for (const [f, n] of biggest.slice(0, 5)) console.log(`  ${String(kb(n)).padStart(4)} KB  ${f}`);
for (const [f, n] of biggest) if (kb(n) > ONE_FILE_KB) problems.push(`${f} ${kb(n)} KB > ${ONE_FILE_KB} KB`);

if (problems.length) {
  console.error(`\nToo big:\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
console.log('\nSize OK');
