import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, CreditCard, Receipt, ShieldCheck, Infinity as InfinityIcon } from 'lucide-react';
import { Alert, Badge, Button, ConfirmModal, PageLoader, cx } from '../../components/ui.jsx';
import { useI18n } from '../../lib/i18n.jsx';
import { useToast } from '../../lib/toast.jsx';
import { get, post } from '../../lib/api.js';
import { errorMessage } from '../../lib/messages.js';
import { formatDate, formatPrice } from '../../lib/format.js';
import { usePageTitle } from '../../lib/usePageTitle.js';

const PAYMENT_STATUS = {
  pending: ['بانتظار الدفع', 'Pending', 'amber'],
  paid: ['مدفوع', 'Paid', 'green'],
  failed: ['فشل', 'Failed', 'red'],
  expired: ['منتهية', 'Expired', 'slate'],
  cancelled: ['ملغاة', 'Cancelled', 'slate'],
  refunded: ['مستردة', 'Refunded', 'purple'],
};

function PlanFeatures({ plan }) {
  const { tr } = useI18n();
  const f = plan.features || {};
  const items = [
    plan.limits.photos == null
      ? [true, tr('صور أعمال بلا حدود', 'Unlimited portfolio images')]
      : [true, tr(`حتى ${plan.limits.photos} صور في معرض الأعمال`, `Up to ${plan.limits.photos} portfolio images`)],
    plan.limits.services == null
      ? [true, tr('خدمات وأسعار بلا حدود', 'Unlimited services & prices')]
      : [true, tr(`حتى ${plan.limits.services} خدمات`, `Up to ${plan.limits.services} services`)],
    [!!f.featured, tr('ظهور في قسم "شركات مميزة"', 'Featured section placement')],
    [!!f.websiteLink, tr('روابط موقعك وحساباتك الاجتماعية', 'Website & social links on your page')],
    [true, tr(`إحصائيات آخر ${f.analyticsDays || 30} يومًا`, `${f.analyticsDays || 30} days of analytics`)],
  ];
  return (
    <ul className="mt-4 space-y-2 text-[15px]">
      {items.map(([on, text]) => (
        <li key={text} className={cx('flex items-start gap-2', !on && 'text-slate-400 line-through decoration-slate-300')}>
          <Check className={cx('mt-1 size-4 shrink-0', on ? 'text-brand-600' : 'text-slate-300')} aria-hidden="true" /> {text}
        </li>
      ))}
    </ul>
  );
}

