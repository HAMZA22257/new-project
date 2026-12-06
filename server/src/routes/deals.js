import { Router } from 'express';
import { sql, one } from '../db/index.js';
import { HttpError, notFound, forbidden } from '../lib/errors.js';
import { validate, z, zText, zOptText, zMobile, optional, zId } from '../lib/validation.js';
import { audit } from '../lib/audit.js';
import { detectContactInfo } from '../lib/contactGuard.js';
import { requireAuth, requireVerifiedEmail } from '../middleware/auth.js';
import { limits } from '../middleware/security.js';
import { companyCard } from '../services/companies.js';
import { findCity, findArea } from '../services/catalog.js';
import { dealView, joinedCount, openRequestsFor } from '../services/deals.js';
import { notify } from '../services/notifications.js';
import { notifyFollowers } from '../services/campaigns.js';

/*
  "عرض الحي": الشركة تفتح عرض لحي (خصم لو اشترك X جيران قبل موعد)، والجيران ينضمون ويشاركون الرابط.
  يكتمل العدد ← طلب لكل واحد بالسعر المخفّض (تلقائي). ما اكتمل ← ينقفل وما أحد يدفع شي.
*/
const r = Router();
const MAX_OPEN = 2;
const MAX_DAYS = 14;

const withCompany = (rows) => rows.map((d) => ({ ...dealView(d), company: companyCard(d.company) }));

// ——— العروض المفتوحة (عامة) ———
r.get('/', validate({ query: z.object({ city: z.string().max(60).optional() }) }), async (req, res) => {
  const city = req.v.query.city ? await findCity(req.v.query.city) : null;
  const rows = await sql`
    SELECT d.*, row_to_json(c) AS company, (SELECT COUNT(*)::int FROM group_deal_members m WHERE m.deal_id = d.id) AS joined
    FROM group_deals d JOIN companies c ON c.id = d.company_id AND c.status = 'verified'
    WHERE d.status IN ('open', 'reached') AND d.ends_at > now() ${city ? sql`AND d.city_id = ${city.id}` : sql``}
    ORDER BY d.status = 'open' DESC, d.ends_at LIMIT 30`;
  res.setHeader('Cache-Control', 'public, max-age=60');
  res.json({ deals: withCompany(rows) });
});

// ——— الشركة: عروضها ———
async function myCompany(req) {
  if (req.user.role !== 'company') throw forbidden();
  const c = await one(sql`SELECT * FROM companies WHERE owner_id = ${req.user.id}`);
  if (!c || c.status !== 'verified') throw new HttpError(403, 'jobs_company_unverified');
  return c;
}
r.get('/company', requireAuth, async (req, res) => {
  const c = await myCompany(req);
  const rows = await sql`
    SELECT d.*, (SELECT COUNT(*)::int FROM group_deal_members m WHERE m.deal_id = d.id) AS joined
    FROM group_deals d WHERE d.company_id = ${c.id} ORDER BY d.created_at DESC LIMIT 20`;
  res.json({ deals: rows.map(dealView), max: MAX_OPEN });
});
r.post(
  '/',
  requireAuth,
  limits.write,
  validate({
    body: z.object({
      serviceId: zId,
      cityId: zId,
      areaId: optional(zId),
      title: zText(3, 80),
      details: zOptText(400),
      basePrice: z.coerce.number().positive().max(100_000),
      discountPercent: z.coerce.number().int().min(5).max(50),
      minPeople: z.coerce.number().int().min(2).max(20),
      maxPeople: z.coerce.number().int().min(2).max(100),
      days: z.coerce.number().int().min(1).max(MAX_DAYS),
    }),
  }),
  async (req, res) => {
    const c = await myCompany(req);
    const b = req.v.body;
    for (const [field, text] of [['title', b.title], ['details', b.details]]) {
      if (text && detectContactInfo(text).found) throw new HttpError(422, 'contact_info_blocked', { fields: { [field]: 'contact_info' } });
    }
    if (b.maxPeople < b.minPeople) throw new HttpError(422, 'validation_failed', { fields: { maxPeople: 'too_small' } });
    if (!(await one(sql`SELECT 1 FROM company_services WHERE company_id = ${c.id} AND service_id = ${b.serviceId}`))) throw new HttpError(422, 'validation_failed', { fields: { serviceId: 'invalid' } });
    if (!(await findCity(b.cityId))) throw new HttpError(422, 'validation_failed', { fields: { cityId: 'invalid' } });
    if (b.areaId && !(await findArea(b.cityId, b.areaId))) throw new HttpError(422, 'validation_failed', { fields: { areaId: 'invalid' } });
    const d = await sql.begin(async (tx) => {
      // قفل صف الشركة: طلبات بنفس اللحظة ما تتجاوز حد العروض المفتوحة
      await tx`SELECT 1 FROM companies WHERE id = ${c.id} FOR NO KEY UPDATE`;
      const [{ n }] = await tx`SELECT COUNT(*)::int AS n FROM group_deals WHERE company_id = ${c.id} AND status = 'open' AND ends_at > now()`;
      if (n >= MAX_OPEN) throw new HttpError(409, 'too_many_deals');
      const [row] = await tx`
        INSERT INTO group_deals (company_id, service_id, city_id, area_id, title, details, base_price, discount_percent, min_people, max_people, ends_at)
        VALUES (${c.id}, ${b.serviceId}, ${b.cityId}, ${b.areaId}, ${b.title}, ${b.details ?? null}, ${b.basePrice}, ${b.discountPercent}, ${b.minPeople}, ${b.maxPeople},
                now() + make_interval(days => ${b.days}))
        RETURNING *, 0 AS joined`;
      return row;
    });
    await audit(req, 'company.deal_created', { targetType: 'group_deal', targetId: d.id });
    notifyFollowers(c, { title: d.title, link: `/deals/${d.id}`, kind: 'deal' }).catch(() => {});
    res.status(201).json({ deal: dealView(d) });
  }
);
r.post('/:id/cancel', requireAuth, validate({ params: z.object({ id: zId }) }), async (req, res) => {
  const c = await myCompany(req);
  const [d] = await sql`UPDATE group_deals SET status = 'cancelled' WHERE id = ${req.v.params.id} AND company_id = ${c.id} AND status = 'open' RETURNING *`;
  if (!d) throw notFound();
  const members = await sql`SELECT user_id FROM group_deal_members WHERE deal_id = ${d.id}`;
  for (const m of members) await notify(m.user_id, 'deal_failed', { title: d.title, cancelled: true }, '/deals').catch(() => {});
  res.json({ ok: true });
});

