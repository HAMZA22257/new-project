// ضوء خفيف يتبع المؤشر داخل البطاقات التي عليها الصنف spot (انظر .spot في index.css).
// مستمع واحد للصفحة كلها، ويحدّث مرة واحدة لكل إطار فقط — لا يعمل على شاشات اللمس.
// أثناء السكرول ما يحدّث (الماوس الواقف يعدّي على البطاقات) — بدون أي صنف على الصفحة، لأن تغيير صنف
// على <html> كان يخلي المتصفح يعيد حساب الصفحة كلها ويعلّق والجهاز مشغول (قسناها).
export function initSpotlight() {
  if (typeof window === 'undefined' || !window.matchMedia('(hover: hover)').matches) return;
  let frame = 0;
  let last = null;
  let scrolledAt = 0;
  window.addEventListener('scroll', () => (scrolledAt = performance.now()), { passive: true });
  document.addEventListener(
    'pointermove',
    (e) => {
      last = e;
      if (frame || performance.now() - scrolledAt < 150) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        // مربعات الخدمات الملوّنة ما فيها ضوء (انظر .bento-tile)
        const el = last.target instanceof Element ? last.target.closest('.spot:not(.bento-tile)') : null;
        if (!el) return;
        const r = el.getBoundingClientRect();
        el.style.setProperty('--mx', `${last.clientX - r.left}px`);
        el.style.setProperty('--my', `${last.clientY - r.top}px`);
      });
    },
    { passive: true }
  );
}
