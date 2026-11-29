import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { ClipboardList, Star, ChevronLeft, ChevronRight, MapPin, Calendar, Clock, Search, SearchX, ArrowDownUp, Siren } from 'lucide-react';
import Icon from '../../components/Icon.jsx';
import { RequestStatus } from '../../components/Dashboard.jsx';
import ReviewPhotos from '../../components/ReviewPhotos.jsx';
import { Badge, Button, EmptyState, ErrorAlert, PageLoader, Pagination, Segmented, Spinner, Stars, TextArea, useForm, cx } from '../../components/ui.jsx';
import { useI18n } from '../../lib/i18n.jsx';
import { useCatalog } from '../../lib/catalog.js';
import { useToast } from '../../lib/toast.jsx';
import { get, post, toQuery } from '../../lib/api.js';
import { formatDate, timeAgo } from '../../lib/format.js';
import { usePageTitle } from '../../lib/usePageTitle.js';

/** بطاقة طلب وارد: الخدمة والعميل وأول سطر من وصفه، والموقع والموعد — تكفي للفرز بدون فتح الطلب */
function InboxCard({ r, i }) {
  const { tr, L, locale, isRtl } = useI18n();
  const { cityById } = useCatalog();
  const Chevron = isRtl ? ChevronLeft : ChevronRight;
  const fresh = r.status === 'new';
  return (
    <li style={{ '--i': i % 2 }}>
      <Link
        to={`/company/requests/${r.ref}`}
        className={cx(
          'panel spot group relative isolate flex h-full flex-col gap-3 p-4 transition duration-300 hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-[var(--shadow-lift)] sm:p-5',
          fresh && 'border-brand-200 bg-[color-mix(in_oklab,var(--brand)_4%,var(--surface))]'
        )}
      >
        <div className="flex items-start gap-3">
          <span className="service-icon"><Icon name={r.serviceIcon} className="size-[22px]" /></span>
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-2 font-bold text-slate-900 group-hover:text-brand-700">
              {fresh && <span className="relative flex size-2" aria-hidden="true"><span className="absolute inline-flex size-full animate-ping rounded-full bg-brand-500 opacity-60" /><span className="relative inline-flex size-2 rounded-full bg-brand-600" /></span>}
              <span className="truncate">{L({ nameAr: r.serviceAr, nameEn: r.serviceEn })}</span>
            </p>
            <p className="mt-0.5 truncate text-sm text-slate-600">{r.customerName}</p>
          </div>
          <div className="flex flex-col items-end gap-1">
            <RequestStatus status={r.status} />
            {r.urgent && <span className="inline-flex items-center gap-1 rounded-full bg-coral-600 px-2.5 py-0.5 text-xs font-bold text-white"><Siren className="size-3.5" />{tr('عاجل', 'Urgent')}</span>}
          </div>
        </div>
        {r.excerpt && <p className="line-clamp-2 text-[0.9375rem] leading-relaxed text-slate-700">{r.excerpt}</p>}
        <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-[var(--line)] pt-3 text-sm text-slate-500">
          <span className="flex items-center gap-1"><MapPin className="size-3.5" />{[L(cityById(r.cityId)), L(cityById(r.cityId)?.areas?.find((a) => a.id === r.areaId)) || r.district].filter(Boolean).join(' — ')}</span>
          {(r.appointmentDate || r.preferredDate) && (
            <span className={cx('flex items-center gap-1', r.appointmentDate && 'font-semibold text-brand-700')}>
              <Calendar className="size-3.5" />{formatDate(String(r.appointmentDate || r.preferredDate).slice(0, 10), locale, { year: undefined })}
              {r.appointmentDate && <span className="text-xs">({tr('موعد مؤكد', 'confirmed')})</span>}
            </span>
          )}
          <span className="flex items-center gap-1"><Clock className="size-3.5" />{timeAgo(r.createdAt, locale)}</span>
          {r.quoteApproved ? (
            <Badge tone="green">{tr('✅ وافق على العرض', '✅ Quote approved')}</Badge>
          ) : (
            r.isQuoteRequest && <Badge tone={r.quoted ? 'green' : 'amber'}>{r.quoted ? tr('أرسلت سعرك', 'Quote sent') : tr('يبي عرض سعر', 'Wants a quote')}</Badge>
          )}
          {r.reviewRating && <span className="flex items-center gap-1 font-semibold text-amber-600"><Star className="size-3.5 fill-current" />{Number(r.reviewRating).toFixed(1)}</span>}
          <Chevron className="ms-auto size-4 text-slate-400 transition group-hover:text-brand-600" />
        </div>
      </Link>
    </li>
  );
}

