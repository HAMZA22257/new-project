// نسخ احتياطي خارج السيرفر: كل نسخة ترتفع لمخزن S3/R2 (وهمي هنا)، manifest آخر ملف، الأقدم يُحذف، وفشل الرفع ما يلغي النسخة المحلية.
import http from 'node:http';
import { once } from 'node:events';
import { test, before, after } from 'node:test';
import { setup, assert, createAdmin } from './helpers.js';

const objects = new Map();
const putOrder = [];
let denyPut = false;
const xml = (res, status, body) => res.writeHead(status, { 'content-type': 'application/xml' }).end(`<?xml version="1.0" encoding="UTF-8"?>${body}`);
const s3 = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const key = decodeURIComponent(url.pathname).replace(/^\/offsite-bucket\/?/, '');
  const chunks = [];
  for await (const c of req) chunks.push(c);
  if (req.method === 'PUT') {
    if (denyPut) return xml(res, 403, '<Error><Code>AccessDenied</Code><Message>denied</Message></Error>');
    objects.set(key, Buffer.concat(chunks));
    putOrder.push(key);
    return res.writeHead(200, { etag: '"x"' }).end();
  }
  if (req.method === 'DELETE') {
    objects.delete(key);
    return res.writeHead(204).end();
  }
  if (req.method === 'GET' && url.searchParams.get('list-type') === '2') {
    const prefix = url.searchParams.get('prefix') || '';
    const delimiter = url.searchParams.get('delimiter');
    const contents = [];
    const prefixes = new Set();
    for (const k of objects.keys()) {
      if (!k.startsWith(prefix)) continue;
      const rest = k.slice(prefix.length);
      if (delimiter && rest.includes(delimiter)) prefixes.add(prefix + rest.split(delimiter)[0] + delimiter);
      else contents.push(k);
    }
    return xml(
      res,
      200,
      `<ListBucketResult><Name>offsite-bucket</Name><Prefix>${prefix}</Prefix><KeyCount>${contents.length + prefixes.size}</KeyCount><IsTruncated>false</IsTruncated>` +
        contents.map((k) => `<Contents><Key>${k}</Key></Contents>`).join('') +
        [...prefixes].map((p) => `<CommonPrefixes><Prefix>${p}</Prefix></CommonPrefixes>`).join('') +
        '</ListBucketResult>'
    );
  }
  if (req.method === 'GET' && objects.has(key)) return res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': objects.get(key).length }).end(objects.get(key));
  xml(res, 404, '<Error><Code>NoSuchKey</Code><Message>missing</Message></Error>');
});

let ctx;
let backup;
before(async () => {
  s3.listen(0, '127.0.0.1');
  await once(s3, 'listening');
  ctx = await setup({
    BACKUP_S3_BUCKET: 'offsite-bucket',
    BACKUP_S3_ENDPOINT: `http://127.0.0.1:${s3.address().port}`,
    BACKUP_S3_REGION: 'us-east-1',
    BACKUP_S3_ACCESS_KEY_ID: 'test-key',
    BACKUP_S3_SECRET_ACCESS_KEY: 'test-secret',
    BACKUP_S3_FORCE_PATH_STYLE: '1',
    BACKUP_ENCRYPTION_KEY: 'test-only-backup-key-0123456789abcdef',
  });
  backup = await import('../src/services/backup.js');
});
after(async () => {
  await ctx.close();
  s3.close();
});

const names = () => [...new Set([...objects.keys()].map((k) => k.split('/')[1]))].sort();

test('a backup is uploaded to the cloud bucket with the manifest last, and only the newest ones are kept there', async () => {
  const first = await backup.createBackup({ keep: 2 });
  assert.equal(first.offsite, true);
  const mine = putOrder.filter((k) => k.startsWith(`fazaa-backups/${first.name}/`));
  assert.ok(mine.length > 5, 'every table file went up');
  assert.equal(mine.at(-1), `fazaa-backups/${first.name}/manifest.json.enc`, 'the manifest is uploaded last');
  assert.ok(mine.some((k) => k.endsWith('/users.csv.gz.enc')));

  await backup.createBackup({ keep: 2 });
  const third = await backup.createBackup({ keep: 2 });
  assert.equal(names().length, 2, 'the oldest copy was removed from the bucket');
  assert.ok(names().includes(third.name));
  assert.ok(!names().includes(first.name));
});

