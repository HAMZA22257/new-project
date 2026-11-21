// استعادة نسخة احتياطية (عملية خطرة: تستبدل كل البيانات الحالية).
//   npm run restore -- <path-to-backup> --yes
//
//  - ملف ‎.dump  ← يُستعاد بـ pg_restore (يجب أن يكون متوفرًا)
//  - مجلد نسخة منطقية ← يُطبّق المخطط (migrations) ثم تُحمّل البيانات وتُضبط العدادات (services/backup.js)
// بعد الاستعادة يجب على المستخدمين تسجيل الدخول من جديد (الجلسات لا تُنسخ احتياطيًا عمدًا).

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { config } from '../src/config.js';
import { closeDb } from '../src/db/index.js';
import { runMigrations } from '../src/db/migrate.js';
import { restoreFolder, fetchCloudBackup } from '../src/services/backup.js';

const args = process.argv.slice(2);
const fromCloud = args.includes('--from-cloud');
const source = args.find((a) => !a.startsWith('--'));
if ((!source && !fromCloud) || !args.includes('--yes')) {
  console.error(
    'Usage: npm run restore -- <backup-file-or-folder> --yes\n' +
      '       npm run restore -- --from-cloud [backup-name] --yes   (latest backup from the cloud bucket; needs BACKUP_S3_* and BACKUP_ENCRYPTION_KEY)\n' +
      'This REPLACES all current data.'
  );
  process.exit(1);
}
let full;
let tmpRoot = null;
if (fromCloud) {
  try {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'fazaa-cloud-restore-'));
    console.log('Downloading from the cloud bucket…');
    full = await fetchCloudBackup(tmpRoot, source || null);
    console.log(`Downloaded and decrypted ${path.basename(full)}`);
  } catch (err) {
    console.error(`Could not get the cloud backup: ${err.code || err.message}${err.code === 'backup_wrong_key' ? ' (wrong BACKUP_ENCRYPTION_KEY?)' : ''}`);
    if (tmpRoot) fs.rmSync(tmpRoot, { recursive: true, force: true });
    process.exit(1);
  }
} else {
  full = path.resolve(source);
  if (!fs.existsSync(full)) {
    console.error(`Not found: ${full}`);
    process.exit(1);
  }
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
  if (tmpRoot) fs.rmSync(tmpRoot, { recursive: true, force: true });
  await closeDb();
}
