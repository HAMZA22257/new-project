import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sql } from './index.js';
import { seedReferenceData } from './seed.js';
import { log } from '../lib/logger.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = path.join(__dirname, 'migrations');
const LOCK_KEY = 73_215_001; // قفل ثابت حتى لا تُطبق نسختان من الخادم الترحيلات في نفس الوقت

/**
 * يطبّق ملفات migrations/NNN_name.sql غير المطبقة بالترتيب داخل معاملة واحدة،
 * ويسجلها في schema_migrations. آمن للتشغيل من عدة نسخ في نفس الوقت.
 */
export async function runMigrations() {
  const files = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => /^\d+_.+\.sql$/.test(f))
    .sort();

  const applied = await sql.begin(async (tx) => {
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
