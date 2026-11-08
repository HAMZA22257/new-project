import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, TicketPercent } from 'lucide-react';
import { Badge, Button, EmptyState, ErrorAlert, PageLoader, Segmented, TextField, useForm } from '../../components/ui.jsx';
import CouponManager from '../../components/CouponManager.jsx';
import { useI18n } from '../../lib/i18n.jsx';
import { useToast } from '../../lib/toast.jsx';
import { get, patch, post } from '../../lib/api.js';
import { errorMessage } from '../../lib/messages.js';
import { formatDate, formatNumber, formatPrice } from '../../lib/format.js';
import { usePageTitle } from '../../lib/usePageTitle.js';

/** أكواد الشركات الخاصة لعملائها: الإدارة تشوفها كلها وتقدر توقف أي كود */
function CompanyCodes() {
  const { tr, locale } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const { data, isLoading } = useQuery({ queryKey: ['admin-company-coupons'], queryFn: () => get('/admin/company-coupons') });
  async function toggle(c) {
    try {
      await patch(`/admin/customer-coupons/${c.id}`, { isActive: !c.isActive });
      qc.invalidateQueries({ queryKey: ['admin-company-coupons'] });
    } catch (err) {
      toast.error(errorMessage(err, locale));
    }
  }
  if (isLoading) return <PageLoader />;
  const list = data?.coupons || [];
  return (
    <section className="panel space-y-4 p-5 sm:p-6">
      <div>
        <h2 className="flex items-center gap-2 font-sans text-lg font-bold"><TicketPercent className="size-5 text-brand-600" /> {tr('أكواد الشركات لعملائها', 'Companies’ own codes')}</h2>
        <p className="mt-1 text-sm text-slate-500">{tr('مشتركين Pro يعملون أكواد خاصة لعملائهم من لوحتهم، والخصم من مبلغ الشركة. تقدر توقف أي كود.', 'Pro companies create codes for their customers; the discount comes off the company’s amount. You can pause any code.')}</p>
      </div>
      {list.length ? (
        <ul className="divide-y divide-[var(--line)] rounded-2xl ring-1 ring-[var(--line)]">
          {list.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <bdi className="rounded-lg bg-slate-100 px-2.5 py-1 font-mono text-sm font-bold tracking-wider">{c.code}</bdi>
              <span className="font-bold text-rose-700">{c.percentOff ? `${formatNumber(c.percentOff, locale)}%` : formatPrice(c.amountOff, locale)}</span>
              <Link to={`/admin/companies/${c.companyId}`} className="link text-sm font-semibold">{c.companyName}</Link>
              <span className="text-sm text-slate-500">{tr(`استُخدم ${formatNumber(c.usedCount, locale)}${c.maxUses ? ` من ${formatNumber(c.maxUses, locale)}` : ''}`, `Used ${c.usedCount}${c.maxUses ? ` of ${c.maxUses}` : ''}`)}{c.expiresAt && tr(` · ينتهي ${formatDate(c.expiresAt, locale)}`, ` · expires ${formatDate(c.expiresAt, locale)}`)}</span>
              {!c.isActive && <Badge tone="slate">{tr('موقوف', 'Paused')}</Badge>}
              <button type="button" className="link ms-auto text-sm" onClick={() => toggle(c)}>{c.isActive ? tr('وقّفه', 'Pause') : tr('شغّله', 'Resume')}</button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-slate-500">{tr('ما فيه أكواد شركات للحين.', 'No company codes yet.')}</p>
      )}
    </section>
  );
}

function Coupons() {
  const { tr, locale } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const { data, isLoading } = useQuery({ queryKey: ['admin-coupons'], queryFn: () => get('/admin/coupons') });
  const [adding, setAdding] = useState(false);
  const f = useForm({ code: '', kind: 'percent', value: '', maxUses: '', expiresAt: '', note: '' });
  async function create(e) {
    e.preventDefault();
    const res = await f.submit((v) =>
      post('/admin/coupons', {
        code: v.code.trim(),
        ...(v.kind === 'percent' ? { percentOff: Number(v.value) } : { amountOff: Number(v.value) }),
        maxUses: v.maxUses ? Number(v.maxUses) : undefined,
        expiresAt: v.expiresAt || undefined,
        note: v.note.trim() || null,
      })
    );
    if (res?.coupons) {
      qc.setQueryData(['admin-coupons'], res);
      setAdding(false);
      f.setValues({ code: '', kind: 'percent', value: '', maxUses: '', expiresAt: '', note: '' });
      toast.success(tr('انضاف الكود', 'Code added'));
    }
  }
  async function toggle(c) {
    try {
      qc.setQueryData(['admin-coupons'], await patch(`/admin/coupons/${c.id}`, { isActive: !c.isActive }));
    } catch (err) {
      toast.error(errorMessage(err, locale));
    }
  }
  if (isLoading) return <PageLoader />;
  const list = data?.coupons || [];
  return (
    <section className="panel space-y-4 p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-sans text-lg font-bold"><TicketPercent className="size-5 text-brand-600" /> {tr('أكواد الخصم', 'Discount codes')}</h2>
          <p className="mt-1 text-sm text-slate-500">{tr('الشركة تكتب الكود وقت الاشتراك. خصم 100% يفعّل Pro على طول بدون دفع.', 'Companies enter the code at checkout. A 100% code activates Pro instantly.')}</p>
        </div>
        <Button variant="secondary" onClick={() => setAdding((x) => !x)}><Plus className="size-4" /> {tr('كود جديد', 'New code')}</Button>
      </div>
      {adding && (
        <form onSubmit={create} className="grid gap-3 rounded-2xl bg-[var(--mist)] p-4 sm:grid-cols-3" noValidate>
          <ErrorAlert error={f.error} className="sm:col-span-3" />
          <TextField label={tr('الكود', 'Code')} dir="ltr" maxLength={30} required value={f.values.code} onChange={(e) => f.setValues((s) => ({ ...s, code: e.target.value.toUpperCase() }))} error={f.errors.code && tr('حروف إنجليزية وأرقام (3–30)، أو الكود مستخدم', 'Letters & digits (3–30), or already used')} placeholder="RAMADAN50" />
          <div>
            <p className="label">{tr('نوع الخصم', 'Discount type')}</p>
            <Segmented value={f.values.kind} onChange={(kind) => f.setValues((s) => ({ ...s, kind }))} options={[{ value: 'percent', label: tr('نسبة %', 'Percent') }, { value: 'amount', label: tr('مبلغ (ريال)', 'Amount (SAR)') }]} />
          </div>
          <TextField type="number" min="1" label={f.values.kind === 'percent' ? tr('النسبة', 'Percent') : tr('المبلغ', 'Amount')} required value={f.values.value} onChange={f.set('value')} error={f.errors.percentOff || f.errors.amountOff} />
          <TextField type="number" min="1" label={tr('أقصى عدد استخدام (اختياري)', 'Max uses (optional)')} value={f.values.maxUses} onChange={f.set('maxUses')} />
          <TextField type="date" label={tr('ينتهي يوم (اختياري)', 'Expires (optional)')} value={f.values.expiresAt} onChange={f.set('expiresAt')} />
          <TextField label={tr('ملاحظة (اختياري)', 'Note (optional)')} maxLength={200} value={f.values.note} onChange={f.set('note')} />
          <Button type="submit" loading={f.submitting} disabled={!f.values.code.trim() || !Number(f.values.value)} className="sm:col-span-3 sm:justify-self-start">{tr('أضف الكود', 'Add code')}</Button>
        </form>
      )}
      {list.length ? (
        <ul className="divide-y divide-[var(--line)] rounded-2xl ring-1 ring-[var(--line)]">
          {list.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <bdi className="rounded-lg bg-slate-100 px-2.5 py-1 font-mono text-sm font-bold tracking-wider">{c.code}</bdi>
              <span className="font-bold text-brand-800">{c.percentOff ? `${formatNumber(c.percentOff, locale)}%` : formatPrice(c.amountOff, locale)}</span>
              <span className="text-sm text-slate-500">
                {tr(`استُخدم ${formatNumber(c.usedCount, locale)}${c.maxUses ? ` من ${formatNumber(c.maxUses, locale)}` : ''}`, `Used ${c.usedCount}${c.maxUses ? ` of ${c.maxUses}` : ''}`)}
                {c.expiresAt && tr(` · ينتهي ${formatDate(c.expiresAt, locale)}`, ` · expires ${formatDate(c.expiresAt, locale)}`)}
                {c.note && ` · ${c.note}`}
              </span>
              <span className="ms-auto flex items-center gap-2">
                <Badge tone={c.isActive ? 'green' : 'slate'}>{c.isActive ? tr('شغّال', 'Active') : tr('موقّف', 'Off')}</Badge>
                <Button size="sm" variant="ghost" onClick={() => toggle(c)}>{c.isActive ? tr('أوقفه', 'Turn off') : tr('شغّله', 'Turn on')}</Button>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title={tr('ما فيه أكواد للحين', 'No codes yet')} />
      )}
    </section>
  );
}

export default function AdminCoupons() {
  const { tr } = useI18n();
  usePageTitle(tr('أكواد الخصم', 'Discount codes'));
  return (
    <div className="space-y-8">
      <CouponManager />
      <CompanyCodes />
      <Coupons />
    </div>
  );
}
