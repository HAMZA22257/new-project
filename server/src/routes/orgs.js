import { Router } from 'express';
import { sql, one } from '../db/index.js';
import { HttpError, notFound, forbidden } from '../lib/errors.js';
import { validate, z, zText, optional, zId, zPage } from '../lib/validation.js';
import { randomToken, sha256 } from '../lib/crypto.js';
import { audit } from '../lib/audit.js';
import { config } from '../config.js';
import { requireAuth } from '../middleware/auth.js';
import { limits } from '../middleware/security.js';

/*
  حسابات المنشآت (B2B): مطعم بفروع، شركة إدارة مرافق، مدرسة...
  مدير المنشأة يدعو زملاءه برابط، وكل طلب يسويه أي واحد منهم ينحسب على المنشأة تلقائيًا
  (trigger في القاعدة)، والمدير يشوف كل الطلبات والمصاريف الشهرية ويصدّرها CSV،
  والفاتورة الضريبية تطلع باسم المنشأة ورقمها الضريبي.
*/
const r = Router();
r.use(requireAuth);
r.use((req, _res, next) => next(req.user.role === 'customer' ? undefined : forbidden()));

const JOIN_DAYS = 7;
const MAX_MEMBERS = 50;

async function membership(userId) {
  return one(sql`
    SELECT o.*, m.role FROM organization_members m JOIN organizations o ON o.id = m.org_id WHERE m.user_id = ${userId}`);
}
async function adminOrg(req) {
  const m = await membership(req.user.id);
  if (!m) throw notFound();
  if (m.role !== 'admin') throw forbidden();
  return m;
}

r.get('/mine', async (req, res) => {
  const m = await membership(req.user.id);
  if (!m) return res.json({ org: null });
  const members =
    m.role === 'admin'
      ? await sql`
          SELECT u.id, u.name, u.email, m.role, m.created_at,
                 (SELECT COUNT(*)::int FROM service_requests sr WHERE sr.customer_id = u.id AND sr.org_id = ${m.id}) AS requests
          FROM organization_members m JOIN users u ON u.id = m.user_id WHERE m.org_id = ${m.id} ORDER BY m.created_at`
      : [];
  res.json({
    org: {
      id: m.id,
      name: m.name,
      crNumber: m.cr_number,
      vatNumber: m.vat_number,
      role: m.role,
      isOwner: m.owner_id === req.user.id,
      members: members.map((x) => ({ id: x.id, name: x.name, email: x.email, role: x.role, joinedAt: x.created_at, requests: x.requests, isOwner: x.id === m.owner_id })),
      inviteActive: m.role === 'admin' && !!m.join_token_hash && m.join_token_expires_at > new Date(),
    },
  });
});

const orgSchema = z.object({
  name: zText(2, 120),
  crNumber: optional(z.string().trim().regex(/^[0-9]{10}$/)),
  vatNumber: optional(z.string().trim().regex(/^3[0-9]{13}3$/)),
});
r.post('/', limits.write, validate({ body: orgSchema }), async (req, res) => {
  if (await membership(req.user.id)) throw new HttpError(409, 'already_in_org');
  const b = req.v.body;
  const org = await sql.begin(async (tx) => {
    const [o] = await tx`
      INSERT INTO organizations (name, cr_number, vat_number, owner_id) VALUES (${b.name}, ${b.crNumber ?? null}, ${b.vatNumber ?? null}, ${req.user.id}) RETURNING *`;
    await tx`INSERT INTO organization_members (org_id, user_id, role) VALUES (${o.id}, ${req.user.id}, 'admin')`;
    return o;
  });
  await audit(req, 'org.created', { targetType: 'organization', targetId: org.id });
  res.status(201).json({ ok: true });
});

r.patch('/', limits.write, validate({ body: orgSchema.partial() }), async (req, res) => {
  const o = await adminOrg(req);
  const b = req.v.body;
  await sql`
    UPDATE organizations SET name = ${b.name ?? o.name}, cr_number = ${'crNumber' in b ? (b.crNumber ?? null) : o.cr_number},
      vat_number = ${'vatNumber' in b ? (b.vatNumber ?? null) : o.vat_number}, updated_at = now()
    WHERE id = ${o.id}`;
  await audit(req, 'org.updated', { targetType: 'organization', targetId: o.id });
  res.json({ ok: true });
});

// رابط دعوة جديد (يلغي القديم) — صالح 7 أيام
r.post('/invite', limits.write, async (req, res) => {
  const o = await adminOrg(req);
  const token = randomToken(24);
  await sql`UPDATE organizations SET join_token_hash = ${sha256(token)}, join_token_expires_at = now() + ${`${JOIN_DAYS} days`}::interval WHERE id = ${o.id}`;
  await audit(req, 'org.invite_created', { targetType: 'organization', targetId: o.id });
  res.json({ link: `${config.appUrl}/account/org/join/${token}`, days: JOIN_DAYS });
});
r.delete('/invite', async (req, res) => {
  const o = await adminOrg(req);
  await sql`UPDATE organizations SET join_token_hash = NULL, join_token_expires_at = NULL WHERE id = ${o.id}`;
  res.json({ ok: true });
});

r.post('/join', limits.write, validate({ body: z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{20,64}$/) }) }), async (req, res) => {
  if (await membership(req.user.id)) throw new HttpError(409, 'already_in_org');
  const o = await one(sql`SELECT * FROM organizations WHERE join_token_hash = ${sha256(req.v.body.token)} AND join_token_expires_at > now()`);
  if (!o) throw new HttpError(404, 'invite_invalid');
  const [{ n }] = await sql`SELECT COUNT(*)::int AS n FROM organization_members WHERE org_id = ${o.id}`;
  if (n >= MAX_MEMBERS) throw new HttpError(409, 'org_full');
  await sql`INSERT INTO organization_members (org_id, user_id, role) VALUES (${o.id}, ${req.user.id}, 'member') ON CONFLICT DO NOTHING`;
  await audit(req, 'org.joined', { targetType: 'organization', targetId: o.id });
  res.json({ name: o.name });
});

