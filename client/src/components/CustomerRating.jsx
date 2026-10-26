import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Star } from 'lucide-react';
import { Button, cx } from './ui.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useToast } from '../lib/toast.jsx';
import { post } from '../lib/api.js';
import { errorMessage } from '../lib/messages.js';
import { formatNumber } from '../lib/format.js';

export const CUSTOMER_TAGS = (tr) => ({
  respectful: tr('محترم', 'Respectful'),
  on_time: tr('في الموعد', 'On time'),
  clear: tr('واضح في طلبه', 'Clear request'),
  paid_fast: tr('دفع على طول', 'Paid promptly'),
  late: tr('تأخر', 'Was late'),
  rude: tr('أسلوبه مو زين', 'Rude'),
  changed_terms: tr('غيّر الاتفاق', 'Changed the deal'),
});

/** ملخص العميل للشركة: نجوم من الشركات + طلبات مكتملة + إلغاءات */
export function CustomerProfile({ p }) {
  const { tr, locale } = useI18n();
  if (!p) return null;
  const tags = CUSTOMER_TAGS(tr);
  return (
    <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-600">
      {p.rating != null ? (
        <span className="inline-flex items-center gap-1 font-semibold text-amber-700"><Star className="size-3.5 fill-current" />{formatNumber(p.rating, locale)} <span className="font-normal text-slate-500">({tr(`${formatNumber(p.ratings, locale)} تقييم من شركات`, `${p.ratings} company ratings`)})</span></span>
      ) : (
        <span>{tr('عميل جديد — ما قيّمته شركة للحين', 'New customer — no company ratings yet')}</span>
      )}
      <span>{tr(`${formatNumber(p.completed, locale)} طلب مكتمل`, `${p.completed} completed`)}</span>
      {p.cancelled > 0 && <span className={p.lateCancelled ? 'text-rose-700' : ''}>{tr(`ألغى ${formatNumber(p.cancelled, locale)} بعد القبول`, `${p.cancelled} cancelled after acceptance`)}</span>}
      {p.tags.map((t) => <span key={t} className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700">{tags[t]}</span>)}
    </p>
  );
}

/** الشركة تقيّم العميل بعد ما يخلص الطلب */
export function RateCustomer({ r }) {
  const { tr, locale } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const [stars, setStars] = useState(r.customerRating?.stars || 0);
  const [picked, setPicked] = useState(r.customerRating?.tags || []);
  const [busy, setBusy] = useState(false);
  if (!r.canRateCustomer) return null;
  const tags = CUSTOMER_TAGS(tr);
  const toggle = (t) => setPicked((s) => (s.includes(t) ? s.filter((x) => x !== t) : s.length < 4 ? [...s, t] : s));
  async function save() {
    setBusy(true);
    try {
      await post(`/requests/${r.ref}/rate-customer`, { stars, tags: picked });
      qc.invalidateQueries({ queryKey: ['request', r.ref] });
      toast.success(tr('حفظنا تقييمك للعميل', 'Rating saved'));
    } catch (err) {
      toast.error(errorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mt-4 border-t border-[var(--line)] pt-4">
      <p className="text-sm font-bold">{r.customerRating ? tr('تقييمك للعميل', 'Your rating of the customer') : tr('قيّم العميل', 'Rate the customer')}</p>
      <p className="text-xs text-slate-500">{tr('الشركات الثانية تشوف المتوسط بس، بدون اسمك.', 'Other companies only see the average, not your name.')}</p>
      <div className="mt-2 flex gap-1" role="radiogroup" aria-label={tr('النجوم', 'Stars')}>
        {[1, 2, 3, 4, 5].map((i) => (
          <button key={i} type="button" role="radio" aria-checked={stars === i} aria-label={tr(`${i} نجوم`, `${i} stars`)} onClick={() => setStars(i)} className="rounded p-0.5">
            <Star className={cx('size-6', i <= stars ? 'fill-amber-400 text-amber-400' : 'text-slate-300')} />
          </button>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {Object.entries(tags).map(([k, label]) => (
          <button key={k} type="button" onClick={() => toggle(k)} aria-pressed={picked.includes(k)} className={cx('rounded-full px-2.5 py-1 text-xs font-semibold ring-1 transition', picked.includes(k) ? 'bg-brand-50 text-brand-800 ring-brand-300' : 'text-slate-600 ring-[var(--line)] hover:ring-brand-200')}>{label}</button>
        ))}
      </div>
      <Button size="sm" className="mt-3" disabled={!stars} loading={busy} onClick={save}>{tr('احفظ', 'Save')}</Button>
    </div>
  );
}
