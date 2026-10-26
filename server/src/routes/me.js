import { Router } from 'express';
import { sql, one } from '../db/index.js';
import { HttpError, notFound, forbidden } from '../lib/errors.js';
import { validate, z, zText, zMobile, optional, zId, zPage } from '../lib/validation.js';
import { verifyPassword } from '../lib/password.js';
import { hmac } from '../lib/crypto.js';
import { riyadhNow } from '../lib/time.js';
import { COOKIE, baseCookie } from '../services/sessions.js';
import { companyCard, reviewPhotos } from '../services/companies.js';
import { userPayload } from '../services/users.js';
import { requireAuth, STEP_UP_MINUTES } from '../middleware/auth.js';
import { deleteAccount, deletionBlocker } from '../services/accounts.js';
import { exportUserData } from '../services/dataExport.js';
import { imageUpload } from '../middleware/upload.js';
import { saveImage } from '../services/media.js';
import { storage } from '../integrations/storage.js';
import { getPushPrefs, setPushPrefs, PUSH_GROUPS } from '../services/notifications.js';
import { limits } from '../middleware/security.js';
import { audit } from '../lib/audit.js';
import { saveSubscription, removeSubscription, pushCount, isAllowedEndpoint, sendPush } from '../services/push.js';
import { findCity, findArea } from '../services/catalog.js';
import { loyaltySummary, attachUserReferral } from '../services/loyalty.js';
import { identityView, autoCheckIdentity, dropIdentityPhoto } from '../services/identity.js';
import { log } from '../lib/logger.js';

const r = Router();
r.use(requireAuth);

r.patch(
  '/',
  limits.write,
  validate({ body: z.object({ name: zText(2, 80).optional(), phone: optional(zMobile), locale: z.enum(['ar', 'en', 'ur']).optional() }) }),
  async (req, res) => {
    const b = req.v.body;
    const current = await one(sql`SELECT name, phone, locale FROM users WHERE id = ${req.user.id}`);
    // رقم الجوال من البيانات الحساسة: ينضاف مرة وحدة لو فاضي، وتغييره بعدين عن طريق الدعم
    if ('phone' in req.body && current.phone && b.phone !== current.phone) throw new HttpError(403, 'phone_locked');
    await sql`
      UPDATE users SET name = ${b.name ?? current.name}, phone = ${'phone' in req.body ? b.phone : current.phone},
        locale = ${b.locale ?? current.locale}, updated_at = now()
      WHERE id = ${req.user.id}`;
    await audit(req, 'user.profile_updated');
    res.json({ user: await userPayload(req.user.id) });
  }
);

// صورة الحساب (بدل أول حرف من الاسم)
r.post('/avatar', limits.upload, imageUpload({ field: 'photo', maxFiles: 1, maxSizeMb: 6 }), async (req, res) => {
  if (!req.file) throw new HttpError(422, 'validation_failed', { fields: { photo: 'required' } });
  const img = await saveImage(req.file.buffer, 'avatars', { maxSize: 512 });
  const [old] = await sql`SELECT avatar FROM users WHERE id = ${req.user.id}`;
  await sql`UPDATE users SET avatar = ${img.key}, updated_at = now() WHERE id = ${req.user.id}`;
  if (old?.avatar) await storage.delete(old.avatar).catch(() => {});
  await audit(req, 'user.avatar_updated');
  res.json({ user: await userPayload(req.user.id) });
});
r.delete('/avatar', async (req, res) => {
  const [old] = await sql`SELECT avatar FROM users WHERE id = ${req.user.id}`;
  await sql`UPDATE users SET avatar = NULL, updated_at = now() WHERE id = ${req.user.id}`;
  if (old?.avatar) await storage.delete(old.avatar).catch(() => {});
  res.json({ user: await userPayload(req.user.id) });
});

