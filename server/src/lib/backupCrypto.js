import crypto from 'node:crypto';

/**
 * تشفير ملفات النسخ الاحتياطية قبل ما ترتفع للمخزن السحابي (AES-256-GCM بمفتاح من BACKUP_ENCRYPTION_KEY).
 * الملف المشفّر: FZBK1 | iv (12 بايت) | وسم التحقق (16) | النص المشفّر. المفتاح غلط أو الملف معدّل = فك التشفير يفشل ولا يطلع شي مشوّه.
 * المفتاح لازم يتحفظ في مكان ثاني خارج الاستضافة: لو ضاع ما في أي طريقة لقراءة النسخ السحابية.
 */
const MAGIC = Buffer.from('FZBK1');
const keys = new Map();

function deriveKey(secret) {
  if (!keys.has(secret)) keys.set(secret, crypto.scryptSync(String(secret), 'fazaa-backup-v1', 32));
  return keys.get(secret);
}

export function encryptBackupFile(plain, secret) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', deriveKey(secret), iv);
  const body = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([MAGIC, iv, cipher.getAuthTag(), body]);
}

export function decryptBackupFile(blob, secret) {
  if (blob.length < MAGIC.length + 28 || !blob.subarray(0, MAGIC.length).equals(MAGIC)) throw Object.assign(new Error('backup_bad_file'), { code: 'backup_bad_file' });
  const iv = blob.subarray(5, 17);
  const tag = blob.subarray(17, 33);
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', deriveKey(secret), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(blob.subarray(33)), decipher.final()]);
  } catch {
    throw Object.assign(new Error('backup_wrong_key'), { code: 'backup_wrong_key' });
  }
}
