import crypto from 'node:crypto';
import helmet from 'helmet';
import { rateLimit, ipKeyGenerator } from 'express-rate-limit';
import { config } from '../config.js';
import { sql } from '../db/index.js';
import { COOKIE } from '../services/sessions.js';
import { randomToken, safeEqual } from '../lib/crypto.js';
import { HttpError } from '../lib/errors.js';
import { log } from '../lib/logger.js';
import { recordSlow, SLOW_MS } from '../services/performance.js';

// ——— ترويسات الأمان (CSP و HSTS وغيرها) ———
export const securityHeaders = helmet({
  contentSecurityPolicy: {
    useDefaults: false,
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'"],
      // tile.openstreetmap.org: صور خريطة الشركات في صفحة البحث فقط (لا تُرسل أي بيانات مستخدم)
      imgSrc: ["'self'", 'data:', 'blob:', 'https://tile.openstreetmap.org'],
      // data: أجزاء الخطوط الصغيرة (اللي يختارها المدير من المظهر) تنبني مضمّنة داخل ملف التنسيق
      fontSrc: ["'self'", 'data:'],
      connectSrc: ["'self'"],
      // blob: تشغيل البصمات في المحادثة (تنجاب بالصلاحية وبعدين تشتغل من الذاكرة)
      mediaSrc: ["'self'", 'blob:'],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"],
      frameAncestors: ["'none'"],
      ...(config.isProd ? { upgradeInsecureRequests: [] } : {}),
    },
  },
  crossOriginEmbedderPolicy: false,
  crossOriginResourcePolicy: { policy: 'same-origin' },
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  strictTransportSecurity: config.isProd ? { maxAge: 63072000, includeSubDomains: true, preload: true } : false,
});

export function permissionsPolicy(_req, res, next) {
  res.setHeader('Permissions-Policy', 'geolocation=(self), camera=(), microphone=(self), payment=(), usb=(), accelerometer=(), gyroscope=(), magnetometer=(), display-capture=(), browsing-topics=()');
  next();
}

/** رقم تعريف لكل طلب (يظهر في السجلات وفي الرد لتتبع المشاكل) */
export function requestId(req, res, next) {
  const incoming = req.get('x-request-id');
  req.id = incoming && /^[A-Za-z0-9-]{8,64}$/.test(incoming) ? incoming : crypto.randomUUID();
  res.setHeader('X-Request-Id', req.id);
  next();
}

/** سجل لكل طلب API (بدون محتوى الطلب أو الكوكيز) */
export function requestLog(req, res, next) {
  const start = process.hrtime.bigint();
  res.on('finish', () => {
    const ms = Number(process.hrtime.bigint() - start) / 1e6;
    const meta = { id: req.id, method: req.method, path: req.originalUrl.split('?')[0], status: res.statusCode, ms: Math.round(ms), user: req.user?.id };
    if (ms >= SLOW_MS) recordSlow(req, Math.round(ms));
    if (res.statusCode >= 500) log.error('request', meta);
    else if (res.statusCode >= 400 || ms > 2000) log.warn('request', meta);
    else log.debug('request', meta);
  });
  next();
}

// ——— الحماية من CSRF ———
// 1) رمز في كوكي + نفس الرمز في الترويسة X-CSRF-Token (Double Submit)
// 2) رفض الطلبات القادمة من مواقع أخرى عبر Origin و Sec-Fetch-Site
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export function csrfProtection(req, res, next) {
  let token = req.cookies?.[COOKIE.csrf];
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) {
    token = randomToken(32);
    res.cookie(COOKIE.csrf, token, { httpOnly: false, secure: config.isProd, sameSite: 'strict', path: '/' });
    if (SAFE_METHODS.has(req.method)) req.cookies[COOKIE.csrf] = token;
    else return next(new HttpError(403, 'csrf_failed'));
  }
  req.csrfToken = token;
  if (SAFE_METHODS.has(req.method)) return next();

  const site = req.get('sec-fetch-site');
  if (site && site !== 'same-origin' && site !== 'none') return next(new HttpError(403, 'csrf_failed'));

  const origin = req.get('origin');
  if (origin && !config.allowedOrigins.includes(origin)) return next(new HttpError(403, 'csrf_failed'));

  const header = req.get('x-csrf-token');
  if (!header || !safeEqual(header, token)) return next(new HttpError(403, 'csrf_failed'));
  next();
}

export function noStore(_req, res, next) {
  res.setHeader('Cache-Control', 'no-store');
  next();
}

// ——— تحديد معدل الطلبات ———
/** مخزن مشترك في PostgreSQL: يعمل الحد بشكل صحيح حتى مع عدة نسخ من الخادم */
class PostgresStore {
  constructor(name) {
    this.prefix = `${name}:`;
    this.localKeys = false;
  }
  init(options) {
    this.windowMs = options.windowMs;
  }
  async increment(key) {
    const [row] = await sql`
      INSERT INTO rate_limits (key, hits, reset_at)
      VALUES (${this.prefix + key}, 1, now() + make_interval(secs => ${this.windowMs / 1000}))
      ON CONFLICT (key) DO UPDATE SET
        hits = CASE WHEN rate_limits.reset_at <= now() THEN 1 ELSE rate_limits.hits + 1 END,
        reset_at = CASE WHEN rate_limits.reset_at <= now() THEN EXCLUDED.reset_at ELSE rate_limits.reset_at END
      RETURNING hits, reset_at`;
    return { totalHits: row.hits, resetTime: row.reset_at };
  }
  async decrement(key) {
    await sql`UPDATE rate_limits SET hits = GREATEST(hits - 1, 0) WHERE key = ${this.prefix + key}`;
  }
  async resetKey(key) {
    await sql`DELETE FROM rate_limits WHERE key = ${this.prefix + key}`;
  }
}