export function CompanyRequests() {
  const { tr } = useI18n();
  usePageTitle(tr('الطلبات', 'Requests'));
  const [status, setStatus] = useState('new');
  const [sort, setSort] = useState('newest');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const term = useDebounced(q.trim(), 300);
  const { data, isLoading, isFetching, error } = useQuery({
    queryKey: ['requests', 'company', status, sort, term, page],
    queryFn: () => get(`/company/requests${toQuery({ status, sort, q: term, page })}`),
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
  });
  const counts = data?.counts || {};
  const reset = (fn) => (v) => { fn(v); setPage(1); };
  const empty = term
    ? [tr('ما لقينا طلب بهذا البحث', 'No requests match your search'), tr('جرّب رقم الطلب أو اسم العميل أو اسم الخدمة.', 'Try a request number, customer name or service.')]
    : {
        new: [tr('ما فيه طلبات جديدة', 'No new requests'), tr('لما يرسل لك عميل طلب خدمة يوصلك إشعار وإيميل، ويطلع هنا أول شي.', 'New customer requests appear here first, with a notification and an email.')],
        active: [tr('ما فيه طلبات قيد العمل', 'Nothing in progress'), tr('الطلبات اللي تقبلها تنتقل هنا لين تخلّصها.', 'Requests you accept move here until you complete them.')],
        awaiting: [tr('ما فيه عروض تنتظر رد', 'No quotes awaiting a reply'), tr('العروض اللي ترسلها وما وافق عليها العميل للحين تطلع هنا — نذكّره بعد يومين.', 'Quotes you sent that the customer hasn’t approved yet show here — we remind them after two days.')],
        completed: [tr('ما فيه طلبات مكتملة', 'No completed requests'), tr('بعد ما تخلّص الطلب يقدر العميل يقيّمك، وتطلع تقييماتك هنا.', 'Completed requests (and their reviews) show up here.')],
        closed: [tr('ما فيه طلبات مرفوضة أو ملغاة', 'Nothing closed'), tr('الطلبات اللي اعتذرت عنها أو ألغاها العميل تطلع هنا.', 'Declined or cancelled requests show up here.')],
        all: [tr('ما وصلتك طلبات للحين', 'No requests yet'), tr('كمّل ملفك وأضف أسعارك عشان تطلع أكثر في البحث وتجيك الطلبات.', 'Complete your profile and prices to show up more in search.')],
      }[status];

  return (
    <div className="space-y-4">
      <Segmented
        value={status}
        onChange={reset(setStatus)}
        options={[
          { value: 'new', label: tr('جديدة', 'New'), count: counts.new || 0 },
          { value: 'active', label: tr('قيد العمل', 'Active'), count: (counts.accepted || 0) + (counts.in_progress || 0) },
          { value: 'awaiting', label: tr('تنتظر رد العميل', 'Awaiting customer'), count: counts.awaiting || 0 },
          { value: 'completed', label: tr('مكتملة', 'Completed') },
          { value: 'closed', label: tr('مرفوضة / ملغاة', 'Closed') },
          { value: 'all', label: tr('الكل', 'All') },
        ]}
      />
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-0 flex-1 basis-56">
          <span className="sr-only">{tr('ابحث في الطلبات', 'Search requests')}</span>
          <Search className="pointer-events-none absolute inset-y-0 start-3.5 my-auto size-4.5 text-slate-400" aria-hidden="true" />
          <input className="input rounded-full! ps-10" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder={tr('رقم الطلب، اسم العميل أو الخدمة', 'Request no., customer or service')} maxLength={60} />
        </label>
        <label className="flex items-center gap-2 text-sm text-slate-600">
          <ArrowDownUp className="size-4" aria-hidden="true" />
          <span className="sr-only">{tr('الترتيب', 'Sort')}</span>
          <select className="input w-auto rounded-full! py-2" value={sort} onChange={(e) => reset(setSort)(e.target.value)}>
            <option value="newest">{tr('الأحدث أول', 'Newest first')}</option>
            <option value="oldest">{tr('الأقدم أول (اللي ينتظر من زمان)', 'Oldest first')}</option>
            <option value="soonest">{tr('أقرب موعد يبيه العميل', 'Soonest preferred date')}</option>
          </select>
        </label>
        {isFetching && !isLoading && <Spinner className="size-4" />}
      </div>
      <ErrorAlert error={error} />
      {isLoading ? (
        <PageLoader />
      ) : data?.requests.length ? (
        <>
          <ul key={`${status}-${sort}`} className="reveal-items grid gap-3 md:grid-cols-2">
            {data.requests.map((r, i) => <InboxCard key={r.ref} r={r} i={i} />)}
          </ul>
          <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onChange={setPage} />
        </>
      ) : (
        <EmptyState icon={term ? SearchX : ClipboardList} title={empty[0]} description={empty[1]} />
      )}
    </div>
  );
}

