import { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { IdCard, ShieldCheck, Upload } from 'lucide-react';
import { Button, cx } from './ui.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useToast } from '../lib/toast.jsx';
import { get, upload } from '../lib/api.js';
import { errorMessage } from '../lib/messages.js';
import { formatDate } from '../lib/format.js';

/** شارة "هوية موثّقة" (الفني أو الحساب المستقل) */
export function IdentityBadge({ className }) {
  const { tr } = useI18n();
  return (
    <span className={cx('inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-100', className)} title={tr('تأكدنا من هويته (هوية أو إقامة سارية)', 'ID or iqama checked and valid')}>
      <ShieldCheck className="size-3.5" aria-hidden="true" /> {tr('هوية موثّقة', 'Verified identity')}
    </span>
  );
}

/** الفني يرفع صورة الهوية/الإقامة — تنفحص تلقائيًا، والصورة تنحذف بعد القرار */
export function IdentityCard() {
  const { tr, locale } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const fileRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const { data } = useQuery({ queryKey: ['my-identity'], queryFn: () => get('/me/identity'), refetchInterval: (q) => (q.state.data?.identity?.status === 'pending' ? 10_000 : false) });
  const id = data?.identity;
  async function send(file) {
    if (!file) return;
    setBusy(true);
    try {
      const form = new FormData();
      form.append('photo', file);
      await upload('/me/identity', form);
      qc.invalidateQueries({ queryKey: ['my-identity'] });
      toast.success(tr('وصلت الصورة — نتأكد منها الحين', 'Received — checking it now'));
    } catch (err) {
      toast.error(errorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel p-5 sm:p-6">
      <h2 className="flex items-center gap-2 font-bold"><IdCard className="size-5 text-brand-600" /> {tr('وثّق هويتك', 'Verify your identity')}</h2>
      {id?.status === 'verified' ? (
        <p className="mt-2 flex flex-wrap items-center gap-2 text-[0.9375rem]">
          <IdentityBadge />
          <span className="text-slate-600">{tr(`تنتهي ${id.expiresOn ? formatDate(id.expiresOn, locale) : '—'} · آخر 4 أرقام ${id.idLast4 || '—'}`, `Expires ${id.expiresOn ? formatDate(id.expiresOn, locale) : '—'} · last 4 digits ${id.idLast4 || '—'}`)}</span>
        </p>
      ) : (
        <>
          <p className="mt-1 text-[0.9375rem] text-slate-600">{tr('العملاء يرتاحون أكثر للفني الموثّق. صوّر الهوية أو الإقامة (الوجه الأمامي) — نتأكد منها تلقائيًا، والصورة تنحذف أول ما نتأكد.', 'Customers trust verified technicians more. Photograph your ID or iqama (front) — we check it automatically and delete the photo once checked.')}</p>
          {id?.status === 'pending' && <p className="mt-2 text-sm font-semibold text-amber-700">{tr('قاعدين نتأكد من الصورة…', 'Checking your photo…')}</p>}
          {id?.status === 'rejected' && <p className="mt-2 text-sm font-semibold text-rose-700">{tr('ما قدرنا نوثّقها — ارفع صورة أوضح (كاملة، بدون انعكاس، وسارية).', 'We couldn’t verify it — upload a clearer, complete and valid photo.')}</p>}
          <input ref={fileRef} type="file" accept="image/*" capture="environment" aria-label={tr('أرفق صورة', 'Attach a photo')} className="sr-only" tabIndex={-1} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; send(f); }} />
          <Button className="mt-3" variant="secondary" loading={busy} disabled={id?.status === 'pending'} onClick={() => fileRef.current?.click()}><Upload className="size-4.5" /> {tr('ارفع صورة الهوية', 'Upload ID photo')}</Button>
        </>
      )}
    </section>
  );
}
