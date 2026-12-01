// يُطبَّق قبل ظهور الصفحة حتى لا تومض بشكل خاطئ:
//   1) الوضع الليلي أو النهاري (الاختيار محفوظ في هذا المتصفح؛ وبدونه نتبع إعداد الجهاز)
//   2) لغة الواجهة واتجاهها (حتى تظهر شاشة البداية بالاتجاه الصحيح)
//   3) شاشة البداية: أطول في أول زيارة، وأقصر عند إعادة تحميل الصفحة
(function () {
  var root = document.documentElement;
  try {
    var saved = localStorage.getItem('fazaa-theme');
    var dark = saved === 'dark' || (saved !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    root.setAttribute('data-theme', dark ? 'dark' : 'light');
  } catch (e) {
    root.setAttribute('data-theme', 'light');
  }
  try {
    if (localStorage.getItem('fazaa_locale') === 'en') {
      root.lang = 'en';
      root.dir = 'ltr';
    }
  } catch (e) {
    /* بدون تخزين: العربية افتراضيًا */
  }
  try {
    // الشعار الكامل في الرئيسية بس: اللي جاي من رابط شركة أو خدمة يوصل لصفحته أسرع
    var quick = sessionStorage.getItem('fazaa-intro') || location.pathname !== '/';
    root.setAttribute('data-intro', quick ? 'short' : 'full');
  } catch (e) {
    root.setAttribute('data-intro', 'full');
  }
})();

// حارس الشاشة البيضاء: لو الموقع ما اشتغل خلال 15 ثانية (فُتح والخادم لسه يقوم، أو نسخة قديمة محفوظة
// تطلب ملفات انحذفت، أو ملف ما نزل على نت ضعيف) نمسح النسخة المحفوظة ونعيد التحميل مرة وحدة تلقائيًا،
// وبعدها نعرض زر «حاول مرة ثانية» بدل شاشة فاضية.
(function () {
  var root = document.documentElement;
  var KEY = 'fazaa-boot-retry';
  var started = function () {
    var app = document.getElementById('root');
    return root.classList.contains('intro-done') || (app && app.children.length > 0);
  };
  var clearCaches = function () {
    var jobs = [];
    try {
      if (window.caches) jobs.push(caches.keys().then(function (ks) { return Promise.all(ks.map(function (k) { return caches.delete(k); })); }));
      if (navigator.serviceWorker) jobs.push(navigator.serviceWorker.getRegistrations().then(function (rs) { return Promise.all(rs.map(function (r) { return r.update().catch(function () {}); })); }));
    } catch (e) {}
    return Promise.all(jobs).catch(function () {});
  };
  var showRetry = function () {
    var splash = document.getElementById('splash');
    if (!splash || document.getElementById('boot-retry')) return;
    var en = root.lang === 'en';
    var box = document.createElement('div');
    box.id = 'boot-retry';
    box.setAttribute('role', 'alert');
    box.innerHTML = '<p></p><button type="button"></button>';
    box.firstChild.textContent = en ? 'The site is taking longer than usual to open.' : 'الموقع أخذ وقت أطول من العادة عشان يفتح.';
    box.lastChild.textContent = en ? 'Try again' : 'حاول مرة ثانية';
    box.lastChild.onclick = function () { clearCaches().then(function () { location.reload(); }); };
    splash.removeAttribute('aria-hidden');
    splash.appendChild(box);
  };
  var fail = function () {
    if (started()) return;
    var tried = false;
    try { tried = sessionStorage.getItem(KEY) === '1'; sessionStorage.setItem(KEY, '1'); } catch (e) { tried = true; }
    if (tried) return showRetry();
    clearCaches().then(function () { location.reload(); });
  };
  // ملف أساسي من الموقع ما نزل (سكربت أو تنسيق): نحاول على طول بدل ما ننتظر
  window.addEventListener('error', function (e) {
    var t = e.target;
    if (t && (t.tagName === 'SCRIPT' || (t.tagName === 'LINK' && t.rel === 'stylesheet')) && !started()) setTimeout(fail, 1500);
  }, true);
  setTimeout(fail, 15000);
  // اشتغل الموقع: نرجّع محاولة إعادة التحميل التلقائية لحالها للمرة الجاية
  var ok = setInterval(function () {
    if (!started()) return;
    clearInterval(ok);
    try { sessionStorage.removeItem(KEY); } catch (e) {}
  }, 1000);
})();