/** قيمة تتأخر شوي (للبحث أثناء الكتابة بدون طلب مع كل حرف) */
function useDebounced(value, ms) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

function ReplyBox({ review, onDone }) {
  const { tr } = useI18n();
  const f = useForm({ reply: review.reply || '' });
  const [open, setOpen] = useState(!review.reply);
  async function submit(e) {
    e.preventDefault();
    const ok = await f.submit((v) => post(`/company/reviews/${review.id}/reply`, v));
    if (ok !== undefined) {
      setOpen(false);
      onDone();
    }
  }
  if (!open) {
    return (
      <div className="mt-3 rounded-2xl border-s-4 border-brand-400 bg-brand-50 p-3 text-[0.9375rem]">
        <p className="font-semibold text-brand-800">{tr('ردك:', 'Your reply:')}</p>
        <p className="text-slate-700">{review.reply}</p>
        <button type="button" className="link mt-1 text-sm" onClick={() => setOpen(true)}>{tr('عدّل الرد', 'Edit reply')}</button>
      </div>
    );
  }
  return (
    <form onSubmit={submit} className="mt-3 space-y-2">
      <ErrorAlert error={f.error} />
      <TextArea label={tr('رد على العميل (يطلع للناس)', 'Reply publicly')} rows={2} maxLength={1000} value={f.values.reply} onChange={f.set('reply')} error={f.errors.reply} />
      <Button type="submit" size="sm" loading={f.submitting} disabled={f.values.reply.trim().length < 2}>{tr('انشر الرد', 'Post reply')}</Button>
    </form>
  );
}

export function CompanyReviews() {
  const { tr, locale } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  usePageTitle(tr('التقييمات', 'Reviews'));
  const [page, setPage] = useState(1);
  const { data, isLoading } = useQuery({ queryKey: ['company-reviews', page], queryFn: () => get(`/company/reviews?page=${page}`) });
  if (isLoading) return <PageLoader />;
  if (!data?.reviews.length)
    return <EmptyState icon={Star} title={tr('ما فيه تقييمات للحين', 'No reviews yet')} description={tr('بعد ما تخلص الطلبات يقدر العملاء يقيّمونك. التقييمات الزينة ترفع ترتيبك في البحث.', 'Customers can review completed requests, and good reviews help your ranking.')} />;
  return (
    <div className="space-y-3">
      {data.reviews.map((r) => (
        <article key={r.id} className="panel p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="font-semibold">{r.customerName}</span>
              <Stars value={r.rating} />
            </div>
            <span className="text-sm text-slate-500"><bdi className="font-mono">{r.ref}</bdi> · {formatDate(r.createdAt, locale)}</span>
          </div>
          <p className="mt-1 text-sm text-slate-500">
            {tr('الجودة', 'Quality')} {r.quality} · {tr('الالتزام', 'Punctuality')} {r.punctuality} · {tr('التعامل', 'Conduct')} {r.conduct} · {tr('السعر', 'Value')} {r.value}
          </p>
          {r.comment && <p className="mt-2 text-slate-700">{r.comment}</p>}
          <ReviewPhotos photos={r.photos} />
          {r.status === 'hidden' && <p className="mt-2 text-sm text-red-600">{tr('الإدارة مخفية هذا التقييم.', 'Hidden by moderators.')}</p>}
          <ReplyBox
            review={r}
            onDone={() => {
              qc.invalidateQueries({ queryKey: ['company-reviews'] });
              toast.success(tr('نشرنا ردك', 'Reply posted'));
            }}
          />
        </article>
      ))}
      <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onChange={setPage} />
    </div>
  );
}
