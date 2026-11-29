import { useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Printer } from 'lucide-react';
import { Wordmark } from '../components/Logo.jsx';
import { Avatar, Button, PageLoader } from '../components/ui.jsx';
import NotFound from './NotFound.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { get } from '../lib/api.js';
import { displayPhone, formatDateTime, formatNumber, formatPrice } from '../lib/format.js';
import { usePageTitle } from '../lib/usePageTitle.js';

/** الفاتورة الضريبية المبسطة للطباعة أو الحفظ PDF — فيها رمز QR المعتمد من هيئة الزكاة والضريبة والجمارك */
export default function InvoicePrint() {
  const { ref } = useParams();
  const { tr, locale } = useI18n();
  const { data, isLoading, error } = useQuery({ queryKey: ['invoice', ref], queryFn: () => get(`/requests/${ref}/invoice`), retry: false });
  usePageTitle(tr(`فاتورة ضريبية ${ref}`, `Tax invoice ${ref}`));
  useEffect(() => {
    document.body.classList.add('print-page');
    return () => document.body.classList.remove('print-page');
  }, []);
  if (isLoading) return <PageLoader />;
  const inv = data?.invoice;
  if (error || !inv) return <NotFound />;

  return (
    <div className="min-h-dvh bg-[var(--canvas)] py-6 print:bg-white print:py-0">
      <div className="mx-auto mb-4 flex max-w-[210mm] justify-end gap-2 px-4 print:hidden">
        <Button onClick={() => window.print()}><Printer className="size-4.5" /> {tr('اطبع أو احفظ PDF', 'Print or save as PDF')}</Button>
      </div>
      <article className="quote-sheet mx-auto max-w-[210mm] bg-white p-8 text-[0.875rem] leading-relaxed text-ink-700 shadow-[var(--shadow-card)] ring-1 ring-[var(--line)] sm:rounded-[24px] sm:p-12 print:max-w-none print:rounded-none print:p-0 print:shadow-none print:ring-0">
        <header className="flex items-start justify-between gap-6 border-b-4 border-brand-500 pb-6">
          <div className="flex items-center gap-4">
            <Avatar src={inv.seller.logo} name={inv.seller.name} size="size-16" className="rounded-2xl" />
            <div>
              <h1 className="text-2xl font-extrabold">{inv.seller.name}</h1>
              <p className="text-xs text-slate-500">
                {tr(`الرقم الضريبي: ${inv.seller.vatNumber}`, `VAT no.: ${inv.seller.vatNumber}`)}
                {inv.seller.crNumber && <> · {tr(`السجل التجاري: ${inv.seller.crNumber}`, `CR: ${inv.seller.crNumber}`)}</>}
                {inv.seller.phone && <> · <bdi dir="ltr">{displayPhone(inv.seller.phone)}</bdi></>}
              </p>
            </div>
          </div>
          <div className="text-end">
            <p className="text-2xl font-extrabold text-brand-700">{tr('فاتورة ضريبية مبسطة', 'Simplified tax invoice')}</p>
            <p className="text-xs font-semibold text-slate-500">Simplified Tax Invoice</p>
            <p className="mt-1 text-slate-600">{tr('رقم الفاتورة', 'Invoice no.')} <bdi className="font-mono font-bold">{inv.number}</bdi></p>
            <p className="text-slate-600"><bdi>{formatDateTime(inv.issuedAt, locale)}</bdi></p>
          </div>
        </header>

        <section className="mt-6 grid gap-4 sm:grid-cols-2">
          <div className="rounded-2xl bg-[var(--mist)] p-4">
            <p className="text-xs font-bold text-slate-500">{tr('العميل', 'Customer')}</p>
            <p className="text-base font-bold">{inv.buyer || '—'}</p>
            {inv.buyerVat && <p className="text-xs text-slate-500">{tr(`الرقم الضريبي: ${inv.buyerVat}`, `VAT no.: ${inv.buyerVat}`)}</p>}
          </div>
          <div className="rounded-2xl bg-[var(--mist)] p-4">
            <p className="text-xs font-bold text-slate-500">{tr('رقم الطلب', 'Request')}</p>
            <p className="font-mono text-base font-bold">{inv.ref}</p>
          </div>
        </section>

        <table className="mt-6 w-full border-collapse text-start">
          <thead>
            <tr className="bg-brand-50 text-brand-900">
              <th className="px-3 py-2 text-start">#</th>
              <th className="px-3 py-2 text-start">{tr('البند', 'Item')}</th>
              <th className="px-3 py-2 text-center">{tr('الكمية', 'Qty')}</th>
              <th className="px-3 py-2 text-center">{tr('السعر', 'Price')}</th>
              <th className="px-3 py-2 text-end">{tr('المجموع', 'Total')}</th>
            </tr>
          </thead>
          <tbody>
            {inv.items.map((it, i) => (
              <tr key={i} className="border-b border-[var(--line)]">
                <td className="px-3 py-2.5 tabular-nums text-slate-500">{formatNumber(i + 1, locale)}</td>
                <td className="px-3 py-2.5">{it.label}</td>
                <td className="px-3 py-2.5 text-center tabular-nums">{formatNumber(it.qty, locale)}</td>
                <td className="px-3 py-2.5 text-center tabular-nums">{formatPrice(it.price, locale)}</td>
                <td className="px-3 py-2.5 text-end font-semibold tabular-nums">{formatPrice(it.total, locale)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="mt-6 flex flex-wrap items-end justify-between gap-6">
          <figure className="text-center">
            <img src={inv.qr} alt={tr('رمز QR للفاتورة الضريبية', 'Tax invoice QR code')} className="size-36" />
            <figcaption className="mt-1 text-[0.6875rem] text-slate-500">{tr('امسحه بتطبيق الهيئة للتحقق', 'Scan with the ZATCA app to verify')}</figcaption>
          </figure>
          <div className="w-full max-w-xs space-y-1.5">
            <p className="flex justify-between text-slate-600"><span>{tr('المجموع بدون الضريبة', 'Total excl. VAT')}</span><span className="tabular-nums">{formatPrice(inv.subtotal, locale)}</span></p>
            <p className="flex justify-between text-slate-600"><span>{tr('ضريبة القيمة المضافة 15%', 'VAT 15%')}</span><span className="tabular-nums">{formatPrice(inv.vatAmount, locale)}</span></p>
            <p className="flex justify-between rounded-xl bg-brand-50 px-3 py-2 text-lg font-extrabold text-brand-800"><span>{tr('الإجمالي شامل الضريبة', 'Total incl. VAT')}</span><span className="tabular-nums">{formatPrice(inv.total, locale)}</span></p>
          </div>
        </div>

        <footer className="mt-10 flex items-end justify-end gap-2 border-t border-[var(--line)] pt-5 text-xs text-slate-500">
          <span>{tr('صادرة عن طريق', 'Issued via')}</span>
          <Wordmark className="h-6 text-ink-700" title="فزعة" />
        </footer>
      </article>
    </div>
  );
}
