import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Crown, Plus, TicketPercent } from 'lucide-react';
import { Button, Checkbox, ErrorAlert, PageLoader, Segmented, SelectField, TextField, useForm } from './ui.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useToast } from '../lib/toast.jsx';
import { get, patch, post } from '../lib/api.js';
import { errorMessage } from '../lib/messages.js';
import { formatDate, formatNumber, formatPrice } from '../lib/format.js';
import { useCatalog } from '../lib/catalog.js';

/** أكواد خصم العملاء على الدفع عن طريق فزعة: من الإدارة (الخصم على فزعة) أو من الشركة لعملائها (الخصم من مبلغها، ميزة Pro) */
export default function CouponManager({ company = false }) {
  const base = company ? '/company/coupons' : '/admin/customer-coupons';
  const key = company ? 'company-coupons' : 'admin-customer-coupons';
  const { tr, L, locale } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const { cities, services } = useCatalog();
  const { data, isLoading, error } = useQuery({ queryKey: [key], queryFn: () => get(base), retry: false });
  const [adding, setAdding] = useState(false);
  const blank = { code: '', kind: 'percent', value: '', maxDiscount: '', minAmount: '', maxUses: '', expiresAt: '', cityId: '', serviceId: '', firstOrderOnly: false, note: '' };
  const f = useForm(blank);
  async function create(e) {
    e.preventDefault();
    const v = f.values;
    const n = (x) => (x ? Number(x) : undefined);
    const res = await f.submit(() =>
      post(base, {
        code: v.code.trim(),
        ...(v.kind === 'percent' ? { percentOff: Number(v.value) } : { amountOff: Number(v.value) }),
        maxDiscount: n(v.maxDiscount), minAmount: n(v.minAmount), maxUses: n(v.maxUses), expiresAt: v.expiresAt || undefined,
        cityId: n(v.cityId), serviceId: n(v.serviceId), firstOrderOnly: v.firstOrderOnly, note: v.note.trim() || null,
      })
    );
    if (res?.coupons) {
      qc.setQueryData([key], res);
      setAdding(false);
      f.setValues(blank);
      toast.success(tr('انضاف الكود', 'Code added'));
    }
  }
  async function toggle(c) {
    try {
      qc.setQueryData([key], await patch(`${base}/${c.id}`, { isActive: !c.isActive }));
    } catch (err) {
      toast.error(errorMessage(err, locale));
    }
  }
  if (isLoading) return <PageLoader />;
  // الباقة المجانية: أكواد الشركة من مزايا Pro
  if (error?.code === 'pro_required') {
    return (
      <section className="panel flex flex-wrap items-center justify-between gap-3 p-5 sm:p-6">
        <div>
          <h2 className="flex items-center gap-2 font-sans text-lg font-bold"><TicketPercent className="size-5 text-rose-600" /> {tr('أكواد خصم لعملائك', 'Discount codes for your customers')}</h2>
          <p className="mt-1 text-sm text-slate-500">{tr('اعمل كود خاص بشركتك وعطه لعملائك — من مزايا فزعة Pro.', 'Create your own code for your customers — a Fazaa Pro feature.')}</p>
        </div>
        <Button to="/company/billing"><Crown className="size-4.5" /> {tr('رقّ لـ Pro', 'Upgrade to Pro')}</Button>
      </section>
    );
  }
  const list = data?.coupons || [];
  return (
    <section className="panel space-y-4 p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-sans text-lg font-bold"><TicketPercent className="size-5 text-rose-600" /> {company ? tr('أكواد خصم لعملائك', 'Discount codes for your customers') : tr('أكواد خصم العملاء', 'Customer discount codes')}</h2>
          <p className="mt-1 text-sm text-slate-500">{company
            ? tr('عطه لعملائك (واتساب، بوستر، سوشيال). العميل يكتبه وهو يدفع لك عن طريق فزعة، والخصم ينقص من مبلغك أنت.', 'Share it with your customers. They enter it when paying you through Fazaa, and the discount comes off your amount.')
            : tr('العميل يكتب الكود وهو يدفع عن طريق فزعة. الخصم عليكم، والشركة تاخذ حقها كامل. أكواد الشركات الخاصة تحت.', 'Customers enter the code when paying via Fazaa. Fazaa funds the discount. Companies’ own codes are below.')}</p>
        </div>
        <Button variant="secondary" onClick={() => setAdding((x) => !x)}><Plus className="size-4" /> {tr('كود جديد', 'New code')}</Button>
      </div>
      {adding && (
        <form onSubmit={create} className="grid gap-3 rounded-2xl bg-[var(--mist)] p-4 sm:grid-cols-3" noValidate>
          <ErrorAlert error={f.error} className="sm:col-span-3" />
          <TextField label={tr('الكود', 'Code')} dir="ltr" maxLength={30} value={f.values.code} onChange={(e) => f.setValues((s) => ({ ...s, code: e.target.value.toUpperCase() }))} placeholder="WELCOME20" error={f.errors.code && tr('حروف إنجليزية وأرقام، أو مستخدم', 'Letters & digits, or taken')} />
          <div>
            <p className="label">{tr('نوع الخصم', 'Type')}</p>
            <Segmented value={f.values.kind} onChange={(kind) => f.setValues((s) => ({ ...s, kind }))} options={[{ value: 'percent', label: '%' }, { value: 'amount', label: tr('ريال', 'SAR') }]} />
          </div>
          <TextField type="number" min="1" label={f.values.kind === 'percent' ? tr('النسبة', 'Percent') : tr('المبلغ', 'Amount')} value={f.values.value} onChange={f.set('value')} />
          {f.values.kind === 'percent' && <TextField type="number" min="1" label={tr('أقصى خصم (ريال، اختياري)', 'Max discount (optional)')} value={f.values.maxDiscount} onChange={f.set('maxDiscount')} />}
          <TextField type="number" min="1" label={tr('أقل مبلغ للطلب (اختياري)', 'Min order (optional)')} value={f.values.minAmount} onChange={f.set('minAmount')} />
          <TextField type="number" min="1" label={tr('عدد الاستخدام (اختياري)', 'Max uses (optional)')} value={f.values.maxUses} onChange={f.set('maxUses')} />
          <TextField type="date" label={tr('ينتهي (اختياري)', 'Expires (optional)')} value={f.values.expiresAt} onChange={f.set('expiresAt')} />
          {!company && (<>
          <SelectField searchable label={tr('المدينة', 'City')} value={f.values.cityId} onChange={f.set('cityId')}>
            <option value="">{tr('كل المدن', 'All cities')}</option>
            {cities.map((c) => <option key={c.id} value={c.id}>{L(c)}</option>)}
          </SelectField>
          <SelectField label={tr('الخدمة', 'Service')} value={f.values.serviceId} onChange={f.set('serviceId')}>
            <option value="">{tr('كل الخدمات', 'All services')}</option>
            {services.map((s) => <option key={s.id} value={s.id}>{L(s)}</option>)}
          </SelectField>
          </>)}
          <Checkbox className="sm:col-span-3" label={company ? tr('لأول طلب معكم بس (عملاء جدد)', 'First order with you only (new customers)') : tr('لأول طلب بس (عملاء جدد)', 'First order only (new customers)')} checked={f.values.firstOrderOnly} onChange={(e) => f.setValues((s) => ({ ...s, firstOrderOnly: e.target.checked }))} />
          <Button type="submit" loading={f.submitting} disabled={!f.values.code.trim() || !Number(f.values.value)} className="sm:col-span-3 sm:justify-self-start">{tr('أضف الكود', 'Add code')}</Button>
        </form>
      )}
      {list.length > 0 && (
        <ul className="divide-y divide-[var(--line)] rounded-2xl ring-1 ring-[var(--line)]">
          {list.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <bdi className="rounded-lg bg-slate-100 px-2.5 py-1 font-mono text-sm font-bold tracking-wider">{c.code}</bdi>
              <span className="font-bold text-rose-700">{c.percentOff ? `${formatNumber(c.percentOff, locale)}%` : formatPrice(c.amountOff, locale)}</span>
              <span className="text-sm text-slate-500">{tr(`استُخدم ${formatNumber(c.usedCount, locale)}${c.maxUses ? ` من ${formatNumber(c.maxUses, locale)}` : ''}`, `Used ${c.usedCount}${c.maxUses ? ` of ${c.maxUses}` : ''}`)}{c.firstOrderOnly && tr(' · أول طلب', ' · first order')}{c.expiresAt && tr(` · ينتهي ${formatDate(c.expiresAt, locale)}`, ` · expires ${formatDate(c.expiresAt, locale)}`)}</span>
              <button type="button" className="link ms-auto text-sm" onClick={() => toggle(c)}>{c.isActive ? tr('وقّفه', 'Pause') : tr('شغّله', 'Resume')}</button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