test('a failed upload keeps the local backup and shows the reason to the admin', async () => {
  denyPut = true;
  try {
    const local = await backup.createBackup({ keep: 5 });
    assert.equal(local.offsite, false);
    assert.ok(backup.listBackups().some((b) => b.name === local.name), 'the local backup is there');
  } finally {
    denyPut = false;
  }
  const admin = await createAdmin(ctx);
  const status = (await admin.get('/api/admin/backups')).body.offsite;
  assert.equal(status.configured, true);
  assert.match(status.lastError, /AccessDenied|Forbidden/i);
  const ok = await backup.createBackup({ keep: 5 });
  assert.equal(ok.offsite, true);
  const after = (await admin.get('/api/admin/backups')).body.offsite;
  assert.equal(after.lastError, null);
  assert.equal(after.lastName, ok.name);
});

test('cloud copies are encrypted: no readable content in the bucket, and the same bytes come back with the right key', async () => {
  const { config } = await import('../src/config.js');
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  const local = await backup.createBackup({ keep: 5 });
  assert.equal(local.offsite, true);
  for (const [key, body] of objects) {
    if (!key.includes(`/${local.name}/`)) continue;
    assert.ok(body.subarray(0, 5).toString() === 'FZBK1', `${key} is encrypted`);
    assert.ok(!body.includes('sallah-logical-v1'), 'the manifest text is not readable in the bucket');
  }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cloud-restore-test-'));
  try {
    const folder = await backup.fetchCloudBackup(tmp);
    assert.equal(path.basename(folder), local.name, 'the latest backup is picked when no name is given');
    const localFolder = path.join(backup.backupDir(), local.name);
    const rels = (dir, base = '') => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? rels(path.join(dir, e.name), `${base}${e.name}/`) : [`${base}${e.name}`]));
    assert.deepEqual(rels(folder).sort(), rels(localFolder).sort());
    for (const rel of rels(localFolder)) assert.ok(fs.readFileSync(path.join(folder, rel)).equals(fs.readFileSync(path.join(localFolder, rel))), `${rel} is identical`);

    // مفتاح غلط: يفشل بوضوح ولا يطلع ملف مشوّه
    const good = config.backupOffsite.encryptionKey;
    config.backupOffsite.encryptionKey = 'a-different-backup-key-0123456789ab';
    try {
      await assert.rejects(backup.fetchCloudBackup(fs.mkdtempSync(path.join(tmp, 'w-')), local.name), (err) => err.code === 'backup_wrong_key');
    } finally {
      config.backupOffsite.encryptionKey = good;
    }
    // الاسترجاع الفعلي من النسخة المنزّلة: نفس الصفوف ترجع
    const before = (await ctx.sql`SELECT COUNT(*)::int AS n FROM users`)[0].n;
    await backup.restoreFolder(folder);
    assert.equal((await ctx.sql`SELECT COUNT(*)::int AS n FROM users`)[0].n, before, 'restoring the downloaded copy brings the same data');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('without an encryption key nothing is uploaded, and the admin page says why', async () => {
  const { config } = await import('../src/config.js');
  const good = config.backupOffsite.encryptionKey;
  const before = putOrder.length;
  config.backupOffsite.encryptionKey = '';
  try {
    const local = await backup.createBackup({ keep: 5 });
    assert.equal(local.offsite, false);
    assert.equal(putOrder.length, before, 'no object was uploaded unencrypted');
    const admin = await createAdmin(ctx);
    const status = (await admin.get('/api/admin/backups')).body.offsite;
    assert.equal(status.keyReady, false);
    assert.equal(status.lastError, 'backup_key_missing');
  } finally {
    config.backupOffsite.encryptionKey = good;
  }
});
