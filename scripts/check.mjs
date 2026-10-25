// "افحص فزعة": يشغّل كل الاختبارات والبناء، وبعدين يفتح صفحة نتيجة بالعربي في المتصفح.
//   دبل كليك على CHECK-FAZAA.bat (أو: node scripts/check.mjs)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const steps = [
  { name: 'اختبارات الخادم (الطلبات والشركات والماركت والدفع والأمان)', en: 'Server tests', cwd: path.join(ROOT, 'server'), args: ['scripts/run-tests.js'] },
  { name: 'اختبارات الواجهة (القوائم والبحث والمقارنة ورفع Excel)', en: 'UI tests', cwd: path.join(ROOT, 'client'), args: ['node_modules/vitest/vitest.mjs', 'run'] },
  { name: 'فحص الكود (أسماء ناقصة وأخطاء ما تبان إلا وقت فتح الصفحة)', en: 'Lint', cwd: path.join(ROOT, 'client'), args: ['node_modules/eslint/bin/eslint.js', 'src'] },
  { name: 'بناء الموقع (التأكد إن كل الصفحات تشتغل)', en: 'Build', cwd: path.join(ROOT, 'client'), args: ['node_modules/vite/bin/vite.js', 'build'] },
  { name: 'حجم الموقع (أول فتح على الجوال يبقى سريع)', en: 'Size budget', cwd: ROOT, args: ['scripts/size-budget.mjs'] },
  { name: 'اختبارات بمتصفح حقيقي كأنها عميل وشركة + سهولة الاستخدام', en: 'Browser tests', cwd: path.join(ROOT, 'client'), args: ['node_modules/@playwright/test/cli.js', 'test'] },
];

function run(step) {
  return new Promise((resolve) => {
    const started = Date.now();
    const child = spawn(process.execPath, step.args, { cwd: step.cwd, env: { ...process.env, FORCE_COLOR: '0' } });
    let out = '';
    const keep = (d) => {
      const s = String(d);
      out += s;
      process.stdout.write(s);
    };
    child.stdout.on('data', keep);
    child.stderr.on('data', keep);
    child.on('close', (code) => {
      const pass = out.match(/ℹ pass (\d+)/)?.[1] || out.match(/Tests\s+(\d+) passed/)?.[1] || out.match(/(\d+) passed \(/)?.[1];
      const fail = out.match(/ℹ fail (\d+)/)?.[1] || out.match(/(\d+) failed/)?.[1];
      resolve({ ...step, ok: code === 0, seconds: Math.round((Date.now() - started) / 1000), pass, fail, tail: out.split('\n').slice(-40).join('\n') });
    });
  });
}

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

function report(results) {
  const allOk = results.every((r) => r.ok);
  const rows = results
    .map(
      (r) => `<li class="${r.ok ? 'ok' : 'bad'}"><span class="dot">${r.ok ? '✔' : '✘'}</span><div><b>${esc(r.name)}</b>
<small>${r.ok ? 'سليم' : 'فيه مشكلة'}${r.pass ? ` — ${r.pass} اختبار نجح` : ''}${r.fail && r.fail !== '0' ? `، ${r.fail} فشل` : ''} — ${r.seconds} ثانية</small>
${r.ok ? '' : `<details><summary>التفاصيل (أرسلها لـ Claude)</summary><pre dir="ltr">${esc(r.tail)}</pre></details>`}</div></li>`
    )
    .join('');
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>فحص فزعة</title>
<style>
body{margin:0;background:#f5fbf8;font-family:Tahoma,Arial,sans-serif;color:#1f2a24;display:flex;justify-content:center;padding:40px 16px}
.card{background:#fff;border:1px solid #e3eae6;border-radius:28px;max-width:640px;width:100%;padding:32px;box-shadow:0 20px 50px -30px rgb(15 155 90/.45)}
h1{margin:0 0 6px;font-size:28px;color:${allOk ? '#0f9b5a' : '#c2410c'}}
p.lead{margin:0 0 24px;color:#5f6b62}
ul{list-style:none;margin:0;padding:0;display:grid;gap:12px}
li{display:flex;gap:14px;align-items:flex-start;padding:14px 16px;border-radius:20px;background:#f5fbf8}
li.bad{background:#fff4ed}
.dot{flex-shrink:0;width:34px;height:34px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:bold;color:#fff;background:#12b76a}
li.bad .dot{background:#ff5a3c}
small{display:block;color:#5f6b62;margin-top:2px}
details{margin-top:8px}pre{white-space:pre-wrap;font-size:12px;background:#1f2a24;color:#d1fae5;padding:12px;border-radius:12px;max-height:320px;overflow:auto}
</style></head><body><div class="card">
<h1>${allOk ? '✔ الموقع سليم' : '✘ فيه شي يحتاج تصليح'}</h1>
<p class="lead">${allOk ? 'كل الاختبارات نجحت والموقع ينبني بدون أخطاء.' : 'افتح التفاصيل تحت الخطوة اللي فيها مشكلة وأرسلها لـ Claude.'} — ${new Date().toLocaleString('ar-SA-u-nu-latn')}</p>
<ul>${rows}</ul></div></body></html>`;
}

console.log('\n==== Fazaa check: tests + build ====\n');
const results = [];
for (const step of steps) {
  console.log(`\n---- ${step.en} ----\n`);
  results.push(await run(step));
}
const file = path.join(os.tmpdir(), 'fazaa-check-report.html');
fs.writeFileSync(file, report(results));
console.log(`\n==== ${results.every((r) => r.ok) ? 'ALL GOOD' : 'PROBLEM FOUND'} ====\nReport: ${file}\n`);
if (!process.argv.includes('--no-open')) {
  const opener = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', file]] : process.platform === 'darwin' ? ['open', [file]] : ['xdg-open', [file]];
  spawnSync(opener[0], opener[1], { stdio: 'ignore' });
}
process.exitCode = results.every((r) => r.ok) ? 0 : 1;
