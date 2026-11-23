import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sql } from './index.js';

// فحص القاعدة عند التشغيل: كل عمود لازم يكون موجود (من schema-columns.json — يطلع من قاعدة جديدة بكل الملفات).
// صار مرة إن عمود اختفى من قاعدة صاحب الموقع وبعض الصفحات والتذكيرات طاحت أسابيع بدون ما أحد يدري.
export const MANIFEST = path.join(path.dirname(fileURLToPath(import.meta.url)), 'schema-columns.json');

export async function currentColumns(db = sql) {
  const rows = await db`SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public' ORDER BY 1, 2`;
  return rows.map((r) => `${r.table_name}.${r.column_name}`);
}

/** الأعمدة الناقصة (فاضية = القاعدة سليمة) */
export async function missingColumns(db = sql) {
  if (!fs.existsSync(MANIFEST)) return [];
  const expected = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
  const have = new Set(await currentColumns(db));
  return expected.filter((c) => !have.has(c));
}

/** ينبّه الإدارة (سجل الأخطاء + إشعار) لو فيه عمود ناقص */
export async function checkSchema() {
  const missing = await missingColumns();
  if (!missing.length) {
    // كل الأعمدة موجودة الحين (انطبق الترحيل): التنبيه القديم ينقفل لحاله
    await sql`UPDATE error_logs SET resolved_at = now() WHERE path = 'job:schema-check' AND resolved_at IS NULL`.catch(() => {});
    return [];
  }
  const { log } = await import('../lib/logger.js');
  const { recordError } = await import('../services/errorLog.js');
  const message = `Database is missing columns: ${missing.slice(0, 20).join(', ')}`;
  log.error(message);
  // كمهمة تلقائية: التنبيه يوصل من أول مرة
  await recordError({ source: 'job', path: 'job:schema-check', message });
  return missing;
}
