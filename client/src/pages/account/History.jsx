import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Printer, ScrollText, Share2, ShieldCheck, Star, Trash2 } from 'lucide-react';
import Icon from '../../components/Icon.jsx';
import { Avatar, Button, Checkbox, EmptyState, ErrorAlert, Modal, PageLoader, TextField, useForm } from '../../components/ui.jsx';
import { Wordmark } from '../../components/Logo.jsx';
import NotFound from '../NotFound.jsx';
import { useI18n } from '../../lib/i18n.jsx';
import { useToast } from '../../lib/toast.jsx';
import { del, get, post } from '../../lib/api.js';
import { formatDate, formatNumber, formatPrice } from '../../lib/format.js';
import { shareLink } from '../../lib/share.js';
import { usePageTitle } from '../../lib/usePageTitle.js';

/** سطر واحد في السجل */
function Item({ it, showPrice }) {
  const { tr, L, locale } = useI18n();
  return (
    <li className="flex items-start gap-3 py-3">
      <span className="service-icon size-10! shrink-0"><Icon name={it.service.icon} className="size-5" /></span>
      <div className="min-w-0 flex-1">
        <p className="font-bold">{L(it.service)}{it.type && <span className="font-normal text-slate-500"> · {L(it.type)}</span>}</p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-600">
          <span>{formatDate(it.completedAt, locale)}</span>
          <span className="inline-flex items-center gap-1.5"><Avatar src={it.company.logo} name={it.company.name} size="size-5" className="rounded" /> {it.company.name}</span>
          {it.warrantyDays > 0 && <span className="inline-flex items-center gap-1 text-emerald-700"><ShieldCheck className="size-3.5" /> {tr(`ضمان ${formatNumber(it.warrantyDays, locale)} يوم`, `${it.warrantyDays}-day warranty`)}</span>}
          {it.rating && <span className="inline-flex items-center gap-0.5"><Star className="size-3.5 fill-amber-400 text-amber-400" /> {formatNumber(it.rating, locale)}</span>}
        </p>
      </div>
      {showPrice && it.amount != null && <span className="shrink-0 text-sm font-semibold tabular-nums">{formatPrice(it.amount, locale)}</span>}
    </li>
  );
}

