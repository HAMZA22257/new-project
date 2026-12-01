import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BadgeCheck, CalendarDays, Megaphone, Plus, Send, Star } from 'lucide-react';
import { Avatar, Button, EmptyState, ErrorAlert, Modal, PageLoader, TextArea, TextField, useForm } from '../../components/ui.jsx';
import { Picker } from '../../components/Picker.jsx';
import PhoneField from '../../components/PhoneField.jsx';
import NotFound from '../NotFound.jsx';
import { useI18n } from '../../lib/i18n.jsx';
import { useAuth } from '../../lib/auth.jsx';
import { useCatalog } from '../../lib/catalog.js';
import { useToast } from '../../lib/toast.jsx';
import { get, post } from '../../lib/api.js';
import { errorMessage } from '../../lib/messages.js';
import { formatDate, formatNumber, formatPrice, timeAgo } from '../../lib/format.js';
import { usePageTitle } from '../../lib/usePageTitle.js';

/*
  "انشر شغلك": العميل يكتب شغله مرة وحدة، والشركات اللي تخدم مدينته تقدّم أسعارها، وهو يختار.
  الشركات ما تشوف اسمه ولا جواله ولا عنوانه — توصل بس للشركة اللي يختارها.
*/
const STATUS = (tr) => ({
  open: tr('مفتوح للعروض', 'Open for offers'),
  chosen: tr('اخترت عرض', 'Offer chosen'),
  closed: tr('مقفل', 'Closed'),
  expired: tr('انتهى', 'Expired'),
});

export function JobCardSummary({ j }) {
  const { tr, L, locale } = useI18n();
  const { serviceById, cityById } = useCatalog();
  const s = serviceById(j.serviceId);
  const city = cityById(j.cityId);
  const area = city?.areas?.find((a) => a.id === j.areaId);
  return (
    <div>
      <p className="flex flex-wrap items-center gap-2 text-sm text-slate-500">
        <span className="font-semibold text-ink-700">{s ? L(s) : ''}</span>
        <span>· {city ? L(city) : ''}{area ? ` — ${L(area)}` : ''}</span>
        <span>· {timeAgo(j.createdAt, locale)}</span>
      </p>
      <p className="mt-1 whitespace-pre-line text-[0.9375rem] text-slate-800">{j.details}</p>
      <p className="mt-2 flex flex-wrap gap-3 text-sm text-slate-600">
        {j.budget != null && <span>{tr(`الميزانية: ${formatPrice(j.budget, locale)}`, `Budget: ${formatPrice(j.budget, locale)}`)}</span>}
        {j.preferredDate && <span className="inline-flex items-center gap-1"><CalendarDays className="size-4" /> {formatDate(j.preferredDate, locale)}</span>}
        <span>{tr(`${formatNumber(j.bids, locale)} عرض`, `${j.bids} offers`)}</span>
      </p>
    </div>
  );
}

