import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, Gauge, Star, Timer, TrendingDown, TrendingUp, Users, Reply, Lightbulb } from 'lucide-react';
import { EmptyState, ErrorAlert, PageLoader, TextField, cx } from '../../components/ui.jsx';
import { AccountantExport } from '../../components/TeamPay.jsx';
import { useI18n } from '../../lib/i18n.jsx';
import { get } from '../../lib/api.js';
import { formatNumber } from '../../lib/format.js';
import { usePageTitle } from '../../lib/usePageTitle.js';
import { DemandAreas } from '../../components/CompanyExtras.jsx';

const pct = (v, locale) => (v == null ? '—' : `${formatNumber(Math.round(v * 100), locale)}%`);

/** مدة الرد بكلام بشري: "12 دقيقة" / "3 ساعات" / "يومين" */
function duration(min, tr, locale) {
  if (min == null) return '—';
  if (min < 60) return tr(`${formatNumber(Math.max(1, min), locale)} دقيقة`, `${min} min`);
  const h = Math.round(min / 60);
  if (h < 24) return tr(`${formatNumber(h, locale)} ${h <= 10 && h >= 3 ? 'ساعات' : 'ساعة'}`, `${h} h`);
  const d = Math.round(h / 24);
  return tr(d === 1 ? 'يوم' : d === 2 ? 'يومين' : `${formatNumber(d, locale)} ${d <= 10 ? 'أيام' : 'يوم'}`, `${d} d`);
}

/** بطاقة مؤشر: قيمتك، متوسط الشركات المشابهة، وهل أنت أحسن منه */
function Metric({ icon: IconC, tone, label, mine, peers, better, show, hint }) {
  const { tr } = useI18n();
  const has = mine != null && peers != null;
  const ahead = has && better(mine, peers);
  return (
    <article className="panel flex flex-col gap-3 p-5">
      <div className="flex items-center gap-3">
        <span className={cx('service-icon', tone)}><IconC className="size-5" /></span>
        <h3 className="font-bold">{label}</h3>
      </div>
      <p className="text-3xl font-extrabold tabular-nums text-ink-700">{show(mine)}</p>
      <div className="flex items-center justify-between gap-2 text-sm">
        {peers != null ? (
          <span className="text-slate-500">{tr('متوسط الشركات المشابهة:', 'Similar companies:')} <b className="text-slate-700">{show(peers)}</b></span>
        ) : (
          <span className="text-slate-500">{tr('ما فيه شركات مشابهة كفاية للمقارنة للحين', 'Not enough similar companies to compare yet')}</span>
        )}
        {has && (
          <span className={cx('inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold', ahead ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700')}>
            {ahead ? <TrendingUp className="size-3.5" /> : <TrendingDown className="size-3.5" />} {ahead ? tr('أحسن من المتوسط', 'Above average') : tr('تحت المتوسط', 'Below average')}
          </span>
        )}
      </div>
      {has && !ahead && hint && <p className="flex items-start gap-2 rounded-2xl bg-accent-50 p-3 text-sm text-slate-700"><Lightbulb className="mt-0.5 size-4 shrink-0 text-accent-600" /> {hint}</p>}
    </article>
  );
}

/** "تصدير للمحاسب": اختار الشهر ونزّل ملف Excel */
function MonthExport() {
  const { tr } = useI18n();
  const [month, setMonth] = useState(() => new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 7));
  return (
    <section className="panel flex flex-wrap items-end justify-between gap-3 p-4">
      <p className="text-sm text-slate-600">{tr('ملف Excel لطلبات الشهر المكتملة (القيمة، الضريبة، الدفع، العمولة، الإكرامية) — جاهز للمحاسب.', 'An Excel file of the month’s completed requests — ready for your accountant.')}</p>
      <div className="flex flex-wrap items-end gap-2">
        <TextField className="w-44" type="month" label={tr('الشهر', 'Month')} value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} />
        <AccountantExport month={month} />
      </div>
    </section>
  );
}

