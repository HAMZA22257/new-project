import { useState } from 'react';
import { Modal } from './ui.jsx';
import { useI18n } from '../lib/i18n.jsx';

/** صور العمل المنجز المرفقة مع التقييم — صور مصغرة تفتح بالحجم الكامل */
export default function ReviewPhotos({ photos }) {
  const { tr } = useI18n();
  const [open, setOpen] = useState(null);
  if (!photos?.length) return null;
  return (
    <>
      <div className="mt-3 flex flex-wrap gap-2">
        {photos.map((p, i) => (
          <button key={p.url} type="button" onClick={() => setOpen(p)} className="overflow-hidden rounded-xl bg-slate-100 ring-1 ring-slate-200 transition hover:ring-brand-400" aria-label={tr(`عرض الصورة ${i + 1}`, `View photo ${i + 1}`)}>
            <img src={p.thumb || p.url} alt="" loading="lazy" width={p.width} height={p.height} className="size-20 object-cover sm:size-24" />
          </button>
        ))}
      </div>
      <Modal open={!!open} onClose={() => setOpen(null)} title={tr('صورة من العميل', 'Customer photo')} size="max-w-3xl">
        {open && <img src={open.url} alt="" className="mx-auto max-h-[75vh] rounded-xl" />}
      </Modal>
    </>
  );
}
