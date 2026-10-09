import crypto from 'node:crypto';
import argon2 from 'argon2';

// تشفير كلمات المرور بـ Argon2id حسب توصيات OWASP (19 MiB ذاكرة، تكراران، خيط واحد).
// لا تُخزن أي كلمة مرور كنص أبدًا.
const OPTIONS = { type: argon2.argon2id, memoryCost: 19_456, timeCost: 2, parallelism: 1 };

function prepare(password) {
  return String(password).normalize('NFKC');
}

export function hashPassword(password) {
  return argon2.hash(prepare(password), OPTIONS);
}

export async function verifyPassword(password, stored) {
  try {
    if (!String(stored).startsWith('$argon2')) return false;
    return await argon2.verify(stored, prepare(password));
  } catch {
    return false;
  }
}

/** هل البصمة مشفرة بمعاملات أضعف من الحالية؟ (تُحدّث تلقائيًا عند الدخول التالي) */
export function needsRehash(stored) {
  try {
    return argon2.needsRehash(stored, OPTIONS);
  } catch {
    return true;
  }
}

// بصمة وهمية تُستخدم عند عدم وجود الحساب حتى يكون زمن الاستجابة متساويًا (منع كشف وجود الحسابات)
let dummyHash = null;
export async function verifyDummy(password) {
  if (!dummyHash) dummyHash = await hashPassword(crypto.randomBytes(16).toString('hex'));
  await verifyPassword(password, dummyHash);
  return false;
}

// أكثر كلمات المرور شيوعًا (تُرفض دائمًا)
const COMMON = new Set([
  '12345678', '123456789', '1234567890', '12341234', '11111111', '00000000', '87654321', '123123123', '11223344',
  'password', 'password1', 'password123', 'passw0rd', 'qwertyui', 'qwerty123', 'qwertyuiop', 'abcd1234', 'abc12345',
  'iloveyou', 'admin123', 'administrator', 'welcome1', 'letmein1', 'football', 'baseball', 'sunshine', 'princess',
  'superman', 'trustno1', '1q2w3e4r', '1qaz2wsx', 'zaq12wsx', 'asdfghjk', 'aa123456', 'a1234567', 'q1w2e3r4',
  'sallah123', 'sallah1234', 'salah123', 'salah1234', 'saudi123', 'riyadh123', 'mohammed', 'mohammad', 'abdullah',
  '0500000000', '0555555555',
]);

/** يعيد رمز الخطأ إن كانت كلمة المرور ضعيفة، أو null إن كانت مقبولة */
export function passwordProblem(password, { email, name } = {}) {
  const pw = String(password ?? '');
  if (pw.length < 8) return 'password_too_short';
  if (pw.length > 128) return 'password_too_long';
  const lower = pw.toLowerCase();
  if (COMMON.has(lower)) return 'password_common';
  if (/^(.)\1+$/.test(pw)) return 'password_common';
  if (/^\d+$/.test(pw) && pw.length < 12) return 'password_only_digits';
  const local = String(email ?? '').split('@')[0].toLowerCase();
  if (local.length >= 4 && lower.includes(local)) return 'password_contains_email';
  const first = String(name ?? '').trim().split(/\s+/)[0]?.toLowerCase();
  if (first && first.length >= 4 && lower.includes(first)) return 'password_contains_name';
  return null;
}
