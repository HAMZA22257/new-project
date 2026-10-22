// قاعدة PostgreSQL محلية للتطوير فقط (بدون تثبيت أي برنامج على الجهاز).
//   npm run db:local
// تُحفظ البيانات في server/data/pg وتبقى تعمل حتى تضغط Ctrl+C.
// في الإنتاج استخدم خادم PostgreSQL حقيقي عبر DATABASE_URL.

import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = path.resolve(ROOT, process.env.DATA_DIR || './data');
const pgDir = path.join(dataDir, 'pg');
const port = Number(process.env.LOCAL_DB_PORT || 54329);
const urlFile = path.join(dataDir, '.local-db-url');
const passFile = path.join(dataDir, '.local-db-password');

if (process.env.NODE_ENV === 'production') {
  console.error('local-db is for development only. Use a managed PostgreSQL server in production.');
  process.exit(1);
}

let EmbeddedPostgres;
try {
  ({ default: EmbeddedPostgres } = await import('embedded-postgres'));
} catch {
  console.error('embedded-postgres is not installed. Run "npm install" in the server folder.');
  process.exit(1);
}

fs.mkdirSync(dataDir, { recursive: true });
if (!fs.existsSync(passFile)) fs.writeFileSync(passFile, crypto.randomBytes(24).toString('base64url'), { mode: 0o600 });
const password = fs.readFileSync(passFile, 'utf8').trim();

const pg = new EmbeddedPostgres({
  databaseDir: pgDir,
  user: 'sallah',
  password,
  port,
  persistent: true,
  initdbFlags: ['--encoding=UTF8', '--locale-provider=builtin', '--builtin-locale=C.UTF-8'],
  onLog: () => {},
  onError: (e) => console.error('[local-db]', String(e).trim()),
});

/** pg_ctl المرفق مع embedded-postgres (لإيقاف قاعدة بقيت تعمل من تشغيل سابق) */
function pgCtl() {
  const plat = process.platform === 'win32' ? 'windows' : process.platform;
  const exe = path.join(ROOT, 'node_modules', '@embedded-postgres', `${plat}-${process.arch}`, 'native', 'bin', process.platform === 'win32' ? 'pg_ctl.exe' : 'pg_ctl');
  return fs.existsSync(exe) ? exe : null;
}

function pidAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err.code === 'EPERM';
  }
}

function portBusy(p) {
  return new Promise((resolve) => {
    const s = net.connect({ host: '127.0.0.1', port: p });
    s.once('connect', () => {
      s.destroy();
      resolve(true);
    });
    s.once('error', () => resolve(false));
  });
}

/**
 * إغلاق نافذة التشغيل بزر X قد يترك PostgreSQL يعمل وحده في الخلفية (أو يترك ملف القفل postmaster.pid)،
 * فيفشل التشغيل التالي. هنا نوقف النسخة القديمة بأمان ونحذف القفل القديم قبل البدء.
 * (scripts/dev.mjs يتأكد قبلها أن الموقع نفسه ليس مفتوحًا في نافذة أخرى)
 */
function clearLeftover() {
  const pidFile = path.join(pgDir, 'postmaster.pid');
  if (!fs.existsSync(pidFile)) return;
  const pid = Number(fs.readFileSync(pidFile, 'utf8').split(/\r?\n/)[0]);
  if (pid && pidAlive(pid)) {
    console.log('[local-db] a previous database is still running — stopping it first...');
    const ctl = pgCtl();
    if (ctl) spawnSync(ctl, ['stop', '-D', pgDir, '-m', 'fast', '-w', '-t', '30'], { stdio: 'ignore', windowsHide: true });
    if (pidAlive(pid)) {
      if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(pid), '/T', '/F'], { stdio: 'ignore' });
      else process.kill(pid, 'SIGTERM');
    }
  }
  if (fs.existsSync(pidFile) && !pidAlive(pid)) fs.rmSync(pidFile, { force: true });
}

const fresh = !fs.existsSync(path.join(pgDir, 'PG_VERSION'));
if (fresh) {
  console.log('[local-db] initialising a new PostgreSQL cluster...');
  await pg.initialise();
} else {
  clearLeftover();
}
if (await portBusy(port)) {
  console.error(`[local-db] port ${port} is used by another program. Close other Fazaa windows (or restart the PC) and try again.`);
  process.exit(1);
}
try {
  await pg.start();
} catch (err) {
  console.error(`[local-db] the database could not start${err?.message ? `: ${err.message}` : ''}.`);
  console.error('[local-db] close any other Fazaa window and run START-SALLAH again. If it keeps happening, restart the PC.');
  process.exit(1);
}

for (const name of ['sallah', 'sallah_test']) {
  try {
    await pg.createDatabase(name);
    console.log(`[local-db] created database ${name}`);
  } catch {
    // موجودة مسبقًا
  }
}

const url = `postgres://sallah:${encodeURIComponent(password)}@127.0.0.1:${port}/sallah`;
fs.writeFileSync(urlFile, url, { mode: 0o600 });
console.log(`[local-db] PostgreSQL is running on 127.0.0.1:${port} (databases: sallah, sallah_test)`);
console.log('[local-db] READY');

let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  console.log('[local-db] stopping...');
  try {
    await pg.stop();
  } finally {
    process.exit(0);
  }
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
// ويندوز: إغلاق النافذة بزر X يرسل SIGHUP — نوقف القاعدة بشكل سليم حتى لا تبقى تعمل وحدها
process.on('SIGHUP', stop);
process.on('message', (m) => m === 'stop' && stop());
setInterval(() => {}, 1 << 30);
