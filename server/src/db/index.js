import postgres from 'postgres';
import { config } from '../config.js';
import { log } from '../lib/logger.js';

// طبقة الوصول لقاعدة البيانات (PostgreSQL).
// كل الاستعلامات تُكتب بقوالب sql`...` — القيم تُرسل دائمًا كمعاملات منفصلة (لا يمكن حقن SQL).

if (!config.database.url) {
  log.error('DATABASE_URL is not set. In development run "npm run db:local" (or "npm run dev" from the project root).');
  process.exit(1);
}

function sslOption(mode) {
  if (mode === 'disable') return false;
  if (mode === 'require') return 'require';
  if (mode === 'verify-full') return { rejectUnauthorized: true };
  return 'prefer';
}

export const sql = postgres(config.database.url, {
  max: config.database.poolMax,
  idle_timeout: 30,
  connect_timeout: 15,
  ssl: sslOption(config.database.ssl),
  onnotice: () => {},
  connection: {
    application_name: 'sallah-api',
    TimeZone: 'UTC',
    statement_timeout: config.database.statementTimeoutMs,
    idle_in_transaction_session_timeout: config.database.idleTxTimeoutMs,
  },
  types: {
    // الأعداد الكبيرة (COUNT و bigint) والأرقام العشرية تُعاد كأرقام JavaScript عادية
    bigint: { to: 20, from: [20], serialize: (x) => String(x), parse: (x) => Number(x) },
    numeric: { to: 1700, from: [1700], serialize: (x) => String(x), parse: (x) => Number(x) },
    // التاريخ بدون وقت يبقى نصًا YYYY-MM-DD (بدون تحويل للمنطقة الزمنية)
    date: { to: 1082, from: [1082], serialize: (x) => x, parse: (x) => x },
  },
});

/** تنفيذ عدة عمليات داخل معاملة واحدة (كلها أو لا شيء) */
export function tx(fn) {
  return sql.begin(fn);
}

/** أول صف أو null */
export async function one(query) {
  const rows = await query;
  return rows[0] ?? null;
}

/** دمج شروط WHERE بـ AND */
export function and(q, fragments) {
  const parts = fragments.filter(Boolean);
  if (!parts.length) return q`TRUE`;
  return parts.reduce((acc, f) => q`${acc} AND ${f}`);
}

/** تمرير قيمة (كائن أو مصفوفة) لعمود jsonb — المكتبة تحولها إلى JSON مرة واحدة */
export function json(value) {
  return sql.json(value);
}

/** رموز أخطاء PostgreSQL المهمة */
export const PG = {
  uniqueViolation: '23505',
  foreignKeyViolation: '23503',
  restrictViolation: '23001',
  checkViolation: '23514',
  // تاريخ مستحيل (2026-13-45) أو محرف صفر في الرابط: إدخال غلط من المستخدم
  badInput: ['22007', '22008', '22021', '22P05'],
};

export async function closeDb() {
  await sql.end({ timeout: 5 });
}
