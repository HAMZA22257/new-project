import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { RotateCw } from 'lucide-react';
import { useI18n } from '../lib/i18n.jsx';

const TRIGGER = 70;

/** السحب لتحت للتحديث — في التطبيق المثبّت بس (ما فيه زر تحديث هناك): يحدّث بيانات الصفحة بدون إعادة تحميل */
export default function PullToRefresh() {
  const { tr } = useI18n();
  const qc = useQueryClient();
  const [pull, setPull] = useState(0);
  const [busy, setBusy] = useState(false);
  const start = useRef(null);

  useEffect(() => {
    const isApp = () => document.documentElement.classList.contains('app');
    const onStart = (e) => {
      // ما نبدأ لو الصفحة مو فوق، أو فيه نافذة مفتوحة، أو اللمس داخل شي يتمرر لحاله (المحادثة مثلًا)
      start.current = isApp() && window.scrollY <= 0 && !document.querySelector('[role="dialog"]') && !e.target.closest?.('.overflow-y-auto, .chat-list') ? e.touches[0].clientY : null;
    };
    const onMove = (e) => {
      if (start.current == null) return;
      const dy = e.touches[0].clientY - start.current;
      setPull(dy > 0 ? Math.min(dy / 2, 100) : 0);
    };
    const onEnd = () => {
      if (start.current == null) return;
      start.current = null;
      setPull((p) => {
        if (p >= TRIGGER) {
          navigator.vibrate?.(10);
          setBusy(true);
          qc.invalidateQueries().finally(() => setTimeout(() => setBusy(false), 400));
        }
        return 0;
      });
    };
    window.addEventListener('touchstart', onStart, { passive: true });
    window.addEventListener('touchmove', onMove, { passive: true });
    window.addEventListener('touchend', onEnd);
    return () => {
      window.removeEventListener('touchstart', onStart);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onEnd);
    };
  }, [qc]);

  if (!pull && !busy) return null;
  const y = busy ? 56 : pull;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-50 flex justify-center" style={{ transform: `translateY(${y}px)` }} role="status" aria-label={tr('يحدّث', 'Refreshing')}>
      <span className="flex size-10 items-center justify-center rounded-full bg-[var(--surface)] text-brand-700 shadow-lg ring-1 ring-[var(--line)]">
        <RotateCw className={busy ? 'size-5 animate-spin' : 'size-5'} style={busy ? undefined : { transform: `rotate(${pull * 3.6}deg)`, opacity: Math.min(pull / TRIGGER, 1) }} />
      </span>
    </div>
  );
}
