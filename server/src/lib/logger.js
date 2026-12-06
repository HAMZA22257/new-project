import { config } from '../config.js';

// سجل منظم: JSON في الإنتاج (لأدوات المراقبة)، ونص مقروء في التطوير.
// لا يُسجل أبدًا: كلمات المرور، الرموز، الكوكيز، مفاتيح API.

const LEVELS = { debug: 10, info: 20, warn: 30, error: 40, silent: 99 };
const threshold = LEVELS[config.logLevel] ?? LEVELS.info;

const SENSITIVE = /pass(word)?|secret|token|cookie|authorization|api[-_]?key|otp|code_hash|totp/i;

export function redact(value, depth = 0) {
  if (value == null) return value;
  if (value instanceof Error) {
    return { name: value.name, message: value.message, code: value.code, ...(config.isProd ? {} : { stack: value.stack }) };
  }
  // أعمق من 4 مستويات: ما ينطبع كما هو (كان يطلع بدون حجب، والكائن الدائري يطيّح التسجيل نفسه)
  if (typeof value === 'object' && depth > 4) return '[deep]';
  if (Array.isArray(value)) return value.slice(0, 50).map((v) => redact(v, depth + 1));
  if (typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = SENSITIVE.test(k) ? '[redacted]' : redact(v, depth + 1);
    return out;
  }
  if (typeof value === 'string' && value.length > 2000) return `${value.slice(0, 2000)}…`;
  return value;
}

function write(level, msg, meta) {
  if (LEVELS[level] < threshold) return;
  const entry = { time: new Date().toISOString(), level, msg, ...(meta ? redact(meta) : {}) };
  const stream = level === 'error' || level === 'warn' ? process.stderr : process.stdout;
  if (config.isProd) {
    stream.write(`${JSON.stringify(entry)}\n`);
  } else {
    const extra = meta ? ` ${JSON.stringify(redact(meta))}` : '';
    stream.write(`[fazaa:${level}] ${msg}${extra}\n`);
  }
}

export const log = {
  debug: (msg, meta) => write('debug', msg, meta),
  info: (msg, meta) => write('info', msg, meta),
  warn: (msg, meta) => write('warn', msg, meta),
  error: (msg, meta) => write('error', msg, meta),
};