export default function CompanyPerformance() {
  const { tr, locale } = useI18n();
  usePageTitle(tr('أداء شركتك', 'Your performance'));
  const { data, isLoading, error } = useQuery({ queryKey: ['company-performance'], queryFn: () => get('/company/performance') });
  if (isLoading) return <PageLoader />;
  if (error) return <ErrorAlert error={error} />;
  const { mine, peers } = data;
  if (!mine.total) {
    return <EmptyState icon={Gauge} title={tr('ما فيه بيانات كافية للحين', 'Not enough data yet')} description={tr('أول ما تجيك طلبات بنحسب لك سرعة ردك ونسبة القبول والإنجاز، ونقارنها بالشركات المشابهة.', 'Once requests arrive we’ll show your response time and rates compared with similar companies.')} />;
  }
  const p = peers || {};
  return (
    <div className="space-y-5">
      <DemandAreas />
      <MonthExport />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">{tr(`أداؤك في آخر ${data.periodDays} يوم`, `Your last ${data.periodDays} days`)}</h2>
          <p className="text-sm text-slate-500">
            {tr(`${formatNumber(mine.total, locale)} طلب وصلك`, `${mine.total} requests received`)}
            {data.peersCount > 0 && tr(` — مقارنة بـ ${formatNumber(data.peersCount, locale)} شركة تقدم نفس خدماتك`, ` — compared with ${data.peersCount} companies offering the same services`)}
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--surface)] px-3 py-1 text-sm text-slate-600 ring-1 ring-[var(--line)]"><Users className="size-4" /> {tr('المتوسط من شركات حقيقية في فزعة', 'Benchmarks from real Fazaa companies')}</span>
      </div>
      <div className="reveal-items grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <Metric icon={Timer} tone="tone-0" label={tr('سرعة الرد (المتوسط)', 'Typical response time')} mine={mine.medianResponseMinutes} peers={p.medianResponseMinutes} better={(a, b) => a <= b} show={(v) => duration(v, tr, locale)} hint={tr('فعّل الرد التلقائي من "بيانات الشركة ← الردود الجاهزة" عشان العميل يشوف ردك على طول.', 'Turn on an auto-reply in Company info → Saved replies so customers hear from you instantly.')} />
        <Metric icon={Reply} tone="tone-1" label={tr('نسبة الطلبات اللي رديت عليها', 'Requests you replied to')} mine={mine.responseRate} peers={p.responseRate} better={(a, b) => a >= b} show={(v) => pct(v, locale)} hint={tr('رد على كل طلب حتى لو بالاعتذار — الشركات اللي ترد دايمًا تطلع أعلى.', 'Reply to every request, even to decline — consistent responders rank higher.')} />
        <Metric icon={CheckCircle2} tone="tone-3" label={tr('نسبة القبول', 'Acceptance rate')} mine={mine.acceptanceRate} peers={p.acceptanceRate} better={(a, b) => a >= b} show={(v) => pct(v, locale)} hint={tr('حدّث مناطق خدمتك وأوقات دوامك عشان توصلك الطلبات اللي تقدر تقبلها.', 'Update your service areas and hours so you get requests you can take.')} />
        <Metric icon={Gauge} tone="tone-4" label={tr('نسبة الإنجاز بعد القبول', 'Completion after accepting')} mine={mine.completionRate} peers={p.completionRate} better={(a, b) => a >= b} show={(v) => pct(v, locale)} hint={tr('حدد موعد الزيارة وأنت تقبل الطلب، وغيّر الحالة لـ"خلص" أول ما تخلّص.', 'Set the visit time when accepting, and mark jobs completed as soon as they’re done.')} />
        <Metric icon={Star} tone="tone-2" label={tr('التقييم', 'Rating')} mine={data.rating} peers={p.rating} better={(a, b) => a >= b} show={(v) => (v == null ? '—' : `${formatNumber(v, locale)} / 5`)} hint={tr('اطلب من عملائك يقيّمونك بعد الشغل — فزعة تذكّرهم تلقائيًا بعد يومين.', 'Ask customers to review you — Fazaa also reminds them after two days.')} />
      </div>
    </div>
  );
}
