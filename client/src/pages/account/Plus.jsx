import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Crown, CreditCard } from 'lucide-react';
import { Button, PageLoader, Segmented } from '../../components/ui.jsx';
import { useI18n } from '../../lib/i18n.jsx';
import { useToast } from '../../lib/toast.jsx';
import { get, post } from '../../lib/api.js';
import { errorMessage } from '../../lib/messages.js';
import { formatDate, formatNumber, formatPrice } from '../../lib/format.js';
import { usePageTitle } from '../../lib/usePageTitle.js';

/** "فزعة بلس" للعملاء: نقاط مضاعفة، خصم إضافي، وإلغاء الحجز الفوري بدون ما ينحسب متأخر */
export function PlusBadge() {
  const { tr } = useI18n();
  return <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800"><Crown className="size-3.5" /> {tr('فزعة بلس', 'Fazaa Plus')}</span>;
}

export function PlusPage() {
  const { tr, locale } = useI18n();
  usePageTitle(tr('فزعة بلس', 'Fazaa Plus'));
  const qc = useQueryClient();
  const toast = useToast();
  const [period, setPeriod] = useState('yearly');
  const [busy, setBusy] = useState(false);
  const synced = useRef(false);
  const { data, isLoading } = useQuery({ queryKey: ['plus'], queryFn: () => get('/me/plus') });
  // رجع من صفحة الدفع: نتأكد من ميسّر
  useEffect(() => {
    if (synced.current || !new URLSearchParams(window.location.search).get('payment')) return;
    synced.current = true;
    post('/me/plus/sync').then(() => qc.invalidateQueries({ queryKey: ['plus'] })).catch(() => {});
  }, [qc]);
  if (isLoading || !data) return <PageLoader />;
  const p = data.perks;
  async function subscribe() {
    setBusy(true);
    try {
      const res = await post('/me/plus/checkout', { period });
      window.location.assign(res.url);
    } catch (err) {
      toast.error(errorMessage(err, locale));
      setBusy(false);
    }
  }
  const perks = [
    tr(`نقاط مضاعفة ×${formatNumber(p.pointsMultiplier, locale)} على كل طلب يخلص وتدفعه عن طريق فزعة`, `${p.pointsMultiplier}× points on every completed request paid via Fazaa`),
    p.payDiscountPercent > 0 && tr(`خصم إضافي ${formatNumber(p.payDiscountPercent, locale)}% (لين ${formatNumber(p.payDiscountMaxSar ?? 50, locale)} ريال) لما تدفع عن طريق فزعة`, `Extra ${p.payDiscountPercent}% off (up to ${p.payDiscountMaxSar ?? 50} SAR) when you pay through Fazaa`),
    tr('ألغِ الحجز الفوري متى ما بغيت بدون ما ينحسب عليك إلغاء متأخر', 'Cancel instant bookings anytime without a late-cancel mark'),
    tr('شارة «فزعة بلس» وأولوية في الدعم', 'A Plus badge and priority support'),
  ].filter(Boolean);
  return (
    <div className="space-y-5">
      <section className="deep relative overflow-hidden rounded-[28px] p-6 sm:p-8">
        <div className="deep-lines" aria-hidden="true" />
        <div className="relative">
          <h2 className="flex items-center gap-2 text-2xl font-extrabold"><Crown className="size-7 text-amber-300" /> {tr('فزعة بلس', 'Fazaa Plus')}</h2>
          <p className="mt-1 text-white/80">{tr('للي يطلبون خدمات كثير: وفّر أكثر واحجز براحتك.', 'For people who book often: save more and book with peace of mind.')}</p>
          {data.active && <p className="mt-3 inline-flex rounded-full bg-white/15 px-3 py-1 text-sm font-bold">{tr(`مشترك لين ${formatDate(data.until, locale)} ✓`, `Active until ${formatDate(data.until, locale)} ✓`)}</p>}
        </div>
      </section>
      <section className="panel p-5 sm:p-6">
        <ul className="space-y-2.5">
          {perks.map((x) => <li key={x} className="flex items-start gap-2 text-[15px]"><Check className="mt-0.5 size-5 shrink-0 text-brand-600" /> {x}</li>)}
        </ul>
        {data.available ? (
          <div className="mt-5 flex flex-wrap items-end justify-between gap-4 border-t border-[var(--line)] pt-5">
            <div>
              <Segmented value={period} onChange={setPeriod} options={[{ value: 'monthly', label: tr('شهري', 'Monthly') }, { value: 'yearly', label: tr('سنوي', 'Yearly') }]} />
              <p className="mt-3 text-3xl font-extrabold tabular-nums text-brand-800">{formatPrice(period === 'yearly' ? data.prices.yearly : data.prices.monthly, locale)}<span className="text-base font-semibold text-slate-500"> / {period === 'yearly' ? tr('سنة', 'year') : tr('شهر', 'month')}</span></p>
              <p className="text-xs text-slate-500">{tr('بدون تجديد تلقائي — تمدد لما تبي.', 'No auto-renewal — extend when you want.')}</p>
            </div>
            <Button onClick={subscribe} loading={busy}><CreditCard className="size-4.5" /> {data.active ? tr('مدّد اشتراكك', 'Extend') : tr('اشترك', 'Subscribe')}</Button>
          </div>
        ) : (
          <p className="mt-5 rounded-2xl bg-[var(--mist)] px-4 py-3 text-sm text-slate-600">{tr('الاشتراك يفتح قريب — بنبلّغك أول ما يتاح.', 'Subscriptions open soon — we’ll let you know.')}</p>
        )}
      </section>
    </div>
  );
}
