import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, ImagePlus, Images, Loader2, Upload, Wand2, X, XCircle } from 'lucide-react';
import { Alert, Button, EmptyState, PageLoader, cx } from '../../components/ui.jsx';
import { useI18n } from '../../lib/i18n.jsx';
import { normalize } from '../../lib/catalog.js';
import { get, upload } from '../../lib/api.js';
import { errorMessage } from '../../lib/messages.js';
import { usePageTitle } from '../../lib/usePageTitle.js';

const MAX_PER_LISTING = 10;

/**
 * يطابق اسم الصورة مع الإعلان: رقم الإعلان في اسم الملف (مثل 125.jpg أو 125-2.jpg)،
 * أو كلمات من عنوان الإعلان (مثل "حديد تسليح 1.jpg").
 */
export function matchPhoto(fileName, listings) {
  const base = String(fileName).replace(/\.[a-z0-9]+$/i, '');
  const id = base.match(/^(\d+)(?:[-_ ]\d+)?$/)?.[1];
  if (id) {
    const byId = listings.find((l) => String(l.id) === id);
    if (byId) return byId;
  }
  const words = normalize(base.replace(/[-_]+/g, ' ')).split(/\s+/).filter((w) => w.length >= 3 && !/^\d+$/.test(w));
  if (!words.length) return null;
  let best = null;
  let bestScore = 0;
  for (const l of listings) {
    const title = normalize(l.title);
    const score = words.filter((w) => title.includes(w)).length;
    if (score > bestScore) {
      bestScore = score;
      best = l;
    }
  }
  return bestScore >= Math.min(2, words.length) ? best : null;
}

