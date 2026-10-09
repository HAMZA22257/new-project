import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ClipboardList, Star, ChevronLeft, ChevronRight, MapPin, Calendar } from 'lucide-react';
import { RequestStatus } from '../../components/Dashboard.jsx';
import { Button, EmptyState, ErrorAlert, PageLoader, Pagination, Segmented, Stars, TextArea, useForm } from '../../components/ui.jsx';
import { useI18n } from '../../lib/i18n.jsx';
import { useCatalog } from '../../lib/catalog.js';
import { useToast } from '../../lib/toast.jsx';
import { get, post } from '../../lib/api.js';
import { formatDate, timeAgo } from '../../lib/format.js';
import { usePageTitle } from '../../lib/usePageTitle.js';

export function CompanyRequests() {
  const { tr, L, locale, isAr } = useI18n();
  const { cityById } = useCatalog();
  usePageTitle(tr('الطلبات', 'Requests'));
  const [status, setStatus] = useState('new');
  const [page, setPage] = useState(1);
  const { data, isLoading, error } = useQuery({
    queryKey: ['requests', 'company', status, page],
    queryFn: () => get(`/company/requests?status=${status}&page=${page}`),
    refetchInterval: 60_000,
  });
  const Chevron = isAr ? ChevronLeft : ChevronRight;
  const counts = data?.counts || {};

  return (
    <div className="space-y-4">
      <Segmented
        value={status}
        onChange={(v) => { setStatus(v); setPage(1); }}
        options={[
          { value: 'new', label: tr('جديدة', 'New'), count: counts.new || 0 },
          { value: 'active', label: tr('قيد العمل', 'Active'), count: (counts.accepted || 0) + (counts.in_progress || 0) },
          { value: 'completed', label: tr('مكتملة', 'Completed') },
          { value: 'closed', label: tr('مرفوضة / ملغاة', 'Closed') },
          { value: 'all', label: tr('الكل', 'All') },
        ]}
      />
      <ErrorAlert error={error} />
      {isLoading ? (
        <PageLoader />
      ) : data?.requests.length ? (
        <>
          <ul className="card divide-y divide-slate-100 overflow-hidden">
            {data.requests.map((r) => (
              <li key={r.ref}>
                <Link to={`/company/requests/${r.ref}`} className="flex items-center gap-4 px-4 py-4 transition hover:bg-slate-50 sm:px-5">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{L({ nameAr: r.serviceAr, nameEn: r.serviceEn })} <span className="font-normal text-slate-500">— {r.customerName}</span></p>
                    <p className="mt-0.5 flex flex-wrap gap-x-3 text-sm text-slate-500">
                      <bdi className="font-mono">{r.ref}</bdi>
                      <span className="flex items-center gap-1"><MapPin className="size-3.5" />{[L(cityById(r.cityId)), r.district].filter(Boolean).join(' — ')}</span>
                      {r.preferredDate && <span className="flex items-center gap-1"><Calendar className="size-3.5" />{formatDate(r.preferredDate, locale)}</span>}
                      <span>{timeAgo(r.createdAt, locale)}</span>
                    </p>
                  </div>
                  <RequestStatus status={r.status} />
                  <Chevron className="size-4 text-slate-400" />
                </Link>
              </li>
            ))}
          </ul>
          <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onChange={setPage} />
        </>
      ) : (
        <EmptyState
          icon={ClipboardList}
          title={status === 'new' ? tr('لا توجد طلبات جديدة', 'No new requests') : tr('لا توجد طلبات هنا', 'Nothing here')}
          description={tr('عندما يرسل لك عميل طلب خدمة ستصلك رسالة وإشعار، ويظهر هنا.', "When a customer sends a request you'll get an email and notification.")}
        />
      )}
    </div>
  );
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
      <div className="mt-3 rounded-xl bg-brand-50 p-3 text-[15px]">
        <p className="font-semibold text-brand-800">{tr('ردك:', 'Your reply:')}</p>
        <p className="text-slate-700">{review.reply}</p>
        <button type="button" className="link mt-1 text-sm" onClick={() => setOpen(true)}>{tr('تعديل الرد', 'Edit reply')}</button>
      </div>
    );
  }
  return (
    <form onSubmit={submit} className="mt-3 space-y-2">
      <ErrorAlert error={f.error} />
      <TextArea label={tr('رد على العميل (يظهر للعامة)', 'Reply publicly')} rows={2} maxLength={1000} value={f.values.reply} onChange={f.set('reply')} error={f.errors.reply} />
      <Button type="submit" size="sm" loading={f.submitting} disabled={f.values.reply.trim().length < 2}>{tr('نشر الرد', 'Post reply')}</Button>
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
    return <EmptyState icon={Star} title={tr('لا توجد تقييمات بعد', 'No reviews yet')} description={tr('بعد إنجاز الطلبات يستطيع العملاء تقييمك. التقييمات الجيدة ترفع ترتيبك في البحث.', 'Customers can review completed requests. Good reviews improve your ranking.')} />;
  return (
    <div className="space-y-3">
      {data.reviews.map((r) => (
        <article key={r.id} className="card p-5">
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
          {r.status === 'hidden' && <p className="mt-2 text-sm text-red-600">{tr('هذا التقييم مخفي من الإدارة.', 'Hidden by moderators.')}</p>}
          <ReplyBox
            review={r}
            onDone={() => {
              qc.invalidateQueries({ queryKey: ['company-reviews'] });
              toast.success(tr('تم نشر الرد', 'Reply posted'));
            }}
          />
        </article>
      ))}
      <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onChange={setPage} />
    </div>
  );
}
