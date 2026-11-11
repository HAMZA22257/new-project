import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cookieParser from 'cookie-parser';
import compression from 'compression';
import { config } from './config.js';
import { sql, one } from './db/index.js';
import { log } from './lib/logger.js';
import { pageMeta, renderIndex, indexTemplate, sitemapXml, robotsTxt, llmsTxt } from './services/seo.js';
import { defaultOgImage, companyOgImage } from './services/og.js';
import { securityHeaders, permissionsPolicy, csrfProtection, noStore, limits, requestId, requestLog } from './middleware/security.js';
import { loadSession } from './services/sessions.js';
import { errorHandler, notFoundApi } from './middleware/errors.js';
import { requireAdmin } from './middleware/auth.js';
import { HttpError } from './lib/errors.js';
import authRoutes from './routes/auth.js';
import meRoutes from './routes/me.js';
import requestRoutes from './routes/requests.js';
import orgRoutes from './routes/orgs.js';
import jobRoutes from './routes/jobs.js';
import questionRoutes from './routes/questions.js';
import dealRoutes from './routes/deals.js';
import companyRoutes from './routes/company.js';
import reportRoutes from './routes/reports.js';
import adminRoutes from './routes/admin.js';
import adminMarketRoutes from './routes/adminMarket.js';
import marketRoutes from './routes/market.js';
import marketSellerRoutes from './routes/marketSeller.js';
import publicRoutes, { publicSettings } from './routes/public.js';
import { getCatalog } from './services/catalog.js';
import paymentRoutes from './routes/payments.js';
import fileRoutes from './routes/files.js';
import staffRoutes from './routes/staff.js';
import { openApiDocument } from './openapi.js';
import { companyWidgetHtml } from './services/embed.js';
import { isIP } from 'node:net';
import { hmac, safeEqual } from './lib/crypto.js';
import { riyadhNow } from './lib/time.js';

