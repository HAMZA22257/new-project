import { sql, one } from '../db/index.js';
import { deviceLabel } from './devices.js';

/*
  "حمّل نسخة من بياناتك" (حق الاطلاع في نظام حماية البيانات الشخصية):
  ملف JSON فيه كل بيانات المستخدم — بدون أي أسرار (كلمة المرور، رموز التحقق، مفاتيح الجلسات).
*/

const iso = (d) => (d ? new Date(d).toISOString() : null);

export async function exportUserData(userId) {
  const u = await one(sql`SELECT id, name, email, phone, role, locale, created_at, last_login_at, email_verified_at, google_sub FROM users WHERE id = ${userId}`);
  const [addresses, favorites, alerts, marketAlerts, requests, messages, reviews, notifications, devices, logins, orders] = await Promise.all([
    sql`SELECT a.label, a.kind, ci.name_ar AS city, ar.name_ar AS area, a.district, a.address, a.short_address, a.lat, a.lng, a.created_at
        FROM user_addresses a LEFT JOIN cities ci ON ci.id = a.city_id LEFT JOIN areas ar ON ar.id = a.area_id WHERE a.user_id = ${userId} ORDER BY a.id`,
    sql`SELECT c.name AS company, f.created_at FROM favorites f JOIN companies c ON c.id = f.company_id WHERE f.user_id = ${userId} ORDER BY f.created_at`,
    sql`SELECT s.name_ar AS service, ci.name_ar AS city, a.created_at FROM service_alerts a JOIN services s ON s.id = a.service_id LEFT JOIN cities ci ON ci.id = a.city_id WHERE a.user_id = ${userId}`,
    sql`SELECT * FROM market_saved_searches WHERE user_id = ${userId}`,
    sql`SELECT sr.ref, s.name_ar AS service, c.name AS company, sr.status, sr.details, ci.name_ar AS city, sr.district, sr.address, sr.contact_phone,
               sr.budget, sr.quote_amount, sr.appointment_date, sr.appointment_time, sr.created_at, sr.completed_at
        FROM service_requests sr JOIN services s ON s.id = sr.service_id JOIN companies c ON c.id = sr.company_id LEFT JOIN cities ci ON ci.id = sr.city_id
        WHERE sr.customer_id = ${userId} ORDER BY sr.created_at`,
    sql`SELECT sr.ref, m.body, (m.image_key IS NOT NULL) AS photo, (m.lat IS NOT NULL) AS location, (m.voice_key IS NOT NULL) AS voice, (m.video_key IS NOT NULL) AS video, m.created_at
        FROM request_messages m JOIN service_requests sr ON sr.id = m.request_id WHERE m.sender_id = ${userId} ORDER BY m.created_at`,
    sql`SELECT c.name AS company, rv.rating, rv.quality, rv.punctuality, rv.conduct, rv.value, rv.comment, rv.reply, rv.created_at
        FROM reviews rv JOIN companies c ON c.id = rv.company_id WHERE rv.customer_id = ${userId} ORDER BY rv.created_at`,
    sql`SELECT type, data, link, read_at, created_at FROM notifications WHERE user_id = ${userId} ORDER BY id DESC LIMIT 500`,
    sql`SELECT label, first_seen, last_seen FROM user_devices WHERE user_id = ${userId} ORDER BY last_seen DESC`,
    sql`SELECT created_at, ip, user_agent FROM audit_logs WHERE actor_id = ${userId} AND action = 'auth.login' ORDER BY id DESC LIMIT 100`,
    sql`SELECT ref, status, total_halalas, created_at FROM market_orders WHERE buyer_id = ${userId} ORDER BY created_at`,
  ]);
  const company = u.role === 'company'
    ? await one(sql`
        SELECT c.name, c.slug, c.cr_number, c.cr_legal_name, c.vat_number, c.description, c.phone, c.whatsapp, c.email, c.website, c.address,
               ci.name_ar AS city, c.status, c.created_at, c.verified_at
        FROM companies c LEFT JOIN cities ci ON ci.id = c.city_id WHERE c.owner_id = ${userId}`)
    : null;

  return {
    exportedAt: new Date().toISOString(),
    about: 'نسخة من بياناتك في فزعة — Your Fazaa data',
    account: {
      name: u.name,
      email: u.email,
      phone: u.phone,
      role: u.role,
      language: u.locale,
      signedUpAt: iso(u.created_at),
      emailVerifiedAt: iso(u.email_verified_at),
      lastSignInAt: iso(u.last_login_at),
      googleSignIn: !!u.google_sub,
    },
    company,
    addresses,
    savedCompanies: favorites,
    serviceAlerts: alerts,
    marketAlerts: marketAlerts.map(({ user_id: _u, ...rest }) => rest),
    requests,
    messagesYouSent: messages,
    reviewsYouWrote: reviews,
    notifications,
    knownDevices: devices,
    signIns: logins.map((l) => ({ at: iso(l.created_at), ip: l.ip, device: deviceLabel(l.user_agent) })),
    marketOrders: orders.map((o) => ({ ref: o.ref, status: o.status, totalSar: o.total_halalas / 100, createdAt: iso(o.created_at) })),
  };
}
