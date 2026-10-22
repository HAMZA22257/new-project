// استعادة نسخة احتياطية (عملية خطرة: تستبدل كل البيانات الحالية).
//   npm run restore -- <path-to-backup> --yes
//
//  - ملف ‎.dump  ← يُستعاد بـ pg_restore (يجب أن يكون متوفرًا)
//  - مجلد نسخة منطقية ← يُطبّق المخطط (migrations) ثم تُحمّل البيانات وتُضبط العدادات (services/backup.js)
// بعد الاستعادة يجب على المستخدمين تسجيل الدخول من جديد (الجلسات لا تُنسخ احتياطيًا عمدًا).

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { config } from '../src/config.js';
import { closeDb } from '../src/db/index.js';
import { runMigrations } from '../src/db/migrate.js';
import { restoreFolder } from '../src/services/backup.js';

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

try {
  if (full.endsWith('.dump')) {
    const pgRestore = process.env.PG_RESTORE_PATH || 'pg_restore';
    const res = spawnSync(pgRestore, ['--clean', '--if-exists', '--no-owner', '--no-privileges', '--dbname', config.database.url, full], { stdio: 'inherit' });
    if (res.status !== 0) throw new Error('pg_restore failed');
    if (fs.existsSync(`${full}.storage`) && config.storage.driver === 'local') fs.cpSync(`${full}.storage`, config.storage.localDir, { recursive: true });
    console.log(`✔ Restored from ${full}`);
  } else {
    await runMigrations();
    const manifest = await restoreFolder(full);
    console.log(`✔ Restored ${manifest.tables.length} tables from ${full} (backup taken ${manifest.createdAt})`);
  }
} catch (err) {
  console.error('Restore failed:', err.message);
  process.exitCode = 1;
} finally {
  await closeDb();
}
