import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CreditCard, Receipt, ShieldCheck, Landmark, Copy, Check, Clock, Infinity as InfinityIcon } from 'lucide-react';
import { Alert, Badge, Button, ConfirmModal, ErrorAlert, Modal, PageLoader, TextField, cx } from '../../components/ui.jsx';
import PlanFeatures from '../../components/PlanFeatures.jsx';
import PaymentMethods from '../../components/PaymentMethods.jsx';
import { useI18n } from '../../lib/i18n.jsx';
import { useToast } from '../../lib/toast.jsx';
import { get, post } from '../../lib/api.js';
import { errorMessage, fieldMessage } from '../../lib/messages.js';
import { formatDate, formatPrice } from '../../lib/format.js';
import { usePageTitle } from '../../lib/usePageTitle.js';

const PAYMENT_STATUS = {
  pending: ['ينتظر الدفع', 'Pending', 'amber'],
  paid: ['مدفوع', 'Paid', 'green'],
  failed: ['ما كمل', 'Failed', 'red'],
  expired: ['منتهية', 'Expired', 'slate'],
  cancelled: ['ملغاة', 'Cancelled', 'slate'],
  refunded: ['مستردة', 'Refunded', 'purple'],
};
const METHOD = {
  moyasar: ['دفع إلكتروني', 'Online'],
  bank_transfer: ['تحويل بنكي', 'Bank transfer'],
  manual: ['من الإدارة', 'By admin'],
};

function CopyRow({ label, value, mono }) {
  const { tr } = useI18n();
  const [done, setDone] = useState(false);
  return (
    <div className="flex items-center justify-between gap-3 py-2.5">
      <div className="min-w-0">
        <p className="text-xs text-slate-500">{label}</p>
        <p className={cx('truncate font-bold text-slate-900', mono && 'ltr font-mono tracking-wide')}>{value}</p>
      </div>
      <button
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            setDone(true);
            setTimeout(() => setDone(false), 1600);
          } catch {
            /* المتصفح منع النسخ — يمكن تحديد النص يدويًا */
          }
        }}
        className="flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-sm font-semibold text-brand-700 transition hover:bg-brand-50"
        aria-label={tr(`نسخ ${label}`, `Copy ${label}`)}
      >
        {done ? <Check className="size-4" /> : <Copy className="size-4" />} {done ? tr('نُسخ', 'Copied') : tr('نسخ', 'Copy')}
      </button>
    </div>
  );
}