/** رفع صور كذا إعلان مرة وحدة: كل إعلان بخانته، أو اسحب كل الصور ونوزعها حسب أسمائها */
export default function BulkPhotos() {
  const { tr, locale } = useI18n();
  const qc = useQueryClient();
  usePageTitle(tr('رفع الصور بالجملة', 'Bulk photo upload'));
  const { data, isLoading } = useQuery({ queryKey: ['market-seller-listings', 'all-for-photos'], queryFn: () => get('/market/seller/listings?status=all&size=100') });
  const listings = useMemo(() => (data?.listings || []).filter((l) => l.status !== 'removed'), [data]);
  const [queue, setQueue] = useState({}); // listingId → File[]
  const [unmatched, setUnmatched] = useState([]);
  const [results, setResults] = useState({}); // listingId → { ok, message }
  const [running, setRunning] = useState(false);

  const add = (id, files) => setQueue((q) => ({ ...q, [id]: [...(q[id] || []), ...files].slice(0, MAX_PER_LISTING) }));
  function autoMatch(files) {
    const miss = [];
    for (const f of files) {
      const l = matchPhoto(f.name, listings);
      if (l) add(l.id, [f]);
      else miss.push(f);
    }
    setUnmatched(miss);
  }
  const pending = Object.entries(queue).filter(([, files]) => files.length);

  async function uploadAll() {
    setRunning(true);
    for (const [id, files] of pending) {
      if (results[id]?.ok) continue;
      try {
        const form = new FormData();
        files.forEach((f) => form.append('photos', f));
        await upload(`/market/seller/listings/${id}/images`, form);
        setResults((r) => ({ ...r, [id]: { ok: true } }));
        setQueue((q) => ({ ...q, [id]: [] }));
      } catch (err) {
        setResults((r) => ({ ...r, [id]: { ok: false, message: errorMessage(err, locale) } }));
      }
    }
    qc.invalidateQueries({ queryKey: ['market-seller-listings'] });
    setRunning(false);
  }

  if (isLoading) return <PageLoader />;
  if (!listings.length) return <EmptyState icon={Images} title={tr('ما عندك إعلانات للحين', 'No listings yet')} action={<Button to="/market/seller/listings/bulk">{tr('ارفع إعلاناتك من Excel', 'Upload listings from Excel')}</Button>} />;
  const total = pending.reduce((s, [, f]) => s + f.length, 0);

  return (
    <div className="space-y-5">
      <section className="panel space-y-4 p-5 sm:p-6">
        <div className="flex flex-wrap items-start gap-4">
          <span className="market-icon size-12"><Images className="size-6" /></span>
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-bold">{tr('أضف صور كذا إعلان مرة وحدة', 'Add photos to many listings at once')}</h2>
            <p className="mt-1 text-[0.9375rem] text-slate-600">{tr('حط الصور في خانة كل إعلان، أو اختر كل الصور مرة وحدة ونوزعها لوحدنا: سمّ الصورة برقم الإعلان (مثل 125.jpg) أو بكلمات من عنوانه.', 'Drop photos on each listing, or pick them all and we sort them by name: use the listing number (e.g. 125.jpg) or words from its title.')}</p>
          </div>
        </div>
        <label className="flex cursor-pointer items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-[var(--line)] px-4 py-6 font-semibold text-slate-600 transition hover:border-brand-400 hover:text-brand-700">
          <Wand2 className="size-5" /> {tr('اختر كل الصور ونوزعها تلقائيًا', 'Pick all photos and auto-sort them')}
          <input type="file" multiple accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => { autoMatch(Array.from(e.target.files || [])); e.target.value = ''; }} />
        </label>
        {unmatched.length > 0 && (
          <Alert tone="warning" title={tr(`${unmatched.length} صورة ما عرفنا إعلانها`, `${unmatched.length} photos could not be matched`)}>
            {unmatched.map((f) => f.name).join('، ')} — {tr('حطها يدويًا في خانة الإعلان تحت.', 'add them to the right listing below.')}
          </Alert>
        )}
      </section>

      <ul className="grid gap-3 md:grid-cols-2">
        {listings.map((l) => {
          const files = queue[l.id] || [];
          const res = results[l.id];
          return (
            <li key={l.id} className={cx('panel flex gap-3 p-3', files.length && 'ring-2 ring-brand-300')}>
              {l.imageThumb || l.image ? <img src={l.imageThumb || l.image} alt="" className="size-16 shrink-0 rounded-xl object-cover" /> : <span className="flex size-16 shrink-0 items-center justify-center rounded-xl bg-[var(--mist)] text-slate-500"><ImagePlus className="size-6" /></span>}
              <div className="min-w-0 flex-1">
                <p className="truncate font-bold"><span className="me-1 text-xs font-normal text-slate-500">#{l.id}</span>{l.title}</p>
                <p className="text-xs text-slate-500">{l.imagesCount != null ? tr(`${l.imagesCount} صورة حالية`, `${l.imagesCount} photos now`) : null}</p>
                {files.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {files.map((f, i) => (
                      <span key={i} className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-2 py-0.5 text-xs text-brand-800">
                        {f.name.slice(0, 18)}
                        <button type="button" onClick={() => setQueue((q) => ({ ...q, [l.id]: q[l.id].filter((_, k) => k !== i) }))} aria-label={tr('شيل', 'Remove')}><X className="size-3" /></button>
                      </span>
                    ))}
                  </div>
                )}
                {res?.ok && <p className="mt-1 flex items-center gap-1 text-sm font-semibold text-emerald-700"><CheckCircle2 className="size-4" /> {tr('انرفعت', 'Uploaded')} · <Link to={`/market/seller/listings/${l.id}`} className="link">{tr('افتح الإعلان', 'Open')}</Link></p>}
                {res && !res.ok && <p className="mt-1 flex items-center gap-1 text-sm text-red-700"><XCircle className="size-4" /> {res.message}</p>}
              </div>
              <label className="flex size-10 shrink-0 cursor-pointer items-center justify-center self-center rounded-full bg-[var(--mist)] text-slate-600 ring-1 ring-[var(--line)] hover:text-brand-700" aria-label={tr('أضف صور لهذا الإعلان', 'Add photos to this listing')}>
                <ImagePlus className="size-5" />
                <input type="file" multiple accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => { add(l.id, Array.from(e.target.files || [])); e.target.value = ''; }} />
              </label>
            </li>
          );
        })}
      </ul>

      <div className="sticky bottom-3 z-10 flex flex-wrap items-center justify-between gap-3 rounded-full bg-[var(--surface)] px-4 py-2.5 shadow-[var(--shadow-float)] ring-1 ring-[var(--line)]">
        <span className="text-sm font-semibold text-slate-700">{tr(`${total} صورة جاهزة لـ ${pending.length} إعلان`, `${total} photos ready for ${pending.length} listings`)}</span>
        <Button onClick={uploadAll} loading={running} disabled={!total}>{running ? <Loader2 className="size-4.5 animate-spin" /> : <Upload className="size-4.5" />} {tr('ارفع كل الصور', 'Upload all')}</Button>
      </div>
    </div>
  );
}
