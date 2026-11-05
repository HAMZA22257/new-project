import { useEffect, useRef, useState } from 'react';
import { formatNumber } from '../lib/format.js';

const canAnimate = () => typeof IntersectionObserver !== 'undefined' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** رقم حقيقي يعدّ من الصفر لحظة ظهوره على الشاشة */
export function CountUp({ value, locale, duration = 1100 }) {
  const ref = useRef(null);
  const [shown, setShown] = useState(() => (canAnimate() ? 0 : value));

  useEffect(() => {
    const el = ref.current;
    if (!el || !value || !canAnimate()) {
      setShown(value);
      return undefined;
    }
    let frame;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        io.disconnect();
        const t0 = performance.now();
        const tick = (t) => {
          const p = Math.min(1, (t - t0) / duration);
          setShown(Math.round(value * (1 - (1 - p) ** 3)));
          if (p < 1) frame = requestAnimationFrame(tick);
        };
        frame = requestAnimationFrame(tick);
      },
      { threshold: 0.5 }
    );
    io.observe(el);
    return () => {
      io.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [value, duration]);

  return (
    <span ref={ref} className="tabular-nums">
      {formatNumber(shown, locale)}
    </span>
  );
}
