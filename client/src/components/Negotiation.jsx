import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Handshake } from 'lucide-react';
import { Button, TextField } from './ui.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useToast } from '../lib/toast.jsx';
import { post } from '../lib/api.js';
import { errorMessage } from '../lib/messages.js';
import { formatPrice } from '../lib/format.js';

/** التفاوض: العميل يقترح سعر ثاني، والشركة توافق أو ترفض (أو ترسل عرض جديد) */
export function CounterBox({ r, side }) {
  const { tr, locale } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const c = r.quote?.counter;
  if (!c && !r.canCounter) return null;
  const run = async (fn, ok) => {
    setBusy(true);
    try {
      await fn();
      qc.invalidateQueries({ queryKey: ['request', r.ref] });
      setOpen(false);
      toast.success(ok);
    } catch (err) {
      toast.error(errorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  };
  if (c) {
    return (
      <div className="mt-3 w-full rounded-2xl bg-amber-50 p-3 text-[0.9375rem] text-amber-900 ring-1 ring-amber-100">
        <p className="flex items-center gap-2 font-bold"><Handshake className="size-4.5" /> {side === 'customer' ? tr(`اقترحت ${formatPrice(c.amount, locale)} — ننتظر رد الشركة`, `You suggested ${formatPrice(c.amount, locale)} — waiting for the company`) : tr(`العميل يقترح ${formatPrice(c.amount, locale)}`, `The customer suggests ${formatPrice(c.amount, locale)}`)}</p>
        {c.note && <p className="mt-1 text-sm">{c.note}</p>}
        {r.canAnswerCounter && (
          <div className="mt-2 flex flex-wrap gap-2">
            <Button size="sm" loading={busy} onClick={() => run(() => post(`/requests/${r.ref}/counter/accept`), tr('وافقت على السعر', 'Price accepted'))}>{tr('وافق', 'Accept')}</Button>
            <Button size="sm" variant="secondary" loading={busy} onClick={() => run(() => post(`/requests/${r.ref}/counter/decline`), tr('بلّغنا العميل', 'The customer was told'))}>{tr('ارفض', 'Decline')}</Button>
            <span className="self-center text-xs">{tr('أو عدّل عرضك وأرسل سعر جديد', 'or edit your quote with a new price')}</span>
          </div>
        )}
      </div>
    );
  }
  return (
    <div className="mt-3 w-full">
      {!open ? (
        <button type="button" onClick={() => setOpen(true)} className="link inline-flex items-center gap-1.5 text-sm">
          <Handshake className="size-4" /> {tr('السعر عالي؟ اقترح سعر ثاني', 'Too high? Suggest another price')}
        </button>
      ) : (
        <div className="flex flex-wrap items-end gap-2 rounded-2xl bg-[var(--mist)] p-3 ring-1 ring-[var(--line)]">
          <TextField label={tr('السعر اللي تقترحه (ريال)', 'Your price (SAR)')} type="number" inputMode="decimal" min="1" value={amount} onChange={(e) => setAmount(e.target.value)} className="w-40" />
          <TextField label={tr('ملاحظة (اختياري)', 'Note (optional)')} value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} className="min-w-48 flex-1" />
          <Button size="sm" loading={busy} disabled={!(Number(amount) > 0)} onClick={() => run(() => post(`/requests/${r.ref}/counter`, { amount: Number(amount), note }), tr('أرسلنا اقتراحك للشركة', 'Sent to the company'))}>{tr('أرسل', 'Send')}</Button>
          <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>{tr('إلغاء', 'Cancel')}</Button>
        </div>
      )}
    </div>
  );
}
