// موقع تجريبي كامل للاختبارات بالمتصفح الحقيقي واختبار الضغط: قاعدة بيانات مؤقتة + الخادم + الواجهة المبنية (client/dist)
//   node scripts/e2e-server.mjs            ← يشتغل على http://127.0.0.1:4199 ويتمسح كل شي عند الإيقاف
//   E2E_DATABASE_URL=postgres://...test    ← (CI) قاعدة اختبار موجودة بدل المؤقتة — اسمها لازم فيه "test"
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.E2E_PORT || 4199);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fazaa-e2e-'));
let pg = null;
let url = process.env.E2E_DATABASE_URL;

if (!url) {
  const req = createRequire(path.join(ROOT, 'server/package.json'));
  const { default: EmbeddedPostgres } = await import(pathToFileURL(req.resolve('embedded-postgres')).href);
  const pgPort = 54000 + Math.floor(Math.random() * 900);
  pg = new EmbeddedPostgres({
    databaseDir: path.join(tmp, 'pg'),
    user: 'e2e_test',
    password: 'e2e-only',
    port: pgPort,
    persistent: false,
    initdbFlags: ['--encoding=UTF8', '--locale-provider=builtin', '--builtin-locale=C.UTF-8'],
    onLog: () => {},
  });
  await pg.initialise();
  await pg.start();
  await pg.createDatabase('e2e_test');
  url = `postgres://e2e_test:e2e-only@127.0.0.1:${pgPort}/e2e_test`;
}

const child = spawn(process.execPath, [path.join(ROOT, 'scripts/e2e-app.mjs')], {
  cwd: path.join(ROOT, 'server'),
  stdio: 'inherit',
  env: {
    ...process.env,
    NODE_ENV: 'test',
    SALLAH_SKIP_ENV_FILE: '1',
    DATABASE_URL: url,
    DATA_DIR: path.join(tmp, 'data'),
    APP_URL: `http://127.0.0.1:${PORT}`,
    RUN_JOBS: 'false',
    E2E_PORT: String(PORT),
  },
});

let stopping = false;
async function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  child.kill();
  if (pg) await pg.stop().catch(() => {});
  try {
    fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  } catch {
    /* ويندوز ممكن يمسك المجلد ثواني — مو مشكلة */
  }
  process.exit(code);
}
process.on('SIGTERM', () => stop());
process.on('SIGINT', () => stop());
child.on('exit', (code) => stop(code ?? 0));
