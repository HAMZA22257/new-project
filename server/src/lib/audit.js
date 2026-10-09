import { sql } from '../db/index.js';
import { log } from './logger.js';

/**
 * تسجيل عملية مهمة (دخول، تغيير كلمة مرور، قرارات الإدارة...) في audit_logs.
 * لا تُسجل أبدًا كلمات مرور أو رموز سرية داخل meta.
 * يمكن تمرير q (معاملة) حتى يُحفظ السجل مع العملية نفسها أو لا يُحفظ أي منهما.
 */
export async function audit(req, action, { targetType = null, targetId = null, meta = null, actorId } = {}, q = sql) {
  try {
    await q`
      INSERT INTO audit_logs (actor_id, action, target_type, target_id, meta, ip, user_agent)
      VALUES (${actorId ?? req?.user?.id ?? null}, ${action}, ${targetType}, ${targetId == null ? null : Number(targetId)},
              ${meta == null ? null : q.json(meta)}, ${req?.ip ?? null}, ${req ? String(req.get?.('user-agent') || '').slice(0, 300) || null : null})`;
  } catch (err) {
    if (q !== sql) throw err; // داخل معاملة: الفشل يلغي العملية كاملة
    log.error('audit log write failed', { action, err });
  }
}