/** حسابي: سجل الصيانة (يطبع أو ينشارك برابط) */
export function MaintenanceHistory() {
  const { tr, L, locale } = useI18n();
  usePageTitle(tr('سجل الصيانة', 'Maintenance history'));
  const toast = useToast();
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ['history'], queryFn: () => get('/me/history') });
  const { data: shares } = useQuery({ queryKey: ['history-shares'], queryFn: () => get('/me/history/shares') });
  const [sharing, setSharing] = useState(false);
  if (!data) return <PageLoader />;
  const services = [...new Map(data.items.map((it) => [it.service.id, it.service])).values()];
  return (
    <div className="space-y-5">
      <section className="panel p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="flex items-center gap-2 text-lg font-bold"><ScrollText className="size-5 text-brand-600" /> {tr('سجل الصيانة', 'Maintenance history')}</h2>
            <p className="text-sm text-slate-600">{tr('كل الخدمات اللي خلصت لك في مكان واحد — اطبعه أو شاركه برابط لما تبيع سيارتك أو بيتك (الرابط ما فيه اسمك ولا جوالك ولا الأسعار).', 'Every completed service in one place — print it or share a link when selling your car or home (no name, phone or prices in the link).')}</p>
          </div>
          {data.items.length > 0 && (
            <div className="flex gap-2 print:hidden">
              <Button variant="secondary" onClick={() => window.print()}><Printer className="size-4.5" /> {tr('اطبع', 'Print')}</Button>
              <Button onClick={() => setSharing(true)}><Share2 className="size-4.5" /> {tr('شارك برابط', 'Share a link')}</Button>
            </div>
          )}
        </div>
        {data.items.length ? (
          <ul className="mt-3 divide-y divide-[var(--line)]">{data.items.map((it) => <Item key={it.ref} it={it} showPrice />)}</ul>
        ) : (
          <EmptyState icon={ScrollText} title={tr('ما في خدمات خلصت للحين', 'No completed services yet')} description={tr('أول ما يخلص طلب يطلع هنا لحاله.', 'Completed requests appear here automatically.')} />
        )}
      </section>
      {shares?.shares.length > 0 && (
        <section className="panel p-5 print:hidden">
          <h3 className="font-bold">{tr('روابطك', 'Your links')}</h3>
          <ul className="mt-2 space-y-2 text-sm">
            {shares.shares.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">{s.title}</span>
                <span className="text-slate-500">{tr(`${formatNumber(s.views, locale)} مشاهدة`, `${s.views} views`)}</span>
                <button type="button" className="link" onClick={async () => { const done = await shareLink({ title: s.title, url: s.url }); if (done === 'copied') toast.success(tr('نسخنا الرابط', 'Link copied')); else if (done === 'failed') toast.error(tr('ما قدرنا ننسخ — انسخ الرابط من شريط المتصفح', "Couldn't copy — copy the link from the address bar")); }}>{tr('انسخ/شارك', 'Copy/share')}</button>
                <button type="button" className="ms-auto rounded-full p-1.5 text-slate-400 hover:text-rose-600" aria-label={tr('ألغِ الرابط', 'Revoke link')} onClick={async () => { await del(`/me/history/shares/${s.id}`).catch(() => {}); qc.invalidateQueries({ queryKey: ['history-shares'] }); }}><Trash2 className="size-4" /></button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {sharing && <ShareModal services={services} L={L} onClose={() => setSharing(false)} onDone={async (s) => { setSharing(false); qc.invalidateQueries({ queryKey: ['history-shares'] }); const done = await shareLink({ title: s.title, url: s.url }); if (done === 'copied') toast.success(tr('نسخنا الرابط', 'Link copied')); else if (done === 'failed') toast.error(tr('ما قدرنا ننسخ — انسخ الرابط من شريط المتصفح', "Couldn't copy — copy the link from the address bar")); }} />}
    </div>
  );
}

function ShareModal({ services, L, onClose, onDone }) {
  const { tr } = useI18n();
  const [picked, setPicked] = useState([]);
  const f = useForm({ title: tr('سجل صيانة السيارة', 'Car maintenance history') });
  async function save(e) {
    e.preventDefault();
    const res = await f.submit(() => post('/me/history/shares', { title: f.values.title, serviceIds: picked.length ? picked : undefined }));
    if (res?.share) onDone(res.share);
  }
  return (
    <Modal open onClose={onClose} title={tr('شارك سجل الصيانة', 'Share maintenance history')}>
      <form onSubmit={save} className="space-y-4" noValidate>
        <ErrorAlert error={f.error} />
        <TextField label={tr('عنوان الرابط', 'Link title')} value={f.values.title} onChange={f.set('title')} maxLength={60} />
        <div className="space-y-2">
          <p className="text-sm font-semibold">{tr('أي خدمات؟ (ولا شي = الكل)', 'Which services? (none = all)')}</p>
          {services.map((s) => (
            <Checkbox key={s.id} label={L(s)} checked={picked.includes(s.id)} onChange={(e) => setPicked((p) => (e.target.checked ? [...p, s.id] : p.filter((x) => x !== s.id)))} />
          ))}
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>{tr('إلغاء', 'Cancel')}</Button>
          <Button type="submit" loading={f.submitting}>{tr('اعمل الرابط', 'Create link')}</Button>
        </div>
      </form>
    </Modal>
  );
}

/** الرابط العام (بدون بيانات العميل) */
export function PublicHistory() {
  const { token } = useParams();
  const { tr, locale } = useI18n();
  const { data, isLoading, error } = useQuery({ queryKey: ['public-history', token], queryFn: () => get(`/history/${token}`), retry: false });
  usePageTitle(data?.title || tr('سجل صيانة', 'Maintenance history'));
  if (isLoading) return <PageLoader />;
  if (error || !data) return <NotFound />;
  return (
    <div className="container-page max-w-3xl py-10">
      <div className="panel p-5 sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-extrabold">{data.title}</h1>
          <Link to="/" aria-label={tr('فزعة', 'Fazaa')}><Wordmark className="h-7" /></Link>
        </div>
        <p className="mt-1 text-sm text-slate-500">{tr(`سجل موثّق من فزعة — كل خدمة خلصت عن طريق شركة موثّقة. آخر تحديث ${formatDate(new Date(), locale)}.`, `A verified record from Fazaa — every service was completed by a verified company.`)}</p>
        {data.items.length ? <ul className="mt-4 divide-y divide-[var(--line)]">{data.items.map((it, i) => <Item key={i} it={it} />)}</ul> : <p className="mt-4 text-slate-500">—</p>}
        <div className="mt-5 flex justify-end print:hidden"><Button variant="secondary" onClick={() => window.print()}><Printer className="size-4.5" /> {tr('اطبع', 'Print')}</Button></div>
      </div>
    </div>
  );
}
