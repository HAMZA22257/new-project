import { Router } from 'express';
import { sql, one } from '../db/index.js';
import { HttpError, notFound, forbidden } from '../lib/errors.js';
import { validate, z, zText, zMobile, optional, zId, zPage } from '../lib/validation.js';
import { verifyPassword, hashPassword } from '../lib/password.js';
import { randomToken, hmac } from '../lib/crypto.js';
import { riyadhNow } from '../lib/time.js';
import { destroyAllSessions, COOKIE, baseCookie } from '../services/sessions.js';
import { companyCard } from '../services/companies.js';
import { userPayload } from '../services/users.js';
import { requireAuth } from '../middleware/auth.js';
import { limits } from '../middleware/security.js';
import { audit } from '../lib/audit.js';

const r = Router();
r.use(requireAuth);

r.patch(
  '/',
  limits.write,
  validate({ body: z.object({ name: zText(2, 80).optional(), phone: optional(zMobile), locale: z.enum(['ar', 'en']).optional() }) }),
  async (req, res) => {
    const b = req.v.body;
    const current = await one(sql`SELECT name, phone, locale FROM users WHERE id = ${req.user.id}`);
    await sql`
      UPDATE users SET name = ${b.name ?? current.name}, phone = ${'phone' in req.body ? b.phone : current.phone},
        locale = ${b.locale ?? current.locale}, updated_at = now()
      WHERE id = ${req.user.id}`;
    await audit(req, 'user.profile_updated');
    res.json({ user: await userPayload(req.user.id) });
  }
);

// حذف الحساب (حق المستخدم وفق نظام حماية البيانات الشخصية). للعملاء فقط؛ الشركات عبر الدعم.
r.delete('/', limits.passwordReset, validate({ body: z.object({ password: z.string().min(1).max(200) }) }), async (req, res) => {
  if (req.user.role !== 'customer') throw forbidden('contact_support_to_delete');
  const user = await one(sql`SELECT * FROM users WHERE id = ${req.user.id}`);
  if (!(await verifyPassword(req.v.body.password, user.password_hash))) {
    throw new HttpError(422, 'validation_failed', { fields: { password: 'wrong_password' } });
  }
  const [{ n: open }] = await sql`
    SELECT (SELECT COUNT(*) FROM service_requests WHERE customer_id = ${user.id} AND status IN ('new', 'accepted', 'in_progress')) +
           (SELECT COUNT(*) FROM market_orders WHERE buyer_id = ${user.id}
              AND status IN ('inquiry', 'order_created', 'payment_pending', 'paid', 'processing', 'ready', 'delivered', 'disputed')) AS n`;
  if (open > 0) throw new HttpError(409, 'has_open_requests');

  const placeholder = await hashPassword(randomToken(32));
  await sql.begin(async (tx) => {
    await tx`
      UPDATE users SET name = 'مستخدم محذوف', email = ${`deleted-${user.id}-${hmac(user.email).slice(0, 8)}@deleted.invalid`}, phone = NULL,
        password_hash = ${placeholder}, status = 'deleted', totp_enabled = false, totp_secret_enc = NULL, recovery_codes = NULL, updated_at = now()
      WHERE id = ${user.id}`;
    await tx`DELETE FROM favorites WHERE user_id = ${user.id}`;
    await tx`DELETE FROM market_favorites WHERE user_id = ${user.id}`;
    await tx`DELETE FROM notifications WHERE user_id = ${user.id}`;
    await tx`UPDATE service_requests SET contact_phone = NULL, address = NULL WHERE customer_id = ${user.id}`;
    await tx`UPDATE market_orders SET delivery_address = NULL WHERE buyer_id = ${user.id}`;
    await destroyAllSessions(user.id, {}, tx);
    await audit(req, 'user.deleted', { targetType: 'user', targetId: user.id }, tx);
  });
  res.clearCookie(COOKIE.session, baseCookie());
  res.status(204).end();
});

