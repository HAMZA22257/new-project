import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { createLogger, defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// وقت البناء: نسخة Brotli (أعلى ضغط) و gzip من كل ملف — الخادم يرسلها جاهزة بدل ما يضغط مع كل زيارة
function precompress() {
  return {
    name: 'fazaa-precompress',
    apply: 'build',
    writeBundle(options, bundle) {
      for (const file of Object.keys(bundle)) {
        if (!/\.(js|css|svg|json|html|txt)$/.test(file)) continue;
        const full = path.join(options.dir, file);
        const data = fs.readFileSync(full);
        if (data.length < 1024) continue;
        fs.writeFileSync(full + '.br', zlib.brotliCompressSync(data, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: data.length } }));
        fs.writeFileSync(full + '.gz', zlib.gzipSync(data, { level: 9 }));
      }
    },
  };
}

// خط Rubik (العربي واللاتيني) يبدأ ينزل مع الصفحة نفسها، بدل ما يكتشفه المتصفح بعد ما يقرا التنسيقات —
// كذا ما تنحسب الصفحة كلها مرة ثانية لما يوصل الخط متأخر (أول فتح أخف والجهاز مشغول)
function preloadFonts() {
  return {
    name: 'fazaa-preload-fonts',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html, ctx) {
        const fonts = Object.keys(ctx.bundle || {}).filter((f) => /rubik-(arabic|latin)-wght-normal-[\w-]+\.woff2$/.test(f));
        const tags = fonts.map((f) => `<link rel="preload" href="/${f}" as="font" type="font/woff2" crossorigin>`).join('\n    ');
        return tags ? html.replace('</head>', `    ${tags}\n  </head>`) : html;
      },
    },
  };
}

// ملف من ملفات أول فتح؟ (البداية تستورده مباشرة أو عن طريق غيره، مو عند الحاجة)
function inFirstLoad(id, ctx, seen = new Set()) {
  if (seen.has(id)) return false;
  seen.add(id);
  const m = ctx.getModuleInfo(id);
  return !!m && (m.isEntry || m.importers.some((p) => inFirstLoad(p, ctx, seen)));
}

// FAZAA_API_TARGET: لتوجيه نسخة تطوير ثانية لخادم آخر (مثل بيئة عرض مؤقتة) — الافتراضي خادم المشروع على 4000
const API = process.env.FAZAA_API_TARGET || 'http://127.0.0.1:4000';

// الخادم لسه يقوم (أو يعيد تشغيله بعد تعديل): بدل سيل أخطاء ECONNREFUSED في النافذة نرد 503 هادئ
// والموقع يعيد المحاولة لحاله — ونطبع سطر واحد واضح كل 15 ثانية بالكثير
const DOWN = new Set(['ECONNREFUSED', 'ECONNRESET', 'ECONNABORTED', 'EPIPE']);
let lastDownNote = 0;
const logger = createLogger();
const logError = logger.error.bind(logger);
logger.error = (msg, opts) => {
  if (DOWN.has(opts?.error?.code)) {
    if (Date.now() - lastDownNote > 15000) {
      lastDownNote = Date.now();
      logger.warn('waiting for the server to be ready (it starts or restarts in a few seconds)...', { timestamp: true });
    }
    return;
  }
  logError(msg, opts);
};
const toApi = {
  target: API,
  changeOrigin: false,
  configure(proxy) {
    proxy.on('error', (err, _req, res) => {
      if (!DOWN.has(err.code) || !res || !('req' in res) || res.headersSent || res.writableEnded) return;
      res.writeHead(503, { 'Content-Type': 'application/json; charset=utf-8', 'Retry-After': '2' });
      res.end(JSON.stringify({ error: 'الخادم يجهز الحين، ثواني وارجع حاول' }));
    });
  },
};

// في وضع التطوير: الواجهة على 5173 وطلبات /api و /uploads تُمرر للخادم على 4000 (نفس المصدر للكوكيز)
export default defineConfig({
  customLogger: logger,
  plugins: [react(), tailwindcss(), precompress(), preloadFonts()],
  // وضع التطوير أسرع في أول فتح: المكتبات تُجهَّز كلها عند التشغيل (بدل اكتشافها أثناء التصفح وإعادة تحميل الصفحة فجأة)،
  // وملفات الواجهة تُحضَّر مسبقًا في الخلفية فلا ينتظر المتصفح تحويلها عند أول زيارة لكل صفحة
  optimizeDeps: {
    entries: ['index.html', 'src/**/*.jsx'],
    include: ['react', 'react-dom', 'react-dom/client', 'react-router-dom', '@tanstack/react-query', 'lucide-react', 'leaflet'],
  },
  server: {
    port: 5173,
    strictPort: true,
    warmup: { clientFiles: ['./src/main.jsx', './src/App.jsx', './src/pages/**/*.jsx', './src/components/**/*.jsx'] },
    proxy: {
      '/api': { ...toApi },
      '/uploads': { ...toApi },
      // ويدجت الشركة وصور المعاينة وخريطة الموقع تجي من الخادم
      '/embed': { ...toApi },
      '/og': { ...toApi },
      '/sitemap.xml': { ...toApi },
    },
  },
  // START-FAZAA.bat يفتح النسخة المبنية (vite preview) على نفس الرابط، وطلبات /api تروح للخادم بنفس الطريقة
  preview: {
    port: 5173,
    strictPort: true,
    // رابط التجربة المؤقت من SHARE-FAZAA.bat (Cloudflare Tunnel)
    allowedHosts: ['.trycloudflare.com'],
  },
  build: {
    sourcemap: false,
    chunkSizeWarningLimit: 700,
    // المكتبات الأساسية في ملفات لحالها: تتخزن في متصفح الزائر وما تنزل من جديد كل ما تغير كود الموقع
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler|react-router|react-router-dom|cookie|set-cookie-parser)[\\/]/, priority: 2 },
            { name: 'query', test: /node_modules[\\/]@tanstack[\\/]/, priority: 1 },
            // باقي أول فتح (الأيقونات والأدوات الصغيرة) في ملف واحد: عشرات الملفات الصغيرة تنضغط أسوأ وتزيد الطلبات
            { name: (id, ctx) => (/\.(jsx?|mjs)$/.test(id) && inFirstLoad(id, ctx) ? 'core' : null), priority: 0 },
          ],
        },
      },
    },
  },
  // اختبارات الواجهة (Vitest + متصفح محاكى): npm test --prefix client
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.js'],
    include: ['src/**/*.test.{js,jsx}'],
  },
});
