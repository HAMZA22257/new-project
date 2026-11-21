// تشغيل بيئة التطوير كاملة: npm run dev (أو دبل كليك على START-SALLAH.bat)
//   1) قاعدة PostgreSQL محلية (إن لم يُحدد DATABASE_URL في server/.env)
//   2) الخادم على 4000
//   3) الواجهة على 5173
// تُشغَّل البرامج بـ node مباشرة (بدون npm) لتجنب مشاكل npm.cmd في بعض أجهزة ويندوز.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SERVER = path.join(ROOT, 'server');
const CLIENT = path.join(ROOT, 'client');
const API_PORT = '4000';
const WEB_URL = 'http://localhost:5173';
const procs = [];

// ملفات البرامج (node_modules) ناقصة؟ (حماية ويندوز أحيانًا تمسحها) — نعيد تنزيلها لحالها بدل ما يطيح التشغيل
const NPM = path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js');
for (const [dir, probe] of [[SERVER, 'express'], [CLIENT, path.join('vite', 'bin', 'vite.js')]]) {
  if (fs.existsSync(path.join(dir, 'node_modules', probe))) continue;
  console.log(`Some program files are missing in "${path.basename(dir)}" — downloading them again (1-2 minutes, needs internet)...`);
  const r = fs.existsSync(NPM)
    ? spawnSync(process.execPath, [NPM, 'install', '--no-audit', '--no-fund'], { cwd: dir, stdio: 'inherit' })
    : spawnSync('npm', ['install', '--no-audit', '--no-fund'], { cwd: dir, stdio: 'inherit', shell: true });
  if (r.status !== 0) console.log('Could not download them — check the internet connection and run START-SALLAH again.');
}

function start(name, args, cwd, env = {}) {
  const p = spawn(process.execPath, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, ...env } });
  const prefix = `[${name}] `;
  p.stdout.on('data', (d) => process.stdout.write(String(d).replace(/^(?=.)/gm, prefix)));
  p.stderr.on('data', (d) => process.stderr.write(String(d).replace(/^(?=.)/gm, prefix)));
  p.on('exit', (code) => {
    if (p.restarting) return;
    console.log(`${prefix}exited (${code})`);
    shutdown();
  });
  procs.push(p);
  return p;
}

/** إيقاف العملية وكل ما تحتها (على ويندوز node --watch يشغّل عملية فرعية للخادم) */
function killTree(p) {
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(p.pid), '/T', '/F'], { stdio: 'ignore' });
  else p.kill('SIGINT');
}

function usesExternalDb() {
  if (process.env.DATABASE_URL) return true;
  const envFile = path.join(SERVER, '.env');
  return fs.existsSync(envFile) && /^\s*DATABASE_URL\s*=\s*\S+/m.test(fs.readFileSync(envFile, 'utf8'));
}