// "حمّل نسخة من بياناتك" — ملف JSON بكل بيانات الحساب (بدون أسرار)
r.get('/export', limits.checkout, async (req, res) => {
  const data = await exportUserData(req.user.id);
  await audit(req, 'user.data_exported');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="fazaa-data-${new Date().toISOString().slice(0, 10)}.json"`);
  res.send(JSON.stringify(data, null, 2));
});

// حذف الحساب نهائيًا (حق المستخدم وفق نظام حماية البيانات الشخصية) — العميل وصاحب الشركة والفني (services/accounts.js).
// التأكيد: كلمة المرور، أو رمز تأكيد الهوية بالبريد/التطبيق (للي سجّل بجوجل وما عنده كلمة مرور يعرفها).
r.delete('/', limits.passwordReset, validate({ body: z.object({ password: optional(z.string().min(1).max(200)) }) }), async (req, res) => {
  const user = await one(sql`SELECT * FROM users WHERE id = ${req.user.id}`);
  const blocker = await deletionBlocker(user);
  if (blocker === 'admin_cannot_self_delete') throw forbidden(blocker);
  if (blocker) throw new HttpError(409, blocker);
  if (req.v.body.password) {
    if (!(await verifyPassword(req.v.body.password, user.password_hash))) {
      throw new HttpError(422, 'validation_failed', { fields: { password: 'wrong_password' } });
    }
  } else {
    const at = req.sessionMfaAt ? new Date(req.sessionMfaAt).getTime() : 0;
    if (Date.now() - at > STEP_UP_MINUTES * 60_000) throw new HttpError(403, 'reauth_required');
  }
  await deleteAccount(user, {
    audit: (tx, meta) => audit(req, 'user.deleted', { actorId: user.id, targetType: 'user', targetId: user.id, meta }, tx),
  });
  res.clearCookie(COOKIE.session, baseCookie());
  res.clearCookie(COOKIE.device, baseCookie());
  res.status(204).end();
});

// ——— "نبّهني": العميل يتبلغ لما تنضم شركة جديدة لخدمة (في مدينته أو بكل المدن) — services/engagement.js ———
async function serviceAlertsOf(userId) {
  const rows = await sql`
    SELECT a.id, a.service_id, a.city_id, a.created_at, s.slug AS service_slug, s.name_ar, s.name_en, s.icon, ci.slug AS city_slug
    FROM service_alerts a JOIN services s ON s.id = a.service_id LEFT JOIN cities ci ON ci.id = a.city_id
    WHERE a.user_id = ${userId} ORDER BY a.created_at DESC`;
  return rows.map((a) => ({
    id: a.id,
    serviceId: a.service_id,
    cityId: a.city_id,
    service: { slug: a.service_slug, nameAr: a.name_ar, nameEn: a.name_en, icon: a.icon },
    citySlug: a.city_slug,
    createdAt: a.created_at,
  }));
}
r.get('/service-alerts', async (req, res) => {
  res.json({ alerts: await serviceAlertsOf(req.user.id) });
});
r.post('/service-alerts', limits.write, validate({ body: z.object({ serviceId: zId, cityId: optional(zId) }) }), async (req, res) => {
  if (req.user.role !== 'customer') throw forbidden('customers_only');
  const { serviceId, cityId } = req.v.body;
  if (!(await one(sql`SELECT 1 FROM services WHERE id = ${serviceId} AND is_active`))) throw notFound();
  if (cityId && !(await one(sql`SELECT 1 FROM cities WHERE id = ${cityId}`))) throw notFound();
  const [{ n }] = await sql`SELECT COUNT(*)::int AS n FROM service_alerts WHERE user_id = ${req.user.id}`;
  if (n >= 30) throw new HttpError(409, 'alerts_limit');
  await sql`
    INSERT INTO service_alerts (user_id, service_id, city_id) VALUES (${req.user.id}, ${serviceId}, ${cityId ?? null})
    ON CONFLICT DO NOTHING`;
  res.status(201).json({ alerts: await serviceAlertsOf(req.user.id) });
});
r.delete('/service-alerts/:id', validate({ params: z.object({ id: zId }) }), async (req, res) => {
  await sql`DELETE FROM service_alerts WHERE id = ${req.v.params.id} AND user_id = ${req.user.id}`;
  res.json({ alerts: await serviceAlertsOf(req.user.id) });
});

// ——— إشعارات الجوال (Web Push): اشتراك لكل جهاز ———
const pushSchema = z.object({
  endpoint: z.string().url().max(1000),
  keys: z.object({ p256dh: z.string().min(20).max(200), auth: z.string().min(10).max(100) }),
});
r.get('/push', async (req, res) => {
  res.json({ devices: await pushCount(req.user.id), prefs: await getPushPrefs(req.user.id) });
});
// وش يوصل على الجوال (الأمان والدفع يوصلون دايمًا)
r.put(
  '/push/prefs',
  limits.write,
  validate({ body: z.object(Object.fromEntries(PUSH_GROUPS.map((g) => [g, z.boolean().optional()]))) }),
  async (req, res) => {
    res.json({ prefs: await setPushPrefs(req.user.id, req.v.body) });
  }
);
r.post('/push', limits.write, validate({ body: pushSchema }), async (req, res) => {
  if (!isAllowedEndpoint(req.v.body.endpoint)) throw new HttpError(422, 'validation_failed', { fields: { endpoint: 'invalid' } });
  await saveSubscription(req.user.id, req.v.body, req.get('user-agent'));
  res.status(201).json({ devices: await pushCount(req.user.id) });
});
r.delete('/push', validate({ body: z.object({ endpoint: z.string().max(1000) }) }), async (req, res) => {
  await removeSubscription(req.user.id, req.v.body.endpoint);
  res.json({ devices: await pushCount(req.user.id) });
});
// إشعار تجربة: يتأكد المستخدم إن الإشعارات توصل جواله
r.post('/push/test', limits.write, async (req, res) => {
  const sent = await sendPush(req.user.id, { body: 'تمام! إشعارات فزعة توصل جوالك الحين 🎉', url: '/account/notifications', tag: 'push-test' });
  res.json({ sent });
});

// ——— عناويني المحفوظة (البيت، الشغل...) للطلبات السريعة ———
const addressSchema = z.object({
  label: zText(1, 40),
  kind: z.enum(['home', 'work', 'other']).default('other'),
  cityId: zId,
  areaId: optional(zId),
  district: optional(zText(1, 80)),
  address: optional(zText(1, 300)),
});
const addressView = (a) => ({ id: a.id, label: a.label, kind: a.kind, cityId: a.city_id, areaId: a.area_id, district: a.district, address: a.address });
async function addressesOf(userId) {
  return (await sql`SELECT * FROM user_addresses WHERE user_id = ${userId} ORDER BY created_at`).map(addressView);
}
async function checkAddress(b) {
  if (!(await findCity(b.cityId))) throw new HttpError(422, 'validation_failed', { fields: { cityId: 'invalid' } });
  if (b.areaId && !(await findArea(b.cityId, b.areaId))) throw new HttpError(422, 'validation_failed', { fields: { areaId: 'invalid' } });
}
r.get('/addresses', async (req, res) => {
  res.json({ addresses: await addressesOf(req.user.id) });
});
r.post('/addresses', limits.write, validate({ body: addressSchema }), async (req, res) => {
  if (req.user.role !== 'customer') throw forbidden('customers_only');
  const b = req.v.body;
  await checkAddress(b);
  const [{ n }] = await sql`SELECT COUNT(*)::int AS n FROM user_addresses WHERE user_id = ${req.user.id}`;
  if (n >= 10) throw new HttpError(409, 'addresses_limit');
  await sql`
    INSERT INTO user_addresses (user_id, label, kind, city_id, area_id, district, address)
    VALUES (${req.user.id}, ${b.label}, ${b.kind}, ${b.cityId}, ${b.areaId ?? null}, ${b.district ?? null}, ${b.address ?? null})`;
  res.status(201).json({ addresses: await addressesOf(req.user.id) });
});
r.put('/addresses/:id', limits.write, validate({ params: z.object({ id: zId }), body: addressSchema }), async (req, res) => {
  const b = req.v.body;
  await checkAddress(b);
  const rows = await sql`
    UPDATE user_addresses SET label = ${b.label}, kind = ${b.kind}, city_id = ${b.cityId}, area_id = ${b.areaId ?? null},
      district = ${b.district ?? null}, address = ${b.address ?? null}, updated_at = now()
    WHERE id = ${req.v.params.id} AND user_id = ${req.user.id} RETURNING id`;
  if (!rows.count) throw notFound();
  res.json({ addresses: await addressesOf(req.user.id) });
});
r.delete('/addresses/:id', validate({ params: z.object({ id: zId }) }), async (req, res) => {
  await sql`DELETE FROM user_addresses WHERE id = ${req.v.params.id} AND user_id = ${req.user.id}`;
  res.json({ addresses: await addressesOf(req.user.id) });
});

// ——— المفضلة ———
// ——— توثيق الهوية (الفنيين وأصحاب الحسابات المستقلة) ———
r.get('/identity', async (req, res) => {
  res.json({ identity: identityView(await one(sql`SELECT * FROM identity_checks WHERE user_id = ${req.user.id}`)) });
});
r.post('/identity', limits.upload, imageUpload({ field: 'photo', maxFiles: 1, maxSizeMb: 8 }), async (req, res) => {
  if (!['staff', 'company'].includes(req.user.role)) throw forbidden();
  if (!req.file) throw new HttpError(422, 'validation_failed', { fields: { photo: 'required' } });
  const cur = await one(sql`SELECT status, storage_key FROM identity_checks WHERE user_id = ${req.user.id}`);
  if (cur?.status === 'verified') throw new HttpError(409, 'identity_already_verified');
  const img = await saveImage(req.file.buffer, 'identity', { visibility: 'private', maxSize: 1800 });
  await sql`
    INSERT INTO identity_checks (user_id, status, storage_key) VALUES (${req.user.id}, 'pending', ${img.key})
    ON CONFLICT (user_id) DO UPDATE SET status = 'pending', storage_key = EXCLUDED.storage_key, reason = NULL, method = NULL,
      decided_at = NULL, decided_by = NULL, created_at = now()`;
  if (cur?.storage_key) await dropIdentityPhoto(cur.storage_key);
  await audit(req, 'user.identity_submitted');
  // الفحص التلقائي في الخلفية (الرد ما ينتظره)
  autoCheckIdentity(req.user.id, req.file.buffer).catch((err) => log.error('identity auto-check failed', { err }));
  res.status(201).json({ identity: identityView(await one(sql`SELECT * FROM identity_checks WHERE user_id = ${req.user.id}`)) });
});

// نقاط فزعة ودعوة الأصدقاء (للعملاء)
r.get('/loyalty', async (req, res) => {
  if (req.user.role !== 'customer') throw forbidden();
  res.json(await loyaltySummary(req.user.id));
});
r.post('/referral', limits.write, validate({ body: z.object({ code: z.string().trim().max(20) }) }), async (req, res) => {
  const attached = req.user.role === 'customer' ? await attachUserReferral(req.user.id, req.v.body.code) : false;
  if (attached) await audit(req, 'user.referral_attached');
  res.json({ attached });
});

r.get('/favorites', async (req, res) => {
  const rows = await sql`
    SELECT c.* FROM favorites f JOIN companies c ON c.id = f.company_id
    WHERE f.user_id = ${req.user.id} AND c.status = 'verified' ORDER BY f.created_at DESC LIMIT 200`;
  res.json({ results: rows.map((row) => companyCard(row, { isFavorite: true })) });
});

// "شركات تعاملت معها قبل": من طلباتك اللي خلصت (الأحدث أول) — عشان ترجع لها بضغطة
r.get('/past-companies', async (req, res) => {
  const rows = await sql`
    SELECT * FROM (
      SELECT DISTINCT ON (c.id) c.*, sr.ref AS last_ref, sr.completed_at AS last_at, s.name_ar AS last_service_ar, s.name_en AS last_service_en,
             (SELECT COUNT(*) FROM service_requests x WHERE x.customer_id = ${req.user.id} AND x.company_id = c.id AND x.status = 'completed')::int AS times
      FROM service_requests sr JOIN companies c ON c.id = sr.company_id JOIN services s ON s.id = sr.service_id
      WHERE sr.customer_id = ${req.user.id} AND sr.status = 'completed' AND c.status = 'verified'
      ORDER BY c.id, sr.completed_at DESC
    ) t ORDER BY last_at DESC NULLS LAST LIMIT 6`;
  res.json({
    companies: rows.map((row) =>
      companyCard(row, { lastRef: row.last_ref, lastAt: row.last_at, lastService: { nameAr: row.last_service_ar, nameEn: row.last_service_en }, times: row.times })
    ),
  });
});

// حفظ الشركات ميزة للعملاء فقط: حساب الشركة للشركة، ومن يريد استخدام فزعة كعميل يعمل حساب عميل منفصل
r.put('/favorites/:companyId', limits.write, validate({ params: z.object({ companyId: zId }) }), async (req, res) => {
  if (req.user.role !== 'customer') throw forbidden('customers_only');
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
  const photos = await reviewPhotos(rows.map((x) => x.id));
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
      photos: photos.get(x.id) || [],
    })),
  });
});

export default r;
