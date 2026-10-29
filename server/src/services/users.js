import { sql, one } from '../db/index.js';
import { config } from '../config.js';
import { emailStatus } from '../integrations/email.js';
import { publicUrl } from '../integrations/storage.js';

/** بيانات المستخدم التي تُرسل للواجهة (بدون أي بيانات سرية) */
export async function userPayload(userId) {
  const u = await one(sql`
    SELECT id, name, email, phone, role, email_verified_at, totp_enabled, locale, created_at, avatar, google_sub, last_login_at, business_kind, plus_until, admin_scopes FROM users WHERE id = ${userId}`);
  if (!u) return null;
  const company =
    u.role === 'company' ? await one(sql`SELECT id, slug, name, status, logo, cr_number, city_id FROM companies WHERE owner_id = ${u.id}`) : null;
  // حساب الفني: الشركة اللي يشتغل معها
  const team =
    u.role === 'staff'
      ? await one(sql`SELECT c.id, c.slug, c.name, c.logo, m.title FROM company_members m JOIN companies c ON c.id = m.company_id WHERE m.user_id = ${u.id}`)
      : null;
  const [{ n: unread }] = await sql`SELECT COUNT(*)::int AS n FROM notifications WHERE user_id = ${u.id} AND read_at IS NULL`;
  let verification;
  if (!u.email_verified_at) {
    const code = await one(sql`SELECT created_at, delivered FROM email_codes WHERE user_id = ${u.id} ORDER BY id DESC LIMIT 1`);
    // emailMode = dev-log تعني أن البريد غير مُعد على هذا الجهاز (التطوير فقط): الرمز يُطبع في نافذة الخادم ولا يصل للبريد
    const emailMode = emailStatus().mode;
    verification = code
      ? {
          sentAt: code.created_at,
          delivered: code.delivered && emailMode !== 'dev-log',
          emailMode,
          resendIn: Math.max(0, Math.ceil((60_000 - (Date.now() - code.created_at.getTime())) / 1000)),
        }
      : { sentAt: null, delivered: false, emailMode, resendIn: 0 };
  }
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    phone: u.phone,
    role: u.role,
    emailVerified: !!u.email_verified_at,
    verification,
    totpEnabled: u.totp_enabled,
    mfaSetupRequired: u.role === 'admin' && config.adminRequireMfa && !u.totp_enabled,
    locale: u.locale,
    createdAt: u.created_at,
    lastLoginAt: u.last_login_at,
    googleSignIn: !!u.google_sub,
    // صورة الحساب: اللي رفعها المستخدم، وإلا شعار الشركة (لحساب الشركة والفني)
    avatar: publicUrl(u.avatar) || publicUrl(company?.logo) || publicUrl(team?.logo) || null,
    hasOwnAvatar: !!u.avatar,
    // business = منشأة، individual = فني مستقل (من الملف لو انعمل، وإلا من اختيار التسجيل)
    businessKind: company?.kind || u.business_kind || null,
    company: company ? { id: company.id, slug: company.slug, name: company.name, status: company.status, kind: company.kind, crNumber: company.cr_number, cityId: company.city_id } : null,
    team: team ? { id: team.id, slug: team.slug, name: team.name, title: team.title } : null,
    unreadNotifications: unread,
    // "فزعة بلس" (للعملاء)
    plusUntil: u.plus_until && u.plus_until > new Date() ? u.plus_until : null,
    adminScopes: u.role === 'admin' ? u.admin_scopes || null : null,
  };
}
