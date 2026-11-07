import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { FileSpreadsheet, Printer, Star, Wallet } from 'lucide-react';
import { Button, EmptyState, ErrorAlert, Modal, PageLoader, TextField, useForm } from './ui.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { downloadFile, get, patch } from '../lib/api.js';
import { useToast } from '../lib/toast.jsx';
import { errorMessage } from '../lib/messages.js';
import { formatDate, formatNumber, formatPrice } from '../lib/format.js';
import { usePageTitle } from '../lib/usePageTitle.js';

const thisMonth = () => new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 7);

function MonthPick({ value, onChange }) {
  const { tr } = useI18n();
  return <TextField className="w-48" type="month" label={tr('الشهر', 'Month')} value={value} max={thisMonth()} onChange={(e) => e.target.value && onChange(e.target.value)} />;
}

/** "تصدير للمحاسب": Excel لطلبات الشهر المكتملة (القيمة، الضريبة، الدفع، العمولة، الإكرامية) */
export function AccountantExport({ month }) {
  const { tr, locale } = useI18n();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  async function run() {
    setBusy(true);
    try {
      await downloadFile(`/company/export/month?month=${month}`);
    } catch (err) {
      toast.error(errorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  }
  return <Button variant="secondary" onClick={run} loading={busy}><FileSpreadsheet className="size-4.5" /> {tr('Excel للمحاسب', 'Excel for accountant')}</Button>;
}

/** لوحة الشركة: كشف الفنيين الشهري (الطلبات، القيمة، التقييم، والمستحق) + نسبة كل فني */
export function TeamStatement() {
  const { tr, locale } = useI18n();
  const qc = useQueryClient();
  const [month, setMonth] = useState(thisMonth);
  const [editing, setEditing] = useState(null);
  const { data } = useQuery({ queryKey: ['team-statement', month], queryFn: () => get(`/company/team/statement?month=${month}`) });
  if (!data) return <PageLoader />;
  if (!data.rows.length) return null;
  return (
    <section className="panel space-y-4 p-5 sm:p-6 print:shadow-none">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold"><Wallet className="size-5 text-brand-600" /> {tr('كشف الفنيين', 'Technician statement')}</h2>
          <p className="text-sm text-slate-600">{tr('حدّد لكل فني نسبة من قيمة الطلب أو مبلغ ثابت لكل طلب، والحساب يطلع لحاله كل شهر.', 'Set a percentage of each job or a fixed amount per job — the monthly statement is automatic.')}</p>
        </div>
        <div className="flex items-end gap-2 print:hidden">
          <MonthPick value={month} onChange={setMonth} />
          <Button variant="secondary" onClick={() => window.print()}><Printer className="size-4.5" /> {tr('اطبع', 'Print')}</Button>
          <AccountantExport month={month} />
        </div>
      </div>
      <div className="overflow-x-auto" tabIndex={0}>
        <table className="w-full min-w-[560px] text-sm">
          <thead className="text-slate-500">
            <tr className="border-b border-[var(--line)] text-start">
              <th className="py-2 text-start font-semibold">{tr('الفني', 'Technician')}</th>
              <th className="py-2 text-start font-semibold">{tr('طلبات خلّصها', 'Jobs')}</th>
              <th className="py-2 text-start font-semibold">{tr('قيمتها', 'Value')}</th>
              <th className="py-2 text-start font-semibold">{tr('التقييم', 'Rating')}</th>
              <th className="py-2 text-start font-semibold">{tr('حسابه', 'Pay rule')}</th>
              <th className="py-2 text-start font-semibold">{tr('المستحق', 'Earned')}</th>
            </tr>
          </thead>
          <tbody>
            {data.rows.map((r) => (
              <tr key={r.userId} className="border-b border-[var(--line)] last:border-0">
                <td className="py-2.5 font-semibold">{r.name}{r.removed && <span className="ms-1.5 text-xs font-normal text-slate-500">{tr('(طلع من الفريق)', '(left the team)')}</span>}</td>
                <td className="py-2.5 tabular-nums">{formatNumber(r.jobs, locale)}</td>
                <td className="py-2.5 tabular-nums">{formatPrice(r.revenue, locale)}</td>
                <td className="py-2.5">{r.rating ? <span className="inline-flex items-center gap-1"><Star className="size-3.5 fill-amber-400 text-amber-400" /> {formatNumber(r.rating, locale)}</span> : '—'}</td>
                <td className="py-2.5">
                  <button type="button" className="link print:no-underline" onClick={() => setEditing(r)}>
                    {r.payPercent || r.payFixed ? [r.payPercent ? `${formatNumber(r.payPercent, locale)}%` : null, r.payFixed ? tr(`${formatPrice(r.payFixed, locale)} للطلب`, `${formatPrice(r.payFixed, locale)}/job`) : null].filter(Boolean).join(' + ') : tr('حدّد', 'Set')}
                  </button>
                </td>
                <td className="py-2.5 font-bold tabular-nums text-brand-800">{formatPrice(r.earning, locale)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="font-bold">
              <td className="pt-3">{tr('المجموع', 'Total')}</td>
              <td className="pt-3 tabular-nums">{formatNumber(data.totals.jobs, locale)}</td>
              <td className="pt-3 tabular-nums">{formatPrice(data.totals.revenue, locale)}</td>
              <td />
              <td />
              <td className="pt-3 tabular-nums text-brand-800">{formatPrice(data.totals.earning, locale)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      {editing && <PayModal m={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); qc.invalidateQueries({ queryKey: ['team-statement'] }); }} />}
    </section>
  );
}

function PayModal({ m, onClose, onSaved }) {
  const { tr } = useI18n();
  const f = useForm({ payPercent: String(m.payPercent || 0), payFixed: String(m.payFixed || 0) });
  async function save(e) {
    e.preventDefault();
    const res = await f.submit(() => patch(`/company/team/${m.userId}/pay`, { payPercent: Number(f.values.payPercent) || 0, payFixed: Number(f.values.payFixed) || 0 }));
    if (res?.ok) onSaved();
  }
  return (
    <Modal open onClose={onClose} title={tr(`حساب ${m.name}`, `${m.name}’s pay`)}>
      <form onSubmit={save} className="space-y-4" noValidate>
        <ErrorAlert error={f.error} />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField type="number" min="0" max="100" inputMode="numeric" label={tr('نسبة من قيمة الطلب (%)', 'Share of job value (%)')} value={f.values.payPercent} onChange={f.set('payPercent')} />
          <TextField type="number" min="0" inputMode="decimal" label={tr('مبلغ ثابت لكل طلب (ريال)', 'Fixed per job (SAR)')} value={f.values.payFixed} onChange={f.set('payFixed')} />
        </div>
        <p className="text-sm text-slate-500">{tr('تقدر تستخدم واحد منهم أو الاثنين مع بعض.', 'Use either one or both.')}</p>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>{tr('إلغاء', 'Cancel')}</Button>
          <Button type="submit" loading={f.submitting}>{tr('احفظ', 'Save')}</Button>
        </div>
      </form>
    </Modal>
  );
}

/** حساب الفني: طلباته اللي خلّصها بالشهر ومستحقه */
export function MyEarnings() {
  const { tr, L, locale } = useI18n();
  usePageTitle(tr('أرباحي', 'My earnings'));
  const [month, setMonth] = useState(thisMonth);
  const { data } = useQuery({ queryKey: ['my-earnings', month], queryFn: () => get(`/staff/earnings?month=${month}`) });
  if (!data) return <PageLoader />;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <MonthPick value={month} onChange={setMonth} />
        {data.pay && (data.pay.percent > 0 || data.pay.fixed > 0) && (
          <p className="text-sm text-slate-600">{tr('حسابك:', 'Your pay:')} {[data.pay.percent ? `${formatNumber(data.pay.percent, locale)}%` : null, data.pay.fixed ? tr(`${formatPrice(data.pay.fixed, locale)} للطلب`, `${formatPrice(data.pay.fixed, locale)}/job`) : null].filter(Boolean).join(' + ')}</p>
        )}
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {[
          [tr('طلبات خلّصتها', 'Jobs done'), formatNumber(data.totals.jobs, locale)],
          [tr('قيمتها', 'Value'), formatPrice(data.totals.revenue, locale)],
          [tr('مستحقك', 'Your earnings'), formatPrice(data.totals.earning, locale)],
        ].map(([label, value]) => (
          <div key={label} className="panel p-4">
            <p className="text-sm text-slate-500">{label}</p>
            <p className="mt-1 text-2xl font-extrabold tabular-nums">{value}</p>
          </div>
        ))}
      </div>
      {data.jobs.length ? (
        <ul className="space-y-2">
          {data.jobs.map((j) => (
            <li key={j.ref}>
              <Link to={`/team/jobs/${j.ref}`} className="panel flex flex-wrap items-center justify-between gap-2 p-3.5 hover:border-brand-300">
                <span className="font-semibold">{L({ nameAr: j.serviceAr, nameEn: j.serviceEn })} <span className="text-sm font-normal text-slate-500">· {formatDate(j.completedAt, locale)}</span></span>
                <span className="text-sm tabular-nums">{formatPrice(j.value, locale)} → <b className="text-brand-800">{formatPrice(j.earning, locale)}</b></span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState icon={Wallet} title={tr('ما خلّصت طلبات بهالشهر', 'No completed jobs this month')} />
      )}
    </div>
  );
}
