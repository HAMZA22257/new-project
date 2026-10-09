// نسخة احتياطية لقاعدة البيانات (والملفات المحلية).
//   npm run backup                     (يحتفظ بآخر BACKUP_KEEP نسخة، الافتراضي 14)
//
// الطريقة:
//  1) إن كان pg_dump متوفرًا (PG_DUMP_PATH أو ضمن PATH): نسخة pg_dump بصيغة custom (‎.dump) — الموصى بها للإنتاج.
//  2) وإلا: نسخة منطقية مدمجة (كل جدول كملف CSV مضغوط + manifest) تُستعاد بـ npm run restore.
// الملفات المرفوعة: في وضع التخزين المحلي تُنسخ مع النسخة. في وضع S3 فعّل Versioning/Replication في الحاوية.
// انقل مجلد النسخ إلى تخزين خارجي مشفّر يوميًا (انظر docs/OPERATIONS.md).

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { pipeline } from 'node:stream/promises';
import { config } from '../src/config.js';
import { sql, closeDb } from '../src/db/index.js';

export const BACKUP_TABLES = [
  'users', 'categories', 'services', 'service_types', 'cities', 'areas', 'plans', 'companies', 'company_verifications',
  'commercial_documents', 'company_service_areas', 'company_hours', 'company_services', 'prices', 'portfolio_images',
  'service_requests', 'request_events', 'request_attachments', 'reviews', 'favorites', 'notifications', 'reports',
  'company_events', 'contact_messages', 'subscriptions', 'payments', 'webhook_events', 'platform_settings', 'audit_logs',
  // صلّح Market (بترتيب الاعتماد بين الجداول)
  'market_categories', 'market_prohibited_terms', 'market_payout_accounts', 'market_listings', 'market_listing_images',
  'market_listing_documents', 'market_favorites', 'market_threads', 'market_orders', 'market_order_items', 'market_messages',
  'market_payments', 'market_payouts', 'market_transactions', 'market_disputes', 'market_dispute_entries', 'market_reports',
  'market_flags', 'market_audit_logs',
];

// ترتيب الصفوف داخل الجدول حتى تُستعاد السجلات المرجعية قبل التي تشير إليها (جداول تشير لنفسها)
const ROW_ORDER = {
  market_categories: 'parent_id NULLS FIRST, id',
  market_payments: 'parent_payment_id NULLS FIRST, id',
};

const dir = path.resolve(process.env.BACKUP_DIR || path.join(config.dataDir, 'backups'));
fs.mkdirSync(dir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);

function findPgDump() {
  if (process.env.PG_DUMP_PATH) return process.env.PG_DUMP_PATH;
  const probe = spawnSync(process.platform === 'win32' ? 'where' : 'which', ['pg_dump'], { encoding: 'utf8' });
  return probe.status === 0 ? probe.stdout.split(/\r?\n/)[0].trim() : null;
}

async function logicalBackup(target) {
  fs.mkdirSync(target, { recursive: true });
  const [{ version }] = await sql`SELECT COALESCE(MAX(version), 0)::int AS version FROM schema_migrations`;
  const manifest = { format: 'sallah-logical-v1', createdAt: new Date().toISOString(), schemaVersion: version, tables: [] };
  // لقطة متسقة لكل الجداول
  await sql.begin('ISOLATION LEVEL REPEATABLE READ READ ONLY', async (tx) => {
    for (const table of BACKUP_TABLES) {
      const [{ n }] = await tx`SELECT COUNT(*)::int AS n FROM ${tx(table)}`;
      // أسماء الجداول ثابتة من القائمة أعلاه (لا مدخلات من المستخدم)
      const readable = await tx
        .unsafe(`COPY (SELECT * FROM "${table}" ORDER BY ${ROW_ORDER[table] || '1'}) TO STDOUT WITH (FORMAT csv, HEADER true)`)
        .readable();
      await pipeline(readable, zlib.createGzip({ level: 9 }), fs.createWriteStream(path.join(target, `${table}.csv.gz`), { mode: 0o600 }));
      manifest.tables.push({ name: table, rows: n });
    }
  });
  fs.writeFileSync(path.join(target, 'manifest.json'), JSON.stringify(manifest, null, 2), { mode: 0o600 });
  return manifest;
}

try {
  const pgDump = findPgDump();
  let output;
  if (pgDump && !process.argv.includes('--logical')) {
    output = path.join(dir, `sallah-${stamp}.dump`);
    const res = spawnSync(pgDump, ['--format=custom', '--no-owner', '--no-privileges', `--file=${output}`, '--dbname', config.database.url], {
      stdio: 'inherit',
    });
    if (res.status !== 0) throw new Error('pg_dump failed');
    console.log(`✔ pg_dump backup created: ${output}`);
  } else {
    output = path.join(dir, `sallah-${stamp}`);
    const manifest = await logicalBackup(output);
    const rows = manifest.tables.reduce((s, t) => s + t.rows, 0);
    console.log(`✔ Logical backup created: ${output} (${manifest.tables.length} tables, ${rows} rows)`);
  }

  // الملفات المرفوعة (التخزين المحلي فقط)
  if (config.storage.driver === 'local' && fs.existsSync(config.storage.localDir)) {
    const filesTarget = output.endsWith('.dump') ? `${output}.storage` : path.join(output, 'storage');
    fs.cpSync(config.storage.localDir, filesTarget, { recursive: true });
    console.log(`  + uploaded files copied to ${filesTarget}`);
  } else if (config.storage.driver === 's3') {
    console.log('  (S3 storage: enable bucket versioning / cross-region replication for file backups)');
  }

  // الاحتفاظ بآخر N نسخة
  const keep = Number(process.env.BACKUP_KEEP || 14);
  const entries = fs
    .readdirSync(dir)
    .filter((f) => /^sallah-\d{4}-\d{2}-\d{2}-/.test(f) && !f.endsWith('.storage'))
    .sort()
    .reverse();
  for (const old of entries.slice(keep)) {
    fs.rmSync(path.join(dir, old), { recursive: true, force: true });
    fs.rmSync(path.join(dir, `${old}.storage`), { recursive: true, force: true });
    console.log(`  removed old backup: ${old}`);
  }
} catch (err) {
  console.error('Backup failed:', err.message);
  process.exitCode = 1;
} finally {
  await closeDb();
}
