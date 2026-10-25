import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sql } from './index.js';
import { seedReferenceData } from './seed.js';
import { log } from '../lib/logger.js';
import { config } from '../config.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = path.join(__dirname, 'migrations');
const LOCK_KEY = 73_215_001; // قفل ثابت حتى لا تُطبق نسختان من الخادم الترحيلات في نفس الوقت

/**
 * يطبّق ملفات migrations/NNN_name.sql غير المطبقة بالترتيب داخل معاملة واحدة،
 * ويسجلها في schema_migrations. آمن للتشغيل من عدة نسخ في نفس الوقت.
 */
export async function runMigrations({ backup = !config.isTest && process.env.BACKUP_BEFORE_MIGRATE !== '0' } = {}) {
  const files = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => /^\d+_.+\.sql$/.test(f))
    .sort();

  if (backup) await backupBeforeMigrating(files);

  const applied = await sql.begin(async (tx) => {
    // الترحيلات ممكن تاخذ وقت على الجداول الكبيرة — بدون مهلة
    await tx`SET LOCAL statement_timeout = 0`;
    await tx`SELECT pg_advisory_xact_lock(${LOCK_KEY})`;
    await tx`CREATE TABLE IF NOT EXISTS schema_migrations (
      version integer PRIMARY KEY,
      name text NOT NULL,
      applied_at timestamptz NOT NULL DEFAULT now()
    )`;
    const done = new Set((await tx`SELECT version FROM schema_migrations`).map((r) => r.version));
    const list = [];
    for (const file of files) {
      const version = Number.parseInt(file, 10);
      if (done.has(version)) continue;
      const text = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
      await tx.unsafe(text).simple();
      await tx`INSERT INTO schema_migrations (version, name) VALUES (${version}, ${file})`;
      list.push(file);
    }
    return list;
  });

  if (applied.length) log.info('migrations applied', { files: applied });
  await seedReferenceData();
  return applied;
}

/**
 * لو فيه ترحيلات جديدة وقاعدة البيانات فيها بيانات: نسخة احتياطية كاملة قبلها.
 * لو فشلت النسخة ما نطبق الترحيلات (أأمن من تحديث بدون رجعة) — BACKUP_BEFORE_MIGRATE=0 يتخطاها.
 */
async function backupBeforeMigrating(files) {
  const [{ exists }] = await sql`SELECT to_regclass('public.schema_migrations') IS NOT NULL AS exists`;
  if (!exists) return; // قاعدة جديدة فاضية
  const done = new Set((await sql`SELECT version FROM schema_migrations`).map((r) => r.version));
  const pending = files.filter((f) => !done.has(Number.parseInt(f, 10)));
  if (!pending.length || !done.size) return;
  const { createBackup } = await import('../services/backup.js');
  try {
    const b = await createBackup();
    log.info('backup before migrations', { name: b.name, pending });
  } catch (err) {
    log.error('backup before migrations failed — migrations NOT applied (set BACKUP_BEFORE_MIGRATE=0 to skip)', { err: err.message });
    throw err;
  }
}
