import { Router } from 'express';
import { customerMemory } from '../services/assistant.js';
import { sql, one } from '../db/index.js';
import { HttpError, notFound, forbidden } from '../lib/errors.js';
import { validate, z, zText, zOptText, zMobile, optional, zId, zPage } from '../lib/validation.js';
import { zPublicName } from '../lib/reservedNames.js';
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
import { screenChatPhoto } from '../services/chatGuard.js';
import { storage } from '../integrations/storage.js';
import { getPushPrefs, setPushPrefs, PUSH_PREF_KEYS, notify, notifyAdmins } from '../services/notifications.js';
import { limits } from '../middleware/security.js';
import { audit } from '../lib/audit.js';
import { saveSubscription, removeSubscription, pushCount, isAllowedEndpoint, sendPush } from '../services/push.js';
import { findCity, findArea } from '../services/catalog.js';
import { loyaltySummary, attachUserReferral } from '../services/loyalty.js';
import { identityView, autoCheckIdentity, dropIdentityPhoto } from '../services/identity.js';
import { log } from '../lib/logger.js';
import { ASSET_KINDS, assetView } from '../services/homeAssets.js';
import { plusStatus, createPlusCheckout, syncPlusPayments } from '../services/plus.js';
import { historyItems, createShare, shareView } from '../services/history.js';
import { config } from '../config.js';
import { GIFT_AMOUNTS, createGiftCheckout, redeemGift, syncGifts, walletSummary } from '../services/gifts.js';
import { feedUrl } from '../services/calendar.js';
import { yearInReview } from '../services/yearReview.js';
import { thread, ticketView, userReply } from '../services/support.js';

const r = Router();
r.use(requireAuth);

