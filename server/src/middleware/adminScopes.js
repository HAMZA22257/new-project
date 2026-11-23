import { HttpError } from '../lib/errors.js';

/*
  صلاحيات مساعدين الإدارة: كل قسم في لوحة الإدارة له صلاحية، والمساعد يدخل بس الأقسام اللي عطاه إياها الصاحب.
  الصاحب (admin_scopes فاضي) يدخل كل شي. الأقسام الحساسة (المستخدمين، التكاملات، النسخ الاحتياطي، السجلات، التصدير، المساعدين) للصاحب بس.
*/
export const ADMIN_SCOPES = ['support', 'moderation', 'companies', 'finance', 'content'];

const SCOPE_OF = {
  messages: 'support',
  requests: 'support',
  reviews: 'moderation',
  reports: 'moderation',
  'chat-flags': 'moderation',
  identity: 'moderation',
  gallery: 'moderation',
  offerings: 'moderation',
  companies: 'companies',
  'cr-disputes': 'companies',
  billing: 'finance',
  coupons: 'finance',
  'customer-coupons': 'finance',
  'company-coupons': 'finance',
  revenue: 'finance',
  plans: 'finance',
  payments: 'finance',
  subscriptions: 'finance',
  site: 'content',
  articles: 'content',
  'campaign-pages': 'content',
  catalog: 'content',
  categories: 'content',
  services: 'content',
  types: 'content',
  cities: 'content',
  areas: 'content',
  assistant: 'content',
};
// لوحات المتابعة: لأي مساعد
const OPEN = new Set(['', 'stats', 'insights', 'funnel', 'coverage', 'performance', 'notification-types', 'search', 'pulse']);

export const isOwner = (user) => user?.role === 'admin' && !user.adminScopes;

/** صفحات الطلب والصفقة والمحادثة خارج لوحة الإدارة: المساعد يدخلها بصلاحية قسمها فقط */
export const adminCan = (user, scope) => user?.role === 'admin' && (!user.adminScopes || user.adminScopes.includes(scope));

/** للوحة الإدارة الرئيسية */
export function requireAdminScope(req, _res, next) {
  const scopes = req.user?.adminScopes;
  if (!scopes) return next();
  const seg = req.path.split('/')[1] || '';
  if (OPEN.has(seg)) return next();
  const need = SCOPE_OF[seg];
  if (need && scopes.includes(need)) return next();
  next(new HttpError(403, 'admin_scope'));
}

/** إدارة فزعة ماركت: الإعلانات = مراجعة، والباقي (طلبات، مستحقات، نزاعات) = مالية */
export function requireMarketScope(req, _res, next) {
  const scopes = req.user?.adminScopes;
  if (!scopes) return next();
  // Express يطابق المسارات بدون حساسية للحروف، فنقارن بحروف صغيرة وإلا مرّ /Listings على أنه «مالية»
  const seg = (req.path.split('/')[1] || '').toLowerCase();
  const need = ['listings', 'reports', 'wanted'].includes(seg) ? 'moderation' : 'finance';
  if (scopes.includes(need)) return next();
  next(new HttpError(403, 'admin_scope'));
}

export function requireOwner(req, _res, next) {
  if (!isOwner(req.user)) return next(new HttpError(403, 'admin_scope'));
  next();
}