export default function CompanyBilling({ data: companyData }) {
  const { tr, L, locale } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  usePageTitle(tr('الاشتراك', 'Subscription'));
  const { data, isLoading } = useQuery({ queryKey: ['company-billing'], queryFn: () => get('/company/billing') });
  const [busy, setBusy] = useState(null);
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
        if (res.payment.status === 'paid') toast.success(tr('تم الدفع وتفعيل الاشتراك. شكرًا لك!', 'Payment confirmed — your subscription is active.'));
        else if (res.payment.status === 'pending') toast.info?.(tr('لم يكتمل الدفع بعد. إذا أكملته سيتفعل الاشتراك خلال دقائق.', 'Payment not completed yet. If you paid, it will activate within minutes.'));
        else toast.error(tr('لم تكتمل عملية الدفع.', 'The payment did not go through.'));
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

  async function checkout(planCode) {
    setBusy(planCode);
    try {
      const res = await post('/company/billing/checkout', { planCode });
      window.location.assign(res.url);
    } catch (err) {
      toast.error(errorMessage(err, locale));
      setBusy(null);
    }
  }

  async function toggleCancel(cancel) {
    setBusy('cancel');
    try {
      await post(cancel ? '/company/billing/cancel' : '/company/billing/resume');
      refresh();
      toast.success(cancel ? tr('لن يتجدد الاشتراك. يبقى فعّالًا حتى نهاية المدة.', 'Auto-reminders stopped. Pro stays active until the end date.') : tr('تمت إعادة تفعيل التذكير بالتجديد', 'Renewal reminders are back on'));
    } catch (err) {
      toast.error(errorMessage(err, locale));
    } finally {
      setBusy(null);
      setConfirmCancel(false);
    }
  }

  if (isLoading) return <PageLoader />;
  const b = data.billing;
  const paidPlans = data.plans.filter((p) => p.tier === 'pro');
  const free = data.plans.find((p) => p.tier === 'free');
  const isPro = b.plan === 'pro';
  const verified = companyData.company.status === 'verified';

  return (
    <div className="space-y-6">
      <section className="card p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="font-sans text-lg font-bold">{tr('باقتك الحالية', 'Your current plan')}</h2>
            <p className="mt-1 text-2xl font-bold text-ink-700">{isPro ? 'Pro' : tr('المجانية', 'Free')}</p>
            {isPro && b.expiresAt && (
              <p className="text-slate-600">
                {b.cancelAtPeriodEnd
                  ? tr(`تنتهي في ${formatDate(b.expiresAt, locale)} ولن نذكّرك بالتجديد`, `Ends on ${formatDate(b.expiresAt, locale)}; no renewal reminders`)
                  : tr(`فعّالة حتى ${formatDate(b.expiresAt, locale)}`, `Active until ${formatDate(b.expiresAt, locale)}`)}
              </p>
            )}
          </div>
          <dl className="grid grid-cols-2 gap-3 text-center">
            <div className="rounded-xl bg-slate-50 px-4 py-2">
              <dt className="text-xs text-slate-500">{tr('صور الأعمال', 'Portfolio images')}</dt>
              <dd className="font-bold tabular-nums">{b.usage.photos} / {b.limits.photos == null ? <InfinityIcon className="inline size-4" aria-label={tr('بلا حد', 'Unlimited')} /> : b.limits.photos}</dd>
            </div>
            <div className="rounded-xl bg-slate-50 px-4 py-2">
              <dt className="text-xs text-slate-500">{tr('الخدمات', 'Services')}</dt>
              <dd className="font-bold tabular-nums">{b.usage.services} / {b.limits.services == null ? <InfinityIcon className="inline size-4" aria-label={tr('بلا حد', 'Unlimited')} /> : b.limits.services}</dd>
            </div>
          </dl>
        </div>
        {!isPro && b.limits.photos != null && b.usage.photos > b.limits.photos && (
          <Alert tone="info" className="mt-4">
            {tr(`لديك ${b.usage.photos} صور محفوظة، ويظهر منها للعملاء أول ${b.limits.photos} فقط في الباقة المجانية.`, `You have ${b.usage.photos} photos saved; only the first ${b.limits.photos} are shown on the free plan.`)}
          </Alert>
        )}
        {isPro && (
          <div className="mt-4">
            {b.cancelAtPeriodEnd ? (
              <Button variant="secondary" size="sm" loading={busy === 'cancel'} onClick={() => toggleCancel(false)}>{tr('أريد التجديد', 'Keep renewing')}</Button>
            ) : (
              <Button variant="ghost" size="sm" className="text-slate-500" onClick={() => setConfirmCancel(true)}>{tr('إلغاء الاشتراك', 'Cancel subscription')}</Button>
            )}
          </div>
        )}
      </section>

      {!data.subscriptionsEnabled ? (
        <Alert tone="info">{tr('الاشتراكات المدفوعة غير متاحة حاليًا.', 'Paid subscriptions are not available right now.')}</Alert>
      ) : !data.gateway.enabled ? (
        <Alert tone="warning" title={tr('الدفع الإلكتروني قيد الإعداد', 'Online payment is pending configuration')}>
          {tr('لم تُربط بوابة الدفع بعد، لذلك لا يمكن الاشتراك إلكترونيًا الآن. تواصل معنا للاشتراك بالتحويل البنكي.', 'The payment gateway is not connected yet, so online checkout is unavailable. Contact us to subscribe by bank transfer.')}
        </Alert>
      ) : !verified ? (
        <Alert tone="info">{tr('يمكنك الاشتراك بعد التحقق من شركتك ونشر صفحتك.', 'You can subscribe once your company is verified and live.')}</Alert>
      ) : data.gateway.testMode ? (
        <Alert tone="warning">{tr('بوابة الدفع في وضع الاختبار: لن يتم خصم أي مبلغ حقيقي.', 'The gateway is in test mode: no real money will be charged.')}</Alert>
      ) : null}

      <div className="grid gap-4 md:grid-cols-3">
        {free && (
          <section className={cx('card flex flex-col p-5', !isPro && 'ring-2 ring-brand-600')}>
            <h3 className="text-lg font-bold">{L(free)}</h3>
            <p className="mt-1 text-sm text-slate-600">{L(free, 'description')}</p>
            <p className="mt-3 text-2xl font-bold text-ink-700">{tr('مجانًا', 'Free')}</p>
            <PlanFeatures plan={free} />
            {!isPro && <Badge tone="brand" className="mt-auto self-start">{tr('باقتك الحالية', 'Current plan')}</Badge>}
          </section>
        )}
        {paidPlans.map((p) => (
          <section key={p.code} className="card flex flex-col p-5">
            <h3 className="text-lg font-bold">{L(p)}</h3>
            <p className="mt-1 text-sm text-slate-600">{L(p, 'description')}</p>
            <p className="mt-3 text-2xl font-bold text-ink-700">
              {formatPrice(p.price, locale)}
              <span className="text-base font-medium text-slate-500"> / {p.billingPeriod === 'yearly' ? tr('سنة', 'year') : tr('شهر', 'month')}</span>
            </p>
            <PlanFeatures plan={p} />
            <Button
              className="mt-5"
              onClick={() => checkout(p.code)}
              loading={busy === p.code}
              disabled={!data.canPay || !!busy}
            >
              <CreditCard className="size-4.5" /> {isPro ? tr('تجديد / تمديد', 'Renew / extend') : tr('اشترك الآن', 'Subscribe')}
            </Button>
          </section>
        ))}
      </div>

      <p className="flex items-start gap-2 text-sm text-slate-500">
        <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        {tr(
          'الدفع يتم في صفحة بوابة ميسّر الآمنة (مدى، فيزا، ماستركارد، Apple Pay). لا نحفظ أي بيانات بطاقات. التجديد يمدد المدة من تاريخ انتهاء اشتراكك الحالي.',
          'Payment happens on the secure Moyasar page (mada, Visa, Mastercard, Apple Pay). We never store card details. Renewing extends from your current end date.'
        )}
      </p>

      <section className="card p-5 sm:p-6">
        <h2 className="mb-4 flex items-center gap-2 font-sans text-lg font-bold"><Receipt className="size-5" /> {tr('سجل المدفوعات', 'Payment history')}</h2>
        {data.payments.length === 0 ? (
          <p className="text-slate-500">{tr('لا توجد مدفوعات بعد.', 'No payments yet.')}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-[15px]">
              <thead className="text-sm text-slate-500">
                <tr>
                  <th className="py-2 text-start font-semibold">{tr('الرقم', 'Ref')}</th>
                  <th className="py-2 text-start font-semibold">{tr('الباقة', 'Plan')}</th>
                  <th className="py-2 text-start font-semibold">{tr('المبلغ', 'Amount')}</th>
                  <th className="py-2 text-start font-semibold">{tr('الحالة', 'Status')}</th>
                  <th className="py-2 text-start font-semibold">{tr('التاريخ', 'Date')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.payments.map((p) => {
                  const [ar, en, tone] = PAYMENT_STATUS[p.status] || [p.status, p.status, 'slate'];
                  return (
                    <tr key={p.ref}>
                      <td className="py-2.5 font-mono text-sm"><bdi>{p.ref}</bdi></td>
                      <td className="py-2.5">{L({ nameAr: p.planNameAr, nameEn: p.planNameEn })}</td>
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

      <ConfirmModal
        open={confirmCancel}
        onClose={() => setConfirmCancel(false)}
        title={tr('إلغاء الاشتراك', 'Cancel subscription')}
        message={tr('يبقى اشتراكك فعّالًا حتى نهاية المدة المدفوعة، ثم تعود شركتك للباقة المجانية. لا يتم أي خصم تلقائي.', 'Pro stays active until the paid period ends, then you return to the free plan. Nothing is charged automatically.')}
        confirmLabel={tr('تأكيد الإلغاء', 'Confirm cancellation')}
        loading={busy === 'cancel'}
        onConfirm={() => toggleCancel(true)}
      />
    </div>
  );
}
