// النسخ الاحتياطي والاستعادة: نسخة منطقية حقيقية ثم حذف بيانات ثم استعادتها والتحقق من التطابق
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { test, before, after } from 'node:test';
import { setup, assert, createAdmin, verifiedCompany, registerVerified } from './helpers.js';

let ctx;
let backupDir;
before(async () => {
  ctx = await setup();
  const admin = await createAdmin(ctx);
  await verifiedCompany(ctx, admin, { name: 'شركة النسخ الاحتياطي' });
  await registerVerified(ctx);
  backupDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sallah-backup-test-'));
});
after(async () => {
  await ctx.close();
  fs.rmSync(backupDir, { recursive: true, force: true });
});

function run(script, args = []) {
  return spawnSync(process.execPath, [script, ...args], {
    cwd: path.resolve(import.meta.dirname, '..'),
    env: { ...process.env, BACKUP_DIR: backupDir, PG_DUMP_PATH: '' },
    encoding: 'utf8',
  });
}

test('logical backup → data loss → restore brings everything back (with uploaded files)', async () => {
  const counts = async () =>
    (await ctx.sql`SELECT (SELECT COUNT(*) FROM users)::int u, (SELECT COUNT(*) FROM companies)::int c, (SELECT COUNT(*) FROM portfolio_images)::int p,
                          (SELECT COUNT(*) FROM commercial_documents)::int d, (SELECT COUNT(*) FROM audit_logs)::int a`)[0];
  const original = await counts();
  assert.ok(original.c >= 1);

  const backup = run('scripts/backup.js', ['--logical']);
  assert.equal(backup.status, 0, backup.stderr || backup.stdout);
  const folder = fs.readdirSync(backupDir).find((f) => f.startsWith('sallah-'));
  const manifest = JSON.parse(fs.readFileSync(path.join(backupDir, folder, 'manifest.json'), 'utf8'));
  assert.equal(manifest.format, 'sallah-logical-v1');
  assert.ok(!manifest.tables.some((t) => t.name === 'sessions'), 'sessions are never backed up');
  assert.ok(fs.existsSync(path.join(backupDir, folder, 'storage')), 'uploaded files included');

  // كارثة: حذف بيانات
  await ctx.sql`TRUNCATE companies, users RESTART IDENTITY CASCADE`;
  assert.equal((await counts()).c, 0);

  const refused = run('scripts/restore.js', [path.join(backupDir, folder)]);
  assert.notEqual(refused.status, 0, 'restore requires --yes');
  const restore = run('scripts/restore.js', [path.join(backupDir, folder), '--yes']);
  assert.equal(restore.status, 0, restore.stderr || restore.stdout);
  assert.deepEqual(await counts(), original);

  // المعرّفات تستمر بعد الاستعادة بدون تعارض
  const [u] = await ctx.sql`INSERT INTO users (name, email, password_hash) VALUES ('بعد الاستعادة', 'after.restore@gmail.com', 'h') RETURNING id`;
  const [{ max }] = await ctx.sql`SELECT MAX(id)::int AS max FROM users WHERE id <> ${u.id}`;
  assert.ok(u.id > max);
});
