// نسخة احتياطية لقاعدة البيانات (والملفات المحلية).
//   npm run backup                     (يحتفظ بآخر BACKUP_KEEP نسخة، الافتراضي 14)
//
// الطريقة:
//  1) إن كان pg_dump متوفرًا (PG_DUMP_PATH أو ضمن PATH): نسخة pg_dump بصيغة custom (‎.dump) — الموصى بها للإنتاج.
//  2) وإلا (أو مع --logical): نسخة منطقية (كل جدول CSV مضغوط + manifest) — نفس النسخة اليومية التلقائية
//     واللي تسترجعها من لوحة الإدارة أو بـ npm run restore. (services/backup.js)
// الملفات المرفوعة: في وضع التخزين المحلي تُنسخ مع النسخة. في وضع S3 فعّل Versioning/Replication في الحاوية.

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { config } from '../src/config.js';
import { closeDb } from '../src/db/index.js';
import { backupDir, createBackup } from '../src/services/backup.js';

function findPgDump() {
  if (process.env.PG_DUMP_PATH !== undefined) return process.env.PG_DUMP_PATH || null;
  const probe = spawnSync(process.platform === 'win32' ? 'where' : 'which', ['pg_dump'], { encoding: 'utf8' });
  return probe.status === 0 ? probe.stdout.split(/\r?\n/)[0].trim() : null;
}

try {
  const pgDump = findPgDump();
  if (pgDump && !process.argv.includes('--logical')) {
    const dir = backupDir();
    const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);
    const output = path.join(dir, `sallah-${stamp}.dump`);
    const res = spawnSync(pgDump, ['--format=custom', '--no-owner', '--no-privileges', `--file=${output}`, '--dbname', config.database.url], { stdio: 'inherit' });
    if (res.status !== 0) throw new Error('pg_dump failed');
    if (config.storage.driver === 'local' && fs.existsSync(config.storage.localDir)) fs.cpSync(config.storage.localDir, `${output}.storage`, { recursive: true });
    console.log(`✔ pg_dump backup created: ${output}`);
  } else {
    const b = await createBackup();
    console.log(`✔ Logical backup created: ${path.join(backupDir(), b.name)} (${b.tables} tables, ${b.rows} rows)`);
  }
} catch (err) {
  console.error('Backup failed:', err.message);
  process.exitCode = 1;
} finally {
  await closeDb();
}
