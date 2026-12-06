import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertOctagon, ArchiveRestore, CheckCheck, CheckSquare, CloudUpload, DatabaseBackup, Download, HardDriveDownload, Monitor, Server, ShieldCheck, Timer, TrendingUp } from 'lucide-react';
import { Alert, Badge, Button, EmptyState, ErrorAlert, Modal, PageLoader, Segmented, TextField, cx } from '../../components/ui.jsx';
import { useI18n } from '../../lib/i18n.jsx';
import { useToast } from '../../lib/toast.jsx';
import { api, downloadFile, get, post } from '../../lib/api.js';
import { errorMessage } from '../../lib/messages.js';
import { formatDate, formatDateTime, formatNumber, formatPrice, timeAgo } from '../../lib/format.js';
import { usePageTitle } from '../../lib/usePageTitle.js';
import { useCatalog } from '../../lib/catalog.js';

// ——— أدوات مشتركة للوحة الإدارة ———

/** زر تصدير Excel (ملف بهوية فزعة من الخادم) */
export function ExportButton({ kind, label, className }) {
  const { tr, locale } = useI18n();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      await downloadFile(`/admin/export/${kind}`);
    } catch (err) {
      toast.error(errorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Button variant="secondary" size="sm" onClick={run} loading={busy} className={className}>
      <Download className="size-4" /> {label || tr('تصدير Excel', 'Export to Excel')}
    </Button>
  );
}

/** اختيار عدة صفوف للإجراءات الجماعية */
export function useSelection() {
  const [ids, setIds] = useState([]);
  return {
    ids,
    count: ids.length,
    has: (id) => ids.includes(id),
    toggle: (id) => setIds((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id])),
    setAll: (list) => setIds(list),
    clear: () => setIds([]),
  };
}

/** مربع الاختيار بجانب كل صف */
export function SelectBox({ selection, id, label }) {
  return (
    <input
      type="checkbox"
      className="size-5 shrink-0 cursor-pointer rounded accent-brand-600"
      checked={selection.has(id)}
      onChange={() => selection.toggle(id)}
      aria-label={label}
    />
  );
}

/** شريط الإجراءات الجماعية (يطلع لما تختار شي) */
export function BulkBar({ selection, allIds, children }) {
  const { tr, locale } = useI18n();
  return (
    <div className="sticky bottom-3 z-20 flex flex-wrap items-center gap-2 rounded-full bg-[var(--surface)] px-4 py-2.5 shadow-[var(--shadow-float)] ring-1 ring-[var(--line)]">
      <span className="flex items-center gap-2 text-sm font-semibold text-slate-700">
        <CheckSquare className="size-4.5 text-brand-600" />
        {selection.count ? tr(`اخترت ${formatNumber(selection.count, locale)}`, `${selection.count} selected`) : tr('اختر صفوف للإجراء الجماعي', 'Select rows for a bulk action')}
      </span>
      {allIds?.length > 0 && (
        <button type="button" className="link text-sm" onClick={() => (selection.count === allIds.length ? selection.clear() : selection.setAll(allIds))}>
          {selection.count === allIds.length ? tr('شيل الكل', 'Clear') : tr('اختر الكل', 'Select all')}
        </button>
      )}
      <span className="ms-auto flex flex-wrap gap-2">{children}</span>
    </div>
  );
}

// ——— النمو الأسبوعي ———
const METRICS = [
  ['customers', 'عملاء جدد', 'New customers'],
  ['companies', 'شركات سجلت', 'Companies signed up'],
  ['verified', 'شركات توثّقت', 'Companies verified'],
  ['requests', 'طلبات خدمة', 'Service requests'],
  ['completed', 'طلبات خلصت', 'Requests completed'],
  ['subscriptions', 'اشتراكات Pro مدفوعة', 'Paid Pro subscriptions'],
  ['revenue', 'إيرادات الاشتراكات', 'Subscription revenue', true],
  ['marketOrders', 'طلبات ماركت مدفوعة', 'Paid market orders'],
  ['marketGmv', 'مبيعات الماركت', 'Market sales', true],
];

function WeekBars({ weeks, k, money }) {
  const { tr, locale } = useI18n();
  const values = weeks.map((w) => w[k]);
  const max = Math.max(1, ...values);
  const last = values.at(-1);
  const prev = values.at(-2) ?? 0;
  const delta = prev ? Math.round(((last - prev) / prev) * 100) : last ? 100 : 0;
  const show = (v) => (money ? formatPrice(v, locale) : formatNumber(v, locale));
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-2xl font-extrabold tabular-nums text-ink-700">{show(last)}</span>
        <span className={cx('rounded-full px-2 py-0.5 text-xs font-bold', delta > 0 ? 'bg-emerald-50 text-emerald-700' : delta < 0 ? 'bg-rose-50 text-rose-700' : 'bg-slate-100 text-slate-600')} title={tr('مقارنة بالأسبوع اللي قبله', 'vs previous week')}>
          {delta > 0 ? '▲' : delta < 0 ? '▼' : '•'} {formatNumber(Math.abs(delta), locale)}%
        </span>
      </div>
      <svg viewBox={`0 0 ${weeks.length * 10} 40`} className="mt-2 h-16 w-full" preserveAspectRatio="none" role="img" aria-label={tr('آخر الأسابيع', 'Recent weeks')} dir="ltr">
        {values.map((v, i) => {
          const h = Math.max(1, (v / max) * 38);
          return (
            <rect key={i} x={i * 10 + 1.5} y={40 - h} width="7" height={h} rx="1.5" className={i === values.length - 1 ? 'fill-brand-500' : 'fill-brand-200'}>
              <title>{`${formatDate(weeks[i].week, locale, { year: undefined })}: ${show(v)}`}</title>
            </rect>
          );
        })}
      </svg>
    </div>
  );
}