let stopping = false;
function shutdown() {
  if (stopping) return;
  stopping = true;
  for (const p of procs.reverse()) if (p.exitCode == null) killTree(p);
  setTimeout(() => process.exit(0), 1500);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
// ويندوز: إغلاق النافذة بزر X يرسل SIGHUP — نوقف كل شيء (ومنه قاعدة البيانات) حتى لا يبقى شيء يعمل في الخلفية
process.on('SIGHUP', shutdown);

function ping(url) {
  return new Promise((resolve) => {
    const req = http.get(url, { timeout: 2000 }, (res) => {
      res.resume();
      resolve(res.statusCode === 200);
    });
    req.on('error', () => resolve(false));
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
  });
}

// الموقع مفتوح أصلًا من نافذة أخرى؟ لا نشغّل نسخة ثانية (كانت تتعطل وتوقف قاعدة البيانات)
if (await ping(`${WEB_URL}/api/settings`)) {
  console.log(`\nFazaa is already running in another window: ${WEB_URL}\nUse that window, or close it first if you want to restart the site.\n`);
  process.exit(0);
}

console.log('\nFazaa is starting... please wait (about 20-40 seconds). Keep this window open.\n');

if (!usesExternalDb()) {
  const db = start('DB ', ['scripts/local-db.js'], SERVER);
  await new Promise((resolve) => {
    db.stdout.on('data', (d) => String(d).includes('READY') && resolve());
  });
}
// الواجهة لا تطبع رابطها مبكرًا (قبل جاهزية الخادم كان فتح الرابط يعطي صفحة لا تعمل) — الرابط الصحيح يظهر في رسالة READY بالأسفل
// الافتراضي: نسخة الموقع الحقيقية المبنية (سريعة وسلسة مثل اللي يشوفها الزوار). وضع المطور (أبطأ بكثير): FAZAA_DEV=1
const VITE = path.join(CLIENT, 'node_modules', 'vite', 'bin', 'vite.js');
const DEV_MODE = process.env.FAZAA_DEV === '1';

/** آخر تعديل في ملفات الواجهة — نعيد البناء بس لو تغيّر شي بعد آخر بناء */
function newest(p) {
  if (!fs.existsSync(p)) return 0;
  const st = fs.statSync(p);
  if (!st.isDirectory()) return st.mtimeMs;
  return fs.readdirSync(p).reduce((m, f) => Math.max(m, newest(path.join(p, f))), st.mtimeMs);
}
if (!DEV_MODE) {
  const built = path.join(CLIENT, 'dist', 'index.html');
  const sources = ['src', 'public', 'index.html', 'vite.config.js', 'package.json'].map((f) => newest(path.join(CLIENT, f)));
  if (!fs.existsSync(built) || Math.max(...sources) > fs.statSync(built).mtimeMs) {
    console.log('Preparing the fast version of the site (only after updates, about 20-40 seconds)...');
    const b = spawnSync(process.execPath, [VITE, 'build', '--logLevel', 'warn'], { cwd: CLIENT, stdio: 'inherit' });
    if (b.status !== 0) console.log('Build failed — opening the slower developer version instead.');
  }
}
// تجربة من الجوال (START-MOBILE.bat): الموقع يفتح على شبكة البيت/الهوتسبوت، والخادم يقبل طلبات عنوان الجهاز
const LAN = process.env.FAZAA_LAN === '1';
const lanIps = LAN ? Object.values(os.networkInterfaces()).flat().filter((n) => n && n.family === 'IPv4' && !n.internal).map((n) => n.address) : [];
const lanOrigins = lanIps.map((ip) => `http://${ip}:5173`);
const useBuilt = !DEV_MODE && fs.existsSync(path.join(CLIENT, 'dist', 'index.html'));
const viteArgs = [...(useBuilt ? [VITE, 'preview', '--logLevel', 'warn'] : [VITE, '--logLevel', 'warn']), ...(LAN ? ['--host'] : [])];
// الخادم دائمًا على 4000 (الواجهة تمرر طلبات /api إليه) — لا نرث PORT من البيئة
// بدون node --watch: كان يراقب حتى ملفات المكتبات (node_modules)، وويندوز (مكافح الفيروسات/الفهرسة) يلمسها وقت التشغيل،
// فيعيد تشغيل الخادم 4-5 مرات ويطلع سيل أخطاء ECONNREFUSED. الحين نراقب server/src بس ونعيد التشغيل لما يتغير المحتوى فعلًا
const startApi = () => start('API', ['src/index.js'], SERVER, { PORT: API_PORT, ...(LAN ? { EXTRA_ORIGINS: [process.env.EXTRA_ORIGINS, ...lanOrigins].filter(Boolean).join(',') } : {}) });
let api = startApi();

function restartApi(why) {
  if (stopping) return;
  console.log(`\n[API] ${why} — restarting the server...\n`);
  const old = api;
  old.restarting = true;
  procs.splice(procs.indexOf(old), 1);
  killTree(old);
  setTimeout(() => {
    if (!stopping) api = startApi();
  }, 1000);
}

// عند تعديل server/.env (مثل إعداد البريد أو الدفع من SETUP-SALLAH.bat) يُعاد تشغيل الخادم تلقائيًا
fs.watchFile(path.join(SERVER, '.env'), { interval: 2000 }, (cur, prev) => {
  if (cur.mtimeMs !== prev.mtimeMs) restartApi('settings changed (server/.env)');
});

// تعديل كود الخادم: نقارن المحتوى نفسه (مو مجرد إشعار من ويندوز)، والتعديلات المتتالية تنجمع في إعادة تشغيل وحدة
const SRC = path.join(SERVER, 'src');
const CODE = /\.(js|mjs|json|sql)$/;
const read = (f) => {
  try {
    return fs.readFileSync(f, 'utf8');
  } catch {
    return null;
  }
};
const seen = new Map();
let pending = null;
try {
  for (const f of fs.readdirSync(SRC, { recursive: true })) if (CODE.test(f)) seen.set(path.join(SRC, f), read(path.join(SRC, f)));
  fs.watch(SRC, { recursive: true }, (_ev, name) => {
    if (!name || !CODE.test(name)) return;
    const f = path.join(SRC, name);
    const now = read(f);
    if (seen.get(f) === now) return;
    seen.set(f, now);
    clearTimeout(pending);
    pending = setTimeout(() => restartApi(`code changed (${name.replace(/\\/g, '/')})`), 400);
  });
} catch {
  /* المراقبة إضافة — الموقع يشتغل بدونها */
}

// الواجهة تبدأ بعد ما يرد الخادم (قبلها كل طلب من المتصفح كان يطبع خطأ ECONNREFUSED)
for (let i = 0; i < 120 && !stopping; i++) {
  if (await ping(`http://127.0.0.1:${API_PORT}/api/settings`)) break;
  await new Promise((r) => setTimeout(r, 500));
}
start('WEB', viteArgs, CLIENT);

// رسالة واضحة عندما يصبح الموقع جاهزًا فعلًا (الواجهة + الخادم + قاعدة البيانات)
for (let i = 0; i < 180 && !stopping; i++) {
  if (await ping(`${WEB_URL}/api/settings`)) {
    // المتصفح ينفتح من هنا (كان من PowerShell في START-SALLAH.bat وبعض الأجهزة ترفضه: «Access is denied»)
    if (!process.env.SALLAH_NO_BROWSER && process.platform === 'win32') spawn('explorer.exe', [WEB_URL], { stdio: 'ignore', detached: true }).unref();
    const line = '='.repeat(56);
    console.log(`\n${line}\n  Fazaa is READY:    ${WEB_URL}\n  Fazaa Market:      ${WEB_URL}/market\n  Keep this window OPEN while you use the site.\n${lanOrigins.length ? `  On your phone (same Wi-Fi / hotspot):\n${lanOrigins.map((o) => `      ${o}`).join('\n')}\n` : ''}${line}\n`);
    break;
  }
  await new Promise((r) => setTimeout(r, 1000));
}
