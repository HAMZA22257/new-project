import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, BadgeCheck, CreditCard, ShieldCheck, MessageCircle, Tag, Undo2 } from 'lucide-react';
import { Button, Modal, TextArea, cx } from './ui.jsx';
import { Picker } from './Picker.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useToast } from '../lib/toast.jsx';
import { get, post } from '../lib/api.js';
import { errorMessage } from '../lib/messages.js';
import { formatDate, formatNumber, formatPrice, formatTime } from '../lib/format.js';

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
  const [useWallet, setUseWallet] = useState(true);
  const [tip, setTip] = useState(0);
  const [coupon, setCoupon] = useState(null);
  const [codeText, setCodeText] = useState('');
  const [codeBusy, setCodeBusy] = useState(false);
  const p = r.payment;
  const synced = useRef(false);
  const { data: loyalty } = useQuery({ queryKey: ['loyalty'], queryFn: () => get('/me/loyalty'), enabled: side === 'customer' && !!p?.canPay, staleTime: 60_000 });
  const { data: wallet } = useQuery({ queryKey: ['wallet'], queryFn: () => get('/me/wallet'), enabled: side === 'customer' && !!p?.canPay, staleTime: 60_000 });
  // المبلغ النهائي من الخادم (نفس حساب الدفع: كود الشركة، بلس، النقاط، الكود، الرصيد) — الحساب تحت تقدير لين يوصل
  const { data: quote } = useQuery({
    queryKey: ['pay-preview', r.ref, usePoints, useWallet, tip, coupon?.code],
    queryFn: () => post(`/requests/${r.ref}/pay/preview`, { usePoints, useWallet, tip, couponCode: coupon?.code }),
    enabled: side === 'customer' && !!p?.canPay,
    staleTime: 30_000,
    placeholderData: (prev) => prev,
  });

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
      const res = await post(`/requests/${r.ref}/pay`, { usePoints: usePoints && points > 0, useWallet: useWallet && walletUse > 0, tip, couponCode: coupon?.code });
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
  // رصيد فزعة (الهدايا): ينخصم من الباقي، ويبقى ريال واحد بالبطاقة
  const afterPoints = Math.max(1, (usePoints && points > 0 ? p.amount - discount : p.amount) - (coupon?.discount || 0));
  const walletUse = Math.max(0, Math.min(wallet?.balance || 0, afterPoints - 1));
  const total = quote?.total ?? afterPoints - (useWallet ? walletUse : 0) + tip;

  if (side === 'customer' && p.canPay) {
    return (
      <section className="panel p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <span className="service-icon tone-1 size-11!"><ShieldCheck className="size-5.5" /></span>
          <div className="min-w-0 flex-1">
            <h3 className="font-bold">{p.deposit ? tr('ادفع العربون عشان يتأكد حجزك', 'Pay the deposit to confirm your booking') : tr('ادفع عن طريق فزعة — فلوسك محفوظة', 'Pay via Fazaa — your money is protected')}</h3>
            <p className="mt-1 text-[0.9375rem] text-slate-600">
              {p.deposit
                ? tr(`ادفعه قبل ${p.depositDueAt ? formatTime(new Date(p.depositDueAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Riyadh' }), locale) : 'ساعة'} وإلا ينلغي الحجز. ينخصم من السعر، والباقي تدفعه للشركة بعد الشغل. لو ألغيت قبل الموعد بـ 24 ساعة يرجع لك كامل.`, 'Pay it within the hour or the booking is cancelled. It comes off the price; pay the rest to the company after the job. Cancel 24h+ before and you get it all back.')
                : tr('المبلغ ينحفظ عندنا وما يوصل الشركة إلا بعد ما يخلص الشغل وتأكد. لو انلغى الطلب يرجع لك كامل تلقائيًا.', "We hold the money and only release it to the company after the job is done. If the request is cancelled, you get it all back automatically.")}
            </p>
          </div>
        </div>
        {points > 0 && (
          <label className="mt-4 flex items-center gap-2.5 rounded-2xl bg-amber-50 px-3 py-2.5 text-[0.9375rem] ring-1 ring-amber-100">
            <input type="checkbox" checked={usePoints} onChange={(e) => setUsePoints(e.target.checked)} className="size-4.5 accent-brand-600" />
            <MessageCircle className="size-4.5 text-amber-600" />
            <span>{tr(`استخدم ${formatNumber(points, locale)} نقطة — خصم ${formatPrice(discount, locale)}`, `Use ${points} points — ${formatPrice(discount, locale)} off`)}</span>
          </label>
        )}
        <div className="mt-3">
          {coupon ? (
            <p className="flex flex-wrap items-center gap-2 rounded-2xl bg-emerald-50 px-3 py-2.5 text-[0.9375rem] font-semibold text-emerald-800 ring-1 ring-emerald-100">
              <Tag className="size-4" aria-hidden="true" /> {tr(`كود ${coupon.code}: خصم ${formatPrice(coupon.discount, locale)}`, `Code ${coupon.code}: ${formatPrice(coupon.discount, locale)} off`)}
              <button type="button" onClick={() => setCoupon(null)} className="ms-auto text-sm text-slate-500 hover:underline">{tr('شيله', 'Remove')}</button>
            </p>
          ) : (
            <form
              className="flex items-center gap-2"
              onSubmit={async (e) => {
                e.preventDefault();
                setCodeBusy(true);
                try {
                  setCoupon(await post(`/requests/${r.ref}/coupon`, { code: codeText.trim() }));
                } catch (err) {
                  toast.error(errorMessage(err, locale));
                } finally {
                  setCodeBusy(false);
                }
              }}
            >
              <input value={codeText} onChange={(e) => setCodeText(e.target.value.toUpperCase())} dir="ltr" maxLength={30} placeholder={tr('عندك كود خصم؟', 'Discount code?')} aria-label={tr('كود الخصم', 'Discount code')} className="h-10 min-w-0 flex-1 rounded-full border border-[var(--line)] bg-[var(--surface)] px-4 text-sm" />
              <Button type="submit" size="sm" variant="secondary" loading={codeBusy} disabled={codeText.trim().length < 3}>{tr('طبّق', 'Apply')}</Button>
            </form>
          )}
        </div>
        {walletUse > 0 && (
          <label className="mt-3 flex items-center gap-2.5 rounded-2xl bg-brand-50 px-3 py-2.5 text-[0.9375rem] ring-1 ring-brand-100">
            <input type="checkbox" checked={useWallet} onChange={(e) => setUseWallet(e.target.checked)} className="size-4.5 accent-brand-600" />
            <span>{tr(`استخدم رصيدك في فزعة — ${formatPrice(walletUse, locale)}`, `Use your Fazaa balance — ${formatPrice(walletUse, locale)}`)}</span>
          </label>
        )}
        {quote?.plusOff > 0 && (
          <p className="mt-3 flex items-center gap-2 rounded-2xl bg-emerald-50 px-3 py-2.5 text-[0.9375rem] font-semibold text-emerald-800 ring-1 ring-emerald-100">
            <BadgeCheck className="size-4" aria-hidden="true" /> {tr(`خصم فزعة بلس: ${formatPrice(quote.plusOff, locale)}`, `Fazaa Plus discount: ${formatPrice(quote.plusOff, locale)}`)}
          </p>
        )}
        {!p.deposit && (
          <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
            <span className="font-semibold text-slate-700">{tr('إكرامية للفني (اختياري):', 'Tip for the technician (optional):')}</span>
            {[0, 10, 20, 50].map((v) => (
              <button key={v} type="button" onClick={() => setTip(v)} className={cx('rounded-full px-3 py-1 font-semibold ring-1 transition', tip === v ? 'bg-brand-600 text-white ring-brand-600' : 'bg-[var(--surface)] ring-[var(--line)] hover:ring-brand-300')}>{v ? formatPrice(v, locale) : tr('بدون', 'None')}</button>
            ))}
          </div>
        )}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <p>
            <b className="text-2xl font-extrabold tabular-nums text-brand-800">{formatPrice(total, locale)}</b>
            {total - tip !== p.amount && <s className="ms-2 text-slate-400 tabular-nums">{formatPrice(p.amount, locale)}</s>}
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
      <p className="flex flex-wrap items-center gap-2 text-[0.9375rem]">
        {p.status === 'refunded' ? <Undo2 className="size-5 text-slate-600" /> : p.status === 'released' ? <BadgeCheck className="size-5 text-brand-700" /> : <ShieldCheck className="size-5 text-brand-700" />}
        <span className="font-bold">
          {side === 'company'
            ? {
                held: tr(`العميل دفع ${formatPrice(p.gross ?? p.paid, locale)}${p.ownDiscount ? ` (بعد كود خصمك ${formatPrice(p.ownDiscount, locale)})` : ''} عن طريق فزعة — محفوظة وتتحول لك بعد ما يخلص الشغل${p.commissionPercent ? ` (ناقص عمولة فزعة ${formatNumber(p.commissionPercent, locale)}% ورسوم الدفع)` : ''}`, `The customer paid ${formatPrice(p.gross ?? p.paid, locale)}${p.ownDiscount ? ` (after your code, -${formatPrice(p.ownDiscount, locale)})` : ''} via Fazaa — held until the job is done${p.commissionPercent ? ` (minus Fazaa's ${p.commissionPercent}% commission and payment fees)` : ''}`),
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
      {p.tip > 0 && p.status !== 'refunded' && <p className="mt-1 text-sm font-semibold text-brand-800">{tr(`+ إكرامية ${formatPrice(p.tip, locale)} للفني 💚 (توصل كاملة بدون عمولة)`, `+ ${formatPrice(p.tip, locale)} tip for the technician 💚 (no commission)`)}</p>}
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
      {side === 'customer' && p.status === 'held' && !p.canRelease && !p.issue && (
        <p className="mt-1 text-sm text-slate-600">{tr('ما يوصل الشركة إلا بعد ما يخلص الشغل. لو انلغى الطلب يرجع لك كامل.', 'It reaches the company only after the job is done. If cancelled, you get it all back.')}</p>
      )}
      <IssueBox r={r} side={side} onDone={refresh} />
    </section>
  );
}

const ISSUE_REASONS = (tr) => [
  { value: 'not_done', label: tr('الشغل ما خلص', 'The job is not finished') },
  { value: 'poor_quality', label: tr('الشغل مو زين / العطل رجع', 'Poor work / the problem came back') },
  { value: 'no_show', label: tr('الفني ما جا', 'The technician did not come') },
  { value: 'overcharged', label: tr('طلبوا مبلغ زيادة', 'They asked for more money') },
  { value: 'other', label: tr('سبب ثاني', 'Other') },
];

/** "عندي مشكلة": التحويل للشركة يوقف لين تنحل (الشركة تحلها أو ترجّع المبلغ، وإلا يرجع تلقائيًا بعد 7 أيام) */
function IssueBox({ r, side, onDone }) {
  const { tr, locale } = useI18n();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('not_done');
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const p = r.payment;
  const i = p.issue;
  const run = async (fn, ok) => {
    setBusy(true);
    try {
      await fn();
      onDone();
      setOpen(false);
      toast.success(ok);
    } catch (err) {
      toast.error(errorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  };
  const reasonLabel = i && ISSUE_REASONS(tr).find((x) => x.value === i.reason)?.label;
  return (
    <>
      {side === 'customer' && p.canIssue && (
        <button type="button" onClick={() => setOpen(true)} className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-rose-700 hover:underline">
          <AlertTriangle className="size-4" /> {tr('عندي مشكلة — وقّف التحويل للشركة', 'I have a problem — pause the payout')}
        </button>
      )}
      {i && ['open', 'company_fixed', 'escalated'].includes(i.status) && (
        <div className="mt-3 rounded-2xl bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-100">
          <p className="font-bold">{tr(`مشكلة مفتوحة: ${reasonLabel}`, `Open problem: ${reasonLabel}`)}</p>
          {i.details && <p className="mt-0.5">{i.details}</p>}
          {i.status === 'open' && (
            <p className="mt-1">
              {side === 'customer'
                ? tr(`وقفنا التحويل للشركة. لو ما حلّتها أو رجّعت لك المبلغ لين ${formatDate(i.refundBy, locale)}، يرجع لك تلقائيًا.`, `The payout is paused. If the company doesn't fix it or refund you by ${formatDate(i.refundBy, locale)}, you get your money back automatically.`)
                : tr(`حلّها مع العميل في المحادثة واضغط «حلّيت المشكلة» — وإلا يرجع المبلغ للعميل تلقائيًا ${formatDate(i.refundBy, locale)}.`, `Solve it with the customer in the chat, then tap "Fixed" — otherwise the customer is refunded on ${formatDate(i.refundBy, locale)}.`)}
            </p>
          )}
          {i.status === 'company_fixed' && (
            <p className="mt-1">
              {side === 'customer'
                ? tr(`الشركة تقول إنها حلّتها. لو تمام اضغط «الشغل تمام»، ولو لسه اضغط «لسه المشكلة موجودة» (وإلا يكمل التحويل ${formatDate(i.releaseBy, locale)}).`, `The company says it's fixed. Confirm, or tap "Still not fixed" (otherwise the payout continues on ${formatDate(i.releaseBy, locale)}).`)
                : tr('بلّغنا العميل إنك حلّيتها — ننتظر تأكيده.', 'We told the customer you fixed it — waiting for confirmation.')}
            </p>
          )}
          {i.status === 'escalated' && <p className="mt-1">{tr('فريق فزعة يراجع المشكلة الحين — المبلغ محفوظ لين نقرر.', 'The Fazaa team is reviewing it — the money stays held until we decide.')}</p>}
          <div className="mt-2 flex flex-wrap gap-2">
            {i.canMarkFixed && <Button size="sm" loading={busy} onClick={() => run(() => post(`/requests/${r.ref}/pay-issue/fixed`), tr('بلّغنا العميل', 'The customer was told'))}>{tr('حلّيت المشكلة', 'Fixed')}</Button>}
            {i.canRefund && <Button size="sm" variant="secondary" loading={busy} onClick={() => run(() => post(`/requests/${r.ref}/pay-issue/refund`), tr('رجّعنا المبلغ للعميل', 'Refunded'))}>{tr('رجّع المبلغ للعميل', 'Refund the customer')}</Button>}
            {i.canEscalate && <Button size="sm" variant="secondary" loading={busy} onClick={() => run(() => post(`/requests/${r.ref}/pay-issue/escalate`), tr('حوّلناها لفريق فزعة', 'Sent to the Fazaa team'))}>{tr('لسه المشكلة موجودة', 'Still not fixed')}</Button>}
          </div>
        </div>
      )}
      {open && (
        <Modal open onClose={() => setOpen(false)} title={tr('وش المشكلة؟', "What's the problem?")}>
          <div className="space-y-4">
            <p className="text-[0.9375rem] text-slate-600">{tr('بنوقف تحويل المبلغ للشركة ونبلّغها. لو ما حلّتها خلال 7 أيام يرجع لك المبلغ كامل تلقائيًا.', "We'll pause the payout and tell the company. If it isn't solved within 7 days, you get a full refund automatically.")}</p>
            <Picker label={tr('السبب', 'Reason')} value={reason} onChange={setReason} options={ISSUE_REASONS(tr)} />
            <TextArea label={tr('تفاصيل (اختياري)', 'Details (optional)')} rows={3} maxLength={1000} value={details} onChange={(e) => setDetails(e.target.value)} />
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setOpen(false)}>{tr('إلغاء', 'Cancel')}</Button>
              <Button loading={busy} onClick={() => run(() => post(`/requests/${r.ref}/pay-issue`, { reason, details }), tr('وقفنا التحويل وبلّغنا الشركة', 'Payout paused and the company told'))}>{tr('بلّغ', 'Report')}</Button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