// ——— المفضلة ———
r.get('/favorites', async (req, res) => {
  const rows = await sql`
    SELECT c.* FROM favorites f JOIN companies c ON c.id = f.company_id
    WHERE f.user_id = ${req.user.id} AND c.status = 'verified' ORDER BY f.created_at DESC LIMIT 200`;
  res.json({ results: rows.map((row) => companyCard(row, { isFavorite: true })) });
});

r.put('/favorites/:companyId', limits.write, validate({ params: z.object({ companyId: zId }) }), async (req, res) => {
  const company = await one(sql`SELECT id FROM companies WHERE id = ${req.v.params.companyId} AND status = 'verified'`);
  if (!company) throw notFound();
  const [{ n }] = await sql`SELECT COUNT(*)::int AS n FROM favorites WHERE user_id = ${req.user.id}`;
  if (n >= 200) throw new HttpError(409, 'favorites_limit');
  const inserted = await sql`
    INSERT INTO favorites (user_id, company_id) VALUES (${req.user.id}, ${company.id}) ON CONFLICT DO NOTHING RETURNING company_id`;
  if (inserted.count) {
    await sql`
      INSERT INTO company_events (company_id, day, type, visitor) VALUES (${company.id}, ${riyadhNow().date}, 'save', ${hmac(`save|${req.user.id}`).slice(0, 32)})
      ON CONFLICT DO NOTHING`;
  }
  res.status(204).end();
});

r.delete('/favorites/:companyId', validate({ params: z.object({ companyId: zId }) }), async (req, res) => {
  await sql`DELETE FROM favorites WHERE user_id = ${req.user.id} AND company_id = ${req.v.params.companyId}`;
  res.status(204).end();
});

// ——— الإشعارات ———
r.get('/notifications', validate({ query: z.object({ page: zPage }) }), async (req, res) => {
  const size = 20;
  const page = req.v.query.page;
  const [{ total, unread }] = await sql`
    SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE read_at IS NULL)::int AS unread FROM notifications WHERE user_id = ${req.user.id}`;
  const rows = await sql`
    SELECT * FROM notifications WHERE user_id = ${req.user.id} ORDER BY created_at DESC, id DESC LIMIT ${size} OFFSET ${(page - 1) * size}`;
  res.json({
    total,
    unread,
    page,
    pageSize: size,
    notifications: rows.map((n) => ({ id: n.id, type: n.type, data: n.data, link: n.link, read: !!n.read_at, createdAt: n.created_at })),
  });
});

r.post(
  '/notifications/read',
  validate({ body: z.object({ ids: z.array(zId).max(100).optional(), all: z.boolean().optional() }) }),
  async (req, res) => {
    if (req.v.body.all) {
      await sql`UPDATE notifications SET read_at = now() WHERE user_id = ${req.user.id} AND read_at IS NULL`;
    } else if (req.v.body.ids?.length) {
      await sql`UPDATE notifications SET read_at = now() WHERE user_id = ${req.user.id} AND read_at IS NULL AND id IN ${sql(req.v.body.ids)}`;
    }
    res.status(204).end();
  }
);

// ——— تقييماتي ———
r.get('/reviews', async (req, res) => {
  const rows = await sql`
    SELECT rv.*, c.name AS company_name, c.slug AS company_slug, sr.ref
    FROM reviews rv JOIN companies c ON c.id = rv.company_id JOIN service_requests sr ON sr.id = rv.request_id
    WHERE rv.customer_id = ${req.user.id} ORDER BY rv.created_at DESC LIMIT 200`;
  res.json({
    reviews: rows.map((x) => ({
      id: x.id,
      ref: x.ref,
      companyName: x.company_name,
      companySlug: x.company_slug,
      rating: x.rating,
      comment: x.comment,
      reply: x.reply,
      status: x.status,
      createdAt: x.created_at,
    })),
  });
});

export default r;
