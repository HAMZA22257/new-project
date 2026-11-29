import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, X, ZoomIn, ZoomOut } from 'lucide-react';
import { cx } from './ui.jsx';
import { useI18n } from '../lib/i18n.jsx';

/*
  عارض الصور بملء الشاشة: سحب يمين/يسار للتقليب، ضغطتين (أو زر العدسة) للتكبير وبعدها سحب للتحريك،
  صور مصغرة تحت للتنقل السريع، وأسهم الكيبورد و Esc. يتأقلم مع اتجاه العربي (الصورة التالية على اليسار).
  items: [{ id, url, caption }] — actions: أزرار إضافية فوق (مثل "بلّغ")
*/
export default function PhotoViewer({ items, index, onClose, onIndex, actions }) {
  const { tr, isRtl } = useI18n();
  const g = index != null ? items[index] : null;
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [drag, setDrag] = useState(0);
  const [dragging, setDragging] = useState(false);
  const start = useRef(null);
  const lastTap = useRef(0);
  const closeRef = useRef(null);
  const thumbs = useRef(null);
  const many = items.length > 1;

  const go = (d) => {
    if (!many) return;
    setZoom(1);
    setPan({ x: 0, y: 0 });
    onIndex((index + d + items.length) % items.length);
  };
  // في العربي التالية على اليسار
  const next = () => go(1);
  const prev = () => go(-1);

  useEffect(() => {
    if (!g) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [!!g]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!g) return undefined;
    const key = (e) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowLeft') (isRtl ? next : prev)();
      else if (e.key === 'ArrowRight') (isRtl ? prev : next)();
    };
    document.addEventListener('keydown', key);
    // الصور اللي جنبها تتحمّل مسبقًا (التقليب يبان فوري)
    for (const d of [1, -1]) {
      const n = items[(index + d + items.length) % items.length];
      if (n) new Image().src = n.url;
    }
    thumbs.current?.querySelector(`[data-i="${index}"]`)?.scrollIntoView({ block: 'nearest', inline: 'center' });
    return () => document.removeEventListener('keydown', key);
  });

  if (!g) return null;

  const toggleZoom = (e) => {
    if (zoom > 1) {
      setZoom(1);
      setPan({ x: 0, y: 0 });
    } else {
      const r = e?.currentTarget?.getBoundingClientRect?.();
      setZoom(2.2);
      // نكبّر عند مكان الضغط
      if (r && e.clientX != null) setPan({ x: (r.left + r.width / 2 - e.clientX) * 1.2, y: (r.top + r.height / 2 - e.clientY) * 1.2 });
    }
  };

  const onDown = (e) => {
    e.currentTarget.setPointerCapture?.(e.pointerId);
    start.current = { x: e.clientX, y: e.clientY, pan };
    setDragging(true);
  };
  const onMove = (e) => {
    if (!start.current) return;
    const dx = e.clientX - start.current.x;
    const dy = e.clientY - start.current.y;
    if (zoom > 1) setPan({ x: start.current.pan.x + dx, y: start.current.pan.y + dy });
    else setDrag(dx);
  };
  const onUp = (e) => {
    if (!start.current) return;
    const dx = e.clientX - start.current.x;
    const moved = Math.abs(dx) + Math.abs(e.clientY - start.current.y) > 8;
    start.current = null;
    setDragging(false);
    setDrag(0);
    if (zoom === 1 && Math.abs(dx) > 60) {
      // سحب الصورة لليمين في العربي = التالية (اللي على اليسار)
      if (dx > 0) (isRtl ? next : prev)();
      else (isRtl ? prev : next)();
      return;
    }
    if (!moved) {
      const now = Date.now();
      if (now - lastTap.current < 300) toggleZoom(e);
      lastTap.current = now;
    }
  };

  const Prev = isRtl ? ChevronRight : ChevronLeft;
  const Next = isRtl ? ChevronLeft : ChevronRight;
  return createPortal(
    <div className="viewer-in fixed inset-0 z-[70] flex flex-col bg-black/95 text-white" role="dialog" aria-modal="true" aria-label={g.caption || tr('عرض الصور', 'Photo viewer')}>
      <div className="flex items-center gap-3 px-4 py-3">
        <span className="rounded-full bg-white/10 px-3 py-1 text-sm tabular-nums">{index + 1} / {items.length}</span>
        <p className="min-w-0 flex-1 truncate text-[0.9375rem] text-white/85">{g.caption}</p>
        {actions}
        <button type="button" onClick={(e) => toggleZoom(e)} className="rounded-full p-2 text-white/80 hover:bg-white/10 hover:text-white" aria-label={zoom > 1 ? tr('صغّر', 'Zoom out') : tr('كبّر', 'Zoom in')}>
          {zoom > 1 ? <ZoomOut className="size-5" /> : <ZoomIn className="size-5" />}
        </button>
        <button ref={closeRef} type="button" onClick={onClose} className="rounded-full p-2 text-white/80 hover:bg-white/10 hover:text-white" aria-label={tr('اقفل', 'Close')}>
          <X className="size-6" />
        </button>
      </div>

      <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden">
        <img
          key={g.id}
          src={g.url}
          alt={g.caption || ''}
          draggable={false}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={() => { start.current = null; setDragging(false); setDrag(0); }}
          className={cx('viewer-img max-h-full max-w-full touch-none select-none object-contain', zoom > 1 ? 'cursor-grab' : 'cursor-zoom-in', !dragging && 'transition-transform duration-200')}
          style={{ transform: zoom > 1 ? `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` : `translateX(${drag}px)` }}
        />
        {many && (
          <>
            <button type="button" onClick={prev} className="absolute start-3 top-1/2 hidden -translate-y-1/2 rounded-full bg-white/10 p-3 hover:bg-white/20 sm:block" aria-label={tr('السابقة', 'Previous')}>
              <Prev className="size-6" />
            </button>
            <button type="button" onClick={next} className="absolute end-3 top-1/2 hidden -translate-y-1/2 rounded-full bg-white/10 p-3 hover:bg-white/20 sm:block" aria-label={tr('التالية', 'Next')}>
              <Next className="size-6" />
            </button>
          </>
        )}
      </div>

      {many && (
        <div ref={thumbs} className="no-scrollbar flex gap-2 overflow-x-auto px-4 py-3">
          {items.map((it, i) => (
            <button
              key={it.id}
              type="button"
              data-i={i}
              onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); onIndex(i); }}
              className={cx('size-14 shrink-0 overflow-hidden rounded-lg ring-2 transition', i === index ? 'ring-white' : 'opacity-60 ring-transparent hover:opacity-100')}
              aria-label={tr(`صورة ${i + 1}`, `Photo ${i + 1}`)}
              aria-current={i === index || undefined}
            >
              <img src={it.thumb || it.url} alt="" className="size-full object-cover" loading="lazy" />
            </button>
          ))}
        </div>
      )}
    </div>,
    document.body
  );
}
