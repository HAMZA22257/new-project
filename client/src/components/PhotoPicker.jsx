import { useEffect, useMemo } from 'react';
import { ImagePlus, X } from 'lucide-react';
import { useI18n } from '../lib/i18n.jsx';

/** اختيار صور (حتى max) مع معاينة وحذف — الصور ترسل مع النموذج كـ FormData */
export default function PhotoPicker({ photos, onChange, max = 4, label, hint }) {
  const { tr } = useI18n();
  const previews = useMemo(() => photos.map((p) => URL.createObjectURL(p)), [photos]);
  useEffect(() => () => previews.forEach((u) => URL.revokeObjectURL(u)), [previews]);

  function add(e) {
    const files = Array.from(e.target.files || []).filter((file) => file.type.startsWith('image/'));
    onChange([...photos, ...files].slice(0, max));
    e.target.value = '';
  }

  return (
    <div>
      <p className="label">{label || tr(`صور (اختياري، حتى ${max} صور)`, `Photos (optional, up to ${max})`)}</p>
      <div className="flex flex-wrap gap-3">
        {photos.map((p, i) => (
          <div key={i} className="relative">
            <img src={previews[i]} alt="" className="size-20 rounded-xl object-cover" />
            <button type="button" onClick={() => onChange(photos.filter((_, j) => j !== i))} className="absolute -top-2 -end-2 rounded-full bg-ink-700 p-1 text-white" aria-label={tr('احذف الصورة', 'Remove photo')}>
              <X className="size-3.5" />
            </button>
          </div>
        ))}
        {photos.length < max && (
          <label className="flex size-20 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 text-slate-500 hover:border-brand-400 hover:text-brand-600">
            <ImagePlus className="size-6" />
            <span className="text-xs">{tr('أضف', 'Add')}</span>
            <input type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only" onChange={add} />
          </label>
        )}
      </div>
      {hint && <p className="mt-1.5 text-sm text-slate-500">{hint}</p>}
    </div>
  );
}
