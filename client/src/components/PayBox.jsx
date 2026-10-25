import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BadgeCheck, CreditCard, ShieldCheck, Sparkles, Undo2 } from 'lucide-react';
import { Button, cx } from './ui.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useToast } from '../lib/toast.jsx';
import { get, post } from '../lib/api.js';
import { errorMessage } from '../lib/messages.js';
import { formatDate, formatNumber, formatPrice } from '../lib/format.js';

/*
  "ادفع عن طريق فزعة": المبلغ ينحجز عند فزعة، وما يوصل الشركة إلا بعد ما يخلص الشغل
  (العميل يأكد، أو تلقائيًا بعد 3 أيام). انلغى الطلب؟ يرجع كامل تلقائيًا.
*/
export function PayBox({ r, side }) {
  const { tr, locale } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [usePoints, setUsePoints] = useState(true);
  const p = r.payment;
  const synced = useRef(false);
  const { data: loyalty } = useQuery({ queryKey: ['loyalty'], queryFn: () => get('/me/loyalty'), enabled: side === 'customer' && !!p?.canPay, staleTime: 60_000 });

  // رجع من صفحة الدفع (?payment=RP-...): نتأكد من ميسّر ونحدّث الصفحة
  useEffect(() => {
    if (synced.current || !new URLSearchParams(window.location.search).get('payment')) return;
    synced.current = true;
    post(`/requests/${r.ref}/pay/sync`)
      .then(() => qc.invalidateQueries({ queryKey: ['request', r.ref] }))
      .catch(() => {});
  }, [r.ref, qc]);

  if (!p) return null;
  const refresh = () => qc.invalidateQueries({ queryKey: ['request', r.ref] });

  async function pay() {
    setBusy(true);
    try {
      const res = await post(`/requests/${r.ref}/pay`, { usePoints: usePoints && points > 0 });
      window.location.assign(res.url);
    } catch (err) {
      toast.error(errorMessage(err, locale));
      setBusy(false);
    }
  }
  async function release() {
    setBusy(true);
    try {
      await post(`/requests/${r.ref}/release`);
      refresh();
      toast.success(tr('تمام! حوّلنا المبلغ للشركة', 'Done! The payment was released to the company'));
    } catch (err) {
      toast.error(errorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  }

  // خصم النقاط: كل 100 نقطة = 5 ريال، لين 20% من المبلغ
  const rules = loyalty?.rules;
  const blocks = rules ? Math.min(Math.floor((loyalty.balance || 0) / rules.block), Math.floor((p.amount * rules.maxShare) / rules.sarPerBlock)) : 0;
  const points = blocks * (rules?.block || 0);
  const discount = blocks * (rules?.sarPerBlock || 0);

  if (side === 'customer' && p.canPay) {
    return (
      <section className="panel p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <span className="service-icon tone-1 size-11!"><ShieldCheck className="size-5.5" /></span>
          <div className="min-w-0 flex-1">
            <h3 className="font-bold">{tr('ادفع عن طريق فزعة — فلوسك محفوظة', 'Pay via Fazaa — your money is protected')}</h3>
            <p className="mt-1 text-[15px] text-slate-600">
              {tr('المبلغ ينحفظ عندنا وما يوصل الشركة إلا بعد ما يخلص الشغل وتأكد. لو انلغى الطلب يرجع لك كامل تلقائيًا.', "We hold the money and only release it to the company after the job is done. If the request is cancelled, you get it all back automatically.")}
            </p>
          </div>
        </div>
        {points > 0 && (
          <label className="mt-4 flex items-center gap-2.5 rounded-2xl bg-amber-50 px-3 py-2.5 text-[15px] ring-1 ring-amber-100">
            <input type="checkbox" checked={usePoints} onChange={(e) => setUsePoints(e.target.checked)} className="size-4.5 accent-brand-600" />
            <Sparkles className="size-4.5 text-amber-600" />
            <span>{tr(`استخدم ${formatNumber(points, locale)} نقطة — خصم ${formatPrice(discount, locale)}`, `Use ${points} points — ${formatPrice(discount, locale)} off`)}</span>
          </label>
        )}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <p>
            <b className="text-2xl font-extrabold tabular-nums text-brand-800">{formatPrice(usePoints && points > 0 ? p.amount - discount : p.amount, locale)}</b>
            {usePoints && points > 0 && <s className="ms-2 text-slate-400 tabular-nums">{formatPrice(p.amount, locale)}</s>}
          </p>
          <Button onClick={pay} loading={busy}><CreditCard className="size-4.5" /> {tr('ادفع الحين', 'Pay now')}</Button>
        </div>
        <p className="mt-2 text-xs text-slate-500">{tr('مدى، فيزا، ماستركارد وأبل باي — عن طريق ميسّر.', 'mada, Visa, Mastercard and Apple Pay — via Moyasar.')}</p>
      </section>
    );
  }

  const tone = p.status === 'refunded' ? 'bg-slate-50 ring-slate-200' : 'bg-brand-50 ring-brand-100';
  return (
    <section className={cx('rounded-[24px] p-4 ring-1 sm:px-5', tone)}>
      <p className="flex flex-wrap items-center gap-2 text-[15px]">
        {p.status === 'refunded' ? <Undo2 className="size-5 text-slate-600" /> : p.status === 'released' ? <BadgeCheck className="size-5 text-brand-700" /> : <ShieldCheck className="size-5 text-brand-700" />}
        <span className="font-bold">
          {side === 'company'
            ? {
                held: tr(`العميل دفع ${formatPrice(p.gross ?? p.paid, locale)} عن طريق فزعة — محفوظة وتتحول لك بعد ما يخلص الشغل`, `The customer paid ${formatPrice(p.gross ?? p.paid, locale)} via Fazaa — held until the job is done`),
                released: tr('المبلغ تحوّل لمستحقاتك', 'The payment was released to your payouts'),
                refunded: tr('المبلغ رجع للعميل', 'The payment was refunded to the customer'),
              }[p.status]
            : {
                held: tr(`دفعت ${formatPrice(p.paid, locale)} — محفوظة عند فزعة`, `You paid ${formatPrice(p.paid, locale)} — held by Fazaa`),
                released: tr('حوّلنا المبلغ للشركة ✓', 'Payment released to the company ✓'),
                refunded: tr(`رجّعنا لك ${formatPrice(p.paid, locale)} ✓`, `We refunded ${formatPrice(p.paid, locale)} ✓`),
              }[p.status]}
        </span>
      </p>
      {side === 'company' && p.status !== 'refunded' && (
        <p className="mt-1 text-sm text-slate-600">
          {tr('المبالغ توصلك على حساب الآيبان الموثّق.', 'Payouts go to your verified IBAN.')} <a href="/market/seller/payouts" className="link">{tr('حساب الاستلام', 'Payout account')}</a>
        </p>
      )}
      {side === 'customer' && p.canRelease && (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Button size="sm" onClick={release} loading={busy}>{tr('الشغل تمام — حوّل المبلغ للشركة', 'All good — release the payment')}</Button>
          {p.releaseAt && <span className="text-sm text-slate-600">{tr(`أو يتحول تلقائيًا ${formatDate(p.releaseAt, locale)} لو ما فيه مشكلة`, `Or it releases automatically on ${formatDate(p.releaseAt, locale)}`)}</span>}
        </div>
      )}
      {side === 'customer' && p.status === 'held' && !p.canRelease && (
        <p className="mt-1 text-sm text-slate-600">{tr('ما يوصل الشركة إلا بعد ما يخلص الشغل. لو انلغى الطلب يرجع لك كامل.', 'It reaches the company only after the job is done. If cancelled, you get it all back.')}</p>
      )}
    </section>
  );
}