// ——— عرض واحد (عام) ———
r.get('/:id', validate({ params: z.object({ id: zId }) }), async (req, res) => {
  const d = await one(sql`
    SELECT d.*, row_to_json(c) AS company FROM group_deals d JOIN companies c ON c.id = d.company_id AND c.status = 'verified' WHERE d.id = ${req.v.params.id}`);
  if (!d) throw notFound();
  d.joined = await joinedCount(d.id);
  const mine = req.user ? await one(sql`SELECT sr.ref FROM group_deal_members m LEFT JOIN service_requests sr ON sr.id = m.request_id WHERE m.deal_id = ${d.id} AND m.user_id = ${req.user.id}`) : null;
  res.json({ deal: { ...dealView(d), company: companyCard(d.company) }, joined: !!mine, requestRef: mine?.ref || null });
});

// ——— العميل ينضم (أو يطلع قبل ما يكتمل) ———
r.post(
  '/:id/join',
  requireAuth,
  requireVerifiedEmail,
  limits.write,
  validate({ params: z.object({ id: zId }), body: z.object({ contactPhone: zMobile, address: zOptText(300) }) }),
  async (req, res) => {
    if (req.user.role !== 'customer') throw forbidden();
    // العنوان ينتقل لطلب الخدمة ويطلع للشركة قبل الدفع
    if (req.v.body.address && detectContactInfo(req.v.body.address).found) throw new HttpError(422, 'contact_info_blocked', { fields: { address: 'contact_info' } });
    const out = await sql.begin(async (tx) => {
      const [d] = await tx`SELECT d.*, c.owner_id FROM group_deals d JOIN companies c ON c.id = d.company_id AND c.status = 'verified' WHERE d.id = ${req.v.params.id} FOR UPDATE OF d`;
      if (!d) throw notFound();
      if (d.owner_id === req.user.id) throw forbidden();
      if (!['open', 'reached'].includes(d.status) || new Date(d.ends_at) < new Date()) throw new HttpError(409, 'deal_closed');
      const count = await joinedCount(d.id, tx);
      if (count >= d.max_people) throw new HttpError(409, 'deal_full');
      const [m] = await tx`
        INSERT INTO group_deal_members (deal_id, user_id, contact_phone, address) VALUES (${d.id}, ${req.user.id}, ${req.v.body.contactPhone}, ${req.v.body.address ?? null})
        ON CONFLICT (deal_id, user_id) DO NOTHING RETURNING deal_id`;
      if (!m) throw new HttpError(409, 'deal_already_joined');
      // اكتمل العدد (أو كان مكتمل من قبل): ينفتح الطلب
      if (d.status === 'open' && count + 1 >= d.min_people) await tx`UPDATE group_deals SET status = 'reached', reached_at = now() WHERE id = ${d.id}`;
      const reached = d.status === 'reached' || count + 1 >= d.min_people;
      if (reached) await openRequestsFor({ ...d, status: 'reached' }, tx, { justReached: d.status === 'open' });
      return { joined: count + 1, reached };
    });
    res.status(201).json(out);
  }
);
r.delete('/:id/join', requireAuth, validate({ params: z.object({ id: zId }) }), async (req, res) => {
  const del = await sql`
    DELETE FROM group_deal_members m USING group_deals d
    WHERE m.deal_id = d.id AND d.id = ${req.v.params.id} AND d.status = 'open' AND m.user_id = ${req.user.id} RETURNING m.deal_id`;
  if (!del.length) throw new HttpError(409, 'deal_cannot_leave');
  res.json({ ok: true });
});

export default r;
