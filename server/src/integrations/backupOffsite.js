import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config.js';
import { encryptBackupFile, decryptBackupFile } from '../lib/backupCrypto.js';

/**
 * نسخة احتياطية خارج السيرفر: كل نسخة يومية ترتفع لمخزن سحابي خاص (Cloudflare R2 أو S3) تحت BACKUP_S3_PREFIX/اسم-النسخة/،
 * وكل ملف مشفّر قبل الرفع بمفتاح BACKUP_ENCRYPTION_KEY (الاسم ينتهي بـ .enc). لو قرص الاستضافة ضاع، النسخ تبقى
 * وتنرجع بـ: npm run restore -- --from-cloud --yes
 * متغيرات البيئة: BACKUP_S3_BUCKET + BACKUP_ENCRYPTION_KEY (لازم)، والباقي (المفاتيح، الرابط، المنطقة) ياخذه من S3_* لو ما انحدد.
 */
export function offsiteConfigured() {
  const c = config.backupOffsite;
  return !!(c.bucket && c.accessKeyId && c.secretAccessKey);
}

/** المخزن مضبوط لكن مفتاح التشفير ناقص: نرفض الرفع بدل ما نرفع بيانات العملاء بدون تشفير */
export function offsiteKeyReady() {
  return config.backupOffsite.encryptionKey.length >= 24;
}

async function open() {
  const sdk = await import('@aws-sdk/client-s3');
  const c = config.backupOffsite;
  const client = new sdk.S3Client({
    region: c.region,
    endpoint: c.endpoint || undefined,
    forcePathStyle: c.forcePathStyle,
    credentials: { accessKeyId: c.accessKeyId, secretAccessKey: c.secretAccessKey },
    // R2 وبعض المخازن المتوافقة ما تقبل ترويسات الفحص الإضافية في النسخ الجديدة من المكتبة
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
  });
  return { sdk, client, bucket: c.bucket, prefix: `${c.prefix}/` };
}

function filesIn(dir, base = '') {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = base ? `${base}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...filesIn(path.join(dir, entry.name), rel));
    else out.push(rel);
  }
  return out;
}

async function listAll(client, sdk, params) {
  const found = { prefixes: [], keys: [] };
  let token;
  do {
    const out = await client.send(new sdk.ListObjectsV2Command({ ...params, ContinuationToken: token }));
    for (const p of out.CommonPrefixes || []) found.prefixes.push(p.Prefix);
    for (const o of out.Contents || []) found.keys.push(o.Key);
    token = out.IsTruncated ? out.NextContinuationToken : undefined;
  } while (token);
  return found;
}

/** أسماء النسخ الموجودة في المخزن، الأحدث أولًا */
export async function listOffsiteBackups(isBackupName) {
  const { sdk, client, bucket, prefix } = await open();
  const { prefixes } = await listAll(client, sdk, { Bucket: bucket, Prefix: prefix, Delimiter: '/' });
  return prefixes.map((p) => p.slice(prefix.length, -1)).filter(isBackupName).sort().reverse();
}

/** يرفع مجلد النسخة مشفّرًا (manifest آخر ملف: وجوده يعني إن الرفع كمل)، وبعدها يحذف النسخ الأقدم من آخر `keep` */
export async function uploadBackupOffsite(folder, name, { keep, isBackupName }) {
  if (!offsiteKeyReady()) throw Object.assign(new Error('backup_key_missing'), { code: 'backup_key_missing' });
  const { sdk, client, bucket, prefix } = await open();
  const secret = config.backupOffsite.encryptionKey;
  const files = filesIn(folder).sort((a, b) => Number(a === 'manifest.json') - Number(b === 'manifest.json'));
  for (const rel of files) {
    await client.send(
      new sdk.PutObjectCommand({
        Bucket: bucket,
        Key: `${prefix}${name}/${rel}.enc`,
        Body: encryptBackupFile(fs.readFileSync(path.join(folder, rel)), secret),
        ContentType: 'application/octet-stream',
        CacheControl: 'private, no-store',
      })
    );
  }
  const names = (await listOffsiteBackups(isBackupName)) || [];
  let pruned = 0;
  for (const old of names.slice(keep)) {
    const { keys } = await listAll(client, sdk, { Bucket: bucket, Prefix: `${prefix}${old}/` });
    for (const Key of keys) await client.send(new sdk.DeleteObjectCommand({ Bucket: bucket, Key }));
    pruned += 1;
  }
  return { files: files.length, pruned };
}

/** ينزّل نسخة من المخزن ويفك تشفيرها داخل destRoot/name (جاهزة لـ restoreFolder). ما يرجع إلا لو الـmanifest وصل */
export async function downloadBackupOffsite(name, destRoot) {
  if (!offsiteKeyReady()) throw Object.assign(new Error('backup_key_missing'), { code: 'backup_key_missing' });
  const { sdk, client, bucket, prefix } = await open();
  const secret = config.backupOffsite.encryptionKey;
  const base = `${prefix}${name}/`;
  const { keys } = await listAll(client, sdk, { Bucket: bucket, Prefix: base });
  if (!keys.includes(`${base}manifest.json.enc`)) throw Object.assign(new Error('backup_not_found'), { code: 'backup_not_found' });
  const folder = path.join(destRoot, name);
  for (const key of keys) {
    const rel = key.slice(base.length).replace(/\.enc$/, '');
    // مسار نسبي نظيف فقط (ما نكتب برا مجلد النسخة حتى لو المخزن فيه اسم غريب)
    const target = path.resolve(folder, rel);
    if (rel.split('/').includes('..') || !target.startsWith(path.resolve(folder) + path.sep)) throw Object.assign(new Error('backup_bad_file'), { code: 'backup_bad_file' });
    const out = await client.send(new sdk.GetObjectCommand({ Bucket: bucket, Key: key }));
    const plain = decryptBackupFile(Buffer.from(await out.Body.transformToByteArray()), secret);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, plain, { mode: 0o600 });
  }
  return folder;
}
