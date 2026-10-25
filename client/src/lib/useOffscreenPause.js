import { useEffect } from 'react';

/** الحركات المستمرة داخل العنصر توقف لما يطلع من الشاشة (توفير للجوال أثناء التمرير) — الصنف is-paused في index.css */
export function useOffscreenPause(ref) {
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return undefined;
    const io = new IntersectionObserver(([e]) => el.classList.toggle('is-paused', !e.isIntersecting), { threshold: 0.05 });
    io.observe(el);
    return () => io.disconnect();
  }, [ref]);
}
