// قاعدة PostgreSQL محلية للتطوير فقط (بدون تثبيت أي برنامج على الجهاز).
//   npm run db:local
// تُحفظ البيانات في server/data/pg وتبقى تعمل حتى تضغط Ctrl+C.
// في الإنتاج استخدم خادم PostgreSQL حقيقي عبر DATABASE_URL.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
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

const fresh = !fs.existsSync(path.join(pgDir, 'PG_VERSION'));
if (fresh) {
  console.log('[local-db] initialising a new PostgreSQL cluster...');
  await pg.initialise();
}
await pg.start();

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
process.on('message', (m) => m === 'stop' && stop());
setInterval(() => {}, 1 << 30);
