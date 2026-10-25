// اختبار ضغط: كذا زائر في نفس الوقت يتصفحون الموقع (الرئيسية، البحث، صفحة شركة، المساعد) ونقيس السرعة والأخطاء.
//   node scripts/load-test.mjs                         ← على موقع تجريبي مؤقت (يحتاج client/dist مبني)
//   node scripts/load-test.mjs --url https://... --users 200 --seconds 30   ← على موقع شغّال (نسخة تجريبية فقط — مو الموقع الحقيقي وقت الزحمة)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (name, def) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : def;
};
const USERS = Number(arg('users', 500));
const SECONDS = Number(arg('seconds', 30));
let base = arg('url', '');
let server = null;

if (!base) {
  const info = path.join(os.tmpdir(), `fazaa-load-${process.pid}.json`);
  server = spawn(process.execPath, [path.join(ROOT, 'scripts/e2e-server.mjs')], { env: { ...process.env, E2E_INFO: info, E2E_PORT: '4198' }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((resolve, reject) => {
    server.stdout.on('data', (d) => String(d).includes('E2E READY') && resolve());
    server.on('exit', () => reject(new Error('test server stopped')));
  });
  base = 'http://127.0.0.1:4198';
}

const company = (await (await fetch(`${base}/api/search?service=ac`)).json()).results?.[0]?.slug;
const ROUTES = [
  ['الصفحة الرئيسية', 3, () => '/'],
  ['إعدادات الموقع', 3, () => '/api/settings'],
  ['قائمة الخدمات', 2, () => '/api/catalog'],
  ['البحث', 4, () => `/api/search?service=${['ac', 'plumbing', 'electricity'][Math.floor(Math.random() * 3)]}&city=riyadh`],
  ['بحث بكلام', 2, () => `/api/search?q=${encodeURIComponent(['مكيف', 'سباك', 'تنظيف'][Math.floor(Math.random() * 3)])}`],
  ...(company ? [['صفحة شركة', 3, () => `/api/companies/${company}`]] : []),
  ['المساعد', 1, () => null],
];
const bag = ROUTES.flatMap((r) => Array(r[1]).fill(r));
const stats = new Map(ROUTES.map(([name]) => [name, { times: [], errors: 0 }]));

async function csrf() {
  const res = await fetch(`${base}/api/auth/csrf`);
  const cookie = (res.headers.getSetCookie?.() || []).map((c) => c.split(';')[0]).join('; ');
  const token = /sallah_csrf=([^;]+)/.exec(cookie)?.[1] || '';
  return { cookie, token };
}

async function visitor(until) {
  const auth = await csrf().catch(() => ({ cookie: '', token: '' }));
  while (Date.now() < until) {
    const [name, , make] = bag[Math.floor(Math.random() * bag.length)];
    const s = stats.get(name);
    const started = performance.now();
    try {
      const url = make();
      const res = url
        ? await fetch(base + url)
        : await fetch(`${base}/api/assistant`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Origin: base, cookie: auth.cookie, 'X-CSRF-Token': auth.token },
            body: JSON.stringify({ message: 'المكيف ما يبرد في الرياض' }),
          });
      await res.arrayBuffer();
      if (!res.ok) s.errors++;
    } catch {
      s.errors++;
    }
    s.times.push(performance.now() - started);
    // الزائر يقرا الصفحة شوي قبل الضغطة الجاية
    await new Promise((r) => setTimeout(r, 200 + Math.random() * 800));
  }
}

console.log(`\n${USERS} زائر مع بعض لمدة ${SECONDS} ثانية على ${base} ...\n`);
const until = Date.now() + SECONDS * 1000;
await Promise.all(Array.from({ length: USERS }, (_, i) => new Promise((r) => setTimeout(r, (i / USERS) * 3000)).then(() => visitor(until))));

const pct = (arr, p) => {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b);
  return Math.round(s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]);
};
let total = 0;
let errors = 0;
const all = [];
const rows = [];
for (const [name, s] of stats) {
  total += s.times.length;
  errors += s.errors;
  all.push(...s.times);
  rows.push({ الصفحة: name, طلبات: s.times.length, أخطاء: s.errors, 'نص الزوار (ms)': pct(s.times, 50), '95% (ms)': pct(s.times, 95), '99% (ms)': pct(s.times, 99) });
}
console.table(rows);
const p95 = pct(all, 95);
const errorRate = total ? (errors / total) * 100 : 100;
console.log(`المجموع: ${total} طلب (${Math.round(total / SECONDS)} في الثانية) — أخطاء ${errorRate.toFixed(2)}% — 95% من الطلبات خلال ${p95}ms`);
const ok = errorRate < 1 && p95 < 1500;
console.log(ok ? '✅ استحمل الضغط' : '⚠️ ما استحمل كويس — شوف الأرقام فوق');
fs.writeFileSync(path.join(os.tmpdir(), 'fazaa-load-result.json'), JSON.stringify({ users: USERS, seconds: SECONDS, total, rps: Math.round(total / SECONDS), errorRate, p95, rows }, null, 2));
if (server) server.kill('SIGTERM');
process.exit(ok ? 0 : 1);
