import { config } from '../config.js';
import { HttpError } from '../lib/errors.js';
import { features } from '../services/settings.js';

// كل مسار محمي يتحقق من: 1) تسجيل الدخول 2) الدور 3) ملكية المورد (داخل المعالج) 4) صحة المدخلات (validate)

export function requireAuth(req, _res, next) {
  if (!req.user) return next(new HttpError(401, 'auth_required'));
  next();
}

export function requireRole(...roles) {
  const mw = (req, _res, next) => {
    if (!req.user) return next(new HttpError(401, 'auth_required'));
    if (!roles.includes(req.user.role)) return next(new HttpError(403, 'forbidden'));
    next();
  };
  mw.roles = roles;
  return mw;
}

export function requireVerifiedEmail(req, _res, next) {
  if (!req.user) return next(new HttpError(401, 'auth_required'));
  if (!req.user.emailVerified) return next(new HttpError(403, 'email_not_verified'));
  next();
}

/** لوحة الإدارة: دور admin + تحقق بخطوتين مفعّل */
export function requireAdmin(req, _res, next) {
  if (!req.user) return next(new HttpError(401, 'auth_required'));
  if (req.user.role !== 'admin') return next(new HttpError(403, 'forbidden'));
  if (config.adminRequireMfa && !req.user.totpEnabled) return next(new HttpError(403, 'mfa_setup_required'));
  next();
}
requireAdmin.roles = ['admin'];

/** مدة صلاحية تأكيد الهوية للعمليات الحساسة */
export const STEP_UP_MINUTES = 15;

/**
 * العمليات الحساسة (الفلوس، المستحقات، الحذف، ربط واتساب): لازم تحقق بخطوتين خلال آخر 15 دقيقة في نفس الجلسة.
 * حتى لو اتسرقت كوكي جلسة الإدارة، اللي سرقها مايقدرش يحرك فلوس من غير رمز التطبيق أو رمز البريد.
 */
export function requireRecentMfa(req, _res, next) {
  if (!req.user) return next(new HttpError(401, 'auth_required'));
  const at = req.sessionMfaAt ? new Date(req.sessionMfaAt).getTime() : 0;
  if (Date.now() - at > STEP_UP_MINUTES * 60_000) return next(new HttpError(403, 'reauth_required'));
  next();
}

/** إيقاف ميزة من لوحة الإدارة يوقفها في الخادم أيضًا (وليس إخفاءها في الواجهة فقط) */
export function requireFeature(name) {
  return async (_req, _res, next) => {
    const f = await features();
    if (!f[name]) return next(new HttpError(403, 'feature_disabled', { feature: name }));
    next();
  };
}
