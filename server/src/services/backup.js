import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { pipeline } from 'node:stream/promises';
import { sql } from '../db/index.js';
import { config } from '../config.js';
import { log } from '../lib/logger.js';
import { getSetting, setSetting } from './settings.js';
import { recordError } from './errorLog.js';
import { offsiteConfigured, offsiteKeyReady, uploadBackupOffsite, listOffsiteBackups, downloadBackupOffsite } from '../integrations/backupOffsite.js';

/*
  النسخ الاحتياطي (منطقي: كل جدول ملف CSV مضغوط + manifest) — بدون أي برنامج خارجي:
    - نسخة تلقائية كل يوم (مهمة "backup")، ونحتفظ بآخر 14 نسخة
    - الملفات المرفوعة تنسخ مع النسخة (في وضع التخزين المحلي)
    - الاسترجاع من لوحة الإدارة أو من سطر الأوامر (npm run restore)
  كل الجداول تنحفظ تلقائيًا (ما نحتاج نحدث قائمة كل ما انضاف جدول)، ما عدا الجداول المؤقتة والأسرار.
*/

export const FORMAT = 'sallah-logical-v1';
// جداول مؤقتة أو فيها أسرار جلسات — ما تنحفظ أبدًا (المستخدمين يسجلون دخول من جديد بعد الاسترجاع)
export const EPHEMERAL = ['sessions', 'mfa_challenges', 'auth_tokens', 'email_codes', 'phone_otps', 'rate_limits', 'job_runs', 'whatsapp_link_state', 'schema_migrations'];
const NAME_RE = /^sallah-\d{4}-\d{2}-\d{2}-\d{2}-\d{2}-\d{2}$/;