// في الاختبارات تُرفع الحدود (عدا اختبار تحديد المعدل نفسه الذي يضبط RATE_LIMIT_FACTOR=1)
const factor = Number(process.env.RATE_LIMIT_FACTOR || (config.isTest ? 1000 : 1));

function limiter(name, { windowMs, limit, byUser = false, shared = false, code = 'too_many_requests' }) {
  return rateLimit({
    windowMs,
    limit: Math.max(1, Math.round(limit * factor)),
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    store: shared ? new PostgresStore(name) : undefined,
    passOnStoreError: false,
    // req.ip يكون فاضي لو الزائر قفل الاتصال قبل ما نوصل للطلب — بدونه المكتبة تطيح بخطأ 500
    keyGenerator: (req) => (byUser && req.user ? `u:${req.user.id}` : ipKeyGenerator(req.ip || req.socket?.remoteAddress || '0.0.0.0')),
    handler: (_req, res, _next, options) => {
      res.status(429).json({ error: { code, retryAfter: Math.ceil(options.windowMs / 1000) } });
    },
  });
}

const MIN = 60_000;
export const limits = {
  // عامة (في الذاكرة لكل نسخة — سريعة)
  api: limiter('api', { windowMs: 15 * MIN, limit: 900 }),
  search: limiter('search', { windowMs: MIN, limit: 120 }),
  // الصفحات العامة خارج /api (صفحة الموقع، صور المعاينة، خريطة الموقع): كل وحدة تكلّف استعلام أو رسم صورة
  pages: limiter('pages', { windowMs: MIN, limit: 300 }),
  // الصفحات العامة خارج /api (صفحة الموقع، صور المعاينة، خريطة الموقع): كل وحدة تكلّف استعلام أو رسم صورة
  pages: limiter('pages', { windowMs: MIN, limit: 300 }),
  events: limiter('events', { windowMs: 5 * MIN, limit: 200 }),
  admin: limiter('admin', { windowMs: 15 * MIN, limit: 1500, byUser: true }),
  // حساسة (مشتركة عبر PostgreSQL)
  login: limiter('login', { windowMs: 15 * MIN, limit: 20, shared: true }),
  mfa: limiter('mfa', { windowMs: 15 * MIN, limit: 15, shared: true }),
  register: limiter('register', { windowMs: 60 * MIN, limit: 10, shared: true }),
  passwordReset: limiter('reset', { windowMs: 60 * MIN, limit: 6, shared: true }),
  emailResend: limiter('resend', { windowMs: 60 * MIN, limit: 5, byUser: true, shared: true }),
  otp: limiter('otp', { windowMs: 60 * MIN, limit: 6, byUser: true, shared: true }),
  write: limiter('write', { windowMs: 60 * MIN, limit: 60, byUser: true, shared: true }),
  redeem: limiter('redeem', { windowMs: 60 * MIN, limit: 15, byUser: true, shared: true }),
  upload: limiter('upload', { windowMs: 60 * MIN, limit: 60, byUser: true, shared: true }),
  report: limiter('report', { windowMs: 24 * 60 * MIN, limit: 10, byUser: true, shared: true }),
  contact: limiter('contact', { windowMs: 60 * MIN, limit: 5, shared: true }),
  // تقارير أخطاء المتصفح (عداد مستقل عشان ما تاكل حصة نموذج التواصل)
  // صور المساعد (تحليل الصور أغلى): 10 بالساعة
  // حفظ مسودة الطلب أثناء الكتابة
  drafts: limiter('drafts', { windowMs: 60 * MIN, limit: 120, byUser: true }),
  assistantPhoto: limiter('assistant-photo', { windowMs: 60 * MIN, limit: 10, shared: true }),
  assistantVoice: limiter('assistant-voice', { windowMs: 60 * MIN, limit: 30, shared: true }),
  assistant: limiter('assistant', { windowMs: 10 * MIN, limit: 40, shared: true }),
  // موقع الفني المباشر: تحديث كل ~20 ثانية
  liveLocation: limiter('live-loc', { windowMs: MIN, limit: 12, byUser: true }),
  vitals: limiter('vitals', { windowMs: 10 * MIN, limit: 30, shared: true }),
  clientErrors: limiter('client-err', { windowMs: 60 * MIN, limit: 30, shared: true }),
  checkout: limiter('checkout', { windowMs: 60 * MIN, limit: 10, byUser: true, shared: true }),
  webhook: limiter('webhook', { windowMs: 5 * MIN, limit: 300 }),
  // فزعة ماركت
  marketMessage: limiter('mkt-msg', { windowMs: 10 * MIN, limit: 40, byUser: true, shared: true }),
  marketOrder: limiter('mkt-order', { windowMs: 60 * MIN, limit: 30, byUser: true, shared: true }),
  marketWrite: limiter('mkt-write', { windowMs: 60 * MIN, limit: 200, byUser: true, shared: true }),
};
