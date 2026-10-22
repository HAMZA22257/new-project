// مقدمة الموقع: شعار فزعة وحده (#splash في index.html) ثم تظهر العناصر واحدًا تلو الآخر.
// الحركات في الصفحة تكون متوقفة حتى نضيف intro-done لحظة اختفاء الشعار (انظر index.css).
// ننتظر تحميل خط الموقع قبل إظهار الصفحة (بحد أقصى) حتى لا يظهر النص بخط مؤقت ثم يتبدل ويهتز.
// أقصر من قبل: الموقع يبان أسرع (الخطوط محلية وتصل عادة في أقل من نصف ثانية)
const MIN_MS = { full: 700, short: 250 };
const FONT_WAIT_MAX_MS = 1200;

function fontsReady() {
  if (!document.fonts?.load) return Promise.resolve();
  const sample = 'فزعة Fazaa';
  // خط الواجهة الحالية (العربي أو الإنجليزي) كما في متغيرات index.css
  const css = getComputedStyle(document.documentElement);
  // الخطان معًا: العربي للحروف العربية والإنجليزي للحروف والأرقام الإنجليزية (في الواجهتين)
  const families = [...new Set([css.getPropertyValue('--app-font').trim() || '"Rubik Variable"', css.getPropertyValue('--latin-font').trim() || '"Rubik Variable"'])];
  const loads = families.flatMap((family) => ['400', '700'].map((w) => document.fonts.load(`${w} 16px ${family}`, sample).catch(() => {})));
  return Promise.race([Promise.all(loads), new Promise((r) => setTimeout(r, FONT_WAIT_MAX_MS))]);
}

export async function playIntro() {
  const root = document.documentElement;
  const splash = document.getElementById('splash');
  const finish = () => {
    // بعد انتهاء المقدمة: النوافذ والعناصر الجديدة تتحرك بدون تأخير المقدمة
    setTimeout(() => root.removeAttribute('data-intro'), 1600);
  };
  if (!splash) {
    root.classList.add('intro-done');
    finish();
    return;
  }
  const mode = root.getAttribute('data-intro') === 'short' ? 'short' : 'full';
  await fontsReady();
  const wait = Math.max(0, MIN_MS[mode] - performance.now());
  setTimeout(() => {
    // ظهور العناصر يبدأ في نفس لحظة اختفاء الشعار (بدون فراغ بينهما)
    root.classList.add('intro-done');
    splash.classList.add('splash-done');
    try {
      sessionStorage.setItem('fazaa-intro', '1');
    } catch {
      /* التخزين غير متاح — تظهر المقدمة كاملة كل مرة */
    }
    setTimeout(() => splash.remove(), 600);
    finish();
  }, wait);
}
