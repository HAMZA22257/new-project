// حركات الظهور أثناء التمرير: كل قسم (وكل بطاقة داخل الشبكات) يتحرك لحظة ما يوصل له المستخدم،
// وليس كل الصفحة مرة وحدة عند فتحها. يضيف الصنف in-view للعنصر عند دخوله الشاشة (انظر index.css).
//   [data-reveal]        قسم كامل يظهر بنعومة
//   .reveal-items > *    كل عنصر في الشبكة لوحده (مع فارق بسيط بين الأعمدة عبر --i)
//   [data-animate]       حاوية تبدأ حركاتها الداخلية (رسوم بيانية، أشرطة...) عند الوصول لها
const SELECTOR = '[data-reveal], .reveal-items > *, [data-animate]';

export function initReveal() {
  if (typeof window === 'undefined') return;
  const root = document.documentElement;
  // بدون الدعم: يظهر المحتوى مباشرة بدون حركة (لا نخفي شيئًا)
  if (!('IntersectionObserver' in window) || !('MutationObserver' in window)) return;
  root.classList.add('reveal-on');

  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        e.target.classList.add('in-view');
        io.unobserve(e.target);
      }
    },
    { rootMargin: '0px 0px -10% 0px', threshold: 0.06 }
  );

  const seen = new WeakSet();
  const scan = (node) => {
    if (!(node instanceof Element)) return;
    const found = node.matches(SELECTOR) ? [node] : [];
    found.push(...node.querySelectorAll(SELECTOR));
    for (const el of found) {
      if (seen.has(el)) continue;
      seen.add(el);
      io.observe(el);
    }
  };

  const start = () => {
    scan(document.body);
    new MutationObserver((mutations) => {
      for (const m of mutations) m.addedNodes.forEach(scan);
    }).observe(document.body, { childList: true, subtree: true });
  };

  // نبدأ بعد اختفاء شعار البداية، حتى الأقسام الظاهرة أول ما تفتح الصفحة تتحرك قدام عين المستخدم
  if (root.classList.contains('intro-done')) start();
  else {
    const wait = new MutationObserver(() => {
      if (!root.classList.contains('intro-done')) return;
      wait.disconnect();
      start();
    });
    wait.observe(root, { attributes: true, attributeFilter: ['class'] });
  }
}
