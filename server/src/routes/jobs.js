import { Router } from 'express';
import { sql, one } from '../db/index.js';
import { HttpError, notFound, forbidden } from '../lib/errors.js';
import { validate, parseOrThrow, z, zText, zOptText, zMobile, optional, zId, zPage } from '../lib/validation.js';
import { randomRef } from '../lib/crypto.js';
import { dayInRange } from '../lib/time.js';
import { audit } from '../lib/audit.js';
import { detectContactInfo } from '../lib/contactGuard.js';
import { requireAuth, requireVerifiedEmail } from '../middleware/auth.js';
import { limits } from '../middleware/security.js';
import { maskAbuse } from '../services/moderation.js';
import { companyCard } from '../services/companies.js';
import { findCity, findArea } from '../services/catalog.js';
import { notify } from '../services/notifications.js';
import { isPro } from '../services/companies.js';
import { announceJob } from '../services/jobAlerts.js';
import { countStep } from '../services/funnel.js';

/*
  "انشر شغلك": العميل يكتب شغله مرة وحدة، وكل شركة موثّقة تقدم الخدمة في مدينته تقدر تقدّم سعر.
  العميل يقارن العروض (السعر، التقييم، درجة فزعة) ويختار — ويصير طلب عادي مقبول بالسعر المتفق عليه.
  الشركات تشوف الشغل بدون اسم العميل ولا جواله ولا عنوانه. كله تلقائي، والشغل ينتهي بعد 7 أيام.
*/
const r = Router();
const MAX_OPEN_JOBS = 3;
const MAX_BIDS = 12;
// الباقة المجانية: عدد العروض الجديدة بالشهر (Pro بلا حد)
const FREE_BIDS_MONTHLY = 10;
const bidsThisMonth = (companyId, q = sql) => one(q`SELECT COUNT(*)::int AS n FROM job_bids WHERE company_id = ${companyId} AND created_at >= (date_trunc('month', now() AT TIME ZONE 'Asia/Riyadh') AT TIME ZONE 'Asia/Riyadh')`);

const jobView = (j, { mine = false } = {}) => ({
  id: j.id,
  serviceId: j.service_id,
  serviceTypeId: j.service_type_id,
  cityId: j.city_id,
  areaId: j.area_id,
  district: j.district,
  details: j.details,
  budget: j.budget != null ? Number(j.budget) : null,
  preferredDate: j.preferred_date ? new Date(j.preferred_date).toISOString().slice(0, 10) : null,
  preferredTime: j.preferred_time,
  status: j.status === 'open' && new Date(j.expires_at) < new Date() ? 'expired' : j.status,
  bids: j.bids ?? 0,
  expiresAt: j.expires_at,
  createdAt: j.created_at,
  ...(mine ? { requestRef: j.request_ref || null } : {}),
});
const bidView = (b) => ({ id: b.id, amount: Number(b.amount), note: b.note, earliestDate: b.earliest_date ? new Date(b.earliest_date).toISOString().slice(0, 10) : null, status: b.status, createdAt: b.created_at });

function noContacts(text, field) {
  if (text && detectContactInfo(text).found) throw new HttpError(422, 'contact_info_blocked', { fields: { [field]: 'contact_info' } });
}

const jobSchema = z.object({
  serviceId: zId,
  serviceTypeId: optional(zId),
  details: zText(10, 2000),
  cityId: zId,
  areaId: optional(zId),
  district: zOptText(80),
  address: zOptText(300),
  budget: optional(z.coerce.number().min(0).max(1_000_000)),
  preferredDate: optional(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)),
  preferredTime: z.enum(['morning', 'afternoon', 'evening', 'any']).default('any'),
  contactPhone: zMobile,
});

