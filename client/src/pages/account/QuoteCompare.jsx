import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BadgeCheck, CheckCircle2, Hourglass, MessageCircle, PhoneCall, Star, Trophy } from 'lucide-react';
import { RequestStatus } from '../../components/Dashboard.jsx';
import { Avatar, Badge, Button, ConfirmModal, ErrorAlert, PageLoader, Stars, cx } from '../../components/ui.jsx';
import NotFound from '../NotFound.jsx';
import { useI18n } from '../../lib/i18n.jsx';
import { useCatalog } from '../../lib/catalog.js';
import { useToast } from '../../lib/toast.jsx';
import { get, post } from '../../lib/api.js';
import { errorMessage } from '../../lib/messages.js';
import { formatDate, formatNumber, formatPrice, telHref, whatsappHref } from '../../lib/format.js';
import { usePageTitle } from '../../lib/usePageTitle.js';
import { FairPrice } from '../../components/PriceGuide.jsx';
import { OpensAtNotice } from '../../components/RequestExtras.jsx';

/** مقارنة عروض الأسعار جنبًا إلى جنب: الأرخص أولًا، والعميل يختار عرضًا واحدًا */
export default function QuoteCompare() {
  const { group } = useParams();
  const { tr, L, locale } = useI18n();
  const { cityById, serviceById } = useCatalog();
  const qc = useQueryClient();
  const toast = useToast();
  const [choosing, setChoosing] = useState(null);
  const [busy, setBusy] = useState(false);
  usePageTitle(tr('مقارنة عروض الأسعار', 'Compare quotes'));
  const { data, isLoading, error } = useQuery({ queryKey: ['quotes', group], queryFn: () => get(`/requests/quotes/${group}`), refetchInterval: 30_000 });

  if (isLoading) return <PageLoader />;
  if (error?.status === 404) return <NotFound />;
  if (error) return <ErrorAlert error={error} />;

  const priced = data.quotes.filter((q) => q.amount != null);
  const best = priced.length > 1 ? priced[0].ref : null;
  const cheapest = priced.length ? Math.min(...priced.map((q) => Number(q.amount))) : 0;
  const priciest = priced.length ? Math.max(...priced.map((q) => Number(q.amount))) : 0;
  // الأعلى تقييمًا (بين الشركات اللي عندها تقييمات) — عند التعادل: الأكثر تقييمات
  const rated = data.quotes.filter((q) => q.company.ratingCount > 0);
  const topRated = data.quotes.length > 1 && rated.length
    ? rated.reduce((a, b) => (b.company.rating > a.company.rating || (b.company.rating === a.company.rating && b.company.ratingCount > a.company.ratingCount) ? b : a)).ref
    : null;
  const city = cityById(data.cityId);

  async function choose() {
    setBusy(true);
    try {
      await post(`/requests/quotes/${group}/choose`, { ref: choosing.ref });
      await qc.invalidateQueries({ queryKey: ['quotes', group] });
      qc.invalidateQueries({ queryKey: ['requests'] });
      toast.success(tr(`اخترت عرض ${choosing.company.name}. الشركة بتتواصل معك.`, `You chose ${choosing.company.name}. They will contact you.`));
      setChoosing(null);
    } catch (err) {
      toast.error(errorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">{tr(`عروض أسعار: ${L(data.service)}`, `Quotes: ${L(data.service)}`)}</h1>
        <p className="text-slate-600">{[city && L(city), formatDate(data.createdAt, locale)].filter(Boolean).join(tr('، ', ', '))}</p>
      </div>
      {!data.chosen && (
        <p className="rounded-[22px] bg-brand-50 p-4 text-[0.9375rem] text-brand-900">
          {priced.length
            ? tr('قارن الأسعار والتقييمات، وبعدين اختر العرض الأنسب. باقي الشركات يوصلها إشعار تلقائيًا.', 'Compare prices and ratings, then choose. The other companies are notified automatically.')
            : tr('أرسلنا طلبك للشركات. العروض بتطلع هنا أول ما توصل، ويوصلك إشعار وإيميل.', 'Your request went out. Quotes appear here as they arrive, and you’ll get a notification and email.')}
        </p>
      )}

      <div className="reveal-items grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {data.quotes.map((q, i) => {
          const chosen = data.chosen === q.ref;
          const closed = data.chosen && !chosen;
          const highlight = !data.chosen && (best === q.ref || topRated === q.ref);
          const diff = q.amount != null && priced.length > 1 ? Number(q.amount) - cheapest : 0;
          return (
            <article key={q.ref} style={{ '--i': i }} className={cx('panel flex flex-col p-5', chosen && 'border-emerald-500 ring-2 ring-emerald-500', highlight && 'border-brand-300 ring-2 ring-brand-200', closed && 'opacity-60')}>
              <div className="flex items-start gap-3">
                <Avatar src={q.company.logo} name={q.company.name} size="size-12" />
                <div className="min-w-0 flex-1">
                  <Link to={`/companies/${q.company.slug}`} className="block truncate font-bold hover:text-brand-700">{q.company.name}</Link>
                  {q.company.ratingCount > 0 ? (
                    <span className="flex items-center gap-1 text-sm"><Stars value={q.company.rating} size="size-3.5" /> {formatNumber(q.company.rating, locale)} <span className="text-slate-500">({formatNumber(q.company.ratingCount, locale)})</span></span>
                  ) : (
                    <span className="text-sm text-slate-500">{tr('ما فيه تقييمات للحين', 'No reviews yet')}</span>
                  )}
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {q.company.crVerified && <Badge tone="green" icon={BadgeCheck}>{tr('سجل موثّق', 'CR verified')}</Badge>}
                {best === q.ref && !data.chosen && <Badge tone="amber" icon={Trophy}>{tr('الأقل سعرًا', 'Lowest price')}</Badge>}
                {topRated === q.ref && !data.chosen && <Badge tone="brand" icon={Star}>{tr('الأعلى تقييمًا', 'Top rated')}</Badge>}
                {chosen && <Badge tone="green" icon={CheckCircle2}>{tr('العرض المختار', 'Chosen')}</Badge>}
              </div>

              <div className="my-5 flex-1">
                {q.amount != null ? (
                  <>
                    <p className="text-3xl font-extrabold tabular-nums text-ink-700">{formatPrice(q.amount, locale)}</p>
                    <FairPrice className="mt-1" amount={q.amount} serviceSlug={serviceById(data.service.id)?.slug} cityId={data.cityId} />
                    {priced.length > 1 && (
                      <>
                        <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
                          <span className={cx('block h-full rounded-full', best === q.ref ? 'bg-brand-500' : 'bg-slate-300')} style={{ width: `${Math.max(12, (Number(q.amount) / priciest) * 100)}%` }} />
                        </div>
                        <p className="mt-1 text-xs text-slate-500">{diff > 0 ? tr(`أغلى من أرخص عرض بـ ${formatPrice(diff, locale)}`, `${formatPrice(diff, locale)} more than the cheapest`) : tr('أرخص عرض وصلك', 'The cheapest quote')}</p>
                      </>
                    )}
                    {q.note && <p className="mt-2.5 rounded-2xl bg-slate-50 p-3 text-[0.9375rem] text-slate-700">{q.note}</p>}
                  </>
                ) : (
                  q.opensAt ? (
                    <OpensAtNotice at={q.opensAt} />
                  ) : (
                    <p className="flex items-center gap-2 text-slate-500"><Hourglass className="size-5" /> {q.status === 'new' ? tr('ننتظر عرض السعر', 'Waiting for a quote') : <RequestStatus status={q.status} />}</p>
                  )
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                {!data.chosen && q.amount != null && ['new', 'accepted'].includes(q.status) && (
                  <Button className="flex-1" onClick={() => setChoosing(q)}>{tr('اختر هذا العرض', 'Choose this quote')}</Button>
                )}
                {chosen && (
                  <>
                    {q.company.phone && <Button href={telHref(q.company.phone)} className="flex-1"><PhoneCall className="size-4.5" /> {tr('اتصال', 'Call')}</Button>}
                    {q.company.whatsapp && <Button variant="whatsapp" href={whatsappHref(q.company.whatsapp)} target="_blank" rel="noopener noreferrer"><MessageCircle className="size-4.5" /></Button>}
                  </>
                )}
                <Button variant="ghost" to={`/account/requests/${q.ref}`}>{tr('التفاصيل', 'Details')}</Button>
              </div>
            </article>
          );
        })}
      </div>

      <ConfirmModal
        open={!!choosing}
        onClose={() => setChoosing(null)}
        onConfirm={choose}
        loading={busy}
        tone="primary"
        title={tr('تأكيد اختيار العرض', 'Confirm your choice')}
        confirmLabel={tr('نعم، اختر هذا العرض', 'Yes, choose it')}
        message={
          choosing &&
          tr(
            `بنبلّغ ${choosing.company.name} إنك اخترت عرضها بسعر ${formatPrice(choosing.amount, locale)}، وتطلع لها بيانات التواصل والعنوان. وتنلغي الطلبات مع باقي الشركات.`,
            `We'll tell ${choosing.company.name} you chose their ${formatPrice(choosing.amount, locale)} quote and share your contact details. Your other requests in this group are cancelled.`
          )
        }
      />
    </div>
  );
}
