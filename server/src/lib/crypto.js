import crypto from 'node:crypto';
import { config } from '../config.js';

// مفاتيح منفصلة لكل غرض مشتقة من SECRET_KEY عبر HKDF
// الملح 'salah' (الاسم القديم) لا يتغيّر: تغييره يمنع فك تشفير البيانات المخزنة
const master = config.secretKey || 'unset-secret';
const ENC_KEY = Buffer.from(crypto.hkdfSync('sha256', master, 'salah', 'encryption-v1', 32));
const MAC_KEY = Buffer.from(crypto.hkdfSync('sha256', master, 'salah', 'mac-v1', 32));

export function randomToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function sha256(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

export function hmac(value) {
  return crypto.createHmac('sha256', MAC_KEY).update(String(value)).digest('hex');
}

/** مقارنة ثابتة الزمن لمنع هجمات التوقيت */
export function safeEqual(a, b) {
  const ab = Buffer.from(String(a ?? ''));
  const bb = Buffer.from(String(b ?? ''));
  if (ab.length !== bb.length) {
    crypto.timingSafeEqual(ab, ab);
    return false;
  }
  return crypto.timingSafeEqual(ab, bb);
}

/** تشفير AES-256-GCM للبيانات الحساسة المخزنة (مثل مفتاح التحقق بخطوتين) */
export function encrypt(plain) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', ENC_KEY, iv);
  const ct = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ['v1', iv.toString('base64url'), tag.toString('base64url'), ct.toString('base64url')].join('.');
}

export function decrypt(payload) {
  const [v, iv, tag, ct] = String(payload).split('.');
  if (v !== 'v1') throw new Error('Unsupported ciphertext');
  // الختم لازم 16 بايت كامل: Node يقبل ختم مقصوص لو ما حددنا الطول
  const tagBuf = Buffer.from(tag, 'base64url');
  if (tagBuf.length !== 16) throw new Error('Invalid auth tag');
  const decipher = crypto.createDecipheriv('aes-256-gcm', ENC_KEY, Buffer.from(iv, 'base64url'), { authTagLength: 16 });
  decipher.setAuthTag(tagBuf);
  return Buffer.concat([decipher.update(Buffer.from(ct, 'base64url')), decipher.final()]).toString('utf8');
}

export function randomDigits(length = 6) {
  return String(crypto.randomInt(0, 10 ** length)).padStart(length, '0');
}

// حروف بدون التباس (لا يوجد O/0 أو I/1)
const REF_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export function randomRef(length = 8) {
  let out = '';
  for (let i = 0; i < length; i++) out += REF_ALPHABET[crypto.randomInt(0, REF_ALPHABET.length)];
  return out;
}

export function randomSlug(length = 8) {
  const alphabet = 'abcdefghijkmnpqrstuvwxyz23456789';
  let out = '';
  for (let i = 0; i < length; i++) out += alphabet[crypto.randomInt(0, alphabet.length)];
  return out;
}
