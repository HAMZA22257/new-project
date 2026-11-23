import crypto from 'node:crypto';
import { sql } from '../db/index.js';

// سجل الأخطاء: أي خطأ غير متوقع (الخادم، المهام الدورية، أو متصفح الزائر) ينحفظ ويتجمّع حسب نوعه،
// عشان يبان في لوحة الإدارة بدل ما يضيع في نافذة الخادم. ما ينحفظ أي محتوى طلب أو كلمات مرور.

const clip = (s, n) => (s == null ? null : String(s).slice(0, n));
// المسار بدون أرقام ومعرّفات (عشان نفس الخطأ في صفحات مختلفة يتجمع)
const normalizePath = (p) =>
  String(p || '')
    .split('?')[0]
    .replace(/\/(SL|MK|QG|PAY)-[A-Z0-9]+/g, '/:ref')
    .replace(/\/\d+(?=\/|$)/g, '/:id')
    // روابط فيها رموز سرية (تتبع الطلب، مشاركة السجل، التقويم، الدعوات): الرمز ما ينحفظ في سجل الأخطاء
    .replace(/\/[A-Za-z0-9_-]{20,}(?=\.\w+$|\/|$)/g, '/:token')
    .slice(0, 200);

export async function recordError({ source = 'server', message, stack = null, path = null, method = null, status = null, requestId = null, userId = null }) {
  const msg = clip(message || 'Unknown error', 500);
  const where = normalizePath(path);
  const firstFrame = String(stack || '').split('\n').find((l) => /\bat\b/.test(l)) || '';
  const fingerprint = crypto.createHash('sha256').update(`${source}|${msg}|${where}|${firstFrame.trim().slice(0, 200)}`).digest('hex').slice(0, 40);
  try {
    const [row] = await sql`
      INSERT INTO error_logs (fingerprint, source, message, stack, path, method, status, request_id, user_id)
      VALUES (${fingerprint}, ${source}, ${msg}, ${clip(stack, 4000)}, ${where || null}, ${clip(method, 10)}, ${status}, ${clip(requestId, 64)}, ${userId})
      ON CONFLICT (fingerprint) DO UPDATE SET count = error_logs.count + 1, last_seen = now(), stack = EXCLUDED.stack,
        request_id = EXCLUDED.request_id, user_id = EXCLUDED.user_id, resolved_at = NULL
      RETURNING count`;
    if (shouldAlert(source, row.count)) await alertAdmins({ source, message: msg, count: row.count });
  } catch {
    // سجل الأخطاء نفسه ما يوقف أي شي
  }
}

/*
  تنبيه صاحب الموقع (إشعار في اللوحة + على الجوال، بدون بريد):
  - مهمة تلقائية فشلت (مثل النسخ الاحتياطي، أو فحص القاعدة عند التشغيل) ← من أول مرة
  - غير كذا ← لما نفس الخطأ يتكرر 5 ثم 50 ثم 500 مرة (عشان ما يزعجك خطأ عابر)
*/
const MILESTONES = [5, 50, 500];
export const shouldAlert = (source, count) => (source === 'job' ? count === 1 || MILESTONES.includes(count) : MILESTONES.includes(count));

async function alertAdmins({ source, message, count }) {
  const { notifyAdmins } = await import('./notifications.js');
  await notifyAdmins('error_repeating', { source, message: message.slice(0, 140), count }, '/admin/errors', { email: false });
}

export async function listErrors({ status = 'open', limit = 100 } = {}) {
  const rows = await sql`
    SELECT * FROM error_logs WHERE ${status === 'open' ? sql`resolved_at IS NULL` : status === 'resolved' ? sql`resolved_at IS NOT NULL` : sql`TRUE`}
    ORDER BY last_seen DESC LIMIT ${limit}`;
  return rows.map((e) => ({
    id: e.id,
    source: e.source,
    message: e.message,
    stack: e.stack,
    path: e.path,
    method: e.method,
    status: e.status,
    requestId: e.request_id,
    count: e.count,
    firstSeen: e.first_seen,
    lastSeen: e.last_seen,
    resolvedAt: e.resolved_at,
  }));
}

/** تنظيف: المحلولة أقدم من 30 يوم، وأي خطأ ما تكرر من 90 يوم */
export async function pruneErrorLogs() {
  const rows = await sql`
    DELETE FROM error_logs WHERE (resolved_at IS NOT NULL AND resolved_at < now() - interval '30 days') OR last_seen < now() - interval '90 days'
    RETURNING id`;
  return rows.length;
}