export function backupDir() {
  const dir = path.resolve(process.env.BACKUP_DIR || path.join(config.dataDir, 'backups'));
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/** كل جداول قاعدة البيانات اللي تنحفظ (بترتيب ثابت) */
export async function backupTables(q = sql) {
  const rows = await q`
    SELECT table_name FROM information_schema.tables
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE' AND NOT (table_name = ANY(${EPHEMERAL}))
    ORDER BY table_name`;
  return rows.map((r) => r.table_name);
}

function dirSize(p) {
  let total = 0;
  for (const entry of fs.readdirSync(p, { withFileTypes: true })) {
    const full = path.join(p, entry.name);
    total += entry.isDirectory() ? dirSize(full) : fs.statSync(full).size;
  }
  return total;
}

const csvCell = (v) => `"${String(v).replace(/"/g, '""')}"`;

/**
 * جدول واحد ← ملف CSV مضغوط بنفس صيغة COPY (القيمة الفاضية بدون علامات = NULL).
 * ما نستخدم COPY TO STDOUT: مكتبة postgres توقف الاتصال بعد نسخ أكبر من 16KB (القراءة تعلق للأبد).
 */
async function dumpTable(tx, table, file) {
  const columns = (
    await tx`
      SELECT column_name FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = ${table} AND is_generated = 'NEVER'
      ORDER BY ordinal_position`
  ).map((c) => c.column_name);
  const gzip = zlib.createGzip({ level: 9 });
  const done = pipeline(gzip, fs.createWriteStream(file, { mode: 0o600 }));
  const write = (chunk) => (gzip.write(chunk) ? null : new Promise((resolve) => gzip.once('drain', resolve)));
  await write(columns.map(csvCell).join(',') + '\n');
  let rows = 0;
  // أسماء الجداول والأعمدة من information_schema (ما فيه مدخلات من المستخدم)
  const select = columns.map((c, i) => `"${c}"::text AS c${i}`).join(', ');
  await tx.unsafe(`SELECT ${select} FROM "${table}" ORDER BY 1`).cursor(500, async (batch) => {
    let chunk = '';
    for (const r of batch) chunk += columns.map((_, i) => (r[`c${i}`] === null ? '' : csvCell(r[`c${i}`]))).join(',') + '\n';
    rows += batch.length;
    await write(chunk);
  });
  gzip.end();
  await done;
  return { columns, rows };
}

/** نسخة جديدة الحين — ترجع { name, createdAt, tables, rows, sizeBytes } */
export async function createBackup({ keep = Number(process.env.BACKUP_KEEP || 14), dir = backupDir() } = {}) {
  // اسم فريد: نسختين في نفس الثانية (مثل نسخة الأمان قبل الاسترجاع) ما تكتب وحدة فوق الثانية
  fs.mkdirSync(dir, { recursive: true });
  let name;
  let target;
  for (let t = Date.now(); ; t += 1000) {
    name = `sallah-${new Date(t).toISOString().replace(/[:T]/g, '-').slice(0, 19)}`;
    target = path.join(dir, name);
    try {
      fs.mkdirSync(target);
      break;
    } catch (err) {
      if (err.code !== 'EEXIST') throw err;
    }
  }
  try {
    const [{ version }] = await sql`SELECT COALESCE(MAX(version), 0)::int AS version FROM schema_migrations`;
    const manifest = { format: FORMAT, createdAt: new Date().toISOString(), schemaVersion: version, tables: [] };
    // لقطة متسقة لكل الجداول في نفس اللحظة
    await sql.begin('ISOLATION LEVEL REPEATABLE READ READ ONLY', async (tx) => {
      await tx`SET LOCAL statement_timeout = 0`;
      for (const table of await backupTables(tx)) {
        const { columns, rows } = await dumpTable(tx, table, path.join(target, `${table}.csv.gz`));
        manifest.tables.push({ name: table, rows, columns });
      }
    });
    if (config.storage.driver === 'local' && fs.existsSync(config.storage.localDir)) {
      fs.cpSync(config.storage.localDir, path.join(target, 'storage'), { recursive: true });
      manifest.files = true;
    }
    fs.writeFileSync(path.join(target, 'manifest.json'), JSON.stringify(manifest, null, 2), { mode: 0o600 });
    pruneBackups(dir, keep);
    const result = { name, createdAt: manifest.createdAt, tables: manifest.tables.length, rows: manifest.tables.reduce((s, t) => s + t.rows, 0), sizeBytes: dirSize(target) };
    // نسخة ثانية في المجلد الاحتياطي (لو انضبط) — فشلها ما يلغي النسخة الأساسية
    if (path.resolve(dir) === backupDir()) {
      result.mirrored = await mirrorBackup(name, keep);
      result.offsite = await offsiteBackup(name, target, keep);
    }
    return result;
  } catch (err) {
    fs.rmSync(target, { recursive: true, force: true });
    throw err;
  }
}

function pruneBackups(dir, keep) {
  const names = fs.readdirSync(dir).filter((f) => NAME_RE.test(f)).sort().reverse();
  for (const old of names.slice(keep)) {
    fs.rmSync(path.join(dir, old), { recursive: true, force: true });
    fs.rmSync(path.join(dir, `${old}.storage`), { recursive: true, force: true });
  }
}

export function listBackups(dir = backupDir()) {
  return fs
    .readdirSync(dir)
    .filter((f) => NAME_RE.test(f) && fs.existsSync(path.join(dir, f, 'manifest.json')))
    .sort()
    .reverse()
    .map((name) => {
      const m = JSON.parse(fs.readFileSync(path.join(dir, name, 'manifest.json'), 'utf8'));
      return { name, createdAt: m.createdAt, tables: m.tables.length, rows: m.tables.reduce((s, t) => s + t.rows, 0), files: !!m.files, sizeBytes: dirSize(path.join(dir, name)) };
    });
}

/**
 * يسترجع نسخة منطقية (يستبدل كل البيانات الحالية). folder = مسار المجلد.
 * القيود بين الجداول (FK) تنشال وقت التحميل وترجع بعده — فترتيب الجداول ما يهم، والبيانات تنفحص كلها في النهاية.
 */
export async function restoreFolder(folder) {
  const manifest = JSON.parse(fs.readFileSync(path.join(folder, 'manifest.json'), 'utf8'));
  if (manifest.format !== FORMAT) throw new Error('Unknown backup format');
  const [{ version }] = await sql`SELECT COALESCE(MAX(version), 0)::int AS version FROM schema_migrations`;
  if (version < manifest.schemaVersion) throw new Error(`Backup schema v${manifest.schemaVersion} is newer than this code (v${version}). Update the code first.`);
  const current = new Set(await backupTables());
  const tables = manifest.tables.filter((t) => current.has(t.name));

  await sql.begin(async (tx) => {
    await tx`SET LOCAL statement_timeout = 0`;
    // 1) نشيل قيود العلاقات مؤقتًا (ونحفظ تعريفها)
    const fks = await tx`
      SELECT conrelid::regclass::text AS tbl, conname, pg_get_constraintdef(oid) AS def
      FROM pg_constraint WHERE contype = 'f' AND connamespace = 'public'::regnamespace`;
    for (const fk of fks) await tx.unsafe(`ALTER TABLE ${fk.tbl} DROP CONSTRAINT "${fk.conname}"`);
    // 2) تفريغ كل شي (مع الجداول المؤقتة) ثم التحميل
    const wipe = [...new Set([...current, ...EPHEMERAL.filter((t) => t !== 'schema_migrations')])];
    const existing = new Set((await tx`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'`).map((r) => r.table_name));
    await tx.unsafe(`TRUNCATE ${wipe.filter((t) => existing.has(t)).map((n) => `"${n}"`).join(', ')} RESTART IDENTITY CASCADE`);
    for (const t of tables) {
      const file = path.join(folder, `${t.name}.csv.gz`);
      let cols = '';
      if (t.columns) {
        // أسماء الأعمدة من ملف النسخة ← لازم تكون أعمدة موجودة فعلًا في الجدول
        const real = new Set((await tx`SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = ${t.name}`).map((c) => c.column_name));
        const missing = t.columns.find((c) => !real.has(c));
        if (missing) throw new Error(`Column ${t.name}.${missing} in the backup does not exist anymore`);
        cols = ` (${t.columns.map((c) => `"${c}"`).join(', ')})`;
      }
      const writable = await tx.unsafe(`COPY "${t.name}"${cols} FROM STDIN WITH (FORMAT csv, HEADER true)`).writable();
      await pipeline(fs.createReadStream(file), zlib.createGunzip(), writable);
      const [{ n }] = await tx`SELECT COUNT(*)::int AS n FROM ${tx(t.name)}`;
      if (n !== t.rows) throw new Error(`Row count mismatch in ${t.name}: expected ${t.rows}, got ${n}`);
    }
    // 3) نرجع القيود (تنفحص كل الصفوف)، ونضبط عدادات المعرّفات
    for (const fk of fks) await tx.unsafe(`ALTER TABLE ${fk.tbl} ADD CONSTRAINT "${fk.conname}" ${fk.def}`);
    const identities = await tx`
      SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public' AND is_identity = 'YES'`;
    for (const { table_name: table, column_name: column } of identities) {
      await tx.unsafe(
        `SELECT setval(pg_get_serial_sequence('"${table}"', '${column}'), GREATEST((SELECT COALESCE(MAX("${column}"), 0) FROM "${table}"), 1), (SELECT COUNT(*) > 0 FROM "${table}"))`
      );
    }
  });

  const storageDir = path.join(folder, 'storage');
  if (fs.existsSync(storageDir) && config.storage.driver === 'local') fs.cpSync(storageDir, config.storage.localDir, { recursive: true });
  return manifest;
}

/** استرجاع من لوحة الإدارة: باسم النسخة فقط (ما يقبل مسارات)، ويأخذ نسخة أمان قبلها */
export async function restoreBackup(name) {
  if (!NAME_RE.test(name)) throw new Error('invalid backup name');
  const folder = path.join(backupDir(), name);
  if (!fs.existsSync(path.join(folder, 'manifest.json'))) throw new Error('backup not found');
  const safety = await createBackup({ keep: Number(process.env.BACKUP_KEEP || 14) + 1 });
  const manifest = await restoreFolder(folder);
  log.warn('database restored from backup', { name, safety: safety.name });
  return { restored: name, safety: safety.name, createdAt: manifest.createdAt };
}

/** المهمة اليومية */
export async function runDailyBackup() {
  if (process.env.BACKUP_DISABLED === '1') return { skipped: true };
  const b = await createBackup();
  return { name: b.name, rows: b.rows, mirrored: !!b.mirrored, offsite: !!b.offsite };
}

// ——— رفع النسخ لمخزن سحابي خاص (R2 / S3) ———
const OFFSITE_KEY = 'backup_offsite';

export async function offsiteSettings() {
  return { lastAt: null, lastName: null, lastError: null, ...((await getSetting(OFFSITE_KEY)) || {}), configured: offsiteConfigured(), keyReady: offsiteKeyReady() };
}

/** للاسترجاع من المخزن (npm run restore -- --from-cloud): ينزّل أحدث نسخة (أو الاسم المطلوب) ويفك تشفيرها داخل destRoot. يرجع مسار مجلد النسخة */
export async function fetchCloudBackup(destRoot, name = null) {
  const isName = (n) => NAME_RE.test(n);
  if (name && !isName(name)) throw new Error('invalid backup name');
  const chosen = name || (await listOffsiteBackups(isName))[0];
  if (!chosen) throw Object.assign(new Error('backup_not_found'), { code: 'backup_not_found' });
  return downloadBackupOffsite(chosen, destRoot);
}

/** true = ارتفعت، false = فشلت (نسجّل السبب ونبلّغ الإدارة)، null = غير مفعّل. فشلها ما يلغي النسخة المحلية */
async function offsiteBackup(name, folder, keep) {
  if (!offsiteConfigured()) return null;
  try {
    await uploadBackupOffsite(folder, name, { keep, isBackupName: (n) => NAME_RE.test(n) });
    await setSetting(OFFSITE_KEY, { lastAt: new Date().toISOString(), lastName: name, lastError: null });
    return true;
  } catch (err) {
    const reason = String(err?.code || err?.name || err?.message || 'error').slice(0, 120);
    const prev = (await getSetting(OFFSITE_KEY)) || {};
    await setSetting(OFFSITE_KEY, { ...prev, lastError: reason });
    recordError({ source: 'job', message: `offsite backup failed: ${reason}`, path: 'job:backup-offsite' });
    return false;
  }
}

// ——— مجلد ثاني للنسخ (هارد خارجي أو مجلد مزامنة مثل OneDrive) ———
const MIRROR_KEY = 'backup_mirror';

export async function mirrorSettings() {
  return { dir: '', lastAt: null, lastError: null, ...((await getSetting(MIRROR_KEY)) || {}) };
}

/** المجلد لازم مسار كامل، مو داخل مجلد النسخ الأساسي، ونقدر نكتب فيه — يرجع المسار أو يرمي رمز المشكلة */
export function checkMirrorDir(dir) {
  const raw = String(dir || '').trim();
  if (!path.isAbsolute(raw)) throw Object.assign(new Error('not_absolute'), { code: 'not_absolute' });
  const resolved = path.resolve(raw);
  const main = backupDir();
  if (resolved === main || resolved.startsWith(main + path.sep) || main.startsWith(resolved + path.sep)) {
    throw Object.assign(new Error('same_as_main'), { code: 'same_as_main' });
  }
  try {
    fs.mkdirSync(resolved, { recursive: true });
    const probe = path.join(resolved, `.fazaa-write-test-${process.pid}`);
    fs.writeFileSync(probe, 'ok');
    fs.rmSync(probe, { force: true });
  } catch {
    throw Object.assign(new Error('not_writable'), { code: 'not_writable' });
  }
  return resolved;
}

export async function saveMirrorDir(dir, userId) {
  const value = { dir: dir ? checkMirrorDir(dir) : '', lastAt: null, lastError: null };
  await setSetting(MIRROR_KEY, value, userId);
  // أحدث نسخة تنسخ على طول (ما ننتظر بكرة)
  const latest = value.dir ? listBackups()[0] : null;
  if (latest) await mirrorBackup(latest.name);
  return mirrorSettings();
}

async function mirrorBackup(name, keep = Number(process.env.BACKUP_KEEP || 14)) {
  const s = await mirrorSettings();
  if (!s.dir) return null;
  try {
    fs.mkdirSync(s.dir, { recursive: true });
    fs.cpSync(path.join(backupDir(), name), path.join(s.dir, name), { recursive: true });
    pruneBackups(s.dir, keep);
    await setSetting(MIRROR_KEY, { ...s, lastAt: new Date().toISOString(), lastError: null });
    return s.dir;
  } catch (err) {
    await setSetting(MIRROR_KEY, { ...s, lastError: String(err.code || err.message).slice(0, 120) });
    recordError({ source: 'job', message: `backup mirror failed: ${err.code || err.message}`, path: 'job:backup-mirror' });
    return null;
  }
}

/**
 * فحص النسخة (أسبوعي تلقائي): كل جدول يتحمّل في جدول مؤقت بنفس الأعمدة والقيود،
 * وعدد الصفوف لازم يطابق — يعني النسخة تسترجع فعلًا. كل شي داخل معاملة تنلغي في الآخر (ما يتغير أي شي).
 */
export async function verifyBackup(name) {
  if (!NAME_RE.test(name)) throw new Error('invalid backup name');
  const folder = path.join(backupDir(), name);
  const manifest = JSON.parse(fs.readFileSync(path.join(folder, 'manifest.json'), 'utf8'));
  if (manifest.format !== FORMAT) throw new Error('Unknown backup format');
  const current = new Set(await backupTables());
  const problems = [];
  let checked = 0;
  let rows = 0;
  const DONE = Symbol('rollback');
  await sql
    .begin(async (tx) => {
      await tx`SET LOCAL statement_timeout = 0`;
      for (const t of manifest.tables) {
        if (!current.has(t.name)) continue;
        const file = path.join(folder, `${t.name}.csv.gz`);
        if (!fs.existsSync(file)) {
          problems.push(`${t.name}: file missing`);
          continue;
        }
        try {
          await tx.savepoint(async (sp) => {
            // أسماء الجداول من information_schema، والأعمدة لازم تكون موجودة فعلًا
            const tmp = `chk_${t.name}`.slice(0, 60);
            await sp.unsafe(`CREATE TEMP TABLE "${tmp}" (LIKE public."${t.name}" INCLUDING DEFAULTS INCLUDING CONSTRAINTS) ON COMMIT DROP`);
            let cols = '';
            if (t.columns) {
              const real = new Set((await sp`SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = ${t.name}`).map((c) => c.column_name));
              const missing = t.columns.find((c) => !real.has(c));
              if (missing) throw new Error(`column ${missing} no longer exists`);
              cols = ` (${t.columns.map((c) => `"${c}"`).join(', ')})`;
            }
            const writable = await sp.unsafe(`COPY "${tmp}"${cols} FROM STDIN WITH (FORMAT csv, HEADER true)`).writable();
            await pipeline(fs.createReadStream(file), zlib.createGunzip(), writable);
            const [{ n }] = await sp.unsafe(`SELECT COUNT(*)::int AS n FROM "${tmp}"`);
            if (n !== t.rows) throw new Error(`expected ${t.rows} rows, got ${n}`);
            rows += n;
          });
          checked++;
        } catch (err) {
          problems.push(`${t.name}: ${String(err.message).slice(0, 120)}`);
        }
      }
      throw DONE;
    })
    .catch((err) => {
      if (err !== DONE) throw err;
    });
  if (manifest.files && !fs.existsSync(path.join(folder, 'storage'))) problems.push('uploaded files folder missing');
  return { name, ok: problems.length === 0, tables: checked, rows, problems: problems.slice(0, 10), checkedAt: new Date().toISOString() };
}

/** المهمة الأسبوعية: تفحص أحدث نسخة — ولو فيها مشكلة تطلع في سجل الأخطاء */
export async function runBackupCheck() {
  const latest = listBackups()[0];
  if (!latest) return { skipped: 'no backups yet' };
  const r = await verifyBackup(latest.name);
  if (!r.ok) throw new Error(`backup ${r.name} failed the check: ${r.problems.join('; ')}`);
  return { name: r.name, tables: r.tables, rows: r.rows };
}
