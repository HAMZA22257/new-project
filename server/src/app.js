import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cookieParser from 'cookie-parser';
import { config } from './config.js';
import { sql } from './db/index.js';
import { securityHeaders, permissionsPolicy, csrfProtection, noStore, limits, requestId, requestLog } from './middleware/security.js';
import { loadSession } from './services/sessions.js';
import { errorHandler, notFoundApi } from './middleware/errors.js';
import { HttpError } from './lib/errors.js';
import authRoutes from './routes/auth.js';
import meRoutes from './routes/me.js';
import requestRoutes from './routes/requests.js';
import companyRoutes from './routes/company.js';
import reportRoutes from './routes/reports.js';
import adminRoutes from './routes/admin.js';
import adminMarketRoutes from './routes/adminMarket.js';
import marketRoutes from './routes/market.js';
import marketSellerRoutes from './routes/marketSeller.js';
import publicRoutes from './routes/public.js';
import paymentRoutes from './routes/payments.js';
import fileRoutes from './routes/files.js';
import { openApiDocument } from './openapi.js';

// البنية: الواجهة ← API ← المصادقة والصلاحيات ← الخدمات (منطق العمل) ← قاعدة البيانات / التخزين / التكاملات
export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy);
  app.use(requestId);
  app.use(securityHeaders);
  app.use(permissionsPolicy);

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
    if (req.path.startsWith('/auth/') || req.path === '/me' || req.path === '/contact') return next();
    next(new HttpError(403, 'email_not_verified'));
  });

  api.get('/docs/openapi.json', (_req, res) => {
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.json(openApiDocument());
  });
  api.use('/auth', authRoutes);
  api.use('/me', meRoutes);
  api.use('/requests', requestRoutes);
  api.use('/company', companyRoutes);
  api.use('/reports', reportRoutes);
  // صلّح Market (لوحة البائع قبل المسارات العامة للسوق، وإدارة السوق قبل باقي الإدارة)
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
    app.use(
      express.static(config.clientDist, {
        index: false,
        redirect: false,
        setHeaders(res, filePath) {
          const isAsset = filePath.includes(`${path.sep}assets${path.sep}`);
          res.setHeader('Cache-Control', isAsset ? 'public, max-age=31536000, immutable' : 'public, max-age=3600');
        },
      })
    );
    app.use((req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') return next();
      if (req.path.startsWith('/api/') || req.path.startsWith('/uploads/')) return next();
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(indexHtml);
    });
  } else if (!config.isTest) {
    app.get('/', (_req, res) =>
      res.type('text/plain; charset=utf-8').send('Sallah API is running. In development open http://localhost:5173 — or run "npm run build" to serve the web app here.')
    );
  }

  app.use(errorHandler);
  return app;
}
