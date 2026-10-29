import { Router } from 'express';
import { sql } from '../db/index.js';
import { validate, z } from '../lib/validation.js';
import { publicUrl } from '../integrations/storage.js';
import { requireRole } from '../middleware/auth.js';
import { myEarnings, monthOf } from '../services/technicians.js';

// حساب الفني (موظف شركة): يشوف بس الطلبات اللي وزّعها عليه صاحب الشركة.
// تفاصيل الطلب والمحادثة وتحديث الحالة كلها من /api/requests/:ref (نفس الصلاحيات بس محصورة على طلباته).
const r = Router();
r.use(requireRole('staff'));

r.get(
  '/jobs',
  validate({ query: z.object({ status: z.enum(['open', 'done', 'all']).default('open') }) }),
  async (req, res) => {
    const filter = {
      open: sql`AND sr.status IN ('new', 'accepted', 'in_progress')`,
      done: sql`AND sr.status IN ('completed', 'cancelled', 'rejected')`,
      all: sql``,
    }[req.v.query.status];
    const rows = await sql`
      SELECT sr.ref, sr.status, sr.created_at, sr.appointment_date, sr.appointment_time, sr.preferred_date, sr.city_id, sr.area_id, sr.district,
             sr.urgent, sr.on_the_way_at, s.name_ar AS service_ar, s.name_en AS service_en, s.icon AS service_icon, u.name AS customer_name,
             c.name AS company_name, c.logo AS company_logo, sr.address,
             -- آخر موقع أرسله العميل في المحادثة (لمسار اليوم)
             (SELECT json_build_object('lat', m.lat, 'lng', m.lng) FROM request_messages m WHERE m.request_id = sr.id AND m.sender_side = 'customer' AND m.lat IS NOT NULL ORDER BY m.id DESC LIMIT 1) AS loc
      FROM service_requests sr JOIN services s ON s.id = sr.service_id JOIN users u ON u.id = sr.customer_id
      JOIN companies c ON c.id = sr.company_id
      JOIN company_members m ON m.company_id = sr.company_id AND m.user_id = ${req.user.id}
      WHERE sr.assigned_to = ${req.user.id} ${filter}
      ORDER BY sr.appointment_date ASC NULLS LAST, sr.created_at DESC
      LIMIT 200`;
    res.json({
      jobs: rows.map((x) => ({
        ref: x.ref,
        status: x.status,
        createdAt: x.created_at,
        appointmentDate: x.appointment_date,
        appointmentTime: x.appointment_time,
        preferredDate: x.preferred_date,
        cityId: x.city_id,
        areaId: x.area_id,
        district: x.district,
        urgent: x.urgent,
        onTheWay: !!x.on_the_way_at,
        serviceAr: x.service_ar,
        serviceEn: x.service_en,
        serviceIcon: x.service_icon,
        customerName: x.customer_name,
        company: { name: x.company_name, logo: publicUrl(x.company_logo) },
        // للمسار: العنوان والموقع بس للطلبات الشغّالة
        address: ['accepted', 'in_progress'].includes(x.status) ? x.address : null,
        loc: ['accepted', 'in_progress'].includes(x.status) ? x.loc : null,
      })),
    });
  }
);

// حساب الفني: طلباته اللي خلّصها بالشهر ومستحقه
r.get('/earnings', validate({ query: z.object({ month: z.string().max(7).optional() }) }), async (req, res) => {
  res.json(await myEarnings(req.user.id, monthOf(req.v.query.month)));
});

export default r;