r.post('/leave', limits.write, async (req, res) => {
  const m = await membership(req.user.id);
  if (!m) throw notFound();
  if (m.owner_id === req.user.id) throw new HttpError(409, 'owner_cannot_leave');
  await sql`DELETE FROM organization_members WHERE org_id = ${m.id} AND user_id = ${req.user.id}`;
  res.json({ ok: true });
});

r.patch('/members/:id', limits.write, validate({ params: z.object({ id: zId }), body: z.object({ role: z.enum(['admin', 'member']) }) }), async (req, res) => {
  const o = await adminOrg(req);
  if (req.v.params.id === o.owner_id) throw forbidden();
  const [m] = await sql`UPDATE organization_members SET role = ${req.v.body.role} WHERE org_id = ${o.id} AND user_id = ${req.v.params.id} RETURNING user_id`;
  if (!m) throw notFound();
  await audit(req, 'org.member_role', { targetType: 'organization', targetId: o.id, meta: { userId: req.v.params.id, role: req.v.body.role } });
  res.json({ ok: true });
});
r.delete('/members/:id', validate({ params: z.object({ id: zId }) }), async (req, res) => {
  const o = await adminOrg(req);
  if (req.v.params.id === o.owner_id) throw forbidden();
  const del = await sql`DELETE FROM organization_members WHERE org_id = ${o.id} AND user_id = ${req.v.params.id} RETURNING user_id`;
  if (!del.count) throw notFound();
  await audit(req, 'org.member_removed', { targetType: 'organization', targetId: o.id, meta: { userId: req.v.params.id } });
  res.status(204).end();
});

// ——— كل طلبات المنشأة + المصاريف ———
const STATUS_FILTER = {
  open: sql`AND sr.status IN ('new', 'accepted', 'in_progress')`,
  completed: sql`AND sr.status = 'completed'`,
  closed: sql`AND sr.status IN ('rejected', 'cancelled')`,
  all: sql``,
};
const requestsQuery = (orgId, status, extra = sql``) => sql`
  SELECT sr.ref, sr.status, sr.created_at, sr.completed_at, sr.quote_amount, sr.package_amount, sr.pay_status,
         u.name AS member_name, c.name AS company_name, s.name_ar AS service_ar, s.name_en AS service_en
  FROM service_requests sr JOIN users u ON u.id = sr.customer_id JOIN companies c ON c.id = sr.company_id JOIN services s ON s.id = sr.service_id
  WHERE sr.org_id = ${orgId} ${STATUS_FILTER[status]} ORDER BY sr.created_at DESC ${extra}`;

r.get('/requests', validate({ query: z.object({ status: z.enum(['open', 'completed', 'closed', 'all']).default('all'), page: zPage }) }), async (req, res) => {
  const o = await adminOrg(req);
  const { status, page } = req.v.query;
  const size = 25;
  const [{ n }] = await sql`SELECT COUNT(*)::int AS n FROM service_requests sr WHERE sr.org_id = ${o.id} ${STATUS_FILTER[status]}`;
  const rows = await requestsQuery(o.id, status, sql`LIMIT ${size} OFFSET ${(page - 1) * size}`);
  res.json({
    total: n,
    page,
    pageSize: size,
    requests: rows.map((x) => ({
      ref: x.ref, status: x.status, createdAt: x.created_at, completedAt: x.completed_at, member: x.member_name, company: x.company_name,
      serviceAr: x.service_ar, serviceEn: x.service_en, amount: x.quote_amount ?? x.package_amount ?? null, paidViaFazaa: x.pay_status !== 'none',
    })),
  });
});

r.get('/spend', async (req, res) => {
  const o = await adminOrg(req);
  const rows = await sql`
    SELECT to_char(date_trunc('month', sr.created_at AT TIME ZONE 'Asia/Riyadh'), 'YYYY-MM') AS month,
           COUNT(*)::int AS requests,
           COUNT(*) FILTER (WHERE sr.status = 'completed')::int AS completed,
           COALESCE(SUM(COALESCE(sr.quote_amount, sr.package_amount)) FILTER (WHERE sr.status = 'completed'), 0)::float8 AS spent
    FROM service_requests sr
    WHERE sr.org_id = ${o.id} AND sr.created_at > now() - interval '12 months'
    GROUP BY 1 ORDER BY 1 DESC`;
  res.json({ months: rows });
});

const csvCell = (v) => {
  const s = v == null ? '' : String(v);
  // بدون صيغ إكسل (حماية من حقن الصيغ)
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
r.get('/requests.csv', async (req, res) => {
  const o = await adminOrg(req);
  const rows = await requestsQuery(o.id, 'all', sql`LIMIT 5000`);
  const head = ['الطلب', 'التاريخ', 'الموظف', 'الخدمة', 'الشركة', 'الحالة', 'المبلغ'];
  const lines = rows.map((x) => [x.ref, new Date(x.created_at).toISOString().slice(0, 10), x.member_name, x.service_ar, x.company_name, x.status, x.quote_amount ?? x.package_amount ?? ''].map(csvCell).join(','));
  await audit(req, 'org.requests_exported', { targetType: 'organization', targetId: o.id });
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="fazaa-requests.csv"');
  res.send(`﻿${[head.join(','), ...lines].join('\n')}`);
});

export default r;
