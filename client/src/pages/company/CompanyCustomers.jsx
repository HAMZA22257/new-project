import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { ChevronLeft, Crown, NotebookPen, PhoneCall, Repeat, Search, Star, Users } from 'lucide-react';
import { RequestStatus } from '../../components/Dashboard.jsx';
import Icon from '../../components/Icon.jsx';
import { Button, EmptyState, Modal, PageLoader, Pagination, TextArea, cx } from '../../components/ui.jsx';
import { useI18n } from '../../lib/i18n.jsx';
import { useToast } from '../../lib/toast.jsx';
import { get, put, toQuery } from '../../lib/api.js';
import { errorMessage } from '../../lib/messages.js';
import { displayPhone, formatDate, formatNumber, formatPrice, telHref, timeAgo } from '../../lib/format.js';
import { usePageTitle } from '../../lib/usePageTitle.js';

function CustomerModal({ id, onClose, onSaved }) {
  const { tr, L, locale } = useI18n();
  const toast = useToast();
  const { data } = useQuery({ queryKey: ['company-customer', id], queryFn: () => get(`/company/customers/${id}`) });
  const [note, setNote] = useState(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (data && note == null) setNote(data.note);
  }, [data]); // eslint-disable-line react-hooks/exhaustive-deps
  async function save() {
    setSaving(true);
    try {
      await put(`/company/customers/${id}/note`, { note: note || '' });
      toast.success(tr('انحفظت الملاحظة', 'Note saved'));
      onSaved();
    } catch (err) {
      toast.error(errorMessage(err, locale));
    } finally {
      setSaving(false);
    }
  }
  return (
    <Modal
      open
      onClose={onClose}
      size="max-w-2xl"
      title={data?.customer.name || tr('العميل', 'Customer')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{tr('إغلاق', 'Close')}</Button>
          <Button onClick={save} loading={saving} disabled={note == null}>{tr('احفظ الملاحظة', 'Save note')}</Button>
        </>
      }
    >
      {!data ? (
        <PageLoader />
      ) : (
        <div className="space-y-5">
          {data.customer.phone && (
            <Button variant="secondary" href={telHref(data.customer.phone)}><PhoneCall className="size-4.5" /> <bdi dir="ltr">{displayPhone(data.customer.phone)}</bdi></Button>
          )}
          <TextArea
            label={tr('ملاحظاتك عن العميل (ما يشوفها غيرك)', 'Your private notes')}
            placeholder={tr('مثلًا: يفضّل الزيارة بعد العصر، عنده مكيفين سبليت في الدور الثاني', 'e.g. Prefers afternoon visits; two split ACs upstairs')}
            rows={3}
            maxLength={2000}
            value={note ?? ''}
            onChange={(e) => setNote(e.target.value)}
          />
          <div>
            <h3 className="mb-2 font-bold">{tr(`طلباته (${formatNumber(data.requests.length, locale)})`, `Requests (${data.requests.length})`)}</h3>
            <ul className="divide-y divide-[var(--line)] rounded-2xl ring-1 ring-[var(--line)]">
              {data.requests.map((r) => (
                <li key={r.ref}>
                  <Link to={`/company/requests/${r.ref}`} className="flex items-center gap-3 px-4 py-3 transition hover:bg-brand-50/50">
                    <span className="service-icon size-9!"><Icon name={r.serviceIcon} className="size-4.5" /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold">{L({ nameAr: r.serviceAr, nameEn: r.serviceEn })}</span>
                      <span className="text-sm text-slate-500">{formatDate(r.createdAt, locale)} · <bdi className="font-mono">{r.ref}</bdi></span>
                    </span>
                    {r.amount != null && <span className="text-sm font-bold tabular-nums text-slate-700">{formatPrice(r.amount, locale)}</span>}
                    <RequestStatus status={r.status} />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </Modal>
  );
}

/** سجل عملاء الشركة: مين طلب قبل، كم مرة، كم صرف، وملاحظاتك عن كل عميل */
export default function CompanyCustomers() {
  const { tr, locale } = useI18n();
  usePageTitle(tr('العملاء', 'Customers'));
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState(null);
  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(q.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [q]);
  const { data, isLoading, refetch, error } = useQuery({
    queryKey: ['company-customers', search, page],
    queryFn: () => get(`/company/customers${toQuery({ q: search, page })}`),
    placeholderData: keepPreviousData,
    retry: false,
  });
  if (isLoading) return <PageLoader />;
  // الباقة المجانية: سجل العملاء من مزايا Pro
  if (error?.code === 'pro_required') {
    return (
      <EmptyState
        icon={Users}
        title={tr('سجل عملائك من مزايا فزعة Pro', 'Your customer list is a Fazaa Pro feature')}
        description={tr('شوف كل عميل تعاملت معه: طلباته، وكم صرف، وآخر تقييم، وملاحظاتك عنه — عشان ترجّعه يطلب منك مرة ثانية.', 'See every customer you served: their requests, spend, last rating and your notes — so they come back to you.')}
        action={<Button to="/company/billing"><Crown className="size-4.5" /> {tr('رقّ لـ Pro', 'Upgrade to Pro')}</Button>}
      />
    );
  }
  const list = data?.customers || [];
  return (
    <div className="space-y-5">
      <div className="relative">
        <Search className="pointer-events-none absolute start-4 top-1/2 size-5 -translate-y-1/2 text-slate-400" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr('دوّر باسم العميل...', 'Search by name...')} className="input ps-12" aria-label={tr('دوّر باسم العميل', 'Search customers')} />
      </div>
      {list.length ? (
        <>
          <ul className="grid gap-3 md:grid-cols-2">
            {list.map((c) => (
              <li key={c.id}>
                <button type="button" onClick={() => setOpen(c.id)} className="panel spot group flex w-full items-start gap-3 p-4 text-start transition hover:-translate-y-0.5 hover:border-brand-300">
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-brand-50 font-bold text-brand-700">{c.name.slice(0, 1)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2 font-bold">
                      {c.name}
                      {c.repeat && <span className="inline-flex items-center gap-1 rounded-full bg-accent-50 px-2 py-0.5 text-xs font-bold text-accent-800"><Repeat className="size-3" /> {tr('عميل متكرر', 'Repeat')}</span>}
                    </span>
                    <span className="mt-0.5 block text-sm text-slate-500">
                      {tr(`${formatNumber(c.requests, locale)} طلب · ${formatNumber(c.completed, locale)} خلص`, `${c.requests} requests · ${c.completed} done`)}
                      {c.spent > 0 && tr(` · ${formatPrice(c.spent, locale)}`, ` · ${formatPrice(c.spent, locale)}`)}
                    </span>
                    <span className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      {tr(`آخر طلب ${timeAgo(c.lastAt, locale)}`, `Last request ${timeAgo(c.lastAt, locale)}`)}
                      {c.lastRating != null && <span className="inline-flex items-center gap-0.5"><Star className="size-3.5 fill-accent-400 text-accent-400" /> {formatNumber(c.lastRating, locale)}</span>}
                    </span>
                    {c.note && <span className="mt-2 flex items-start gap-1.5 rounded-xl bg-[var(--mist)] px-2.5 py-1.5 text-sm text-slate-700"><NotebookPen className="mt-0.5 size-3.5 shrink-0" /> <span className="line-clamp-2">{c.note}</span></span>}
                  </span>
                  <ChevronLeft className={cx('mt-3 size-4 shrink-0 text-slate-300 transition group-hover:text-brand-600 ltr:rotate-180')} />
                </button>
              </li>
            ))}
          </ul>
          <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onChange={setPage} />
        </>
      ) : (
        <EmptyState icon={Users} title={search ? tr('ما لقينا عميل بهذا الاسم', 'No customer found') : tr('ما فيه عملاء للحين', 'No customers yet')} description={tr('أول ما يوصلك طلب، يطلع العميل هنا مع كل طلباته.', 'Customers appear here with all their requests as soon as they order.')} />
      )}
      {open && <CustomerModal id={open} onClose={() => setOpen(null)} onSaved={() => refetch()} />}
    </div>
  );
}