// ——— العميل ينشر شغله ———
r.post('/', requireAuth, requireVerifiedEmail, limits.write, async (req, res) => {
  if (req.user.role !== 'customer') throw forbidden();
  const b = parseOrThrow(jobSchema, req.body || {});
  noContacts(b.details, 'details');
  noContacts(b.district, 'district');
  noContacts(b.address, 'address'); // العنوان يطلع للشركة بعد القبول، قبل الدفع
  if (b.preferredDate && !dayInRange(b.preferredDate)) throw new HttpError(422, 'validation_failed', { fields: { preferredDate: 'invalid_date' } });
  if (!(await one(sql`SELECT 1 FROM services WHERE id = ${b.serviceId} AND is_active`))) throw new HttpError(422, 'validation_failed', { fields: { serviceId: 'invalid' } });
  if (b.serviceTypeId && !(await one(sql`SELECT 1 FROM service_types WHERE id = ${b.serviceTypeId} AND service_id = ${b.serviceId}`))) throw new HttpError(422, 'validation_failed', { fields: { serviceTypeId: 'invalid' } });
  if (!(await findCity(b.cityId))) throw new HttpError(422, 'validation_failed', { fields: { cityId: 'invalid' } });
  if (b.areaId && !(await findArea(b.cityId, b.areaId))) throw new HttpError(422, 'validation_failed', { fields: { areaId: 'invalid' } });
  // قفل لكل عميل: طلبات كثيرة بنفس اللحظة ما تتجاوز حد الشغلات المفتوحة (كل شغل يشعر 40 شركة)
  const job = await sql.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(73215703, ${req.user.id})`;
    const [{ n }] = await tx`SELECT COUNT(*)::int AS n FROM open_jobs WHERE customer_id = ${req.user.id} AND status = 'open' AND expires_at > now()`;
    if (n >= MAX_OPEN_JOBS) throw new HttpError(409, 'too_many_open_jobs');
    const [row] = await tx`
      INSERT INTO open_jobs (customer_id, service_id, service_type_id, city_id, area_id, district, details, budget, preferred_date, preferred_time, contact_phone, address)
      VALUES (${req.user.id}, ${b.serviceId}, ${b.serviceTypeId}, ${b.cityId}, ${b.areaId}, ${b.district ?? null}, ${maskAbuse(b.details).text}, ${b.budget},
              ${b.preferredDate}, ${b.preferredTime}, ${b.contactPhone}, ${b.address ?? null})
      RETURNING *`;
    return row;
  });
  const notified = await announceJob(job);
  await audit(req, 'job.posted', { targetType: 'open_job', targetId: job.id, meta: { companies: notified } });
  res.status(201).json({ job: jobView(job, { mine: true }), notified });
});

r.get('/mine', requireAuth, async (req, res) => {
  const rows = await sql`
    SELECT j.*, (SELECT COUNT(*)::int FROM job_bids b WHERE b.job_id = j.id AND b.status <> 'withdrawn') AS bids, sr.ref AS request_ref
    FROM open_jobs j LEFT JOIN service_requests sr ON sr.id = j.request_id
    WHERE j.customer_id = ${req.user.id} ORDER BY j.created_at DESC LIMIT 50`;
  res.json({ jobs: rows.map((j) => jobView(j, { mine: true })) });
});

// ——— الشركات: سوق الطلبات (الشغلات المفتوحة في خدماتها ومدنها) ———
async function myCompany(req) {
  if (req.user.role !== 'company') throw forbidden();
  const c = await one(sql`SELECT * FROM companies WHERE owner_id = ${req.user.id}`);
  if (!c || c.status !== 'verified') throw new HttpError(403, 'jobs_company_unverified');
  return c;
}
r.get('/board', requireAuth, validate({ query: z.object({ page: zPage }) }), async (req, res) => {
  const c = await myCompany(req);
  const size = 20;
  const pro = isPro(c);
  const where = sql`
    j.status = 'open' AND j.expires_at > now() AND j.customer_id <> ${req.user.id}
    AND EXISTS (SELECT 1 FROM company_services cs WHERE cs.company_id = ${c.id} AND cs.service_id = j.service_id)
    AND ${sql`(${c.city_id} = j.city_id OR EXISTS (SELECT 1 FROM company_service_areas sa WHERE sa.company_id = ${c.id} AND sa.city_id = j.city_id AND (sa.area_id IS NULL OR j.area_id IS NULL OR sa.area_id = j.area_id)))`}`;
  const visible = pro ? sql`true` : sql`j.free_notified_at IS NOT NULL`;
  const [{ n }] = await sql`SELECT COUNT(*)::int AS n FROM open_jobs j WHERE ${where} AND ${visible}`;
  const rows = await sql`
    SELECT j.*, (SELECT COUNT(*)::int FROM job_bids b WHERE b.job_id = j.id AND b.status <> 'withdrawn') AS bids,
           (SELECT row_to_json(b) FROM job_bids b WHERE b.job_id = j.id AND b.company_id = ${c.id}) AS my_bid
    FROM open_jobs j WHERE ${where} AND ${visible} ORDER BY j.created_at DESC LIMIT ${size} OFFSET ${(req.v.query.page - 1) * size}`;
  // الباقة المجانية: كم شغل ينتظرها، وكم عرض باقي لها هالشهر
  const free = pro ? {} : {
    proOnly: (await one(sql`SELECT COUNT(*)::int AS n FROM open_jobs j WHERE ${where} AND j.free_notified_at IS NULL`)).n,
    bidsLeft: Math.max(0, FREE_BIDS_MONTHLY - (await bidsThisMonth(c.id)).n),
  };
  res.json({ ...free, total: n, page: req.v.query.page, pageSize: size, jobs: rows.map((j) => ({ ...jobView(j), myBid: j.my_bid ? bidView(j.my_bid) : null })) });
});

r.get('/:id', requireAuth, validate({ params: z.object({ id: zId }) }), async (req, res) => {
  const j = await one(sql`
    SELECT j.*, (SELECT COUNT(*)::int FROM job_bids b WHERE b.job_id = j.id AND b.status <> 'withdrawn') AS bids, sr.ref AS request_ref
    FROM open_jobs j LEFT JOIN service_requests sr ON sr.id = j.request_id WHERE j.id = ${req.v.params.id}`);
  if (!j) throw notFound();
  if (j.customer_id === req.user.id) {
    const bids = await sql`
      SELECT b.*, row_to_json(c) AS company FROM job_bids b JOIN companies c ON c.id = b.company_id
      WHERE b.job_id = ${j.id} AND b.status <> 'withdrawn' ORDER BY b.amount, b.created_at`;
    return res.json({ job: jobView(j, { mine: true }), bids: bids.map((b) => ({ ...bidView(b), company: companyCard(b.company) })) });
  }
  // شركة: الشغل بدون بيانات العميل + عرضها هي
  const c = await myCompany(req);
  const mine = await one(sql`SELECT * FROM job_bids WHERE job_id = ${j.id} AND company_id = ${c.id}`);
  if (!mine && !isPro(c) && !j.free_notified_at) throw notFound();
  // بدون عرض منها: تشوف بس الشغل اللي في خدماتها ومدنها (نفس شرط سوق الطلبات) — ما تتصفح شغل كل المدن برقمه
  if (!mine && !(await one(sql`
    SELECT 1 FROM company_services cs WHERE cs.company_id = ${c.id} AND cs.service_id = ${j.service_id}
      AND (${c.city_id === j.city_id} OR EXISTS (SELECT 1 FROM company_service_areas sa WHERE sa.company_id = ${c.id} AND sa.city_id = ${j.city_id} AND (sa.area_id IS NULL OR ${j.area_id}::int IS NULL OR sa.area_id = ${j.area_id})))`))) throw notFound();
  res.json({ job: jobView(j), myBid: mine ? bidView(mine) : null });
});

r.post('/:id/close', requireAuth, limits.write, validate({ params: z.object({ id: zId }) }), async (req, res) => {
  const [j] = await sql`UPDATE open_jobs SET status = 'closed', updated_at = now() WHERE id = ${req.v.params.id} AND customer_id = ${req.user.id} AND status = 'open' RETURNING id`;
  if (!j) throw notFound();
  await sql`UPDATE job_bids SET status = 'lost', updated_at = now() WHERE job_id = ${j.id} AND status = 'active'`;
  res.json({ ok: true });
});

// ——— الشركة تقدّم سعر ———
r.post(
  '/:id/bids',
  requireAuth,
  limits.write,
  validate({ params: z.object({ id: zId }), body: z.object({ amount: z.coerce.number().positive().max(1_000_000), note: zOptText(500), earliestDate: optional(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)) }) }),
  async (req, res) => {
    const c = await myCompany(req);
    const b = req.v.body;
    noContacts(b.note, 'note');
    if (b.earliestDate && !dayInRange(b.earliestDate)) throw new HttpError(422, 'validation_failed', { fields: { earliestDate: 'invalid_date' } });
    // قفل صف الشركة ثم صف الشغل: عروض كثيرة بنفس اللحظة ما تتجاوز حد الباقة المجانية ولا حد العروض على الشغل،
    // وعرض يتعدل لحظة اختيار العميل ما يرجع «شغّال» على شغل انتهى
    const { j, bid } = await sql.begin(async (tx) => {
      await tx`SELECT 1 FROM companies WHERE id = ${c.id} FOR NO KEY UPDATE`;
      const j = await one(tx`
        SELECT j.* FROM open_jobs j WHERE j.id = ${req.v.params.id} AND j.status = 'open' AND j.expires_at > now()
          AND EXISTS (SELECT 1 FROM company_services cs WHERE cs.company_id = ${c.id} AND cs.service_id = j.service_id)
          AND (${c.city_id} = j.city_id OR EXISTS (SELECT 1 FROM company_service_areas sa WHERE sa.company_id = ${c.id} AND sa.city_id = j.city_id AND (sa.area_id IS NULL OR j.area_id IS NULL OR sa.area_id = j.area_id)))
        FOR UPDATE OF j`);
      if (!j) throw notFound();
      if (j.customer_id === req.user.id) throw forbidden();
      if (!isPro(c)) {
        if (!j.free_notified_at) throw notFound();
        const earlier = await one(tx`SELECT 1 FROM job_bids WHERE job_id = ${j.id} AND company_id = ${c.id}`);
        if (!earlier && (await bidsThisMonth(c.id, tx)).n >= FREE_BIDS_MONTHLY) throw new HttpError(403, 'job_bids_limit');
      }
      const [{ n }] = await tx`SELECT COUNT(*)::int AS n FROM job_bids WHERE job_id = ${j.id} AND status <> 'withdrawn' AND company_id <> ${c.id}`;
      if (n >= MAX_BIDS) throw new HttpError(409, 'job_full');
      const [bid] = await tx`
        INSERT INTO job_bids (job_id, company_id, amount, note, earliest_date)
        VALUES (${j.id}, ${c.id}, ${b.amount}, ${b.note ? maskAbuse(b.note).text : null}, ${b.earliestDate})
        ON CONFLICT (job_id, company_id) DO UPDATE SET amount = EXCLUDED.amount, note = EXCLUDED.note, earliest_date = EXCLUDED.earliest_date, status = 'active', updated_at = now()
        RETURNING *, (xmax = 0) AS inserted`;
      return { j, bid };
    });
    if (bid.inserted) await notify(j.customer_id, 'open_job_bid', { company: c.name, amount: Number(b.amount) }, `/account/jobs/${j.id}`, { email: true });
    res.status(201).json({ bid: bidView(bid) });
  }
);
r.delete('/:id/bids', requireAuth, validate({ params: z.object({ id: zId }) }), async (req, res) => {
  const c = await myCompany(req);
  await sql`UPDATE job_bids SET status = 'withdrawn', updated_at = now() WHERE job_id = ${req.v.params.id} AND company_id = ${c.id} AND status = 'active'`;
  res.json({ ok: true });
});

// ——— العميل يختار عرض ← طلب مقبول بالسعر المتفق عليه ———
r.post('/:id/choose', requireAuth, limits.write, validate({ params: z.object({ id: zId }), body: z.object({ bidId: zId, amount: z.coerce.number().min(0).optional() }) }), async (req, res) => {
  const ref = `SL-${randomRef(8)}`;
  const out = await sql.begin(async (tx) => {
    const [j] = await tx`SELECT * FROM open_jobs WHERE id = ${req.v.params.id} AND customer_id = ${req.user.id} FOR UPDATE`;
    if (!j) throw notFound();
    if (j.status !== 'open' || new Date(j.expires_at) < new Date()) throw new HttpError(409, 'job_closed');
    const bid = await one(tx`SELECT b.*, c.name AS company_name, c.owner_id, c.status AS company_status FROM job_bids b JOIN companies c ON c.id = b.company_id WHERE b.id = ${req.v.body.bidId} AND b.job_id = ${j.id} AND b.status = 'active'`);
    if (!bid || bid.company_status !== 'verified') throw new HttpError(409, 'bid_unavailable');
    // الشركة غيّرت السعر بعد ما شافه العميل: ما نربطه بسعر ما شافه
    if (req.v.body.amount != null && Number(bid.amount) !== req.v.body.amount) throw new HttpError(409, 'bid_changed');
    const [row] = await tx`
      INSERT INTO service_requests (ref, customer_id, company_id, service_id, service_type_id, details, city_id, area_id, district, address, budget,
        preferred_date, preferred_time, contact_phone, status, accepted_at, quote_amount, quote_note, quoted_at, appointment_date)
      VALUES (${ref}, ${j.customer_id}, ${bid.company_id}, ${j.service_id}, ${j.service_type_id}, ${j.details}, ${j.city_id}, ${j.area_id}, ${j.district}, ${j.address}, ${j.budget},
        ${j.preferred_date}, ${j.preferred_time}, ${j.contact_phone}, 'accepted', now(), ${bid.amount}, ${bid.note}, now(), ${bid.earliest_date})
      RETURNING id`;
    await tx`INSERT INTO request_events (request_id, actor_id, status, note) VALUES (${row.id}, ${req.user.id}, 'new', 'open_job')`;
    await tx`INSERT INTO request_events (request_id, actor_id, status) VALUES (${row.id}, ${req.user.id}, 'accepted')`;
    await tx`UPDATE open_jobs SET status = 'chosen', request_id = ${row.id}, updated_at = now() WHERE id = ${j.id}`;
    await tx`UPDATE job_bids SET status = CASE WHEN id = ${bid.id} THEN 'chosen' ELSE 'lost' END, updated_at = now() WHERE job_id = ${j.id} AND status = 'active'`;
    await notify(bid.owner_id, 'open_job_won', { ref, amount: Number(bid.amount) }, `/company/requests/${ref}`, { email: true }, tx);
    const losers = await tx`SELECT c.owner_id FROM job_bids b JOIN companies c ON c.id = b.company_id WHERE b.job_id = ${j.id} AND b.status = 'lost'`;
    for (const l of losers) await notify(l.owner_id, 'open_job_lost', {}, '/company/jobs', {}, tx);
    return { ref, requestId: row.id };
  });
  await countStep('request_sent').catch(() => {});
  await audit(req, 'job.chosen', { targetType: 'request', targetId: out.requestId });
  res.status(201).json({ ref: out.ref });
});

export default r;
