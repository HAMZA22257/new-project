import dns from 'node:dns/promises';
import { config } from '../config.js';

// التحقق أن البريد حقيقي قبل إنشاء الحساب:
//  1) نطاق البريد يستقبل رسائل فعلًا (سجلات MX)
//  2) ليس بريدًا مؤقتًا من مواقع "البريد لمدة 10 دقائق"
//  3) اقتراح تصحيح الأخطاء الإملائية الشائعة (gmial.com ← gmail.com)

const DISPOSABLE = new Set([
  'mailinator.com', 'guerrillamail.com', 'guerrillamail.net', 'sharklasers.com', '10minutemail.com', '10minutemail.net',
  'temp-mail.org', 'tempmail.com', 'tempmail.net', 'tempmailo.com', 'tempr.email', 'yopmail.com', 'yopmail.net',
  'getnada.com', 'nada.email', 'trashmail.com', 'trashmail.de', 'dispostable.com', 'maildrop.cc', 'mailnesia.com',
  'throwawaymail.com', 'fakeinbox.com', 'mintemail.com', 'mohmal.com', 'emailondeck.com', 'spamgourmet.com',
  'mytemp.email', 'burnermail.io', 'tempinbox.com', 'mailcatch.com', 'moakt.com', 'tmail.ws', 'tmpmail.org',
  'example.com', 'example.org', 'example.net', 'test.com', 'invalid', 'localhost',
]);

const TYPOS = {
  'gmial.com': 'gmail.com', 'gmai.com': 'gmail.com', 'gmal.com': 'gmail.com', 'gmail.co': 'gmail.com', 'gmail.con': 'gmail.com',
  'gamil.com': 'gmail.com', 'gnail.com': 'gmail.com', 'gmaill.com': 'gmail.com', 'gmail.cm': 'gmail.com', 'gmail.om': 'gmail.com',
  'hotmial.com': 'hotmail.com', 'hotmal.com': 'hotmail.com', 'hotmail.co': 'hotmail.com', 'hotmail.con': 'hotmail.com', 'hotmai.com': 'hotmail.com',
  'outlok.com': 'outlook.com', 'outlook.co': 'outlook.com', 'outloo.com': 'outlook.com', 'outlook.con': 'outlook.com',
  'yahooo.com': 'yahoo.com', 'yaho.com': 'yahoo.com', 'yahoo.co': 'yahoo.com', 'yahoo.con': 'yahoo.com',
  'icloud.co': 'icloud.com', 'iclod.com': 'icloud.com', 'icoud.com': 'icloud.com',
};

const mxCache = new Map();
const MX_TTL = 6 * 3600_000;

async function hasMailServers(domain) {
  const cached = mxCache.get(domain);
  if (cached && cached.expires > Date.now()) return cached.ok;
  let ok;
  try {
    const records = await dns.resolveMx(domain);
    // MX فارغ "." يعني أن النطاق لا يستقبل بريدًا (RFC 7505)
    ok = records.some((r) => r.exchange && r.exchange !== '.');
  } catch (err) {
    if (err.code === 'ENOTFOUND' || err.code === 'ENODATA' || err.code === 'NXDOMAIN') ok = false;
    else ok = true; // خلل مؤقت في DNS: لا نمنع التسجيل بسببه
  }
  mxCache.set(domain, { ok, expires: Date.now() + MX_TTL });
  return ok;
}

/** يعيد null إذا كان البريد مقبولًا، أو { code, suggestion } */
export async function checkEmailDeliverable(email) {
  if (!config.emailDomainCheck) return null;
  const domain = String(email).split('@')[1]?.toLowerCase();
  if (!domain) return { code: 'invalid_email' };
  if (TYPOS[domain]) return { code: 'email_typo', suggestion: email.replace(/@.+$/, `@${TYPOS[domain]}`) };
  if (DISPOSABLE.has(domain) || domain.endsWith('.invalid') || domain.endsWith('.test') || domain.endsWith('.example')) {
    return { code: 'email_disposable' };
  }
  if (!(await hasMailServers(domain))) return { code: 'email_domain_invalid' };
  return null;
}
