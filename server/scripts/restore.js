// استعادة نسخة احتياطية (عملية خطرة: تستبدل كل البيانات الحالية).
//   npm run restore -- <path-to-backup> --yes
//
//  - ملف ‎.dump  ← يُستعاد بـ pg_restore (يجب أن يكون متوفرًا)
//  - مجلد نسخة منطقية ← يُطبّق المخطط (migrations) ثم تُحمّل البيانات وتُضبط العدادات
// بعد الاستعادة يجب على المستخدمين تسجيل الدخول من جديد (الجلسات لا تُنسخ احتياطيًا عمدًا).

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { pipeline } from 'node:stream/promises';
import { config } from '../src/config.js';
import { sql, closeDb } from '../src/db/index.js';
import { runMigrations } from '../src/db/migrate.js';

const source = process.argv.slice(2).find((a) => !a.startsWith('--'));
if (!source || !process.argv.includes('--yes')) {
  console.error('Usage: npm run restore -- <backup-file-or-folder> --yes\nThis REPLACES all current data.');
  process.exit(1);
}
const full = path.resolve(source);
if (!fs.existsSync(full)) {
  console.error(`Not found: ${full}`);
  process.exit(1);
}

async function restoreLogical(folder) {
  const manifest = JSON.parse(fs.readFileSync(path.join(folder, 'manifest.json'), 'utf8'));
  if (manifest.format !== 'sallah-logical-v1') throw new Error('Unknown backup format');
  await runMigrations();
  const [{ version }] = await sql`SELECT COALESCE(MAX(version), 0)::int AS version FROM schema_migrations`;
  if (version < manifest.schemaVersion) throw new Error(`Backup schema v${manifest.schemaVersion} is newer than this code (v${version}). Update the code first.`);

  await sql.begin(async (tx) => {
    const names = manifest.tables.map((t) => t.name);
    // تفريغ الجداول (مع الجداول المؤقتة المرتبطة) ثم التحميل بترتيب يحترم العلاقات
    await tx.unsafe(`TRUNCATE ${[...names, 'sessions', 'mfa_challenges', 'auth_tokens', 'email_codes', 'phone_otps', 'rate_limits', 'job_runs'].map((n) => `"${n}"`).join(', ')} RESTART IDENTITY CASCADE`);
    for (const t of manifest.tables) {
      const file = path.join(folder, `${t.name}.csv.gz`);
      const writable = await tx`COPY ${tx(t.name)} FROM STDIN WITH (FORMAT csv, HEADER true)`.writable();
      await pipeline(fs.createReadStream(file), zlib.createGunzip(), writable);
      const [{ n }] = await tx`SELECT COUNT(*)::int AS n FROM ${tx(t.name)}`;
      if (n !== t.rows) throw new Error(`Row count mismatch in ${t.name}: expected ${t.rows}, got ${n}`);
    }
    // ضبط عدادات المعرّفات بعد التحميل
    const identities = await tx`
      SELECT table_name, column_name FROM information_schema.columns
      WHERE table_schema = 'public' AND is_identity = 'YES' AND table_name IN ${tx(names)}`;
    for (const { table_name: table, column_name: column } of identities) {
      await tx.unsafe(
        `SELECT setval(pg_get_serial_sequence('"${table}"', '${column}'), GREATEST((SELECT COALESCE(MAX("${column}"), 0) FROM "${table}"), 1), (SELECT COUNT(*) > 0 FROM "${table}"))`
      );
    }
  });

  const storageDir = path.join(folder, 'storage');
  if (fs.existsSync(storageDir) && config.storage.driver === 'local') {
    fs.cpSync(storageDir, config.storage.localDir, { recursive: true });
    console.log('  + uploaded files restored');
  }
  return manifest;
}

try {
  if (full.endsWith('.dump')) {
    const pgRestore = process.env.PG_RESTORE_PATH || 'pg_restore';
    const res = spawnSync(pgRestore, ['--clean', '--if-exists', '--no-owner', '--no-privileges', '--dbname', config.database.url, full], {
      stdio: 'inherit',
    });
    if (res.status !== 0) throw new Error('pg_restore failed');
    if (fs.existsSync(`${full}.storage`) && config.storage.driver === 'local') fs.cpSync(`${full}.storage`, config.storage.localDir, { recursive: true });
    console.log(`✔ Restored from ${full}`);
  } else {
    const manifest = await restoreLogical(full);
    console.log(`✔ Restored ${manifest.tables.length} tables from ${full} (backup taken ${manifest.createdAt})`);
  }
} catch (err) {
  console.error('Restore failed:', err.message);
  process.exitCode = 1;
} finally {
  await closeDb();
}
