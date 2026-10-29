import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Camera, ImagePlus, Trash2, Upload } from 'lucide-react';
import { Button } from './ui.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useToast } from '../lib/toast.jsx';
import { del, post, upload } from '../lib/api.js';
import { errorMessage } from '../lib/messages.js';

/** صور قبل وبعد الشغل: الشركة أو الفني يرفعونها، والعميل يشوفها ويقرر إذا تنعرض في معرض الشركة */
export default function WorkPhotos({ r, side }) {
  const { tr, locale } = useI18n();
  const toast = useToast();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(null);
  const input = useRef(null);
  const kindRef = useRef('before');
  const photos = r.workPhotos || [];
  const canUpload = side === 'company' && ['accepted', 'in_progress', 'completed'].includes(r.status);
  if (!photos.length && !canUpload) return null;
  const refresh = () => qc.invalidateQueries({ queryKey: ['request', r.ref] });
  async function run(key, fn, done) {
    setBusy(key);
    try {
      await fn();
      if (done) toast.success(done);
      refresh();
    } catch (err) {
      toast.error(errorMessage(err, locale));
    } finally {
      setBusy(null);
    }
  }
  function pick(kind) {
    kindRef.current = kind;
    input.current?.click();
  }
  function onFiles(e) {
    const files = [...(e.target.files || [])].slice(0, 4);
    e.target.value = '';
    if (!files.length) return;
    const form = new FormData();
    form.append('kind', kindRef.current);
    files.forEach((f) => form.append('photos', f));
    run(`up-${kindRef.current}`, () => upload(`/requests/${r.ref}/work-photos`, form), tr('انرفعت الصور 👍', 'Photos uploaded 👍'));
  }
  const groups = [
    ['before', tr('قبل', 'Before')],
    ['after', tr('بعد', 'After')],
  ];
  const hasPair = photos.some((p) => p.kind === 'before') && photos.some((p) => p.kind === 'after');
  return (
    <section className="panel p-5 sm:p-6">
      <h3 className="flex items-center gap-2 font-bold"><Camera className="size-5 text-brand-600" /> {tr('صور الشغل: قبل وبعد', 'Work photos: before & after')}</h3>
      {canUpload && <p className="mt-1 text-sm text-slate-500">{tr('صوّر قبل ما تبدأ وبعد ما تخلص — العميل يشوفها ويطمّن، وتقدر تعرضها في معرضك لو وافق.', 'Snap before you start and after you finish — the customer sees them, and you can show them in your gallery if they agree.')}</p>}
      <input ref={input} type="file" accept="image/*" multiple hidden onChange={onFiles} />
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        {groups.map(([kind, label]) => {
          const list = photos.filter((p) => p.kind === kind);
          return (
            <div key={kind}>
              <p className="mb-2 text-sm font-bold text-slate-600">{label}</p>
              <div className="flex flex-wrap gap-2">
                {list.map((p) => (
                  <div key={p.id} className="group relative">
                    <a href={p.src} target="_blank" rel="noopener noreferrer" className="block overflow-hidden rounded-2xl ring-1 ring-[var(--line)]">
                      <img src={p.thumb} alt={label} className="size-24 object-cover transition duration-300 group-hover:scale-105" loading="lazy" />
                    </a>
                    {side === 'company' && (
                      <button type="button" onClick={() => run(`del-${p.id}`, () => del(`/requests/${r.ref}/work-photos/${p.id}`))} className="absolute -end-1.5 -top-1.5 flex size-7 items-center justify-center rounded-full bg-white text-red-600 shadow ring-1 ring-[var(--line)]" aria-label={tr('احذف', 'Delete')}>
                        <Trash2 className="size-3.5" />
                      </button>
                    )}
                  </div>
                ))}
                {canUpload && (
                  <button type="button" onClick={() => pick(kind)} disabled={!!busy} className="flex size-24 flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed border-[var(--line)] text-xs font-semibold text-slate-500 transition hover:border-brand-300 hover:text-brand-700 disabled:opacity-60">
                    <ImagePlus className="size-5" /> {busy === `up-${kind}` ? tr('يرفع...', 'Uploading...') : tr('أضف', 'Add')}
                  </button>
                )}
                {!list.length && !canUpload && <p className="text-sm text-slate-400">—</p>}
              </div>
            </div>
          );
        })}
      </div>
      {side === 'customer' && hasPair && (
        <label className="mt-4 flex items-start gap-2 rounded-2xl bg-[var(--mist)] p-3 text-sm">
          <input type="checkbox" className="mt-0.5 size-4.5 accent-brand-600" checked={r.workPhotosConsent} disabled={!!busy || r.workPhotosPublished} onChange={(e) => run('consent', () => post(`/requests/${r.ref}/work-photos/consent`, { allow: e.target.checked }))} />
          <span>{tr('أوافق إن الشركة تعرض صورة «قبل» و«بعد» في معرض أعمالها — بدون اسمي أو أي بيانات عني.', 'I agree the company can show a before/after pair in its gallery — without my name or details.')}</span>
        </label>
      )}
      {side === 'company' && !r.staff && r.status === 'completed' && hasPair && (
        <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-[var(--line)] pt-4">
          {r.workPhotosPublished ? (
            <p className="text-sm font-semibold text-brand-700">{tr('منشورة في معرضك ✓', 'Published to your gallery ✓')}</p>
          ) : r.workPhotosConsent ? (
            <Button size="sm" loading={busy === 'publish'} onClick={() => run('publish', () => post(`/requests/${r.ref}/work-photos/publish`), tr('انضافت لمعرض أعمالك 🎉', 'Added to your gallery 🎉'))}><Upload className="size-4" /> {tr('اعرضها في معرض أعمالك', 'Show in your gallery')}</Button>
          ) : (
            <p className="text-sm text-slate-500">{tr('لو العميل وافق، تقدر تعرض «قبل وبعد» في معرض أعمالك.', 'If the customer agrees, you can show the before/after in your gallery.')}</p>
          )}
        </div>
      )}
    </section>
  );
}
