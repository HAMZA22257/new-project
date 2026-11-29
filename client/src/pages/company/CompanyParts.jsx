import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Minus, Package, Plus, Trash2 } from 'lucide-react';
import { Badge, Button, EmptyState, PageLoader, TextField } from '../../components/ui.jsx';
import { useI18n } from '../../lib/i18n.jsx';
import { useToast } from '../../lib/toast.jsx';
import { del, get, patch, post } from '../../lib/api.js';
import { errorMessage } from '../../lib/messages.js';
import { formatNumber } from '../../lib/format.js';
import { usePageTitle } from '../../lib/usePageTitle.js';

const EMPTY = { name: '', qty: '', price: '', lowAt: '2' };

/** مخزون قطع الغيار: الكمية تنقص لحالها لما يكتمل طلب فيه القطعة كبند في عرض السعر */
export default function CompanyParts() {
  const { tr, locale } = useI18n();
  usePageTitle(tr('مخزون القطع', 'Parts stock'));
  const qc = useQueryClient();
  const toast = useToast();
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const { data, isLoading } = useQuery({ queryKey: ['company-parts'], queryFn: () => get('/company/parts') });
  const run = async (fn) => {
    setBusy(true);
    try {
      qc.setQueryData(['company-parts'], await fn());
      return true;
    } catch (err) {
      toast.error(errorMessage(err, locale));
      return false;
    } finally {
      setBusy(false);
    }
  };
  const body = (p) => ({ name: p.name.trim(), qty: Number(p.qty) || 0, price: Number(p.price) || 0, lowAt: Number(p.lowAt) || 0 });
  async function add(e) {
    e.preventDefault();
    if (await run(() => post('/company/parts', body(form)))) setForm(EMPTY);
  }
  const bump = (p, d) => run(() => patch(`/company/parts/${p.id}`, body({ ...p, qty: p.qty + d })));
  if (isLoading || !data) return <PageLoader />;
  const low = data.parts.filter((p) => p.low).length;
  return (
    <div className="space-y-5">
      <p className="text-[0.9375rem] text-slate-600">
        {tr('سجّل القطع اللي عندك (فلاتر، فريون، مواسير…). من عرض السعر تضيف القطعة كبند بضغطة، ولما يكتمل الطلب الكمية تنقص لحالها.', 'Record the parts you keep (filters, gas, pipes…). Add them to a quote in one tap; stock goes down by itself when the job completes.')}
      </p>
      <form onSubmit={add} className="panel grid gap-3 p-5 sm:grid-cols-[minmax(0,2fr)_1fr_1fr_1fr_auto] sm:items-end">
        <TextField label={tr('اسم القطعة', 'Part name')} required maxLength={120} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <TextField label={tr('الكمية', 'Quantity')} type="number" inputMode="numeric" value={form.qty} onChange={(e) => setForm({ ...form, qty: e.target.value })} />
        <TextField label={tr('سعر البيع (ريال)', 'Price (SAR)')} type="number" min="0" inputMode="decimal" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} />
        <TextField label={tr('نبّهني تحت', 'Alert below')} type="number" min="0" inputMode="numeric" value={form.lowAt} onChange={(e) => setForm({ ...form, lowAt: e.target.value })} />
        <Button type="submit" loading={busy} disabled={form.name.trim().length < 2}><Plus className="size-4" /> {tr('أضف', 'Add')}</Button>
      </form>
      {low > 0 && <Badge tone="amber">{tr(`${formatNumber(low, locale)} قطعة قربت تخلص`, `${low} parts running low`)}</Badge>}
      {data.parts.length ? (
        <ul className="panel divide-y divide-[var(--line)] p-0">
          {data.parts.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
              <span className="min-w-0 flex-1 font-semibold">{p.name}</span>
              <span className="text-sm text-slate-500">{formatNumber(p.price, locale)} {tr('ريال', 'SAR')}</span>
              {p.low && <Badge tone="red">{tr('قربت تخلص', 'Low')}</Badge>}
              <span className="flex items-center gap-1">
                <button type="button" onClick={() => bump(p, -1)} disabled={busy} className="rounded-full p-1.5 ring-1 ring-[var(--line)] hover:bg-[var(--mist)]" aria-label={tr(`نقّص ${p.name}`, `Decrease ${p.name}`)}><Minus className="size-4" /></button>
                <span className="w-10 text-center font-bold tabular-nums">{p.qty}</span>
                <button type="button" onClick={() => bump(p, 1)} disabled={busy} className="rounded-full p-1.5 ring-1 ring-[var(--line)] hover:bg-[var(--mist)]" aria-label={tr(`زوّد ${p.name}`, `Increase ${p.name}`)}><Plus className="size-4" /></button>
              </span>
              <button type="button" onClick={() => run(() => del(`/company/parts/${p.id}`))} disabled={busy} className="rounded-full p-1.5 text-rose-600 hover:bg-rose-50" aria-label={tr(`احذف ${p.name}`, `Delete ${p.name}`)}><Trash2 className="size-4" /></button>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState icon={Package} title={tr('ما فيه قطع للحين', 'No parts yet')} description={tr('أضف أول قطعة من فوق.', 'Add your first part above.')} />
      )}
    </div>
  );
}
