import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Megaphone, Send } from 'lucide-react';
import { Button, EmptyState, PageLoader, Pagination, TextField } from '../../components/ui.jsx';
import NotFound from '../NotFound.jsx';
import { JobCardSummary } from '../account/Jobs.jsx';
import { useI18n } from '../../lib/i18n.jsx';
import { useToast } from '../../lib/toast.jsx';
import { del, get, post } from '../../lib/api.js';
import { errorMessage } from '../../lib/messages.js';
import { formatPrice } from '../../lib/format.js';
import { usePageTitle } from '../../lib/usePageTitle.js';

/** سوق الطلبات: شغلات منشورة في خدماتك ومدنك — قدّم سعرك والعميل يختار */
export function JobsBoard() {
  const { tr, locale } = useI18n();
  usePageTitle(tr('سوق الطلبات', 'Job board'));
  const [page, setPage] = useState(1);
  const { data, isLoading } = useQuery({ queryKey: ['jobs-board', page], queryFn: () => get(`/jobs/board?page=${page}`) });
  if (isLoading) return <PageLoader />;
  const jobs = data?.jobs || [];
  return (
    <div className="space-y-4">
      <section className="panel p-5">
        <h2 className="flex items-center gap-2 text-lg font-bold"><Megaphone className="size-5 text-brand-600" /> {tr('سوق الطلبات', 'Job board')}</h2>
        <p className="mt-1 text-[0.9375rem] text-slate-600">{tr('عملاء نشروا شغلهم بدون ما يختارون شركة. قدّم سعر واضح — العميل يقارن ويختار، ولو اختارك يصير طلب مقبول عندك على طول.', 'Customers posted jobs without picking a company. Send a clear price — if they choose you, it becomes an accepted request.')}</p>
      </section>
      {data?.proOnly > 0 && (
        <p className="panel p-4 text-[0.9375rem] font-semibold text-brand-800">
          {tr(`فيه ${data.proOnly} شغل جديد يشوفونه مشتركين Pro الحين، ويوصلك بعد نص ساعة.`, `${data.proOnly} new job(s) are visible to Pro now and reach you in 30 minutes.`)}{' '}
          <Link to="/company/billing" className="link">{tr('رقّ لـ Pro', 'Upgrade to Pro')}</Link>
        </p>
      )}
      {data?.bidsLeft != null && <p className="text-sm text-slate-500">{tr(`باقي لك ${data.bidsLeft} من 10 عروض هالشهر.`, `${data.bidsLeft} of 10 offers left this month.`)}</p>}
      {jobs.length ? (
        <>
          <ul className="space-y-3">
            {jobs.map((j) => (
              <li key={j.id}>
                <Link to={`/company/jobs/${j.id}`} className="panel block p-4 transition hover:border-brand-300">
                  <JobCardSummary j={j} />
                  {j.myBid && <p className="mt-2 text-sm font-bold text-brand-700">{tr(`عرضك: ${formatPrice(j.myBid.amount, locale)}`, `Your offer: ${formatPrice(j.myBid.amount, locale)}`)}</p>}
                </Link>
              </li>
            ))}
          </ul>
          <Pagination page={page} pageSize={data.pageSize} total={data.total} onChange={setPage} />
        </>
      ) : (
        <EmptyState icon={Megaphone} title={tr('ما فيه شغلات منشورة في خدماتك الحين — بنبلّغك أول ما ينزل شي', 'No jobs for your services right now — we’ll notify you')} />
      )}
    </div>
  );
}

export function CompanyJobPage() {
  const { id } = useParams();
  const { tr, locale } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const { data, isLoading, error } = useQuery({ queryKey: ['company-job', id], queryFn: () => get(`/jobs/${id}`) });
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [date, setDate] = useState('');
  const [busy, setBusy] = useState(false);
  usePageTitle(tr('شغل منشور', 'Posted job'));
  if (isLoading) return <PageLoader />;
  if (error || !data?.job) return <NotFound />;
  const j = data.job;
  const mine = data.myBid;
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['company-job', id] });
    qc.invalidateQueries({ queryKey: ['jobs-board'] });
  };
  async function send() {
    setBusy(true);
    try {
      await post(`/jobs/${j.id}/bids`, { amount: Number(amount), note, earliestDate: date || undefined });
      refresh();
      toast.success(tr('وصل عرضك للعميل 👍', 'Your offer was sent 👍'));
    } catch (err) {
      toast.error(errorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-4">
      <Link to="/company/jobs" className="link text-sm">{tr('← سوق الطلبات', '← Job board')}</Link>
      <section className="panel p-5"><JobCardSummary j={j} /></section>
      {mine && (
        <section className="panel p-5">
          <p className="font-bold">{tr(`عرضك: ${formatPrice(mine.amount, locale)}`, `Your offer: ${formatPrice(mine.amount, locale)}`)}</p>
          {mine.note && <p className="mt-1 text-[0.9375rem] text-slate-600">{mine.note}</p>}
          <p className="mt-1 text-sm text-slate-500">{{ active: tr('ننتظر العميل يختار', 'Waiting for the customer'), chosen: tr('العميل اختارك 🎉', 'The customer chose you 🎉'), lost: tr('العميل اختار عرض ثاني', 'The customer chose another offer'), withdrawn: tr('سحبت عرضك', 'You withdrew your offer') }[mine.status]}</p>
          {mine.status === 'active' && <button type="button" onClick={async () => { await del(`/jobs/${j.id}/bids`).catch(() => {}); refresh(); }} className="mt-2 text-sm text-rose-600 hover:underline">{tr('اسحب العرض', 'Withdraw offer')}</button>}
        </section>
      )}
      {j.status === 'open' && (!mine || mine.status === 'active' || mine.status === 'withdrawn') && (
        <section className="panel space-y-3 p-5">
          <h3 className="font-bold">{mine ? tr('عدّل عرضك', 'Update your offer') : tr('قدّم سعرك', 'Send your price')}</h3>
          <div className="grid gap-3 sm:grid-cols-3">
            <TextField label={tr('السعر (ريال)', 'Price (SAR)')} type="number" inputMode="numeric" min="1" value={amount} onChange={(e) => setAmount(e.target.value)} />
            <TextField label={tr('أقرب يوم تقدر تجي (اختياري)', 'Earliest day you can come (optional)')} type="date" min={new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10)} value={date} onChange={(e) => setDate(e.target.value)} />
            <TextField label={tr('ملاحظة (اختياري)', 'Note (optional)')} value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder={tr('مثلًا: يشمل الفريون وضمان شهر', 'e.g. Includes gas and 1-month warranty')} />
          </div>
          <p className="text-xs text-slate-500">{tr('بدون أرقام جوال أو روابط — لو اختارك العميل توصلك بياناته في الطلب.', 'No phone numbers or links — if chosen, you get the customer details in the request.')}</p>
          <Button loading={busy} disabled={!(Number(amount) > 0)} onClick={send}><Send className="size-4.5 rtl:-scale-x-100" /> {tr('أرسل العرض', 'Send offer')}</Button>
        </section>
      )}
    </div>
  );
}
