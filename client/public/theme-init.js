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
    if (localStorage.getItem('salah_locale') === 'en') {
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
