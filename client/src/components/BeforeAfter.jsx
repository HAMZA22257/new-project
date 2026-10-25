import { useId, useState } from 'react';
import { MoveHorizontal } from 'lucide-react';
import { cx } from './ui.jsx';
import { useI18n } from '../lib/i18n.jsx';

/**
 * مقارنة "قبل وبعد": الصورتين فوق بعض، وخط بالنص تسحبه بصباعك (أو بالأسهم من الكيبورد).
 * before/after = روابط الصور
 */
export default function BeforeAfter({ before, after, caption, className }) {
  const { tr, isRtl } = useI18n();
  const [pos, setPos] = useState(50);
  const id = useId();
  // في العربي "قبل" على اليمين: نخلي الصورة اللي تنكشف من جهة البداية
  const start = isRtl ? 'right' : 'left';
  return (
    <figure className={cx('overflow-hidden rounded-[22px] bg-slate-100 ring-1 ring-[var(--line)]', className)}>
      <div className="relative aspect-[4/3] select-none">
        <img src={after} alt={tr('بعد', 'After')} className="absolute inset-0 size-full object-cover" loading="lazy" draggable="false" />
        <div className="absolute inset-0 overflow-hidden" style={{ clipPath: start === 'right' ? `inset(0 0 0 ${100 - pos}%)` : `inset(0 ${100 - pos}% 0 0)` }}>
          <img src={before} alt={tr('قبل', 'Before')} className="absolute inset-0 size-full object-cover" loading="lazy" draggable="false" />
        </div>
        <span className="absolute top-3 rounded-full bg-black/55 px-2.5 py-1 text-xs font-bold text-white" style={{ [start]: '0.75rem' }}>{tr('قبل', 'Before')}</span>
        <span className="absolute top-3 rounded-full bg-brand-600/90 px-2.5 py-1 text-xs font-bold text-white" style={{ [start === 'right' ? 'left' : 'right']: '0.75rem' }}>{tr('بعد', 'After')}</span>
        <div className="pointer-events-none absolute inset-y-0 w-0.5 bg-white shadow-[0_0_0_1px_rgb(0_0_0/0.15)]" style={{ [start]: `${pos}%` }}>
          <span className="absolute top-1/2 flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-white text-brand-700 shadow-lg" style={{ [start]: '-1.25rem' }}>
            <MoveHorizontal className="size-5" />
          </span>
        </div>
        <label htmlFor={id} className="sr-only">{tr('اسحب للمقارنة بين قبل وبعد', 'Drag to compare before and after')}</label>
        <input
          id={id}
          type="range"
          min="0"
          max="100"
          value={pos}
          onChange={(e) => setPos(Number(e.target.value))}
          className="absolute inset-0 size-full cursor-ew-resize opacity-0"
          dir={isRtl ? 'rtl' : 'ltr'}
        />
      </div>
      {caption && <figcaption className="bg-[var(--surface)] px-4 py-2.5 text-sm text-slate-700">{caption}</figcaption>}
    </figure>
  );
}

/** يقسم المعرض: أزواج "قبل وبعد" + باقي الصور */
export function splitGallery(gallery = []) {
  const byId = new Map(gallery.map((g) => [g.id, g]));
  const pairs = [];
  const used = new Set();
  for (const g of gallery) {
    if (g.kind === 'after' && g.pairOf && byId.has(g.pairOf)) {
      const before = byId.get(g.pairOf);
      pairs.push({ id: g.id, before, after: g, caption: g.caption || before.caption });
      used.add(g.id);
      used.add(before.id);
    }
  }
  return { pairs, rest: gallery.filter((g) => !used.has(g.id)) };
}