r.patch(
  '/',
  limits.write,
  validate({ body: z.object({ name: zPublicName(2, 80).optional(), phone: optional(zMobile), locale: z.enum(['ar', 'en', 'ur']).optional() }) }),
  async (req, res) => {
    const b = req.v.body;
    const current = await one(sql`SELECT name, phone, locale FROM users WHERE id = ${req.user.id}`);
    // رقم الجوال من البيانات الحساسة: ينضاف مرة وحدة لو فاضي، وتغييره بعدين عن طريق الدعم
    if ('phone' in req.body && current.phone && b.phone !== current.phone) throw new HttpError(403, 'phone_locked');
    // تغيير الاسم بعد توثيق الهوية: الشارة كانت تبقى جنب اسم ما انفحص — نرجعها «تحتاج توثيق» عشان يعيد الرفع
    if (b.name && b.name !== current.name) {
      await sql`UPDATE identity_checks SET status = 'rejected', reason = 'name_changed', decided_at = now() WHERE user_id = ${req.user.id} AND status = 'verified'`;
      // وطلب ينتظر الإدارة بعلامة «الفحص التلقائي سليم»: العلامة كانت على الاسم القديم
      await sql`UPDATE identity_checks SET reason = 'name_mismatch' WHERE user_id = ${req.user.id} AND status = 'pending' AND reason = 'ai_pass'`;
    }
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
  await screenChatPhoto(req.file.buffer, { user: req.user.id }); // الصورة الشخصية يشوفها الطرف الثاني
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
  res.clearCookie(COOKIE.session, baseCookie(req));
  res.clearCookie(COOKIE.device, baseCookie(req));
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
// إقرار شروط المحادثة قبل كل محادثة — يتسجل في سجل العمليات كإثبات إن المستخدم قرأها ووافق
r.post('/chat-terms', limits.write, validate({ body: z.object({ chat: z.enum(['request', 'market']), id: optional(z.string().max(40)) }) }), async (req, res) => {
  await audit(req, 'chat.terms_accepted', { meta: { chat: req.v.body.chat, id: req.v.body.id ?? null, version: 1 } });
  res.json({ ok: true });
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
  validate({ body: z.object(Object.fromEntries(PUSH_PREF_KEYS.map((g) => [g, z.boolean().optional()]))) }),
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
  // العنوان الوطني المختصر: نقبل الحروف الصغيرة والمسافات ونخزنه موحّد (RRRD2929)
  shortAddress: optional(z.string().transform((v) => v.replace(/[\s-]/g, '').toUpperCase()).pipe(z.string().regex(/^[A-Z]{4}[0-9]{4}$/))),
  // موقع العنوان على الخريطة (داخل السعودية)، والاثنين مع بعض أو ولا واحد
  lat: optional(z.number().min(15).max(33)),
  lng: optional(z.number().min(34).max(57)),
}).refine((b) => (b.lat == null) === (b.lng == null), { path: ['lat'], message: 'invalid' });
const addressView = (a) => ({ id: a.id, label: a.label, kind: a.kind, cityId: a.city_id, areaId: a.area_id, district: a.district, address: a.address, shortAddress: a.short_address, lat: a.lat, lng: a.lng });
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
    INSERT INTO user_addresses (user_id, label, kind, city_id, area_id, district, address, short_address, lat, lng)
    VALUES (${req.user.id}, ${b.label}, ${b.kind}, ${b.cityId}, ${b.areaId ?? null}, ${b.district ?? null}, ${b.address ?? null}, ${b.shortAddress ?? null}, ${b.lat ?? null}, ${b.lng ?? null})`;
  res.status(201).json({ addresses: await addressesOf(req.user.id) });
});
r.put('/addresses/:id', limits.write, validate({ params: z.object({ id: zId }), body: addressSchema }), async (req, res) => {
  const b = req.v.body;
  await checkAddress(b);
  const rows = await sql`
    UPDATE user_addresses SET label = ${b.label}, kind = ${b.kind}, city_id = ${b.cityId}, area_id = ${b.areaId ?? null},
      district = ${b.district ?? null}, address = ${b.address ?? null}, short_address = ${b.shortAddress ?? null}, lat = ${b.lat ?? null}, lng = ${b.lng ?? null}, updated_at = now()
    WHERE id = ${req.v.params.id} AND user_id = ${req.user.id} RETURNING id`;
  if (!rows.count) throw notFound();
  res.json({ addresses: await addressesOf(req.user.id) });
});
r.delete('/addresses/:id', validate({ params: z.object({ id: zId }) }), async (req, res) => {
  await sql`DELETE FROM user_addresses WHERE id = ${req.v.params.id} AND user_id = ${req.user.id}`;
  res.json({ addresses: await addressesOf(req.user.id) });
});

// ——— المفضلة ———
// ——— "سجل الصيانة" ———
r.get('/history', async (req, res) => {
  res.json({ items: await historyItems(req.user.id) });
});
r.get('/history/shares', async (req, res) => {
  const rows = await sql`SELECT * FROM history_shares WHERE user_id = ${req.user.id} AND revoked_at IS NULL ORDER BY created_at DESC`;
  res.json({ shares: rows.map((s) => shareView(s, config.appUrl)) });
});
r.post('/history/shares', limits.write, validate({ body: z.object({ title: zText(2, 60), serviceIds: z.array(zId).max(30).optional() }) }), async (req, res) => {
  const s = await createShare(req.user.id, req.v.body);
  res.status(201).json({ share: shareView(s, config.appUrl) });
});
r.delete('/history/shares/:id', validate({ params: z.object({ id: zId }) }), async (req, res) => {
  const [s] = await sql`UPDATE history_shares SET revoked_at = now() WHERE id = ${req.v.params.id} AND user_id = ${req.user.id} AND revoked_at IS NULL RETURNING id`;
  if (!s) throw notFound();
  res.json({ ok: true });
});

// ——— إيقاف رسايل العروض من شركة ("ذكّر عملاءك") ———
r.get('/company-mute/:companyId', validate({ params: z.object({ companyId: zId }) }), async (req, res) => {
  res.json({ muted: !!(await one(sql`SELECT 1 FROM company_mutes WHERE company_id = ${req.v.params.companyId} AND user_id = ${req.user.id}`)) });
});
r.put('/company-mute/:companyId', validate({ params: z.object({ companyId: zId }), body: z.object({ muted: z.boolean() }) }), async (req, res) => {
  const { companyId } = req.v.params;
  if (req.v.body.muted) await sql`INSERT INTO company_mutes (company_id, user_id) SELECT ${companyId}, ${req.user.id} WHERE EXISTS (SELECT 1 FROM companies WHERE id = ${companyId}) ON CONFLICT DO NOTHING`;
  else await sql`DELETE FROM company_mutes WHERE company_id = ${companyId} AND user_id = ${req.user.id}`;
  res.json({ muted: req.v.body.muted });
});

// ——— "جيب عملاءك": عميل جديد سجّل من رابط شركة ← يتابعها + نقاط ترحيب (مرة وحدة، للحسابات الجديدة بس) ———
const INVITE_POINTS = 50;
const INVITE_POINTS_DAILY_PER_COMPANY = 20;
r.post('/company-invite', limits.write, validate({ body: z.object({ slug: z.string().trim().toLowerCase().max(40) }) }), async (req, res) => {
  if (req.user.role !== 'customer') throw forbidden();
  const out = await sql.begin(async (tx) => {
    const [u] = await tx`SELECT id, created_at, invited_by_company FROM users WHERE id = ${req.user.id} FOR UPDATE`;
    if (u.invited_by_company || new Date(u.created_at) < new Date(Date.now() - 7 * 86_400_000)) return { joined: false };
    const c = await one(tx`SELECT id, name, owner_id FROM companies WHERE slug = ${req.v.body.slug} AND status = 'verified'`);
    if (!c || c.owner_id === req.user.id) return { joined: false };
    await tx`UPDATE users SET invited_by_company = ${c.id} WHERE id = ${req.user.id}`;
    await tx`INSERT INTO favorites (user_id, company_id) VALUES (${req.user.id}, ${c.id}) ON CONFLICT DO NOTHING`;
    // حد يومي لكل شركة: ما تنفع الحسابات الوهمية من رابط وحد لجمع النقاط (المتابعة تتم عادي)
    const [{ n }] = await tx`SELECT COUNT(*)::int AS n FROM users WHERE invited_by_company = ${c.id} AND created_at > now() - interval '1 day'`;
    const points = n <= INVITE_POINTS_DAILY_PER_COMPANY ? INVITE_POINTS : 0;
    if (points) await tx`INSERT INTO loyalty_ledger (user_id, points, reason) VALUES (${req.user.id}, ${points}, 'company_invite')`;
    await notify(c.owner_id, 'company_invite_joined', { name: (req.user.name || '').split(' ')[0] }, '/company/grow', {}, tx);
    return { joined: true, company: c.name, points };
  });
  res.json(out);
});

// ——— التقرير الشهري بالإيميل (للعملاء) ———
r.get('/monthly-report', async (req, res) => {
  const [u] = await sql`SELECT monthly_report FROM users WHERE id = ${req.user.id}`;
  res.json({ enabled: u.monthly_report });
});
r.put('/monthly-report', validate({ body: z.object({ enabled: z.boolean() }) }), async (req, res) => {
  await sql`UPDATE users SET monthly_report = ${req.v.body.enabled} WHERE id = ${req.user.id}`;
  res.json({ enabled: req.v.body.enabled });
});

// ——— الدعم: محادثاتي مع إدارة فزعة ———
// ذاكرة مساعد فزعة: العميل يشوفها ويمسحها
r.get('/assistant-memory', async (req, res) => {
  res.json({ notes: await customerMemory(req.user.id) });
});
r.delete('/assistant-memory', async (req, res) => {
  await sql`DELETE FROM assistant_memory WHERE user_id = ${req.user.id}`;
  res.json({ ok: true });
});

r.get('/support', async (req, res) => {
  const rows = await sql`SELECT * FROM contact_messages WHERE user_id = ${req.user.id} ORDER BY updated_at DESC LIMIT 50`;
  res.json({ tickets: rows.map(ticketView) });
});
r.get('/support/:id', validate({ params: z.object({ id: zId }) }), async (req, res) => {
  const m = await one(sql`SELECT * FROM contact_messages WHERE id = ${req.v.params.id} AND user_id = ${req.user.id}`);
  if (!m) throw notFound();
  res.json({ ticket: ticketView(m), replies: await thread(m.id) });
});
r.post(
  '/support',
  limits.write,
  validate({ body: z.object({ category: z.enum(['request', 'payment', 'account', 'company', 'other']), subject: zText(3, 120), message: zText(10, 3000), requestRef: optional(z.string().regex(/^SL-[A-Z0-9]{8}$/)) }) }),
  async (req, res) => {
    const b = req.v.body;
    const u = await one(sql`SELECT name, email, phone FROM users WHERE id = ${req.user.id}`);
    // رقم الطلب لازم يكون من طلبات صاحب البلاغ (عميل أو شركته) — وإلا الإدارة تشوف طلب واحد ثاني كأنه طلبه
    if (b.requestRef && !(await one(sql`
      SELECT 1 FROM service_requests sr WHERE sr.ref = ${b.requestRef} AND (sr.customer_id = ${req.user.id}
        OR sr.company_id IN (SELECT id FROM companies WHERE owner_id = ${req.user.id} UNION SELECT company_id FROM company_members WHERE user_id = ${req.user.id}))`))) {
      throw new HttpError(422, 'validation_failed', { fields: { requestRef: 'not_found' } });
    }
    const [m] = await sql`
      INSERT INTO contact_messages (user_id, name, email, phone, subject, message, category, request_ref)
      VALUES (${req.user.id}, ${u.name}, ${u.email}, ${u.phone}, ${b.subject}, ${b.message}, ${b.category}, ${b.requestRef ?? null}) RETURNING id`;
    await notifyAdmins('contact_new', { subject: b.subject.slice(0, 80), name: u.name }, '/admin/messages').catch(() => {});
    res.status(201).json({ id: m.id });
  }
);
r.post('/support/:id/reply', limits.write, validate({ params: z.object({ id: zId }), body: z.object({ body: zText(1, 3000) }) }), async (req, res) => {
  await userReply(req.user, req.v.params.id, req.v.body.body);
  res.status(201).json({ ok: true });
});

// ——— رابط التقويم (لصاحب الشركة والفني): يضيفه في تقويم الجوال ويتحدث لحاله ———
r.get('/calendar-feed', async (req, res) => {
  if (!['company', 'staff'].includes(req.user.role)) throw forbidden();
  res.json({ url: await feedUrl(req.user.id) });
});
r.post('/calendar-feed/reset', limits.write, async (req, res) => {
  if (!['company', 'staff'].includes(req.user.role)) throw forbidden();
  res.json({ url: await feedUrl(req.user.id, { reset: true }) });
});

// ——— رصيد فزعة وبطاقات الهدايا ———
r.get('/wallet', async (req, res) => {
  res.json(await walletSummary(req.user.id));
});
r.post('/wallet/redeem', limits.redeem, validate({ body: z.object({ code: z.string().trim().min(6).max(30) }) }), async (req, res) => {
  res.json(await redeemGift(req.user.id, req.v.body.code));
});
r.post(
  '/gifts/checkout',
  limits.checkout,
  validate({ body: z.object({ amount: z.coerce.number().refine((n) => GIFT_AMOUNTS.includes(n)), recipientName: zText(2, 60), recipientEmail: optional(z.string().trim().toLowerCase().email().max(120)), message: zOptText(300) }) }),
  async (req, res) => {
    res.json(await createGiftCheckout(req.user, req.v.body));
  }
);
r.post('/gifts/sync', async (req, res) => {
  await syncGifts(req.user.id);
  res.json({ ok: true });
});

// ——— "فزعة بلس" (للعملاء) ———
r.get('/plus', async (req, res) => {
  res.json(await plusStatus(req.user.id));
});
r.post('/plus/checkout', limits.checkout, validate({ body: z.object({ period: z.enum(['monthly', 'yearly']) }) }), async (req, res) => {
  if (req.user.role !== 'customer') throw forbidden();
  res.json(await createPlusCheckout(req.user, req.v.body.period));
});
r.post('/plus/sync', async (req, res) => {
  await syncPlusPayments(req.user.id);
  res.json({ ok: true });
});

// ——— "بيتي": أجهزة العميل وتذكير الصيانة ———
const assetSchema = z.object({
  kind: z.enum(Object.keys(ASSET_KINDS)),
  label: zText(2, 60),
  brand: optional(zText(1, 60)),
  everyMonths: z.coerce.number().int().min(1).max(36),
  lastServiceOn: optional(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)),
});
r.get('/assets', async (req, res) => {
  const rows = await sql`SELECT * FROM home_assets WHERE user_id = ${req.user.id} ORDER BY created_at`;
  res.json({ assets: rows.map(assetView).sort((a, b) => (a.dueInDays ?? 9999) - (b.dueInDays ?? 9999)) });
});
r.post('/assets', limits.write, validate({ body: assetSchema }), async (req, res) => {
  const b = req.v.body;
  if (b.lastServiceOn && b.lastServiceOn > riyadhNow().date) throw new HttpError(422, 'validation_failed', { fields: { lastServiceOn: 'future' } });
  const [{ n }] = await sql`SELECT COUNT(*)::int AS n FROM home_assets WHERE user_id = ${req.user.id}`;
  if (n >= 30) throw new HttpError(409, 'too_many_assets');
  const [a] = await sql`
    INSERT INTO home_assets (user_id, kind, label, brand, every_months, last_service_on)
    VALUES (${req.user.id}, ${b.kind}, ${b.label}, ${b.brand}, ${b.everyMonths}, ${b.lastServiceOn}) RETURNING *`;
  res.status(201).json({ asset: assetView(a) });
});
r.post('/assets/:id/serviced', limits.write, validate({ params: z.object({ id: zId }) }), async (req, res) => {
  const [a] = await sql`UPDATE home_assets SET last_service_on = (now() AT TIME ZONE 'Asia/Riyadh')::date, updated_at = now() WHERE id = ${req.v.params.id} AND user_id = ${req.user.id} RETURNING *`;
  if (!a) throw notFound();
  res.json({ asset: assetView(a) });
});
r.delete('/assets/:id', validate({ params: z.object({ id: zId }) }), async (req, res) => {
  const del = await sql`DELETE FROM home_assets WHERE id = ${req.v.params.id} AND user_id = ${req.user.id} RETURNING id`;
  if (!del.count) throw notFound();
  res.status(204).end();
});

// ——— توثيق الهوية (الفنيين وأصحاب الحسابات المستقلة) ———
r.get('/identity', async (req, res) => {
  res.json({ identity: identityView(await one(sql`SELECT * FROM identity_checks WHERE user_id = ${req.user.id}`)) });
});
r.post('/identity', limits.upload, imageUpload({ field: 'photo', maxFiles: 1, maxSizeMb: 8 }), async (req, res) => {
  if (!['staff', 'company'].includes(req.user.role)) throw forbidden();
  if (!req.file) throw new HttpError(422, 'validation_failed', { fields: { photo: 'required' } });
  const current = (q) => one(q`SELECT status, storage_key, created_at FROM identity_checks WHERE user_id = ${req.user.id}`);
  const assertCanUpload = (cur) => {
    if (cur?.status === 'verified') throw new HttpError(409, 'identity_already_verified');
    // كل رفع يكلّف فحص ذكاء اصطناعي وتنبيه للإدارة: رفع جديد بعد 10 دقايق من اللي قبله بس
    if (cur?.status === 'pending' && Date.now() - new Date(cur.created_at).getTime() < 10 * 60_000) throw new HttpError(429, 'identity_wait');
  };
  assertCanUpload(await current(sql));
  const img = await saveImage(req.file.buffer, 'identity', { visibility: 'private', maxSize: 1800 });
  // رفعان بنفس اللحظة: كل واحد كان يحفظ صورة، وصورة الخاسر تبقى في التخزين للأبد — قفل صف المستخدم ثم الفحص من جديد
  const old = await sql
    .begin(async (tx) => {
      await tx`SELECT 1 FROM users WHERE id = ${req.user.id} FOR NO KEY UPDATE`;
      const cur = await current(tx);
      assertCanUpload(cur);
      await tx`
        INSERT INTO identity_checks (user_id, status, storage_key) VALUES (${req.user.id}, 'pending', ${img.key})
        ON CONFLICT (user_id) DO UPDATE SET status = 'pending', storage_key = EXCLUDED.storage_key, reason = NULL, method = NULL,
          decided_at = NULL, decided_by = NULL, created_at = now()`;
      return cur?.storage_key;
    })
    .catch(async (err) => {
      await dropIdentityPhoto(img.key);
      throw err;
    });
  await dropIdentityPhoto(old);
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
             (COUNT(*) OVER (PARTITION BY c.id))::int AS times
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

// «سنتك مع فزعة»: ملخص السنة للعميل
r.get('/year', requireAuth, validate({ query: z.object({ year: z.coerce.number().int().min(2024).max(2100).optional() }) }), async (req, res) => {
  res.json(await yearInReview(req.user.id, req.v.query.year ?? Number(riyadhNow().date.slice(0, 4))));
});

export default r;