export function MyJobs() {
  const { tr } = useI18n();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  usePageTitle(tr('انشر شغلك', 'Post a job'));
  const { data, isLoading } = useQuery({ queryKey: ['my-jobs'], queryFn: () => get('/jobs/mine') });
  const open = params.get('new') === '1';
  const status = STATUS(tr);
  if (isLoading) return <PageLoader />;
  const jobs = data?.jobs || [];
  return (
    <div className="space-y-5">
      <section className="deep relative overflow-hidden rounded-[28px] p-6 sm:p-8">
        <div className="deep-lines" aria-hidden="true" />
        <div className="relative flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="flex items-center gap-2 text-xl font-bold sm:text-2xl"><Megaphone className="size-6" /> {tr('انشر شغلك وخذ عروض من كل الشركات', 'Post your job and get offers from every company')}</h2>
            <p className="mt-1 text-white/75">{tr('تكتب وش تبي مرة وحدة، والشركات اللي تخدم حيّك ترسل أسعارها، وأنت تختار الأنسب. اسمك وجوالك ما يشوفها إلا اللي تختاره.', 'Describe it once; companies serving your area send prices and you pick. Only the one you choose sees your name and phone.')}</p>
          </div>
          <Button variant="white" onClick={() => setParams({ new: '1' })}><Plus className="size-4.5" /> {tr('انشر شغل', 'Post a job')}</Button>
        </div>
      </section>
      {jobs.length ? (
        <ul className="space-y-3">
          {jobs.map((j) => (
            <li key={j.id}>
              <Link to={`/account/jobs/${j.id}`} className="panel block p-4 transition hover:border-brand-300">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-bold text-brand-800">{status[j.status]}</span>
                  {j.requestRef && <span className="font-mono text-xs text-slate-500">{j.requestRef}</span>}
                </div>
                <JobCardSummary j={j} />
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState icon={Megaphone} title={tr('ما نشرت أي شغل للحين', "You haven't posted a job yet")} />
      )}
      {open && <PostJobModal onClose={() => setParams({})} onPosted={(j) => navigate(`/account/jobs/${j.id}`)} />}
    </div>
  );
}

function PostJobModal({ onClose, onPosted }) {
  const { tr, L, locale } = useI18n();
  const { user } = useAuth();
  const { services, cities, serviceById } = useCatalog();
  const toast = useToast();
  const qc = useQueryClient();
  // «رأي تاني» من صفحة طلب فيه عرض سعر: نفس الخدمة والمدينة والتفاصيل جاهزة
  const [prefill] = useSearchParams();
  const secondOpinion = prefill.get('budget') ? tr(`\n\nعندي عرض سعر بـ ${prefill.get('budget')} ريال وأبي أقارنه.`, `\n\nI have a quote of SAR ${prefill.get('budget')} and want to compare.`) : '';
  const f = useForm({ serviceId: prefill.get('service') || '', serviceTypeId: '', cityId: prefill.get('city') || String(cities[0]?.id || ''), areaId: '', details: prefill.get('details') ? `${prefill.get('details')}${secondOpinion}`.slice(0, 1000) : '', budget: prefill.get('budget') || '', preferredDate: '', preferredTime: 'any', contactPhone: user?.phone || '', address: '' });
  const service = serviceById(f.values.serviceId);
  const city = cities.find((c) => c.id === Number(f.values.cityId));
  async function submit(e) {
    e.preventDefault();
    const v = f.values;
    const res = await f.submit(() =>
      post('/jobs', {
        serviceId: Number(v.serviceId), serviceTypeId: v.serviceTypeId ? Number(v.serviceTypeId) : undefined, cityId: Number(v.cityId), areaId: v.areaId ? Number(v.areaId) : undefined,
        details: v.details, budget: v.budget ? Number(v.budget) : undefined, preferredDate: v.preferredDate || undefined, preferredTime: v.preferredTime, contactPhone: v.contactPhone, address: v.address || undefined,
      })
    );
    if (res?.job) {
      qc.invalidateQueries({ queryKey: ['my-jobs'] });
      toast.success(res.notified ? tr(`نشرنا شغلك وبلّغنا ${formatNumber(res.notified, locale)} شركة 👍`, `Posted — ${res.notified} companies notified 👍`) : tr('نشرنا شغلك — بنبلّغك أول ما يوصل عرض', 'Posted — we’ll tell you when offers arrive'));
      onPosted(res.job);
    }
  }
  return (
    <Modal open onClose={onClose} title={tr('انشر شغلك', 'Post your job')} size="max-w-2xl">
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
        <ErrorAlert error={f.error} className="sm:col-span-2" />
        <Picker label={tr('الخدمة', 'Service')} value={f.values.serviceId} onChange={(v) => f.setValues((s) => ({ ...s, serviceId: v, serviceTypeId: '' }))} placeholder={tr('اختر الخدمة', 'Choose a service')} options={services.map((s) => ({ value: String(s.id), label: L(s) }))} searchable />
        {service?.types?.length > 0 ? (
          <Picker label={tr('النوع', 'Type')} value={f.values.serviceTypeId} onChange={f.set('serviceTypeId')} allLabel={tr('غير محدد', 'Not specified')} options={service.types.map((t) => ({ value: String(t.id), label: L(t) }))} />
        ) : <div className="hidden sm:block" />}
        <Picker label={tr('المدينة', 'City')} value={f.values.cityId} onChange={(v) => f.setValues((s) => ({ ...s, cityId: v, areaId: '' }))} options={cities.map((c) => ({ value: String(c.id), label: L(c) }))} searchable />
        <Picker label={tr('الحي (اختياري)', 'District (optional)')} value={f.values.areaId} onChange={f.set('areaId')} allLabel={tr('كل الأحياء', 'All districts')} options={(city?.areas || []).map((a) => ({ value: String(a.id), label: L(a) }))} searchable />
        <TextArea className="sm:col-span-2" label={tr('وش تحتاج بالضبط؟', 'What exactly do you need?')} rows={4} maxLength={2000} value={f.values.details} onChange={f.set('details')} error={f.errors.details && tr('اكتب 10 حروف أو أكثر — بدون أرقام أو روابط', 'At least 10 characters — no numbers or links')} placeholder={tr('مثلًا: تنظيف 4 مكيفات سبليت وتعبئة فريون لوحدة وحدة', 'e.g. Clean 4 split ACs and refill gas for one')} />
        <TextField label={tr('ميزانيتك (ريال، اختياري)', 'Budget (SAR, optional)')} type="number" inputMode="numeric" min="0" value={f.values.budget} onChange={f.set('budget')} />
        <TextField label={tr('التاريخ المناسب (اختياري)', 'Preferred date (optional)')} type="date" min={new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10)} value={f.values.preferredDate} onChange={f.set('preferredDate')} />
        <PhoneField label={tr('جوالك (يشوفه بس اللي تختاره)', 'Your mobile (only the one you choose sees it)')} value={f.values.contactPhone} onChange={f.set('contactPhone')} error={f.errors.contactPhone} required />
        <TextField label={tr('العنوان (اختياري، بعد ما تختار)', 'Address (optional, shared after you choose)')} value={f.values.address} onChange={f.set('address')} maxLength={300} />
        <div className="flex justify-end gap-2 sm:col-span-2">
          <Button variant="ghost" onClick={onClose}>{tr('إلغاء', 'Cancel')}</Button>
          <Button type="submit" loading={f.submitting} disabled={!f.values.serviceId || f.values.details.trim().length < 10}><Send className="size-4.5 rtl:-scale-x-100" /> {tr('انشر', 'Post')}</Button>
        </div>
      </form>
    </Modal>
  );
}

export function MyJobPage() {
  const { id } = useParams();
  const { tr, locale } = useI18n();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const [busy, setBusy] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const { data, isLoading, error } = useQuery({ queryKey: ['my-job', id], queryFn: () => get(`/jobs/${id}`), refetchInterval: 30_000 });
  usePageTitle(tr('عروض شغلك', 'Offers for your job'));
  if (isLoading) return <PageLoader />;
  if (error || !data?.bids) return <NotFound />;
  const j = data.job;
  async function choose(bid) {
    setBusy(bid.id);
    try {
      const res = await post(`/jobs/${j.id}/choose`, { bidId: bid.id, amount: Number(bid.amount) });
      qc.invalidateQueries({ queryKey: ['my-jobs'] });
      toast.success(tr('تمام! صار طلب مقبول — كمّل مع الشركة من صفحة الطلب', 'Done! It’s now an accepted request'));
      navigate(`/account/requests/${res.ref}`);
    } catch (err) {
      toast.error(errorMessage(err, locale));
      setBusy(null);
    }
  }
  async function close() {
    await post(`/jobs/${j.id}/close`).catch(() => {});
    qc.invalidateQueries({ queryKey: ['my-job', id] });
  }
  const status = STATUS(tr);
  return (
    <div className="space-y-5">
      <Link to="/account/jobs" className="link text-sm">{tr('← كل شغلاتي', '← All my jobs')}</Link>
      <section className="panel p-5">
        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-bold text-brand-800">{status[j.status]}</span>
          {j.status === 'open' && <button type="button" onClick={close} className="text-sm text-slate-500 hover:text-rose-600">{tr('اقفل الشغل', 'Close job')}</button>}
        </div>
        <JobCardSummary j={j} />
        {j.requestRef && <Button className="mt-3" to={`/account/requests/${j.requestRef}`}>{tr('افتح الطلب', 'Open request')}</Button>}
      </section>
      <h3 className="text-lg font-bold">{tr('العروض اللي وصلتك', 'Offers you received')}</h3>
      {data.bids.length ? (
        <ul className="space-y-3">
          {data.bids.map((b) => (
            <li key={b.id} className="panel flex flex-wrap items-center gap-4 p-4">
              <Link to={`/companies/${b.company.slug}`} className="flex min-w-0 flex-1 items-center gap-3">
                <Avatar src={b.company.logo} name={b.company.name} size="size-12" className="rounded-2xl" />
                <span className="min-w-0">
                  <span className="flex items-center gap-1.5 font-bold">{b.company.name}{b.company.crVerified && <BadgeCheck className="size-4 text-brand-600" aria-label={tr('موثّقة', 'Verified')} />}</span>
                  <span className="flex flex-wrap items-center gap-2 text-sm text-slate-500">
                    {b.company.ratingCount > 0 && <span className="inline-flex items-center gap-1 text-amber-700"><Star className="size-3.5 fill-current" />{formatNumber(b.company.rating, locale)} ({formatNumber(b.company.ratingCount, locale)})</span>}
                    {b.company.fazaaScore != null && <span>{tr(`درجة فزعة ${formatNumber(b.company.fazaaScore, locale)}`, `Fazaa score ${b.company.fazaaScore}`)}</span>}
                    {b.earliestDate && <span>{tr(`يقدر يجي ${formatDate(b.earliestDate, locale)}`, `Can come ${formatDate(b.earliestDate, locale)}`)}</span>}
                  </span>
                  {b.note && <span className="mt-1 block text-[0.9375rem] text-slate-700">{b.note}</span>}
                </span>
              </Link>
              <div className="text-end">
                <p className="text-xl font-extrabold tabular-nums text-brand-800">{formatPrice(b.amount, locale)}</p>
                {j.status === 'open' && b.status === 'active' && <Button size="sm" className="mt-1" loading={busy === b.id} onClick={() => setConfirm(b)}>{tr('اختار هذا العرض', 'Choose this offer')}</Button>}
                {b.status === 'chosen' && <span className="text-sm font-bold text-brand-700">{tr('اخترته ✓', 'Chosen ✓')}</span>}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState icon={Megaphone} title={tr('ما وصلت عروض للحين — بنبلّغك أول ما توصل', 'No offers yet — we’ll notify you')} />
      )}
      {confirm && (
        <Modal open onClose={() => setConfirm(null)} title={tr('تختار هذا العرض؟', 'Choose this offer?')}>
          <p className="text-[0.9375rem] text-slate-600">{tr(`بنرسل طلبك لـ ${confirm.company.name} بسعر ${formatPrice(confirm.amount, locale)} ويصير مقبول على طول، ونبلّغ الباقين. جوالك وعنوانك يوصلون لهذي الشركة بس.`, `We’ll send your request to ${confirm.company.name} at ${formatPrice(confirm.amount, locale)}, accepted right away. Only this company gets your phone and address.`)}</p>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setConfirm(null)}>{tr('إلغاء', 'Cancel')}</Button>
            <Button loading={busy === confirm.id} onClick={() => choose(confirm)}>{tr('اختار', 'Choose')}</Button>
          </div>
        </Modal>
      )}
    </div>
  );
}
