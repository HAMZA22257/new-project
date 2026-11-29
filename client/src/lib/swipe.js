import { useRef } from 'react';

/** اتجاه السحبة: 1 = القسم التالي، -1 = اللي قبله، 0 = مو سحبة بالعرض. في العربي التالي على اليسار فتسحب لليمين */
export function swipeStep(dx, dy, rtl) {
  if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.5) return 0;
  return dx > 0 === rtl ? 1 : -1;
}

/** خصائص عنصر يتقلّب بالسحب (إصبع أو ماوس). السحبة ما تفتح الرابط اللي بدأت عليه */
export function useSwipe(onStep, rtl) {
  const start = useRef(null);
  const swiped = useRef(false);
  return {
    style: { touchAction: 'pan-y' },
    onPointerDown: (e) => {
      swiped.current = false;
      start.current = { x: e.clientX, y: e.clientY };
    },
    onPointerUp: (e) => {
      if (!start.current) return;
      const step = swipeStep(e.clientX - start.current.x, e.clientY - start.current.y, rtl);
      start.current = null;
      if (!step) return;
      swiped.current = true;
      onStep(step);
    },
    onPointerCancel: () => {
      start.current = null;
    },
    onDragStart: (e) => e.preventDefault(),
    onClickCapture: (e) => {
      if (!swiped.current) return;
      swiped.current = false;
      e.preventDefault();
      e.stopPropagation();
    },
  };
}

/** صف يتمرر بالعرض: اللمس شغال من المتصفح، وهذي تخلي السحب بالماوس يمرره بعد */
export function useDragScroll() {
  const drag = useRef(null);
  const moved = useRef(false);
  const end = () => {
    drag.current = null;
  };
  return {
    onPointerDown: (e) => {
      moved.current = false;
      if (e.pointerType === 'mouse') drag.current = e.clientX;
    },
    onPointerMove: (e) => {
      if (drag.current == null) return;
      const dx = e.clientX - drag.current;
      if (!moved.current && Math.abs(dx) < 6) return;
      moved.current = true;
      e.currentTarget.scrollLeft -= dx;
      drag.current = e.clientX;
    },
    onPointerUp: end,
    onPointerLeave: end,
    onClickCapture: (e) => {
      if (!moved.current) return;
      moved.current = false;
      e.preventDefault();
      e.stopPropagation();
    },
  };
}
