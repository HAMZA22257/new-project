// بيانات أول فتح اللي يكتبها الخادم داخل الصفحة (الإعدادات + قائمة الخدمات) — انظر renderIndex في server/src/services/seo.js.
// بدونها (وضع التطوير أو صفحة محفوظة) الواجهة تطلبها من الخادم عادي.
function read() {
  try {
    const el = typeof document !== 'undefined' && document.getElementById('boot-data');
    return el ? JSON.parse(el.textContent) : {};
  } catch {
    return {};
  }
}
export const boot = read();
// وقت قراءتها (عشان React Query يعتبرها جديدة لمدة staleTime)
export const bootAt = Date.now();