// البنية: الواجهة ← API ← المصادقة والصلاحيات ← الخدمات (منطق العمل) ← قاعدة البيانات / التخزين / التكاملات
export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy);
  // خلف Cloudflare: عنوان الزائر الحقيقي يوصل في CF-Connecting-IP. نصدّقه بس لو الطلب معه السر اللي تضيفه قاعدة Cloudflare —
  // غير كذا أي أحد يكلّم الاستضافة مباشرة يزوّر عنوانه ويتخطى حدود المحاولات (الدخول، التسجيل، المساعد...)
  if (config.originSecret) {
    app.use((req, _res, next) => {
      const ip = req.get('cf-connecting-ip');
      if (ip && isIP(ip) && safeEqual(req.get('x-origin-auth'), config.originSecret)) Object.defineProperty(req, 'ip', { value: ip });
      next();
    });
  }
  app.use(requestId);
  app.use(securityHeaders);
  app.use(permissionsPolicy);
  // ضغط الردود (الصفحات والبيانات) — ملفات الواجهة لها نسخ مضغوطة جاهزة من وقت البناء وتنرسل كما هي
  app.use(compression({ threshold: 1024 }));

  // فحص الحياة (للمراقبة وموازن الأحمال)
  app.get('/healthz', (_req, res) => res.json({ ok: true }));
  app.get('/readyz', async (_req, res) => {
    try {
      await sql`SELECT 1`;
      res.json({ ok: true, db: 'up' });
    } catch {
      res.status(503).json({ ok: false, db: 'down' });
    }
  });

  // الصور العامة (شعارات ومعرض الأعمال) — WebP معاد ترميزها بأسماء عشوائية
  app.use('/uploads', fileRoutes);

  // ——— محركات البحث ومعاينات الروابط ———
  // ربط تطبيق أندرويد بالموقع (Digital Asset Links) — فاضي لين يتعبّى اسم الحزمة والبصمة
  app.get('/.well-known/assetlinks.json', (_req, res) => {
    const { package: pkg, sha256 } = config.androidApp;
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.json(pkg && sha256.length ? [{ relation: ['delegate_permission/common.handle_all_urls'], target: { namespace: 'android_app', package_name: pkg, sha256_cert_fingerprints: sha256 } }] : []);
  });
  // اسم-الشركة.الدومين ← /s/اسم-الشركة (على الدومين الرئيسي، عشان الدخول والطلبات تبقى بنفس المكان)
  const SUB_RESERVED = new Set(['www', 'api', 'app', 'admin', 'mail', 'static', 'cdn', 'm']);
  app.use(async (req, res, next) => {
    const root = config.siteRootDomain;
    const host = (req.hostname || '').toLowerCase();
    if (!root || host === root || !host.endsWith(`.${root}`)) return next();
    const sub = host.slice(0, -root.length - 1);
    if (SUB_RESERVED.has(sub) || !/^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/.test(sub)) return next();
    try {
      const c = await one(sql`SELECT slug FROM companies WHERE slug = ${sub} AND status = 'verified'`);
      res.redirect(302, c ? `${config.appUrl}/s/${c.slug}` : config.appUrl || '/');
    } catch (err) {
      next(err);
    }
  });
  app.get('/robots.txt', (_req, res) => res.type('text/plain; charset=utf-8').send(robotsTxt()));
  app.get('/llms.txt', limits.pages, async (_req, res, next) => {
    try {
      res.type('text/plain; charset=utf-8').set('Cache-Control', 'public, max-age=3600').send(await llmsTxt());
    } catch (err) {
      next(err);
    }
  });
  app.get('/sitemap.xml', limits.pages, async (_req, res, next) => {
    try {
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.type('application/xml').send(await sitemapXml());
    } catch (err) {
      next(err);
    }
  });
  app.get('/og/default.jpg', limits.pages, async (_req, res, next) => {
    try {
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.type('image/jpeg').send(await defaultOgImage());
    } catch (err) {
      next(err);
    }
  });
  app.get('/og/company/:slug.jpg', limits.pages, async (req, res, next) => {
    try {
      const company = await one(sql`
        SELECT * FROM companies c WHERE slug = ${String(req.params.slug).slice(0, 60)} AND status = 'verified'
          AND EXISTS (SELECT 1 FROM company_services cs WHERE cs.company_id = c.id)`);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.type('image/jpeg').send(company ? await companyOgImage(company) : await defaultOgImage());
    } catch (err) {
      next(err);
    }
  });

  // ويدجت الشركة لموقعها الخاص (iframe من أي موقع) — صفحة ثابتة بدون سكربت
  app.get('/embed/company/:slug', limits.search, async (req, res, next) => {
    try {
      const company = await one(sql`
        SELECT * FROM companies c WHERE slug = ${String(req.params.slug).slice(0, 60)} AND status = 'verified'
          AND EXISTS (SELECT 1 FROM company_services cs WHERE cs.company_id = c.id)`);
      res.removeHeader('X-Frame-Options');
      res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; frame-ancestors *; base-uri 'none'; form-action 'none'");
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      res.setHeader('Cache-Control', 'public, max-age=600');
      if (!company) return res.status(404).type('html').send('<!doctype html><meta charset="utf-8"><title>فزعة</title>');
      // نعدّ مرات ظهور الويدجت (زائر فريد يوميًا بدون تخزين IP)
      const day = riyadhNow().date;
      const visitor = hmac(`${day}|widget|${req.ip}|${req.get('user-agent') || ''}`).slice(0, 32);
      await sql`INSERT INTO company_events (company_id, day, type, visitor) VALUES (${company.id}, ${day}, 'widget', ${visitor}) ON CONFLICT DO NOTHING`;
      res.type('html').send(companyWidgetHtml(company, { theme: req.query.theme === 'dark' ? 'dark' : 'light' }));
    } catch (err) {
      next(err);
    }
  });

  // إشعارات بوابة الدفع: خادم لخادم (بدون كوكيز، لذلك خارج حماية CSRF) — التحقق الفعلي يتم من ميسّر نفسها
  app.use('/api/payments', requestLog, noStore, limits.webhook, express.json({ limit: '64kb' }), paymentRoutes);

  // ——— واجهة API ———
  const api = express.Router();
  api.use(requestLog);
  api.use(noStore);
  api.use(express.json({ limit: '64kb', strict: true }));
  api.use(cookieParser());
  api.use(csrfProtection);
  api.use(loadSession);
  api.use(limits.api);
  // الحساب غير المؤكد لا يستطيع تنفيذ أي إجراء حتى يؤكد بريده (يُسمح فقط بالتأكيد والملف الشخصي والتواصل)
  api.use((req, _res, next) => {
    if (!req.user || req.user.emailVerified || ['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    if (req.path.startsWith('/auth/') || ['/me', '/contact', '/assistant', '/vitals', '/client-errors'].includes(req.path)) return next();
    next(new HttpError(403, 'email_not_verified'));
  });

  // وصف كل نقاط الـ API (ومنها الإدارة): للإدارة بس — ما نعطي أي أحد خريطة جاهزة للموقع
  api.get('/docs/openapi.json', requireAdmin, (_req, res) => {
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.json(openApiDocument());
  });
  api.use('/auth', authRoutes);
  api.use('/me', meRoutes);
  api.use('/requests', requestRoutes);
  api.use('/orgs', orgRoutes);
  api.use('/jobs', jobRoutes);
  api.use('/questions', questionRoutes);
  api.use('/deals', dealRoutes);
  api.use('/company', companyRoutes);
  api.use('/staff', staffRoutes);
  api.use('/reports', reportRoutes);
  // فزعة ماركت (لوحة البائع قبل المسارات العامة للسوق، وإدارة السوق قبل باقي الإدارة)
  api.use('/market/seller', marketSellerRoutes);
  api.use('/market', marketRoutes);
  api.use('/admin/market', adminMarketRoutes);
  api.use('/admin', adminRoutes);
  api.use('/', publicRoutes);
  api.use(notFoundApi);
  app.use('/api', api);

  // ——— الواجهة الأمامية المبنية (React) ———
  const indexHtml = path.join(config.clientDist, 'index.html');
  if (fs.existsSync(indexHtml)) {
    // نسخ Brotli/gzip جاهزة من وقت البناء (أعلى ضغط، بدون تكلفة على الخادم)
    const assetsDir = path.join(config.clientDist, 'assets');
    app.use('/assets', (req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') return next();
      let file;
      try {
        file = path.resolve(assetsDir, '.' + decodeURIComponent(req.path));
      } catch {
        return next();
      }
      if (!file.startsWith(assetsDir + path.sep)) return next();
      const accepted = String(req.get('accept-encoding') || '')
        .split(',')
        .map((p) => p.trim().split(';')[0].toLowerCase());
      res.append('Vary', 'Accept-Encoding');
      for (const [encoding, ext] of [['br', '.br'], ['gzip', '.gz']]) {
        if (!accepted.includes(encoding) || !fs.existsSync(file + ext)) continue;
        res.setHeader('Content-Encoding', encoding);
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        res.type(path.extname(file));
        // dotfiles: allow — المسار اتأكدنا إنه داخل assets، ومجلد المشروع نفسه ممكن يكون فيه مجلد يبدأ بنقطة
        return res.sendFile(file + ext, { dotfiles: 'allow' }, (err) => {
          if (!err || res.headersSent) return;
          // الملف المضغوط اختفى بين الفحص والإرسال: نكمّل للملف العادي بدل خطأ 500
          res.removeHeader('Content-Encoding');
          next();
        });
      }
      next();
    });
    app.use(
      express.static(config.clientDist, {
        index: false,
        redirect: false,
        setHeaders(res, filePath) {
          const isAsset = filePath.includes(`${path.sep}assets${path.sep}`);
          const name = path.basename(filePath);
          // عامل الخدمة وملفات البداية تُفحص دائمًا (حتى تصل التحديثات فورًا لمن ثبّت التطبيق)
          const alwaysFresh = name === 'sw.js' || name === 'manifest.webmanifest' || name === 'theme-init.js' || name === 'splash.css';
          res.setHeader('Cache-Control', isAsset ? 'public, max-age=31536000, immutable' : alwaysFresh ? 'no-cache' : 'public, max-age=3600');
          if (name === 'sw.js') res.setHeader('Service-Worker-Allowed', '/');
        },
      })
    );
    // ملف قديم من نسخة سابقة (بعد تحديث الموقع) يرجع 404 مو صفحة HTML — عشان الواجهة تعرف وتعيد التحميل
    app.use('/assets', (_req, res) => res.status(404).type('text/plain').send('Not found'));
    app.use(limits.pages, async (req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') return next();
      if (req.path.startsWith('/api/') || req.path.startsWith('/uploads/')) return next();
      res.setHeader('Cache-Control', 'no-cache');
      // عنوان ووصف ومعاينة كل صفحة تُكتب في الصفحة من الخادم (محركات البحث وواتساب لا تشغّل JavaScript)
      try {
        const meta = await pageMeta(req.path);
        // أول فتح أخف: الإعدادات وقائمة الخدمات داخل الصفحة (بدل طلبين وإعادة رسم بعد ما توصل)
        const boot = await Promise.all([publicSettings(), getCatalog()]).then(([settings, catalog]) => ({ settings, catalog })).catch(() => null);
        res.status(meta.notFound ? 404 : 200).type('html').send(renderIndex(indexTemplate(indexHtml), { ...meta, path: meta.canonical || req.path, boot }));
      } catch (err) {
        log.error('page meta failed', { path: req.path, err });
        res.sendFile(indexHtml, { dotfiles: 'allow' });
      }
    });
  } else if (!config.isTest) {
    app.get('/', (_req, res) =>
      res.type('text/plain; charset=utf-8').send('Fazaa API is running. In development open http://localhost:5173 — or run "npm run build" to serve the web app here.')
    );
  }

  app.use(errorHandler);
  return app;
}