const FUNNEL_LABELS = { visit: ['زيارات', 'Visits'], search: ['بحثوا', 'Searched'], company_view: ['فتحوا صفحة شركة', 'Opened a company'], request_form: ['فتحوا نموذج الطلب', 'Opened the request form'], request_sent: ['أرسلوا طلب', 'Sent a request'] };
/** "فين الناس بتقف": من الزيارة لين إرسال الطلب (آخر 30 يوم) */
export function FunnelCard() {
  const { tr, locale } = useI18n();
  const { data } = useQuery({ queryKey: ['admin-funnel'], queryFn: () => get('/admin/funnel?days=30'), staleTime: 5 * 60_000 });
  if (!data) return null;
  const top = Math.max(1, data.steps[0].count);
  return (
    <section className="panel p-5 sm:p-6">
      <h2 className="text-lg font-bold">{tr('وين يوقف الناس؟ (آخر 30 يوم)', 'Where do people drop off? (last 30 days)')}</h2>
      <p className="mt-1 text-sm text-slate-500">{tr('كل خطوة ونسبة اللي كمّلوا من الخطوة اللي قبلها — أقل نسبة هي المكان اللي نخسر فيه العملاء.', 'Each step and how many continued from the previous one — the lowest % is where we lose people.')}</p>
      <ol className="mt-4 space-y-2.5">
        {data.steps.map((s) => (
          <li key={s.step}>
            <div className="flex items-center justify-between text-sm">
              <span className="font-semibold">{tr(...FUNNEL_LABELS[s.step])}</span>
              <span className="tabular-nums">{formatNumber(s.count, locale)}{s.fromPrev != null && <span className={s.fromPrev < 20 ? 'ms-2 text-rose-700' : 'ms-2 text-slate-500'}>({formatNumber(s.fromPrev, locale)}%)</span>}</span>
            </div>
            <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-[var(--mist)]"><span className="block h-full rounded-full bg-brand-500" style={{ width: `${Math.max(1, (s.count / top) * 100)}%` }} /></div>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** "تغطية الخدمات": وين الطلب أعلى من الشركات — فرص تجيب فيها شركات جديدة */
export function CoverageCard() {
  const { tr, L, locale } = useI18n();
  const { serviceById, cityById } = useCatalog();
  const { data } = useQuery({ queryKey: ['admin-coverage'], queryFn: () => get('/admin/coverage'), staleTime: 10 * 60_000 });
  if (!data?.items.length) return null;
  return (
    <section className="panel p-5 sm:p-6">
      <h2 className="text-lg font-bold">{tr('تغطية الخدمات (آخر 30 يوم)', 'Service coverage (last 30 days)')}</h2>
      <p className="mt-1 text-sm text-slate-500">{tr('خدمات عليها طلب في مدن ما فيها شركات كفاية — هنا تجيب شركات جديدة (ادعهم من رابط «للشركات»).', 'Where demand outpaces companies — recruit here.')}</p>
      <div className="mt-3 overflow-x-auto" tabIndex={0}>
        <table className="w-full min-w-[480px] text-sm">
          <thead className="text-slate-500"><tr className="border-b border-[var(--line)]"><th className="py-2 text-start font-semibold">{tr('الخدمة', 'Service')}</th><th className="py-2 text-start font-semibold">{tr('المدينة', 'City')}</th><th className="py-2 text-start font-semibold">{tr('طلبات', 'Demand')}</th><th className="py-2 text-start font-semibold">{tr('شركات', 'Companies')}</th><th className="py-2 text-start font-semibold">{tr('ضاعت', 'Lost')}</th></tr></thead>
          <tbody>
            {data.items.map((x) => {
              const s = serviceById(x.serviceId);
              const c = cityById(x.cityId);
              return (
                <tr key={`${x.cityId}-${x.serviceId}`} className="border-b border-[var(--line)] last:border-0">
                  <td className="py-2 font-semibold">{s ? L(s) : x.serviceId}</td>
                  <td className="py-2">{c ? L(c) : '—'}</td>
                  <td className="py-2 tabular-nums">{formatNumber(x.demand, locale)}</td>
                  <td className={x.companies === 0 ? 'py-2 font-bold text-rose-600 tabular-nums' : 'py-2 tabular-nums'}>{formatNumber(x.companies, locale)}</td>
                  <td className="py-2 tabular-nums text-slate-500">{formatNumber(x.lost, locale)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** هويات الفنيين اللي ما قدر الفحص التلقائي يتأكد منها */
const ID_REASONS = { ai_pass: ['الفحص التلقائي يقول الهوية سليمة والاسم مطابق — تأكد بنظرة ووثّق', 'Auto-check passed (ID valid, name matches): glance and verify'], not_an_id: ['الصورة مو هوية', 'Not an ID'], expired: ['منتهية', 'Expired'], name_mismatch: ['الاسم ما يطابق الحساب', 'Name mismatch'], unclear: ['غير واضحة', 'Unclear'], ai_unavailable: ['الفحص التلقائي مو متاح', 'Auto-check unavailable'] };
export function IdentityQueue() {
  const { tr } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const { data } = useQuery({ queryKey: ['admin-identity'], queryFn: () => get('/admin/identity') });
  const [busy, setBusy] = useState(false);
  if (!data?.pending.length) return null;
  const act = async (userId, action) => {
    setBusy(true);
    try {
      await post(`/admin/identity/${userId}`, { action });
      qc.invalidateQueries({ queryKey: ['admin-identity'] });
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="panel p-5 sm:p-6">
      <h2 className="text-lg font-bold">{tr('هويات فنيين تحتاج قرارك', 'Technician IDs to review')}</h2>
      <p className="mt-1 text-sm text-slate-500">{tr('الصورة تنحذف أول ما تقرر. كل فتح لها ينسجّل.', 'The photo is deleted once you decide. Every view is logged.')}</p>
      <ul className="mt-4 space-y-3">
        {data.pending.map((x) => (
          <li key={x.userId} className="flex flex-wrap items-center gap-3 rounded-2xl bg-[var(--mist)] p-3 ring-1 ring-[var(--line)]">
            {x.hasPhoto && <button type="button" className="link text-sm" onClick={() => downloadFile(`/admin/identity/${x.userId}/photo`).catch((err) => toast.error(errorMessage(err)))}>{tr('افتح الصورة', 'Open photo')}</button>}
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{x.name} <span className="text-sm font-normal text-slate-500">· {x.company || x.email}</span></p>
              {x.reason && <p className="text-xs text-amber-700">{tr(...(ID_REASONS[x.reason] || [x.reason, x.reason]))}</p>}
            </div>
            <Button size="sm" loading={busy} onClick={() => act(x.userId, 'verify')}>{tr('وثّق', 'Verify')}</Button>
            <Button size="sm" variant="secondary" loading={busy} onClick={() => act(x.userId, 'reject')}>{tr('ارفض', 'Reject')}</Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** «هذا السجل لي»: صاحب سجل يقول إن شركة ثانية أخذته — الإدارة تشوف المستند وتقرر */
export function CrDisputeQueue() {
  const { tr } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const { data } = useQuery({ queryKey: ['admin-cr-disputes'], queryFn: () => get('/admin/cr-disputes'), retry: false });
  const [busy, setBusy] = useState(false);
  if (!data?.disputes.length) return null;
  const act = async (id, action) => {
    setBusy(true);
    try {
      await post(`/admin/cr-disputes/${id}`, { action });
      qc.invalidateQueries({ queryKey: ['admin-cr-disputes'] });
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="panel p-5 sm:p-6">
      <h2 className="text-lg font-bold">{tr('طلبات «هذا السجل لي»', 'CR ownership claims')}</h2>
      <p className="mt-1 text-sm text-slate-500">{tr('افتح مستند السجل وطابقه مع وزارة التجارة. «انقل السجل» يشيله من الشركة الحالية (تنرفض) ويخلّي صاحب الطلب يسجّل فيه.', 'Open the CR document and check it with the Ministry. "Transfer" removes the CR from the current company (it gets rejected) so the claimant can register it.')}</p>
      <ul className="mt-4 space-y-3">
        {data.disputes.map((x) => (
          <li key={x.id} className="flex flex-wrap items-center gap-3 rounded-2xl bg-[var(--mist)] p-3 ring-1 ring-[var(--line)]">
            <button type="button" className="link text-sm" onClick={() => downloadFile(`/admin/cr-disputes/${x.id}/file`).catch((err) => toast.error(errorMessage(err)))}>{tr('افتح المستند', 'Open document')}</button>
            <div className="min-w-0 flex-1">
              <p className="font-semibold" dir="ltr">{x.crNumber}</p>
              <p className="text-sm text-slate-600">{tr('يطلبه', 'Claimed by')}: {x.claimant.name} · {x.claimant.email}</p>
              <p className="text-sm text-slate-600">{tr('مسجّل حاليًا باسم', 'Currently held by')}: {x.holder ? `${x.holder.name}${x.holder.legalName ? ` (${x.holder.legalName})` : ''}` : tr('لا أحد', 'nobody')}</p>
              {x.note && <p className="mt-1 text-xs text-slate-500">{x.note}</p>}
            </div>
            <Button size="sm" loading={busy} onClick={() => act(x.id, 'transfer')}>{tr('انقل السجل', 'Transfer')}</Button>
            <Button size="sm" variant="secondary" loading={busy} onClick={() => act(x.id, 'dismiss')}>{tr('ارفض الطلب', 'Dismiss')}</Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function WeeklyInsights() {
  const { tr, locale } = useI18n();
  const { data, isLoading } = useQuery({ queryKey: ['admin-insights'], queryFn: () => get('/admin/insights?weeks=12'), staleTime: 5 * 60_000 });
  if (isLoading || !data) return null;
  const weeks = data.weeks;
  return (
    <section className="panel p-5 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-lg font-bold"><TrendingUp className="size-5 text-brand-600" /> {tr('النمو الأسبوعي (آخر 12 أسبوع)', 'Weekly growth (last 12 weeks)')}</h2>
        <span className="text-sm text-slate-500">{tr(`الأسبوع الحالي من ${formatDate(weeks.at(-1).week, locale)}`, `This week from ${formatDate(weeks.at(-1).week, locale)}`)}</span>
      </div>
      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
        {METRICS.map(([k, ar, en, money]) => (
          <div key={k} className="rounded-[20px] bg-[var(--mist)] p-4 ring-1 ring-[var(--line)]">
            <p className="text-sm font-semibold text-slate-600">{tr(ar, en)}</p>
            <WeekBars weeks={weeks} k={k} money={money} />
          </div>
        ))}
      </div>
    </section>
  );
}

// ——— سجل الأخطاء ———
const SOURCE = { server: [Server, 'الخادم', 'Server'], client: [Monitor, 'متصفح زائر', 'Visitor browser'], job: [Timer, 'مهمة تلقائية', 'Background job'] };

export function AdminErrors() {
  const { tr, locale } = useI18n();
  usePageTitle(tr('سجل الأخطاء', 'Error log'));
  const qc = useQueryClient();
  const [status, setStatus] = useState('open');
  const { data, isLoading, error } = useQuery({ queryKey: ['admin-errors', status], queryFn: () => get(`/admin/errors?status=${status}`), refetchInterval: 60_000 });
  const [open, setOpen] = useState(null);
  async function resolve(id) {
    await post(id ? `/admin/errors/${id}/resolve` : '/admin/errors/resolve-all');
    qc.invalidateQueries({ queryKey: ['admin-errors'] });
  }
  if (!data) return isLoading ? <PageLoader /> : <ErrorAlert error={error} />;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented value={status} onChange={setStatus} options={[{ value: 'open', label: tr(`مفتوحة (${formatNumber(data.open, locale)})`, `Open (${data.open})`) }, { value: 'resolved', label: tr('اتحلت', 'Resolved') }, { value: 'all', label: tr('الكل', 'All') }]} />
        {status === 'open' && data.errors.length > 0 && <Button variant="secondary" size="sm" onClick={() => resolve(null)}><CheckCheck className="size-4" /> {tr('اعتبرها كلها محلولة', 'Mark all resolved')}</Button>}
      </div>
      <p className="text-sm text-slate-500">{tr('أي خطأ غير متوقع في الموقع ينحفظ هنا تلقائيًا ويتجمّع حسب نوعه. لو تكرر خطأ، أرسل تفاصيله لـ Claude.', 'Unexpected errors are recorded here automatically and grouped. If one repeats, send its details to Claude.')}</p>
      {data.errors.length ? (
        <ul className="space-y-2">
          {data.errors.map((e) => {
            const [IconC, ar, en] = SOURCE[e.source] || SOURCE.server;
            return (
              <li key={e.id} className="panel p-4">
                <div className="flex flex-wrap items-start gap-3">
                  <span className={cx('service-icon size-10!', e.resolvedAt ? 'tone-3' : 'tone-2')}><IconC className="size-5" /></span>
                  <div className="min-w-0 flex-1">
                    <p className="break-words font-mono text-sm font-bold text-ink-700" dir="ltr">{e.message}</p>
                    <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500">
                      <span>{tr(ar, en)}</span>
                      {e.path && <bdi className="font-mono">{e.method ? `${e.method} ` : ''}{e.path}</bdi>}
                      <span>{tr(`تكرر ${formatNumber(e.count, locale)} مرة`, `${e.count} times`)}</span>
                      <span>{tr(`آخر مرة ${timeAgo(e.lastSeen, locale)}`, `last ${timeAgo(e.lastSeen, locale)}`)}</span>
                    </p>
                  </div>
                  <div className="flex gap-2">
                    {e.stack && <Button size="sm" variant="ghost" onClick={() => setOpen(e)}>{tr('التفاصيل', 'Details')}</Button>}
                    {!e.resolvedAt && <Button size="sm" variant="secondary" onClick={() => resolve(e.id)}>{tr('اتحلت', 'Resolved')}</Button>}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState icon={AlertOctagon} title={status === 'open' ? tr('ما فيه أخطاء مفتوحة 👌', 'No open errors 👌') : tr('ما فيه شي هنا', 'Nothing here')} />
      )}
      {open && (
        <Modal open onClose={() => setOpen(null)} size="max-w-3xl" title={tr('تفاصيل الخطأ', 'Error details')} footer={<Button onClick={() => setOpen(null)}>{tr('إغلاق', 'Close')}</Button>}>
          <p className="mb-2 text-sm text-slate-500">{tr(`أول مرة ${formatDateTime(open.firstSeen, locale)} · رقم الطلب ${open.requestId || '—'}`, `First seen ${formatDateTime(open.firstSeen, locale)} · request ${open.requestId || '—'}`)}</p>
          <pre className="max-h-96 overflow-auto rounded-2xl bg-slate-900 p-4 text-xs leading-relaxed text-emerald-200" dir="ltr">{open.message}{'\n\n'}{open.stack}</pre>
        </Modal>
      )}
    </div>
  );
}

// ——— النسخ الاحتياطي ———
const size = (b, locale) => (b > 1024 * 1024 ? `${formatNumber(Math.round((b / 1024 / 1024) * 10) / 10, locale)} MB` : `${formatNumber(Math.max(1, Math.round(b / 1024)), locale)} KB`);

/** نتيجة الفحص الأسبوعي التلقائي (النسخة تسترجع فعلًا؟) */
function BackupHealth({ check }) {
  const { tr, locale } = useI18n();
  const ok = check?.ok;
  return (
    <section className={cx('panel flex items-start gap-4 p-5 sm:p-6', check && !ok && 'ring-2 ring-red-200')}>
      <span className={cx('service-icon size-12!', !check ? 'tone-4' : ok ? 'tone-0' : 'tone-2')}>
        {!check ? <Timer className="size-6" /> : ok ? <ShieldCheck className="size-6" /> : <AlertOctagon className="size-6" />}
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="text-lg font-bold">{tr('فحص تلقائي كل أسبوع', 'Automatic weekly check')}</h2>
        <p className="text-[0.9375rem] text-slate-600">
          {!check
            ? tr('كل أسبوع نجرب نسترجع أحدث نسخة في جداول مؤقتة ونتأكد إن كل سطر سليم — بدون ما نلمس بياناتك. أول فحص قريب.', 'Every week we test-restore the latest backup into temporary tables and check every row — without touching your data. The first check is coming up.')
            : ok
              ? tr(`آخر فحص ${timeAgo(check.at, locale)}: النسخة سليمة وتسترجع ✓`, `Last check ${timeAgo(check.at, locale)}: the backup restores fine ✓`)
              : tr(`آخر فحص ${timeAgo(check.at, locale)}: فيه مشكلة — التفاصيل في سجل الأخطاء.`, `Last check ${timeAgo(check.at, locale)}: there is a problem — see the error log.`)}
        </p>
      </div>
    </section>
  );
}

/** فحص نسخة الحين */
function VerifyButton({ name }) {
  const { tr, locale } = useI18n();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  async function run() {
    setBusy(true);
    try {
      const { check } = await post(`/admin/backups/${name}/verify`);
      if (check.ok) toast.success(tr(`النسخة سليمة: ${formatNumber(check.rows, locale)} سطر في ${formatNumber(check.tables, locale)} جدول`, `Backup is fine: ${check.rows} rows in ${check.tables} tables`));
      else toast.error(tr(`فيه مشكلة: ${check.problems[0]}`, `Problem: ${check.problems[0]}`));
    } catch (err) {
      toast.error(errorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Button size="sm" variant="secondary" onClick={run} loading={busy}>
      <ShieldCheck className="size-4" /> {tr('افحص', 'Check')}
    </Button>
  );
}

/** صور المحادثات القديمة تنمسح تلقائيًا بعد مدة (توفير مساحة) — النص يبقى */
function PhotoRetention() {
  const { tr, locale } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const { data } = useQuery({ queryKey: ['admin-retention'], queryFn: () => get('/admin/storage/retention') });
  if (!data) return null;
  const label = (m) => (m === 0 ? tr('لا تحذف أبدًا', 'Never') : tr(`بعد ${m} شهر`, `After ${m} months`));
  async function change(months) {
    try {
      const res = await api('/admin/storage/retention', { method: 'PUT', body: { chatPhotoMonths: months } });
      qc.setQueryData(['admin-retention'], res);
      toast.success(tr('انحفظ', 'Saved'));
    } catch (err) {
      toast.error(errorMessage(err, locale));
    }
  }
  return (
    <section className="panel p-5 sm:p-6">
      <div className="flex items-start gap-4">
        <span className="service-icon tone-1 size-12!"><Timer className="size-6" /></span>
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-bold">{tr('صور المحادثات القديمة', 'Old chat photos')}</h2>
          <p className="text-[0.9375rem] text-slate-600">
            {tr('الصور اللي في محادثات الطلبات المنتهية (ومحادثات الماركت الخاملة) تنمسح تلقائيًا بعد المدة هذي عشان توفر مساحة. نص الرسايل يبقى.', 'Photos in chats of finished requests (and idle market chats) are removed automatically after this period to save space. Message text stays.')}
          </p>
        </div>
      </div>
      <div className="mt-4">
        <Segmented
          value={String(data.retention.chatPhotoMonths)}
          onChange={(v) => change(Number(v))}
          options={data.choices.map((m) => ({ value: String(m), label: label(m) }))}
        />
      </div>
    </section>
  );
}

const MIRROR_ERRORS = {
  not_absolute: ['اكتب المسار كامل، مثل D:\\نسخ فزعة', 'Write the full path, e.g. D:\\Fazaa backups'],
  same_as_main: ['هذا نفس مجلد النسخ الأساسي — اختر مكان ثاني (هارد خارجي أو OneDrive)', 'That is the main backup folder — pick another place (external drive or OneDrive)'],
  not_writable: ['ما قدرنا نكتب في هذا المجلد — تأكد إن الهارد موصول وإن المجلد مسموح', 'Could not write to that folder — check the drive is connected and the folder is allowed'],
};

/** حالة رفع النسخ لمخزن سحابي خاص (R2 / S3) — الإعداد من متغيرات الاستضافة، وهنا نشوف بس إنه شغال */
function BackupOffsite({ offsite }) {
  const { tr, locale } = useI18n();
  const failed = offsite?.configured && (offsite.lastError || !offsite.keyReady);
  return (
    <section className="panel flex items-start gap-4 p-5 sm:p-6">
      <span className="service-icon tone-1 size-12!"><CloudUpload className="size-6" /></span>
      <div className="min-w-0 flex-1">
        <h2 className="text-lg font-bold">{tr('نسخة في مخزن سحابي', 'A copy in cloud storage')}</h2>
        {!offsite?.configured ? (
          <p className="text-[0.9375rem] text-slate-600">
            {tr('مو مفعّلة. لتفعيلها حط BACKUP_S3_BUCKET (ومفاتيح مخزن R2 أو S3) في إعدادات الاستضافة، وبعدها كل نسخة يومية ترتفع للمخزن تلقائيًا وتبقى لو قرص السيرفر ضاع.', 'Not turned on. Set BACKUP_S3_BUCKET (plus your R2 or S3 keys) in the hosting settings and every daily backup is uploaded automatically, so it survives a lost server disk.')}
          </p>
        ) : (
          <p className={cx('text-[0.9375rem]', failed ? 'text-red-700' : 'text-slate-600')}>
            {failed
              ? !offsite.keyReady
                ? tr('النسخ ما ترتفع لأن مفتاح التشفير ناقص: حط BACKUP_ENCRYPTION_KEY (24 حرف أو أكثر) في إعدادات الاستضافة، واحفظ نسخة منه في مكان ثاني.', 'Backups are not uploaded because the encryption key is missing: set BACKUP_ENCRYPTION_KEY (24+ characters) in the hosting settings and keep a copy somewhere else.')
                : tr(`آخر رفع فشل (${offsite.lastError}) — تأكد من مفاتيح المخزن واسم الحاوية.`, `The last upload failed (${offsite.lastError}) — check the storage keys and bucket name.`)
              : offsite.lastAt
                ? tr(`شغّالة — آخر نسخة ارتفعت ${timeAgo(offsite.lastAt, locale)}.`, `Working — last backup uploaded ${timeAgo(offsite.lastAt, locale)}.`)
                : tr('مفعّلة — أول نسخة ترتفع مع النسخة الجاية.', 'Turned on — the next backup will be uploaded.')}
          </p>
        )}
      </div>
    </section>
  );
}

/** مجلد ثاني تنسخ له كل نسخة تلقائيًا (لو الجهاز نفسه خرب، النسخ موجودة برا) */
function BackupMirror({ mirror }) {
  const { tr, locale } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const [dir, setDir] = useState(mirror?.dir || '');
  const [busy, setBusy] = useState(false);
  const [fieldError, setFieldError] = useState(null);
  async function save(next) {
    setBusy(true);
    setFieldError(null);
    try {
      const res = await api('/admin/backups/mirror', { method: 'PUT', body: { dir: next } });
      qc.setQueryData(['admin-backups'], (old) => ({ ...(old || {}), mirror: res.mirror }));
      setDir(res.mirror.dir);
      toast.success(next ? tr('تمام — كل نسخة توصل للمجلد الثاني تلقائيًا', 'Done — every backup is copied there automatically') : tr('وقفنا النسخ للمجلد الثاني', 'Second copy turned off'));
    } catch (err) {
      const code = err.fields?.dir;
      if (MIRROR_ERRORS[code]) setFieldError(tr(...MIRROR_ERRORS[code]));
      else toast.error(errorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel p-5 sm:p-6">
      <div className="flex items-start gap-4">
        <span className="service-icon tone-3 size-12!"><HardDriveDownload className="size-6" /></span>
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-bold">{tr('نسخة ثانية في مكان ثاني', 'A second copy somewhere else')}</h2>
          <p className="text-[0.9375rem] text-slate-600">
            {tr('لو الجهاز نفسه خرب، النسخ اللي عليه تروح معه. اختر هارد خارجي أو مجلد OneDrive / Google Drive على جهازك، وكل نسخة توصل له تلقائيًا.', 'If this machine breaks, its backups go with it. Pick an external drive or a OneDrive / Google Drive folder and every backup is copied there automatically.')}
          </p>
          {mirror?.dir && (
            <p className={cx('mt-1 text-sm', mirror.lastError ? 'text-red-700' : 'text-slate-500')}>
              {mirror.lastError
                ? tr(`آخر محاولة نسخ فشلت (${mirror.lastError}) — تأكد إن الهارد موصول.`, `The last copy failed (${mirror.lastError}) — check the drive is connected.`)
                : mirror.lastAt
                  ? tr(`آخر نسخة وصلت ${timeAgo(mirror.lastAt, locale)}`, `Last copied ${timeAgo(mirror.lastAt, locale)}`)
                  : tr('أول نسخة توصل مع النسخة الجاية', 'The next backup will be copied there')}
            </p>
          )}
        </div>
      </div>
      <form
        className="mt-4 flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          save(dir.trim());
        }}
      >
        <div className="min-w-60 flex-1">
          <TextField label={tr('مسار المجلد', 'Folder path')} dir="ltr" placeholder="D:\Fazaa-Backups" value={dir} onChange={(e) => setDir(e.target.value)} error={fieldError} />
        </div>
        <Button type="submit" loading={busy} disabled={!dir.trim() || dir.trim() === mirror?.dir}>{tr('احفظ', 'Save')}</Button>
        {mirror?.dir && <Button variant="ghost" onClick={() => save('')} disabled={busy}>{tr('أوقف', 'Turn off')}</Button>}
      </form>
    </section>
  );
}

export function AdminBackups() {
  const { tr, locale } = useI18n();
  usePageTitle(tr('النسخ الاحتياطي', 'Backups'));
  const qc = useQueryClient();
  const toast = useToast();
  const { data, isLoading } = useQuery({ queryKey: ['admin-backups'], queryFn: () => get('/admin/backups') });
  const [busy, setBusy] = useState(false);
  const [restoring, setRestoring] = useState(null);
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState(null);
  async function backupNow() {
    setBusy(true);
    try {
      const res = await post('/admin/backups');
      qc.setQueryData(['admin-backups'], (old) => ({ ...(old || {}), backups: res.backups }));
      toast.success(tr('انحفظت نسخة جديدة', 'Backup created'));
    } catch (err) {
      toast.error(errorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  }
  async function restore() {
    setBusy(true);
    setError(null);
    try {
      await post(`/admin/backups/${restoring.name}/restore`, { confirm });
      // الجلسات ما تنحفظ في النسخة: لازم تسجّل دخول من جديد
      window.location.assign('/login?restored=1');
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }
  if (isLoading) return <PageLoader />;
  return (
    <div className="space-y-5">
      <section className="panel flex flex-wrap items-center gap-4 p-5 sm:p-6">
        <span className="service-icon tone-0 size-12!"><DatabaseBackup className="size-6" /></span>
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-bold">{tr('نسخة تلقائية كل يوم على جهازك', 'Automatic daily backup on your machine')}</h2>
          <p className="text-[0.9375rem] text-slate-600">
            {tr('كل يوم ننسخ كل البيانات والصور المرفوعة، ونحتفظ بآخر 14 نسخة. ', 'Every day we copy all data and uploaded photos and keep the last 14. ')}
            {data.lastRun && tr(`آخر نسخة تلقائية: ${timeAgo(data.lastRun, locale)}.`, `Last automatic run: ${timeAgo(data.lastRun, locale)}.`)}
          </p>
        </div>
        <Button onClick={backupNow} loading={busy && !restoring}><HardDriveDownload className="size-4.5" /> {tr('انسخ الحين', 'Back up now')}</Button>
      </section>
      <BackupHealth check={data.check} />
      <BackupMirror mirror={data.mirror} />
      <BackupOffsite offsite={data.offsite} />
      <PhotoRetention />
      {data.backups.length ? (
        <ul className="divide-y divide-[var(--line)] overflow-hidden rounded-[24px] bg-[var(--surface)] ring-1 ring-[var(--line)]">
          {data.backups.map((b, i) => (
            <li key={b.name} className="flex flex-wrap items-center gap-3 px-4 py-3.5 sm:px-5">
              <div className="min-w-0 flex-1">
                <p className="font-bold">{formatDateTime(b.createdAt, locale)} {i === 0 && <Badge tone="green" className="ms-1">{tr('الأحدث', 'Latest')}</Badge>}</p>
                <p className="text-sm text-slate-500">{tr(`${formatNumber(b.rows, locale)} سطر في ${formatNumber(b.tables, locale)} جدول · ${size(b.sizeBytes, locale)}${b.files ? ' · مع الصور' : ''}`, `${b.rows} rows in ${b.tables} tables · ${size(b.sizeBytes, locale)}${b.files ? ' · with photos' : ''}`)}</p>
              </div>
              <VerifyButton name={b.name} />
              <Button size="sm" variant="danger-soft" onClick={() => { setRestoring(b); setConfirm(''); setError(null); }}><ArchiveRestore className="size-4" /> {tr('استرجع', 'Restore')}</Button>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState icon={DatabaseBackup} title={tr('ما فيه نسخ للحين', 'No backups yet')} description={tr('أول نسخة تلقائية تنعمل خلال يوم، أو اضغط "انسخ الحين".', 'The first automatic backup runs within a day, or tap “Back up now”.')} />
      )}
      {restoring && (
        <Modal
          open
          onClose={() => !busy && setRestoring(null)}
          title={tr('استرجاع نسخة احتياطية', 'Restore a backup')}
          footer={
            <>
              <Button variant="secondary" onClick={() => setRestoring(null)} disabled={busy}>{tr('إلغاء', 'Cancel')}</Button>
              <Button variant="danger" onClick={restore} loading={busy} disabled={confirm.trim() !== 'استرجاع'}>{tr('استرجع الحين', 'Restore now')}</Button>
            </>
          }
        >
          <div className="space-y-4">
            <Alert tone="error" title={tr('انتبه: كل البيانات الحالية تتبدل', 'Warning: all current data is replaced')}>
              {tr(`الموقع يرجع زي ما كان يوم ${formatDateTime(restoring.createdAt, locale)}. قبل الاسترجاع ناخذ نسخة أمان من الوضع الحالي، وبعده كل الناس (وأنت) يسجلون دخول من جديد.`, `The site goes back to ${formatDateTime(restoring.createdAt, locale)}. We take a safety copy first; afterwards everyone signs in again.`)}
            </Alert>
            <ErrorAlert error={error} />
            <TextField label={tr('اكتب كلمة: استرجاع', 'Type the word: استرجاع')} value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          </div>
        </Modal>
      )}
    </div>
  );
}

// حدود جوجل للسرعة: جيد / يحتاج تحسين / ضعيف (CLS محفوظ × 1000)
const VITAL_LIMITS = { LCP: [2500, 4000], INP: [200, 500], CLS: [100, 250], TTFB: [800, 1800], FCP: [1800, 3000] };
const VITAL_NAMES = { LCP: ['ظهور المحتوى', 'Content shows'], INP: ['الاستجابة للضغط', 'Tap response'], CLS: ['ثبات الصفحة', 'Layout stability'], TTFB: ['رد الخادم', 'Server reply'], FCP: ['أول ظهور', 'First paint'] };

function VitalCell({ v }) {
  if (!v) return <td className="px-3 py-2.5 text-slate-400">—</td>;
  const [good, poor] = VITAL_LIMITS[v.name];
  const tone = v.p75 <= good ? 'text-emerald-700' : v.p75 <= poor ? 'text-amber-700' : 'text-red-700';
  const text = v.name === 'CLS' ? (v.p75 / 1000).toFixed(2) : v.p75 >= 1000 ? `${(v.p75 / 1000).toFixed(1)}s` : `${v.p75}ms`;
  return <td className={cx('px-3 py-2.5 font-semibold tabular-nums', tone)} title={`${v.samples}`}>{text}</td>;
}

/** السرعة: الصفحات عند الزوار الحقيقيين + أبطأ طلبات الخادم (آخر 7 أيام) */
export function AdminPerformance() {
  const { tr, locale } = useI18n();
  usePageTitle(tr('السرعة', 'Speed'));
  const { data, isLoading } = useQuery({ queryKey: ['admin-performance'], queryFn: () => get('/admin/performance') });
  if (isLoading) return <PageLoader />;
  const names = ['LCP', 'INP', 'CLS', 'TTFB'];
  const rows = new Map();
  for (const v of data.vitals) {
    const key = `${v.page}|${v.mobile}`;
    if (!rows.has(key)) rows.set(key, { page: v.page, mobile: v.mobile, samples: 0 });
    rows.get(key)[v.name] = v;
    if (v.name === 'LCP') rows.get(key).samples = v.samples;
  }
  return (
    <div className="space-y-5">
      <section className="panel p-5 sm:p-6">
        <h2 className="flex items-center gap-2 text-lg font-bold"><Timer className="size-5 text-brand-600" /> {tr('سرعة الصفحات عند الزوار', 'Page speed for real visitors')}</h2>
        <p className="mt-1 text-sm text-slate-600">
          {tr('أرقام 75% من الزوار (آخر 7 أيام). الأخضر ممتاز، الأصفر يحتاج تحسين، الأحمر بطيء.', '75th percentile of real visitors (last 7 days). Green is good, amber needs work, red is slow.')}
        </p>
        {rows.size ? (
          <div className="mt-4 overflow-x-auto" tabIndex={0}>
            <table className="w-full text-[0.9375rem]">
              <thead className="text-sm text-slate-500">
                <tr>
                  <th className="px-3 py-2 text-start font-semibold">{tr('الصفحة', 'Page')}</th>
                  <th className="px-3 py-2 text-start font-semibold">{tr('الجهاز', 'Device')}</th>
                  {names.map((n) => <th key={n} className="px-3 py-2 text-start font-semibold">{tr(...VITAL_NAMES[n])}</th>)}
                  <th className="px-3 py-2 text-start font-semibold">{tr('زيارات', 'Visits')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]">
                {[...rows.values()].map((r) => (
                  <tr key={`${r.page}|${r.mobile}`}>
                    <td className="px-3 py-2.5 font-mono text-sm" dir="ltr">{r.page}</td>
                    <td className="px-3 py-2.5">{r.mobile ? tr('جوال', 'Mobile') : tr('كمبيوتر', 'Desktop')}</td>
                    {names.map((n) => <VitalCell key={n} v={r[n]} />)}
                    <td className="px-3 py-2.5 tabular-nums text-slate-500">{formatNumber(r.samples, locale)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title={tr('ما فيه قياسات للحين', 'No measurements yet')} description={tr('تتجمع تلقائيًا لما الناس تزور الموقع بعد ما ينزل على النت.', 'They collect automatically once people visit the live site.')} />
        )}
      </section>
      <section className="panel p-5 sm:p-6">
        <h2 className="flex items-center gap-2 text-lg font-bold"><Server className="size-5 text-brand-600" /> {tr('أبطأ العمليات على الخادم', 'Slowest server requests')}</h2>
        <p className="mt-1 text-sm text-slate-600">{tr('كل عملية أخذت ثانية أو أكثر (آخر 7 أيام).', 'Every request that took a second or more (last 7 days).')}</p>
        {data.slow.length ? (
          <ul className="mt-4 divide-y divide-[var(--line)] rounded-2xl ring-1 ring-[var(--line)]">
            {data.slow.map((s) => (
              <li key={s.route} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
                <span className="min-w-0 flex-1 truncate font-mono text-sm" dir="ltr">{s.route}</span>
                <span className="text-sm tabular-nums text-slate-600">{tr(`${s.hits} مرة · متوسط ${s.avgMs}ms · أقصى ${s.maxMs}ms`, `${s.hits}× · avg ${s.avgMs}ms · max ${s.maxMs}ms`)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-4 font-semibold text-emerald-700">{tr('ممتاز — ما فيه ولا عملية بطيئة.', 'Great — no slow requests.')}</p>
        )}
      </section>
    </div>
  );
}
