import { useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Printer } from 'lucide-react';
import { Wordmark } from '../components/Logo.jsx';
import { Avatar, Button, PageLoader } from '../components/ui.jsx';
import NotFound from './NotFound.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useCatalog } from '../lib/catalog.js';
import { get } from '../lib/api.js';
import { displayPhone, formatDate, formatNumber, formatPrice } from '../lib/format.js';
import { usePageTitle } from '../lib/usePageTitle.js';

/** عرض السعر للطباعة أو الحفظ PDF (من المتصفح): بلوجو الشركة وبياناتها والبنود والضريبة */
export default function QuotePrint() {
  const { ref } = useParams();
  const { tr, L, locale } = useI18n();
  const { cityById } = useCatalog();
  const { data, isLoading, error } = useQuery({ queryKey: ['request', ref], queryFn: () => get(`/requests/${ref}`), retry: false });
  usePageTitle(tr(`عرض سعر ${ref}`, `Quote ${ref}`));
  useEffect(() => {
    document.body.classList.add('print-page');
    return () => document.body.classList.remove('print-page');
  }, []);
  if (isLoading) return <PageLoader />;
  const r = data?.request;
  if (error || !r?.quote) return <NotFound />;
  const q = r.quote;
  const city = cityById(r.company.cityId);
  const quotedAt = q.quotedAt || r.updatedAt;
  const validUntil = q.validDays ? new Date(new Date(quotedAt).getTime() + q.validDays * 86_400_000).toISOString() : null;
  const items = q.items?.length ? q.items : [{ label: `${L(r.service)}${r.serviceType ? ` — ${L(r.serviceType)}` : ''}`, qty: 1, price: q.amount, total: q.amount }];

  return (
    <div className="min-h-dvh bg-[var(--canvas)] py-6 print:bg-white print:py-0">
      <div className="mx-auto mb-4 flex max-w-[210mm] justify-end gap-2 px-4 print:hidden">
        <Button onClick={() => window.print()}><Printer className="size-4.5" /> {tr('اطبع أو احفظ PDF', 'Print or save as PDF')}</Button>
      </div>
      <article className="quote-sheet mx-auto max-w-[210mm] bg-white p-8 text-[0.875rem] leading-relaxed text-ink-700 shadow-[var(--shadow-card)] ring-1 ring-[var(--line)] sm:rounded-[24px] sm:p-12 print:max-w-none print:rounded-none print:p-0 print:shadow-none print:ring-0">
        <header className="flex items-start justify-between gap-6 border-b-4 border-brand-500 pb-6">
          <div className="flex items-center gap-4">
            <Avatar src={r.company.logo} name={r.company.name} size="size-16" className="rounded-2xl" />
            <div>
              <h1 className="text-2xl font-extrabold">{r.company.name}</h1>
              <p className="text-slate-600">
                {city && L(city)}
                {r.company.phone && <> · <bdi dir="ltr">{displayPhone(r.company.phone)}</bdi></>}
              </p>
              <p className="text-xs text-slate-500">
                {r.company.crNumber && tr(`السجل التجاري: ${r.company.crNumber}`, `CR: ${r.company.crNumber}`)}
                {r.company.vatNumber && <> · {tr(`الرقم الضريبي: ${r.company.vatNumber}`, `VAT no.: ${r.company.vatNumber}`)}</>}
              </p>
            </div>
          </div>
          <div className="text-end">
            <p className="text-3xl font-extrabold text-brand-700">{tr('عرض سعر', 'Quotation')}</p>
            <p className="mt-1 text-slate-600">{tr('رقم', 'No.')} <bdi className="font-mono font-bold">{r.ref}</bdi></p>
            <p className="text-slate-600">{formatDate(quotedAt, locale)}</p>
          </div>
        </header>

        <section className="mt-6 grid gap-4 sm:grid-cols-2">
          <div className="rounded-2xl bg-[var(--mist)] p-4">
            <p className="text-xs font-bold text-slate-500">{tr('إلى', 'To')}</p>
            <p className="text-base font-bold">{r.side === 'customer' ? tr('أنت', 'You') : r.customer?.name}</p>
          </div>
          <div className="rounded-2xl bg-[var(--mist)] p-4">
            <p className="text-xs font-bold text-slate-500">{tr('الخدمة', 'Service')}</p>
            <p className="text-base font-bold">{L(r.service)}{r.serviceType && <span className="font-semibold text-slate-500"> — {L(r.serviceType)}</span>}</p>
          </div>
        </section>

        <table className="mt-6 w-full border-collapse text-[0.875rem]">
          <thead>
            <tr className="bg-brand-600 text-white">
              <th className="rounded-s-xl px-3 py-2.5 text-start font-bold">#</th>
              <th className="px-3 py-2.5 text-start font-bold">{tr('البند', 'Item')}</th>
              <th className="px-3 py-2.5 text-center font-bold">{tr('الكمية', 'Qty')}</th>
              <th className="px-3 py-2.5 text-center font-bold">{tr('سعر الوحدة', 'Unit price')}</th>
              <th className="rounded-e-xl px-3 py-2.5 text-end font-bold">{tr('المبلغ', 'Amount')}</th>
            </tr>
          </thead>
          <tbody>
            {items.map((it, i) => (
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

        <div className="mt-4 ms-auto w-full max-w-xs space-y-1.5">
          {q.items?.length > 0 && q.vat !== 'none' && (
            <>
              <p className="flex justify-between text-slate-600"><span>{tr('المجموع', 'Subtotal')}</span><span className="tabular-nums">{formatPrice(q.subtotal, locale)}</span></p>
              <p className="flex justify-between text-slate-600">
                <span>{q.vat === 'added' ? tr('ضريبة القيمة المضافة 15%', 'VAT 15%') : tr('منها ضريبة 15%', 'Includes VAT 15%')}</span>
                <span className="tabular-nums">{formatPrice(q.vatAmount, locale)}</span>
              </p>
            </>
          )}
          <p className="flex justify-between rounded-xl bg-brand-50 px-3 py-2 text-lg font-extrabold text-brand-800"><span>{tr('الإجمالي', 'Total')}</span><span className="tabular-nums">{formatPrice(q.amount, locale)}</span></p>
        </div>

        {q.note && (
          <section className="mt-6">
            <h2 className="text-sm font-bold text-slate-500">{tr('ملاحظات', 'Notes')}</h2>
            <p className="mt-1 whitespace-pre-line">{q.note}</p>
          </section>
        )}
        <p className="mt-6 text-sm text-slate-600">
          {validUntil ? tr(`العرض صالح لين ${formatDate(validUntil, locale)}.`, `Valid until ${formatDate(validUntil, locale)}.`) : null}{' '}
          {tr('السعر النهائي يتأكد بعد المعاينة.', 'Final price is confirmed after inspection.')}
        </p>

        <footer className="mt-10 flex items-end justify-between gap-6 border-t border-[var(--line)] pt-5 text-xs text-slate-500">
          <div>
            <p className="mb-8">{tr('توقيع الشركة', 'Company signature')}</p>
            <p className="w-48 border-t border-slate-300" />
          </div>
          {r.quoteSigned && (
            <div>
              <p className="mb-1">{tr('اعتماد العميل', 'Customer approval')}</p>
              {r.quoteSigned.url ? <img src={r.quoteSigned.url} alt={tr('توقيع العميل', 'Customer signature')} className="h-14 w-48 object-contain" /> : <p className="font-semibold text-slate-700">{tr('✅ وافق إلكترونيًا عبر فزعة', '✅ Approved online via Fazaa')}</p>}
              <p className="mt-1">{formatDate(r.quoteSigned.at, locale)}</p>
            </div>
          )}
          <div className="flex items-center gap-2">
            <span>{tr('صادر عن طريق', 'Issued via')}</span>
            <Wordmark className="h-6 text-ink-700" title="فزعة" />
          </div>
        </footer>
      </article>
    </div>
  );
}
