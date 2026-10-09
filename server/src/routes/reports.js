import { Router } from 'express';
import { sql, one } from '../db/index.js';
import { notFound, conflict } from '../lib/errors.js';
import { validate, z, zId, zOptText, optional } from '../lib/validation.js';
import { notifyAdmins } from '../services/notifications.js';
import { audit } from '../lib/audit.js';
import { requireAuth, requireVerifiedEmail, requireFeature } from '../middleware/auth.js';
import { limits } from '../middleware/security.js';

const r = Router();

// معلومات خاطئة، شركة وهمية، سعر مضلل، إساءة، محتوى مخالف/غير لائق، مشكلة في الخدمة، أخرى
export const REPORT_REASONS = ['wrong_info', 'fake', 'misleading_price', 'abuse', 'inappropriate', 'service_issue', 'other'];

r.post(
  '/',
  requireAuth,
  requireVerifiedEmail,
  requireFeature('reports'),
  limits.report,
  validate({
    body: z.object({
      companyId: zId,
      targetType: z.enum(['company', 'review', 'photo']).default('company'),
      reviewId: optional(zId),
      photoId: optional(zId),
      reason: z.enum(REPORT_REASONS),
      details: zOptText(1500),
    }),
  }),
  async (req, res) => {
    const { companyId, targetType, reviewId, photoId, reason, details } = req.v.body;
    const company = await one(sql`SELECT id, name, owner_id FROM companies WHERE id = ${companyId} AND status = 'verified'`);
    if (!company) throw notFound();
    if (company.owner_id === req.user.id) throw conflict('cannot_report_own');

    // الهدف يجب أن يكون تابعًا لنفس الشركة (لا نثق بالمعرّفات القادمة من الواجهة)
    if (targetType === 'review') {
      if (!reviewId || !(await one(sql`SELECT 1 FROM reviews WHERE id = ${reviewId} AND company_id = ${company.id} AND status = 'published'`))) throw notFound();
    }
    if (targetType === 'photo') {
      if (!photoId || !(await one(sql`SELECT 1 FROM portfolio_images WHERE id = ${photoId} AND company_id = ${company.id}`))) throw notFound();
    }

    let report;
    try {
      [report] = await sql`
        INSERT INTO reports (reporter_id, target_type, company_id, review_id, portfolio_image_id, reason, details)
        VALUES (${req.user.id}, ${targetType}, ${company.id}, ${targetType === 'review' ? reviewId : null},
                ${targetType === 'photo' ? photoId : null}, ${reason}, ${details})
        RETURNING id`;
    } catch (err) {
      if (err.code === '23505') throw conflict('report_exists');
      throw err;
    }
    await notifyAdmins('report_new', { company: company.name, reason }, '/admin/reports');
    await audit(req, 'report.created', { targetType: 'company', targetId: company.id, meta: { reportId: report.id, reason, target: targetType } });
    res.status(201).json({ ok: true });
  }
);

export default r;
