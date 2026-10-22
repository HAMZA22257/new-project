// تشغيل الاختبارات الآلية على قاعدة PostgreSQL حقيقية.
//   npm test                         يشغل قاعدة مؤقتة محليًا (embedded-postgres) ثم يحذفها
//   TEST_DATABASE_URL=... npm test   يستخدم قاعدة اختبار موجودة (مثل CI) — يجب أن يحتوي اسمها على "test"
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const extra = process.argv.slice(2);

function freePort() {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

let pg = null;
let tmp = null;
let url = process.env.TEST_DATABASE_URL;

if (!url) {
  const { default: EmbeddedPostgres } = await import('embedded-postgres');
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sallah-testdb-'));
  const port = await freePort();
  pg = new EmbeddedPostgres({
    databaseDir: path.join(tmp, 'pg'),
    user: 'sallah_test',
    password: 'test-only-password',
    port,
    persistent: false,
    initdbFlags: ['--encoding=UTF8', '--locale-provider=builtin', '--builtin-locale=C.UTF-8'],
    onLog: () => {},
  });
  await pg.initialise();
  await pg.start();
  await pg.createDatabase('sallah_test');
  url = `postgres://sallah_test:test-only-password@127.0.0.1:${port}/sallah_test`;
}

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sallah-testdata-'));
const files = extra.length ? extra : fs.readdirSync(path.join(ROOT, 'test')).filter((f) => f.endsWith('.test.js')).sort().map((f) => path.join('test', f));

const child = spawn(process.execPath, ['--test', '--test-concurrency=1', ...files], {
  cwd: ROOT,
  stdio: 'inherit',
  env: {
    ...process.env,
    NODE_ENV: 'test',
    SALLAH_SKIP_ENV_FILE: '1',
    DATABASE_URL: url,
    DATA_DIR: dataDir,
    APP_URL: 'http://localhost:5173',
    RUN_JOBS: 'false',
  },
});

const code = await new Promise((resolve) => child.on('exit', resolve));
if (pg) {
  // الإيقاف نفسه يمسح المجلد المؤقت — على ويندوز ممكن يفشل بسبب قفل لحظي، وهذا ما يعني إن الاختبارات فشلت
  await pg.stop().catch((err) => console.warn(`(database stop: ${err.code || err.message})`));
}
// ويندوز أحيانًا يمسك مجلد قاعدة البيانات المؤقتة ثواني بعد الإيقاف — نعيد المحاولة، وفشل التنظيف ما يعتبر فشل اختبارات
for (const d of [tmp, dataDir]) {
  if (!d) continue;
  try {
    fs.rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
  } catch (err) {
    console.warn(`(temp folder left behind: ${d} — ${err.code})`);
  }
}
process.exit(code ?? 1);