/** نافذة الدفع: اختيار الطريقة (بطاقة عبر ميسّر أو تحويل بنكي) ثم إكمالها */
function PayDialog({ plan, data, companyName, onClose, onDone }) {
  const { tr, L, locale } = useI18n();
  const toast = useToast();
  const methods = [data.canPay && 'card', data.canTransfer && 'bank'].filter(Boolean);
  const [method, setMethod] = useState(methods[0] || null);
  const [payerName, setPayerName] = useState(companyName || '');
  const [payerReference, setPayerReference] = useState('');
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState({});
  // كود الخصم
  const [codeText, setCodeText] = useState('');
  const [deal, setDeal] = useState(null);
  const [checking, setChecking] = useState(false);
  const [codeError, setCodeError] = useState(null);
  const price = deal ? deal.final : plan.price;
  const free = deal && deal.final === 0;

  async function checkCode() {
    setChecking(true);
    setCodeError(null);
    try {
      setDeal(await post('/company/billing/coupon', { planCode: plan.code, code: codeText.trim() }));
    } catch (err) {
      setDeal(null);
      setCodeError(fieldMessage(err?.fields?.couponCode, locale) || errorMessage(err, locale));
    } finally {
      setChecking(false);
    }
  }

  async function activateFree() {
    setBusy(true);
    try {
      await post('/company/billing/checkout', { planCode: plan.code, couponCode: deal.code });
      toast.success(tr('تفعّل اشتراك Pro بكود الخصم 🎉', 'Pro is active with your discount code 🎉'));
      onDone();
    } catch (err) {
      toast.error(errorMessage(err, locale));
      setBusy(false);
    }
  }

  async function payByCard() {
    setBusy(true);
    try {
      const res = await post('/company/billing/checkout', { planCode: plan.code, couponCode: deal?.code });
      if (res.activated) {
        onDone();
        return;
      }
      window.location.assign(res.url);
    } catch (err) {
      toast.error(errorMessage(err, locale));
      setBusy(false);
    }
  }

  async function sendTransfer(e) {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    try {
      await post('/company/billing/bank-transfer', { planCode: plan.code, payerName, payerReference: payerReference || null, couponCode: deal?.code });
      toast.success(tr('وصلنا إشعار التحويل. نفعّل اشتراكك بعد التأكد من وصول المبلغ ونبلغك فورًا.', 'Transfer received. We’ll activate your plan once the amount arrives and notify you right away.'));
      onDone();
    } catch (err) {
      if (err?.fields) setErrors(err.fields);
      toast.error(errorMessage(err, locale));
      setBusy(false);
    }
  }

  const option = (key, IconC, title, desc) => (
    <button
      key={key}
      type="button"
      onClick={() => setMethod(key)}
      aria-pressed={method === key}
      className={cx('flex w-full items-start gap-3 rounded-2xl border p-4 text-start transition', method === key ? 'border-brand-600 bg-brand-50/60 ring-1 ring-brand-600' : 'border-[var(--line)] hover:border-brand-300')}
    >
      <span className={cx('flex size-10 shrink-0 items-center justify-center rounded-xl', method === key ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-600')}><IconC className="size-5" /></span>
      <span className="min-w-0 flex-1">
        <span className="block font-bold text-slate-900">{title}</span>
        <span className="mt-0.5 block text-sm text-slate-600">{desc}</span>
      </span>
    </button>
  );

  return (
    <Modal
      open
      onClose={onClose}
      title={tr(`الاشتراك في ${L(plan)}`, `Subscribe to ${L(plan)}`)}
      size="max-w-xl"
      footer={
        free ? (
          <Button onClick={activateFree} loading={busy}><Check className="size-4.5" /> {tr('فعّل الاشتراك مجانًا', 'Activate for free')}</Button>
        ) : method === 'card' ? (
          <Button onClick={payByCard} loading={busy}><CreditCard className="size-4.5" /> {tr(`ادفع ${formatPrice(price, locale)}`, `Pay ${formatPrice(price, locale)}`)}</Button>
        ) : method === 'bank' ? (
          <Button type="submit" form="transfer-form" loading={busy}><Check className="size-4.5" /> {tr('أرسلت التحويل', 'I’ve sent the transfer')}</Button>
        ) : (
          <Button variant="secondary" onClick={onClose}>{tr('إغلاق', 'Close')}</Button>
        )
      }
    >
      <div className="space-y-4">
        <div className="flex items-baseline justify-between rounded-2xl bg-[var(--mist)] px-4 py-3">
          <span className="text-slate-600">{tr('المبلغ', 'Amount')}</span>
          <span className="flex items-baseline gap-2">
            {deal && <span className="text-base text-slate-500 line-through tabular-nums">{formatPrice(plan.price, locale)}</span>}
            <span className="text-2xl font-extrabold tabular-nums text-ink-700">{formatPrice(price, locale)}</span>
          </span>
        </div>

        {/* كود الخصم */}
        <div>
          <div className="flex items-end gap-2">
            <TextField
              className="flex-1"
              label={tr('عندك كود خصم؟', 'Have a discount code?')}
              dir="ltr"
              maxLength={30}
              value={codeText}
              onChange={(e) => {
                setCodeText(e.target.value.toUpperCase());
                setDeal(null);
                setCodeError(null);
              }}
              placeholder="CODE"
            />
            <Button variant="secondary" onClick={checkCode} loading={checking} disabled={codeText.trim().length < 3}>{tr('طبّق', 'Apply')}</Button>
          </div>
          {codeError && <p className="mt-1.5 text-sm text-red-600">{codeError}</p>}
          {deal && <p className="mt-1.5 text-sm font-semibold text-emerald-700">{tr(`تم! خصم ${formatPrice(deal.discount, locale)}`, `Applied! ${formatPrice(deal.discount, locale)} off`)}{free && tr(' — الاشتراك مجاني', ' — it’s free')}</p>}
        </div>

        {methods.length === 0 && !free && (
          <Alert tone="warning" title={tr('الدفع مو متاح حاليًا', 'Payment is not available right now')}>
            {tr('طرق الدفع ما تفعّلت للحين. ', 'Payment methods are not switched on yet. ')}
            <Link to="/contact" className="link">{tr('كلّمنا عشان تشترك', 'Contact us to subscribe')}</Link>
          </Alert>
        )}

        {methods.length > 1 && !free && (
          <div className="grid gap-2.5">
            {option('card', CreditCard, tr('بطاقة أو محفظة رقمية', 'Card or digital wallet'), tr('مدى، فيزا، ماستركارد، Apple Pay، STC Pay — يتفعّل الاشتراك فورًا.', 'mada, Visa, Mastercard, Apple Pay, STC Pay — activates instantly.'))}
            {option('bank', Landmark, tr('تحويل بنكي', 'Bank transfer'), tr('حوّل لحساب فزعة، ويتفعّل الاشتراك بعد تأكيد وصول المبلغ.', 'Transfer to Fazaa’s account; activates once the amount is confirmed.'))}
          </div>
        )}

        {method === 'card' && !free && (
          <div className="space-y-2">
            <PaymentMethods />
            <p className="text-sm text-slate-500">{tr('بتنتقل لصفحة الدفع الآمنة حقت ميسّر، وبعدها ترجع هنا تلقائيًا. وما نحفظ أي بيانات بطاقات.', 'You’ll go to Moyasar’s secure checkout and come back here automatically. We never store card details.')}</p>
            {data.gateway.testMode && <Alert tone="warning">{tr('بوابة الدفع في وضع الاختبار: ما بينخصم أي مبلغ حقيقي.', 'The gateway is in test mode: no real money will be charged.')}</Alert>}
          </div>
        )}

        {method === 'bank' && data.bank && !free && (
          <form id="transfer-form" onSubmit={sendTransfer} className="space-y-4" noValidate>
            <div className="divide-y divide-[var(--line)] rounded-2xl border border-[var(--line)] px-4">
              <CopyRow label={tr('البنك', 'Bank')} value={data.bank.bankName} />
              <CopyRow label={tr('اسم المستفيد', 'Beneficiary')} value={data.bank.beneficiary} />
              <CopyRow label="IBAN" value={data.bank.iban} mono />
            </div>
            <p className="text-sm text-slate-600">{tr('حوّل المبلغ بالضبط، وبعدين اكتب اسم الحساب اللي حوّلت منه ورقم العملية عشان نعرف تحويلك بسرعة.', 'Transfer the exact amount, then enter the sender name and transaction number so we can match it quickly.')}</p>
            <TextField label={tr('اسم الحساب اللي حوّلت منه', 'Sender account name')} required value={payerName} onChange={(e) => setPayerName(e.target.value)} error={errors.payerName} maxLength={120} />
            <TextField label={tr('رقم العملية (اختياري)', 'Transaction number (optional)')} dir="ltr" value={payerReference} onChange={(e) => setPayerReference(e.target.value)} error={errors.payerReference} maxLength={60} />
          </form>
        )}
      </div>
    </Modal>
  );
}

function Meter({ label, used, limit }) {
  const { tr } = useI18n();
  const pct = limit == null ? 100 : Math.min(100, Math.round((used / Math.max(1, limit)) * 100));
  return (
    <div>
      <div className="flex items-baseline justify-between text-sm">
        <span className="text-slate-600">{label}</span>
        <span className="font-bold tabular-nums text-slate-900">
          {used} / {limit == null ? <InfinityIcon className="inline size-4" aria-label={tr('بلا حد', 'Unlimited')} /> : limit}
        </span>
      </div>
      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100">
        <span className={cx('block h-full rounded-full transition-[width] duration-700', limit == null ? 'bg-brand-200' : pct >= 100 ? 'bg-amber-500' : 'bg-brand-600')} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export default function CompanyBilling({ data: companyData }) {
  const { tr, L, locale } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  usePageTitle(tr('الاشتراك', 'Subscription'));
  const { data, isLoading, error } = useQuery({ queryKey: ['company-billing'], queryFn: () => get('/company/billing') });
  const [busy, setBusy] = useState(null);
  const [paying, setPaying] = useState(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const verifiedRef = useRef(false);

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['company-billing'] });
    qc.invalidateQueries({ queryKey: ['my-company'] });
  };

  // العودة من صفحة الدفع: نتحقق من الحالة من الخادم (الذي يسأل بوابة الدفع مباشرة)
  const returnedRef = params.get('payment');
  useEffect(() => {
    if (!returnedRef || verifiedRef.current) return;
    verifiedRef.current = true;
    (async () => {
      try {
        const res = await post(`/company/billing/payments/${encodeURIComponent(returnedRef)}/verify`);
        if (res.payment.status === 'paid') toast.success(tr('تم الدفع وتفعّل اشتراكك. شكرًا لك!', 'Payment confirmed — your subscription is active.'));
        else if (res.payment.status === 'pending') toast.success(tr('الدفع ما كمل للحين. إذا كمّلته يتفعّل الاشتراك خلال دقايق.', 'Payment not completed yet. If you paid, it will activate within minutes.'));
        else toast.error(tr('عملية الدفع ما كملت.', 'The payment did not go through.'));
      } catch (err) {
        toast.error(errorMessage(err, locale));
      } finally {
        refresh();
        const next = new URLSearchParams(params);
        next.delete('payment');
        setParams(next, { replace: true });
      }
    })();
  }, [returnedRef]); // eslint-disable-line react-hooks/exhaustive-deps

  async function toggleCancel(cancel) {
    setBusy('cancel');
    try {
      await post(cancel ? '/company/billing/cancel' : '/company/billing/resume');
      refresh();
      toast.success(cancel ? tr('الاشتراك ما بيتجدد، ويبقى فعّال لين نهاية المدة.', 'Renewal reminders are off. Pro stays active until the end date.') : tr('رجّعنا تذكير التجديد', 'Renewal reminders are back on'));
    } catch (err) {
      toast.error(errorMessage(err, locale));
    } finally {
      setBusy(null);
      setConfirmCancel(false);
    }
  }

  async function cancelTransfer(ref) {
    setBusy(ref);
    try {
      await post(`/company/billing/bank-transfer/${encodeURIComponent(ref)}/cancel`);
      refresh();
      toast.success(tr('ألغينا إشعار التحويل.', 'Transfer notice cancelled.'));
    } catch (err) {
      toast.error(errorMessage(err, locale));
    } finally {
      setBusy(null);
    }
  }

  if (!data) return isLoading ? <PageLoader /> : <ErrorAlert error={error} />;
  const b = data.billing;
  const paidPlans = data.plans.filter((p) => p.tier === 'pro');
  const monthly = paidPlans.find((p) => p.billingPeriod === 'monthly');
  const free = data.plans.find((p) => p.tier === 'free');
  const isPro = b.plan === 'pro';
  const verified = companyData.company.status === 'verified';
  const pendingTransfer = data.payments.find((p) => p.provider === 'bank_transfer' && p.status === 'pending');
  const anyMethod = data.canPay || data.canTransfer;

  return (
    <div className="space-y-6">
      <section className="panel p-5 sm:p-6">
        <div className="grid gap-6 md:grid-cols-[1fr_1.1fr] md:items-center">
          <div>
            <h2 className="font-sans text-sm font-semibold text-slate-500">{tr('باقتك الحالية', 'Your current plan')}</h2>
            <p className="mt-1 flex items-center gap-2 text-3xl font-extrabold text-ink-700">
              {isPro ? 'Pro' : tr('المجانية', 'Free')}
              {isPro && <Badge tone="brand">{tr('فعّالة', 'Active')}</Badge>}
            </p>
            {isPro && b.expiresAt && (
              <p className="mt-1 text-slate-600">
                {b.cancelAtPeriodEnd
                  ? tr(`تنتهي في ${formatDate(b.expiresAt, locale)} وما بنذكّرك بالتجديد`, `Ends on ${formatDate(b.expiresAt, locale)}; no renewal reminders`)
                  : tr(`فعّالة لين ${formatDate(b.expiresAt, locale)}`, `Active until ${formatDate(b.expiresAt, locale)}`)}
              </p>
            )}
            {isPro && (
              <div className="mt-3">
                {b.cancelAtPeriodEnd ? (
                  <Button variant="secondary" size="sm" loading={busy === 'cancel'} onClick={() => toggleCancel(false)}>{tr('أبي أجدد', 'Keep renewing')}</Button>
                ) : (
                  <Button variant="ghost" size="sm" className="text-slate-500" onClick={() => setConfirmCancel(true)}>{tr('ألغِ الاشتراك', 'Cancel subscription')}</Button>
                )}
              </div>
            )}
          </div>
          <div className="space-y-4 rounded-2xl bg-slate-50 p-4">
            <Meter label={tr('صور الأعمال', 'Portfolio images')} used={b.usage.photos} limit={b.limits.photos} />
            <Meter label={tr('الخدمات', 'Services')} used={b.usage.services} limit={b.limits.services} />
          </div>
        </div>
        {!isPro && b.limits.photos != null && b.usage.photos > b.limits.photos && (
          <Alert tone="info" className="mt-4">
            {tr(`عندك ${b.usage.photos} صور محفوظة، ويطلع منها للعملاء أول ${b.limits.photos} بس في الباقة المجانية.`, `You have ${b.usage.photos} photos saved; only the first ${b.limits.photos} are shown on the free plan.`)}
          </Alert>
        )}
      </section>

      {pendingTransfer && (
        <Alert
          tone="info"
          title={tr('تحويلك ينتظر التأكيد', 'Your transfer is awaiting confirmation')}
          action={<Button size="sm" variant="ghost" loading={busy === pendingTransfer.ref} onClick={() => cancelTransfer(pendingTransfer.ref)}>{tr('ألغِ الإشعار', 'Cancel notice')}</Button>}
        >
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <Clock className="size-4" aria-hidden="true" />
            {L({ nameAr: pendingTransfer.planNameAr, nameEn: pendingTransfer.planNameEn })} — {formatPrice(pendingTransfer.amount, locale)} — <bdi className="font-mono text-sm">{pendingTransfer.ref}</bdi>
          </span>
          <span className="mt-1 block">{tr('نفعّل اشتراكك بعد ما نتأكد إن المبلغ وصل، ويوصلك إشعار وإيميل أول ما يتفعّل.', 'We activate your plan once the amount arrives, and notify you by email right away.')}</span>
        </Alert>
      )}

      {!data.subscriptionsEnabled ? (
        <Alert tone="info">{tr('الاشتراكات المدفوعة مو متاحة حاليًا.', 'Paid subscriptions are not available right now.')}</Alert>
      ) : !verified ? (
        <Alert tone="info">{tr('تقدر تشترك بعد ما نتحقق من شركتك وننشر صفحتك.', 'You can subscribe once your company is verified and live.')}</Alert>
      ) : !anyMethod ? (
        <Alert tone="warning" title={tr('الدفع قيد الإعداد', 'Payment is being set up')}>
          {tr('طرق الدفع ما تفعّلت للحين. ', 'Payment methods are not switched on yet. ')}
          <Link to="/contact" className="link">{tr('كلّمنا عشان تشترك', 'Contact us to subscribe')}</Link>
        </Alert>
      ) : null}

      <div className="grid gap-4 md:grid-cols-3">
        {free && (
          <section className={cx('panel flex flex-col p-6', !isPro && 'ring-2 ring-brand-600')}>
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-lg font-bold">{L(free)}</h3>
              {!isPro && <Badge tone="brand">{tr('باقتك الحالية', 'Current plan')}</Badge>}
            </div>
            <p className="mt-1 text-sm text-slate-600">{L(free, 'description')}</p>
            <p className="mt-5 text-3xl font-extrabold text-ink-700">{tr('مجانًا', 'Free')}</p>
            <p className="text-sm text-slate-500">{tr('بدون أي التزام', 'No commitment')}</p>
            <PlanFeatures plan={free} />
          </section>
        )}
        {paidPlans.map((p) => {
          const yearly = p.billingPeriod === 'yearly';
          const savings = yearly && monthly ? Math.round(monthly.price * 12 - p.price) : 0;
          const current = isPro && b.planCode === p.code;
          return (
            <section key={p.code} className={cx('flex flex-col rounded-[28px] p-6', yearly ? 'plan-pro' : 'panel', current && 'ring-2 ring-brand-600')}>
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-lg font-bold">{L(p)}</h3>
                {current ? (
                  <Badge tone="brand">{tr('باقتك الحالية', 'Current plan')}</Badge>
                ) : savings > 0 ? (
                  <Badge tone="green">{tr(`وفّر ${formatPrice(savings, locale)}`, `Save ${formatPrice(savings, locale)}`)}</Badge>
                ) : null}
              </div>
              <p className="mt-1 text-sm text-slate-600">{L(p, 'description')}</p>
              <p className="mt-5 text-3xl font-extrabold tabular-nums text-ink-700">
                {formatPrice(p.price, locale)}
                <span className="text-base font-medium text-slate-500"> / {yearly ? tr('سنة', 'year') : tr('شهر', 'month')}</span>
              </p>
              <p className="text-sm text-slate-500">
                {yearly
                  ? tr(`يعادل ${formatPrice(Math.round(p.price / 12), locale)} شهريًا — دفعة واحدة`, `About ${formatPrice(Math.round(p.price / 12), locale)} a month — paid once a year`)
                  : tr('تدفع شهر بشهر، بدون خصم تلقائي', 'Billed monthly — nothing is charged automatically')}
              </p>
              <PlanFeatures plan={p} />
              <Button className="mt-auto" variant={yearly ? 'primary' : 'secondary'} onClick={() => setPaying(p)} disabled={!verified || !data.subscriptionsEnabled || !anyMethod || !!pendingTransfer}>
                <CreditCard className="size-4.5" /> {isPro ? tr('جدّد / مدّد', 'Renew / extend') : tr('اشترك الحين', 'Subscribe')}
              </Button>
            </section>
          );
        })}
      </div>

      <div className="panel flex flex-wrap items-center gap-x-6 gap-y-3 p-4 text-sm text-slate-600">
        <span className="flex items-center gap-2 font-semibold text-ink-700">
          <ShieldCheck className="size-4.5 text-brand-700" aria-hidden="true" /> {tr('طرق الدفع', 'Payment methods')}
        </span>
        {anyMethod ? <PaymentMethods card={data.canPay} bank={data.canTransfer} /> : <span>{tr('قيد التفعيل', 'Being set up')}</span>}
        <span className="w-full text-slate-500 lg:w-auto lg:flex-1">
          {tr('ما نحفظ أي بيانات بطاقات. والتجديد يمدّد المدة من تاريخ نهاية اشتراكك الحالي.', 'We never store card details. Renewing extends from your current end date.')}
        </span>
      </div>

      <section className="panel p-5 sm:p-6">
        <h2 className="mb-4 flex items-center gap-2 font-sans text-lg font-bold"><Receipt className="size-5" /> {tr('سجل المدفوعات', 'Payment history')}</h2>
        {data.payments.length === 0 ? (
          <p className="text-slate-500">{tr('ما فيه مدفوعات للحين.', 'No payments yet.')}</p>
        ) : (
          <div className="overflow-x-auto" tabIndex={0}>
            <table className="w-full min-w-[640px] text-[0.9375rem]">
              <thead className="text-sm text-slate-500">
                <tr>
                  <th className="py-2 text-start font-semibold">{tr('الرقم', 'Ref')}</th>
                  <th className="py-2 text-start font-semibold">{tr('الباقة', 'Plan')}</th>
                  <th className="py-2 text-start font-semibold">{tr('الطريقة', 'Method')}</th>
                  <th className="py-2 text-start font-semibold">{tr('المبلغ', 'Amount')}</th>
                  <th className="py-2 text-start font-semibold">{tr('الحالة', 'Status')}</th>
                  <th className="py-2 text-start font-semibold">{tr('التاريخ', 'Date')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]">
                {data.payments.map((p) => {
                  const [ar, en, tone] = p.provider === 'bank_transfer' && p.status === 'pending' ? ['ينتظر التأكيد', 'Awaiting confirmation', 'amber'] : PAYMENT_STATUS[p.status] || [p.status, p.status, 'slate'];
                  const m = METHOD[p.provider] || [p.provider, p.provider];
                  return (
                    <tr key={p.ref}>
                      <td className="py-2.5 font-mono text-sm"><bdi>{p.ref}</bdi></td>
                      <td className="py-2.5">{L({ nameAr: p.planNameAr, nameEn: p.planNameEn })}</td>
                      <td className="py-2.5 text-sm text-slate-600">{tr(m[0], m[1])}</td>
                      <td className="py-2.5 tabular-nums">{formatPrice(p.amount, locale)}</td>
                      <td className="py-2.5">
                        <Badge tone={tone}>{tr(ar, en)}</Badge>
                        {p.testMode && <Badge className="ms-1">{tr('اختبار', 'Test')}</Badge>}
                      </td>
                      <td className="py-2.5 text-sm text-slate-500">{formatDate(p.paidAt || p.createdAt, locale)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {paying && (
        <PayDialog
          plan={paying}
          data={data}
          companyName={companyData.company.name}
          onClose={() => setPaying(null)}
          onDone={() => {
            setPaying(null);
            refresh();
          }}
        />
      )}

      <ConfirmModal
        open={confirmCancel}
        onClose={() => setConfirmCancel(false)}
        title={tr('ألغِ الاشتراك', 'Cancel subscription')}
        message={tr('اشتراكك يبقى فعّال لين نهاية المدة المدفوعة، وبعدها ترجع شركتك للباقة المجانية. وما فيه أي خصم تلقائي.', 'Pro stays active until the paid period ends, then you return to the free plan. Nothing is charged automatically.')}
        confirmLabel={tr('أكّد الإلغاء', 'Confirm cancellation')}
        loading={busy === 'cancel'}
        onConfirm={() => toggleCancel(true)}
      />
    </div>
  );
}
