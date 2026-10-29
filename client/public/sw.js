// عامل خدمة فزعة (يعمل فقط في النسخة المرفوعة، وليس أثناء التطوير):
//   - يجعل الموقع قابلًا للتثبيت كتطبيق، ويسرّع الفتح بتخزين الملفات الثابتة (الصور والخطوط وملفات الواجهة).
//   - لا يخزن أبدًا أي بيانات من /api أو ملفات المستخدمين (/uploads، /files) — كل البيانات تأتي من الخادم مباشرة.
//   - بدون اتصال: تفتح آخر نسخة محفوظة من الواجهة بدل صفحة خطأ المتصفح.
//   - إشعارات الجوال (Web Push): يعرض الإشعار حتى والموقع مقفول، والضغط عليه يفتح الصفحة المعنية.
// في التطوير يُسجَّل بـ ?mode=push للإشعارات بس (بدون أي تخزين، حتى ما يتعارض مع التحديث الفوري للملفات).
const VERSION = 'fazaa-v5';
const PUSH_ONLY = new URL(self.location.href).searchParams.get('mode') === 'push';
const SHELL = ['/', '/offline.html', '/offline.css', '/offline.js', '/manifest.webmanifest', '/favicon.svg', '/brand/fazaa-logo.webp', '/brand/fazaa-logo-dark.webp', '/theme-init.js', '/splash.css'];

self.addEventListener('install', (event) => {
  if (PUSH_ONLY) {
    event.waitUntil(self.skipWaiting());
    return;
  }
  event.waitUntil(
    caches
      .open(VERSION)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

const PRIVATE = /^\/(api|uploads|files)(\/|$)/;
const STATIC = /^\/(assets|brand)\/|\.(woff2?|svg|png|webp|css|js)$/;

self.addEventListener('fetch', (event) => {
  if (PUSH_ONLY) return;
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // صور الموقع بصيغة AVIF (أخف بحوالي 30%) للمتصفحات اللي تدعمها، والرجوع لـ WebP لو ما توفرت
  if (url.origin === self.location.origin && /^\/uploads\/.+\.webp$/.test(url.pathname) && req.headers.get('accept')?.includes('image/avif')) {
    event.respondWith(
      fetch(url.pathname.replace(/\.webp$/, '.avif'))
        .then((res) => (res.ok ? res : fetch(req)))
        .catch(() => fetch(req))
    );
    return;
  }
  if (url.origin !== self.location.origin || PRIVATE.test(url.pathname)) return;

  // التنقل بين الصفحات: من الشبكة دائمًا، والنسخة المحفوظة فقط عند انقطاع الاتصال
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) caches.open(VERSION).then((c) => c.put('/', res.clone()));
          return res;
        })
        // بدون اتصال: الواجهة نفسها من آخر نسخة (وتعرض البيانات المحفوظة في الجهاز)، وإذا ما انحفظت صفحة "مفيش إنترنت"
        .catch(async () => (await caches.match('/')) || caches.match('/offline.html'))
    );
    return;
  }

  // الملفات الثابتة: من المخزن فورًا مع تحديثه في الخلفية
  if (STATIC.test(url.pathname)) {
    event.respondWith(
      caches.open(VERSION).then(async (cache) => {
        const cached = await cache.match(req);
        const network = fetch(req)
          .then((res) => {
            if (res.ok && res.type === 'basic') cache.put(req, res.clone());
            return res;
          })
          .catch(() => cached);
        return cached || network;
      })
    );
  }
});

// ——— إشعارات الجوال ———
self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : '' };
  }
  event.waitUntil(
    self.registration.showNotification(data.title || 'فزعة', {
      body: data.body || '',
      icon: '/brand/icon-192.png',
      badge: '/brand/icon-192.png',
      dir: 'rtl',
      lang: 'ar',
      tag: data.tag || undefined,
      renotify: !!data.tag,
      requireInteraction: !!data.urgent,
      data: { url: data.url || '/' },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || '/', self.location.origin);
  // روابط داخل الموقع فقط
  const url = target.origin === self.location.origin ? target.href : self.location.origin + '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const client of list) {
        if (client.url.startsWith(self.location.origin) && 'focus' in client) {
          return client.focus().then((c) => (c && 'navigate' in c ? c.navigate(url) : c));
        }
      }
      return self.clients.openWindow(url);
    })
  );
});
