import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

// كل الإعدادات والأسرار تأتي من متغيرات البيئة فقط (أو ملف .env محلي غير مرفوع للمستودع).
// لا تُخزن أي كلمة مرور أو مفتاح API في قاعدة البيانات أو في كود الواجهة.

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const SERVER_ROOT = path.resolve(__dirname, '..');

const envFile = path.join(SERVER_ROOT, '.env');
if (fs.existsSync(envFile) && !process.env.FAZAA_SKIP_ENV_FILE) {
  process.loadEnvFile(envFile);
}

const env = process.env;
const isProd = env.NODE_ENV === 'production';
const isTest = env.NODE_ENV === 'test';

function resolvePath(p, fallback) {
  const value = p || fallback;
  return path.isAbsolute(value) ? value : path.resolve(SERVER_ROOT, value);
}

function bool(v, fallback) {
  if (v === undefined || v === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(String(v).toLowerCase());
}

function int(v, fallback) {
  const n = Number.parseInt(v, 10);
  return Number.isFinite(n) ? n : fallback;
}

function list(v) {
  return String(v || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

const dataDir = resolvePath(env.DATA_DIR, './data');
fs.mkdirSync(dataDir, { recursive: true });

// في التطوير فقط: مفتاح سري يُنشأ تلقائيًا ويُحفظ محليًا. في الإنتاج إلزامي من البيئة.
function loadSecret() {
  if (env.SECRET_KEY) return env.SECRET_KEY;
  if (isProd) return '';
  const file = path.join(dataDir, '.dev-secret');
  if (fs.existsSync(file)) return fs.readFileSync(file, 'utf8').trim();
  const generated = crypto.randomBytes(48).toString('base64url');
  fs.writeFileSync(file, generated, { mode: 0o600 });
  return generated;
}

// في التطوير: إن لم يُحدد DATABASE_URL نستخدم قاعدة PostgreSQL المحلية التي يشغلها scripts/local-db.js
function loadDatabaseUrl() {
  if (env.DATABASE_URL) return env.DATABASE_URL;
  if (isProd) return '';
  const file = path.join(dataDir, '.local-db-url');
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim() : '';
}

// على Render يُضبط RENDER_EXTERNAL_URL تلقائيًا (https://NAME.onrender.com) — يُستخدم إن لم يُحدد APP_URL (مثل قبل ربط الدومين)
const hostUrl = (env.RENDER_EXTERNAL_URL || '').replace(/\/+$/, '');
const appUrl = (env.APP_URL || hostUrl || (isProd ? '' : 'http://localhost:5173')).replace(/\/+$/, '');
const apiPublicUrl = (env.API_PUBLIC_URL || appUrl).replace(/\/+$/, '');

export const config = {
  isProd,
  isTest,
  env: env.NODE_ENV || 'development',
  port: int(env.PORT, 4000),
  host: env.HOST || (isProd ? '0.0.0.0' : '127.0.0.1'),
  appUrl,
  // العنوان الذي تصل منه خوادم الدفع إلى الـ API (إشعارات ميسّر)
  apiPublicUrl,
  allowedOrigins: Array.from(
    new Set(
      [appUrl, hostUrl, ...list(env.EXTRA_ORIGINS)]
        .filter(Boolean)
        .map((s) => s.replace(/\/+$/, ''))
        .concat(isProd ? [] : ['http://localhost:5173', 'http://127.0.0.1:5173', 'http://localhost:4000', 'http://127.0.0.1:4000'])
    )
  ),
  trustProxy: int(env.TRUST_PROXY, 0),
  // خلف Cloudflare: سر تضيفه قاعدة هناك على كل طلب (ترويسة X-Origin-Auth) — الطلب اللي معه نصدّق عنوان الزائر اللي يرسله Cloudflare (deploy/CLOUDFLARE-AR.md)
  originSecret: env.ORIGIN_SECRET || '',
  secretKey: loadSecret(),
  dataDir,
  clientDist: resolvePath(env.CLIENT_DIST, '../client/dist'),
  logLevel: env.LOG_LEVEL || (isTest ? 'error' : 'info'),

  database: {
    url: loadDatabaseUrl(),
    poolMax: int(env.DATABASE_POOL_MAX, 10),
    // أي استعلام ياخذ أكثر من كذا يتلغى (ما يعلّق الموقع كله)، والمعاملة المفتوحة بدون شغل تنقفل
    statementTimeoutMs: int(env.DATABASE_STATEMENT_TIMEOUT_MS, 15_000),
    idleTxTimeoutMs: int(env.DATABASE_IDLE_TX_TIMEOUT_MS, 60_000),
    // require = يجب أن يكون الاتصال مشفرًا (مزودو PostgreSQL المُدارة)
    ssl: env.DATABASE_SSL || (isProd ? 'prefer' : 'disable'),
  },

  storage: {
    driver: env.STORAGE_DRIVER || 'local',
    localDir: resolvePath(env.STORAGE_DIR, path.join(dataDir, 'storage')),
    s3: {
      bucket: env.S3_BUCKET || '',
      region: env.S3_REGION || 'auto',
      endpoint: env.S3_ENDPOINT || '',
      accessKeyId: env.S3_ACCESS_KEY_ID || '',
      secretAccessKey: env.S3_SECRET_ACCESS_KEY || '',
      forcePathStyle: bool(env.S3_FORCE_PATH_STYLE, false),
    },
  },

  session: {
    rememberDays: int(env.SESSION_REMEMBER_DAYS, 30),
    shortHours: int(env.SESSION_SHORT_HOURS, 12),
    idleDays: int(env.SESSION_IDLE_DAYS, 14),
    adminHours: int(env.SESSION_ADMIN_HOURS, 8),
    // تدوير رمز الجلسة دوريًا (يحد من عمر أي رمز مسروق)
    rotateMinutes: int(env.SESSION_ROTATE_MINUTES, 60),
  },

  adminRequireMfa: isProd ? true : bool(env.ADMIN_REQUIRE_MFA, true),
  emailDomainCheck: isTest ? false : bool(env.EMAIL_DOMAIN_CHECK, true),
  // كشف التقييمات الوهمية (في الاختبارات كل الحسابات جديدة، فنطفيه إلا لو طلبه الاختبار)
  fakeReviewChecks: bool(env.FAKE_REVIEW_CHECKS, !isTest),
  // فيديو تعريف الشركة ينشر للزوار بدون فحص آلي — موقوف افتراضيًا (شغّال في الاختبارات)
  companyIntroVideo: bool(env.COMPANY_INTRO_VIDEO, isTest),
  runJobs: bool(env.RUN_JOBS, !isTest),

  smtp: {
    host: env.SMTP_HOST || '',
    port: int(env.SMTP_PORT, 587),
    secure: bool(env.SMTP_SECURE, false),
    user: env.SMTP_USER || '',
    pass: env.SMTP_PASS || '',
    from: env.SMTP_FROM || 'فزعة <no-reply@localhost>',
  },
  // في التطوير فقط: طباعة الرسائل في نافذة الخادم بدل إرسالها (مرفوض في الإنتاج)
  devMailLog: !isProd && !isTest && bool(env.DEV_MAIL_LOG, true),

  sms: {
    provider: env.SMS_PROVIDER || '',
    token: env.SMS_TOKEN || '',
    sender: env.SMS_SENDER || '',
    accountSid: env.SMS_ACCOUNT_SID || '',
  },
  devSmsLog: !isProd && !isTest && bool(env.DEV_SMS_LOG, true),

  // رموز التحقق عبر واتساب (WhatsApp Business Platform — Cloud API من Meta). المفاتيح في متغيرات البيئة فقط.
  // القالب: قالب "مصادقة" (Authentication) معتمد من Meta فيه زر "نسخ الرمز".
  whatsapp: {
    token: env.WHATSAPP_TOKEN || '',
    phoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID || '',
    template: env.WHATSAPP_TEMPLATE || 'fazaa_code',
    language: env.WHATSAPP_TEMPLATE_LANG || 'ar',
    // في الاختبارات فقط يمكن توجيهه لخادم وهمي محلي
    apiBase: ((isTest && env.WHATSAPP_API_BASE) || `https://graph.facebook.com/${env.WHATSAPP_API_VERSION || 'v23.0'}`).replace(/\/+$/, ''),
  },

  // ربط رقم واتساب المالك كجهاز مرتبط (QR من لوحة الإدارة) لاستقبال رسائل توثيق الشركات تلقائيًا.
  // نسخة واحدة فقط من الخادم يجب أن تشغّله؛ WHATSAPP_LINK=false يوقفه (مثلًا في نسخ إضافية خلف موازن أحمال).
  whatsappLink: {
    enabled: !isTest && bool(env.WHATSAPP_LINK, true),
  },

  phoneCodesDailyLimit: Math.max(1, int(env.PHONE_CODES_DAILY_LIMIT, 300)),
  // إيميلات يطلبها زائر بدون دخول (استرجاع كلمة المرور، إعادة رمز التأكيد) في اليوم للموقع كله: تحمي حصة الإرسال
  anonEmailsDailyLimit: Math.max(1, int(env.ANON_EMAILS_DAILY_LIMIT, isTest ? 100000 : 500)),
  // نسخة تجريبية (staging): محركات البحث ما تفهرسها (robots.txt يمنع الكل + ترويسة X-Robots-Tag)
  noindex: bool(env.SITE_NOINDEX, false),
  // أقصى رموز باليوم لنفس الرقم من كل الشركات (يحمي صاحب الرقم من الإزعاج). مرتفع في الاختبارات لأن كل شركة اختبار تستخدم نفس الرقم
  phoneCodesPerNumber: Math.max(1, int(env.PHONE_CODES_PER_NUMBER, isTest ? 1000 : 3)),

  wathq: {
    apiKey: env.WATHQ_API_KEY || '',
    baseUrl: (env.WATHQ_BASE_URL || 'https://api.wathq.sa/v5/commercialregistration').replace(/\/+$/, ''),
    dailyLimit: Math.max(1, int(env.WATHQ_DAILY_LIMIT, 30)),
    costSar: 5,
  },

  moyasar: {
    secretKey: env.MOYASAR_SECRET_KEY || '',
    webhookSecret: env.MOYASAR_WEBHOOK_SECRET || '',
    apiBase: (isTest && env.MOYASAR_API_BASE) || 'https://api.moyasar.com/v1',
  },

  // حماية النماذج من البرامج الآلية (Cloudflare Turnstile المجاني). بدون المفتاحين تبقى مطفية.
  turnstile: {
    siteKey: env.TURNSTILE_SITE_KEY || '',
    secretKey: env.TURNSTILE_SECRET_KEY || '',
    apiBase: ((isTest && env.TURNSTILE_API_BASE) || 'https://challenges.cloudflare.com').replace(/\/+$/, ''),
  },

  // رفض كلمات المرور اللي تسرّبت في اختراقات سابقة (Have I Been Pwned: نرسل 5 خانات من البصمة بس). متوقف في الاختبارات.
  pwned: {
    enabled: bool(env.PWNED_CHECK, !isTest),
    apiBase: ((isTest && env.PWNED_API_BASE) || 'https://api.pwnedpasswords.com').replace(/\/+$/, ''),
  },

  // رفع النسخ الاحتياطية يوميًا لمخزن سحابي خاص (Cloudflare R2 أو S3). يحتاج BACKUP_S3_BUCKET؛ الباقي ياخذه من S3_* لو ما انحدد.
  backupOffsite: {
    bucket: env.BACKUP_S3_BUCKET || '',
    prefix: (env.BACKUP_S3_PREFIX || 'fazaa-backups').replace(/^\/+|\/+$/g, ''),
    region: env.BACKUP_S3_REGION || env.S3_REGION || 'auto',
    endpoint: env.BACKUP_S3_ENDPOINT || env.S3_ENDPOINT || '',
    accessKeyId: env.BACKUP_S3_ACCESS_KEY_ID || env.S3_ACCESS_KEY_ID || '',
    secretAccessKey: env.BACKUP_S3_SECRET_ACCESS_KEY || env.S3_SECRET_ACCESS_KEY || '',
    forcePathStyle: bool(env.BACKUP_S3_FORCE_PATH_STYLE ?? env.S3_FORCE_PATH_STYLE, false),
    // مفتاح تشفير النسخ قبل الرفع (لازم، 24 حرف على الأقل). احفظه في مكان ثاني: لو ضاع ما تنقرا النسخ السحابية
    encryptionKey: env.BACKUP_ENCRYPTION_KEY || '',
  },

  // تسجيل الدخول بحساب جوجل (OpenID Connect). المفاتيح من Google Cloud Console فقط في متغيرات البيئة.
  google: {
    clientId: env.GOOGLE_CLIENT_ID || '',
    // رابط التجربة (SHARE-FAZAA): التسجيل بالإيميل يفضل مفتوح جنب جوجل عشان الجربين ما يقفوش لو اللينك مش متسجل عند جوجل
    trialEmailSignup: !!env.FAZAA_EMAIL_SIGNUP,
    clientSecret: env.GOOGLE_CLIENT_SECRET || '',
    authUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
    // في الاختبارات فقط يمكن توجيهه لخادم وهمي محلي
    tokenUrl: (isTest && env.GOOGLE_TOKEN_URL) || 'https://oauth2.googleapis.com/token',
  },

  // "مساعد فزعة": يشتغل بدون مفتاح (فهم الكلمات + الأسئلة الشائعة)، ومع مفتاح Claude يفهم أي صياغة
  // موقع كل شركة برابط فرعي (اسم-الشركة.fazaaapp.com) — يتحول لصفحتها الخاصة. يحتاج سجل DNS عام (*.الدومين)
  siteRootDomain: (env.SITE_ROOT_DOMAIN || (() => {
    try {
      return new URL(appUrl).hostname.replace(/^www\./, '');
    } catch {
      return '';
    }
  })()).toLowerCase(),
  // تطبيق أندرويد (Google Play عن طريق PWABuilder): اسم الحزمة وبصمة التوقيع — يربط التطبيق بالموقع (يفتح بدون شريط المتصفح)
  androidApp: {
    package: (env.ANDROID_APP_PACKAGE || '').trim(),
    sha256: (env.ANDROID_APP_SHA256 || '').split(',').map((s) => s.trim().toUpperCase()).filter((s) => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(s)),
  },
  ai: {
    apiKey: isTest ? env.AI_TEST_KEY || '' : env.ANTHROPIC_API_KEY || '',
    model: env.AI_MODEL || 'claude-opus-5-5',
    // الاختبارات فقط: خادم Claude وهمي محلي
    baseUrl: (isTest && env.AI_TEST_BASE_URL) || '',
    // بديل مجاني لما ما فيه مفتاح Claude: أي خدمة بواجهة OpenAI — Groq افتراضيًا، بنفس مفتاح البصمات (STT_API_KEY)
    free: {
      apiKey: isTest
        ? env.FREE_AI_TEST_KEY || ''
        : env.FREE_AI_API_KEY || (!env.FREE_AI_BASE_URL && /groq\.com/.test(env.STT_BASE_URL || 'groq.com') ? env.STT_API_KEY || '' : ''),
      baseUrl: ((isTest && env.FREE_AI_TEST_BASE_URL) || env.FREE_AI_BASE_URL || 'https://api.groq.com/openai/v1').replace(/\/+$/, ''),
      model: env.FREE_AI_MODEL || 'qwen/qwen3.8-27b',
      // للصور («صوّر المشكلة»): موديل ثاني اختياري — الأساسي (qwen) يشوف الصور أصلًا
      visionModel: env.FREE_AI_VISION_MODEL || '',
    },
  },
  // تفريغ البصمات لنص (المساعد يفهم الصوت): أي خدمة بنفس واجهة OpenAI — Groq افتراضيًا (مجاني للبداية)
  stt: {
    apiKey: isTest ? env.STT_TEST_KEY || '' : env.STT_API_KEY || '',
    baseUrl: (env.STT_BASE_URL || 'https://api.groq.com/openai/v1').replace(/\/+$/, ''),
    model: env.STT_MODEL || 'whisper-large-v3-turbo',
  },

  clamav: {
    host: env.CLAMAV_HOST || '',
    port: int(env.CLAMAV_PORT, 3310),
    // إن كان الفحص مُعدًا وتعذر الوصول له: نرفض الرفع (true) أو نقبله بحالة "لم يُفحص" (false)
    failClosed: bool(env.CLAMAV_FAIL_CLOSED, true),
  },
};

export function assertProductionConfig() {
  if (!config.isProd) return;
  const problems = [];
  if (!config.secretKey || config.secretKey.length < 32) problems.push('SECRET_KEY missing or shorter than 32 characters');
  if (!config.appUrl.startsWith('https://')) problems.push('APP_URL must start with https:// in production');
  if (!config.database.url) problems.push('DATABASE_URL is required in production');
  if (config.storage.driver === 's3') {
    const s = config.storage.s3;
    if (!s.bucket || !s.accessKeyId || !s.secretAccessKey) problems.push('S3_BUCKET / S3_ACCESS_KEY_ID / S3_SECRET_ACCESS_KEY are required for STORAGE_DRIVER=s3');
  } else if (config.storage.driver !== 'local') {
    problems.push('STORAGE_DRIVER must be "local" or "s3"');
  }
  if (config.backupOffsite.bucket && config.backupOffsite.encryptionKey.length < 24) problems.push('BACKUP_ENCRYPTION_KEY (at least 24 characters) is required when BACKUP_S3_BUCKET is set');
  if (config.moyasar.secretKey && !config.moyasar.webhookSecret) problems.push('MOYASAR_WEBHOOK_SECRET is required when MOYASAR_SECRET_KEY is set');
  if (config.originSecret && config.originSecret.length < 24) problems.push('ORIGIN_SECRET must be at least 24 characters');
  if (!config.trustProxy) {
    // تحذير فقط: خلف Render/Railway/Nginx بدون TRUST_PROXY يرى الخادم عنوان الوسيط لكل الزوار فتشترك حدود المحاولات بينهم
    console.warn('[fazaa] TRUST_PROXY is 0 — behind a hosting proxy (Render, Railway, Nginx) set TRUST_PROXY=1 so rate limits use the real visitor IP.');
  }
  if (!config.turnstile.siteKey || !config.turnstile.secretKey) {
    // تحذير: بدون مفاتيح Turnstile التسجيل والدخول واسترجاع كلمة المرور محمية بحدود العنوان بس (السكربتات تقدر تكثّر العناوين)
    console.warn('[fazaa] Turnstile is off — set TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY so sign-up, login and password reset are protected from bots.');
  }
  if (problems.length) {
    console.error('\n[fazaa] Production configuration is incomplete:\n - ' + problems.join('\n - ') + '\n');
    process.exit(1);
  }
}
