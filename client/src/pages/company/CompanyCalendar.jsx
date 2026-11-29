import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CalendarDays, ChevronLeft, ChevronRight, MapPin, Sun, Sunset, Moon, Clock } from 'lucide-react';
import Icon from '../../components/Icon.jsx';
import { RequestStatus } from '../../components/Dashboard.jsx';
import { Button, EmptyState, ErrorAlert, PageLoader, cx } from '../../components/ui.jsx';
import { useI18n } from '../../lib/i18n.jsx';
import { useCatalog } from '../../lib/catalog.js';
import { get } from '../../lib/api.js';
import { formatDate, intl } from '../../lib/format.js';
import { usePageTitle } from '../../lib/usePageTitle.js';
import CalendarFeedButton from '../../components/CalendarFeedButton.jsx';

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const TIME = { morning: [Sun, 'الصبح', 'Morning'], afternoon: [Sunset, 'العصر', 'Afternoon'], evening: [Moon, 'المسا', 'Evening'], any: [Clock, 'أي وقت', 'Any time'] };

/** بداية الأسبوع (السبت) */
function weekStart(date) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  d.setDate(d.getDate() - ((d.getDay() + 1) % 7));
  return d;
}

/** تقويم المواعيد: الطلبات المقبولة والجديدة على أيام الأسبوع حسب الموعد اللي يبيه العميل */
export default function CompanyCalendar() {
  const { tr, L, locale, isRtl } = useI18n();
  const { cityById } = useCatalog();
  usePageTitle(tr('تقويم المواعيد', 'Calendar'));
  const [offset, setOffset] = useState(0);
  const { data, isLoading, error } = useQuery({
    queryKey: ['requests', 'company', 'calendar'],
    queryFn: () => get('/company/requests?status=upcoming&sort=soonest&size=100'),
    refetchInterval: 60_000,
  });
  const start = useMemo(() => {
    const d = weekStart(new Date());
    d.setDate(d.getDate() + offset * 7);
    return d;
  }, [offset]);
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    return d;
  });
  const todayIso = iso(new Date());
  const fmtDay = (d) => intl('DateTimeFormat', locale === 'ar' ? 'ar-SA-u-ca-gregory-nu-latn' : 'en-GB', { weekday: 'long' }).format(d);
  const fmtDate = (d) => formatDate(iso(d), locale, { year: undefined });
  const Prev = isRtl ? ChevronRight : ChevronLeft;
  const Next = isRtl ? ChevronLeft : ChevronRight;

  if (isLoading) return <PageLoader />;
  const all = data?.requests || [];
  const byDay = new Map(days.map((d) => [iso(d), []]));
  const dayOf = (r) => String(r.appointmentDate || r.preferredDate || '').slice(0, 10);
  for (const r of all) if (dayOf(r) && byDay.has(dayOf(r))) byDay.get(dayOf(r)).push(r);
  const undated = all.filter((r) => !dayOf(r));
  const inWeek = [...byDay.values()].reduce((n, l) => n + l.length, 0);

  return (
    <div className="space-y-5">
      <ErrorAlert error={error} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold"><CalendarDays className="size-5 text-brand-600" /> {fmtDate(days[0])} — {fmtDate(days[6])}</h2>
          <p className="text-sm text-slate-500">{tr(`${inWeek} موعد هالأسبوع`, `${inWeek} appointments this week`)}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" size="sm" onClick={() => setOffset((o) => o - 1)} aria-label={tr('الأسبوع اللي قبل', 'Previous week')}><Prev className="size-4" /></Button>
          <Button variant={offset === 0 ? 'primary' : 'secondary'} size="sm" onClick={() => setOffset(0)}>{tr('هالأسبوع', 'This week')}</Button>
          <Button variant="secondary" size="sm" onClick={() => setOffset((o) => o + 1)} aria-label={tr('الأسبوع الجاي', 'Next week')}><Next className="size-4" /></Button>
          <CalendarFeedButton />
        </div>
      </div>

      <div className="grid gap-3 lg:grid-cols-7">
        {days.map((d) => {
          const key = iso(d);
          const list = byDay.get(key) || [];
          const today = key === todayIso;
          return (
            <section key={key} className={cx('flex min-h-28 flex-col rounded-[22px] border p-2.5', today ? 'border-brand-300 bg-brand-50/60' : 'border-[var(--line)] bg-[var(--surface)]')} aria-label={fmtDay(d)}>
              <header className="mb-2 flex items-baseline justify-between px-1">
                <span className={cx('text-sm font-bold', today ? 'text-brand-800' : 'text-slate-700')}>{fmtDay(d)}</span>
                <span className={cx('rounded-full px-2 text-xs font-semibold tabular-nums', today ? 'bg-brand-600 text-white' : 'text-slate-500')}>{d.getDate()}</span>
              </header>
              <ul className="space-y-1.5">
                {list.map((r) => {
                  const [TIcon, ar, en] = TIME[(r.appointmentDate && r.appointmentTime) || r.preferredTime] || TIME.any;
                  return (
                    <li key={r.ref}>
                      <Link to={`/company/requests/${r.ref}`} className="block rounded-2xl bg-[var(--surface)] p-2.5 ring-1 ring-[var(--line)] transition hover:ring-brand-300">
                        <span className="flex items-center gap-1.5 text-[0.8125rem] font-bold text-slate-800">
                          <Icon name={r.serviceIcon} className="size-4 text-brand-600" /> <span className="truncate">{L({ nameAr: r.serviceAr, nameEn: r.serviceEn })}</span>
                        </span>
                        <span className="mt-0.5 block truncate text-xs text-slate-600">{r.customerName}</span>
                        <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[0.6875rem] text-slate-500">
                          <span className="inline-flex items-center gap-0.5"><TIcon className="size-3" />{tr(ar, en)}</span>
                          <span className="inline-flex items-center gap-0.5"><MapPin className="size-3" />{L(cityById(r.cityId))}</span>
                        </span>
                        <span className="mt-1 flex flex-wrap items-center gap-1">
                          <RequestStatus status={r.status} />
                          {r.appointmentDate ? (
                            <span className="rounded-full bg-brand-500 px-2 py-0.5 text-[0.625rem] font-bold text-white">{tr('موعد مؤكد', 'Confirmed')}</span>
                          ) : (
                            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[0.625rem] font-semibold text-slate-500">{tr('يفضّله العميل', 'Preferred')}</span>
                          )}
                          {r.urgent && <span className="rounded-full bg-coral-600 px-2 py-0.5 text-[0.625rem] font-bold text-white">{tr('عاجل', 'Urgent')}</span>}
                        </span>
                      </Link>
                    </li>
                  );
                })}
                {!list.length && <li className="px-1 py-2 text-xs text-slate-500">{tr('ما فيه مواعيد', 'Free')}</li>}
              </ul>
            </section>
          );
        })}
      </div>

      {undated.length > 0 && (
        <section className="panel p-5">
          <h3 className="mb-3 font-bold">{tr('طلبات بدون موعد محدد', 'Requests without a date')}</h3>
          <ul className="grid gap-2 sm:grid-cols-2">
            {undated.map((r) => (
              <li key={r.ref}>
                <Link to={`/company/requests/${r.ref}`} className="flex items-center gap-3 rounded-2xl border border-[var(--line)] p-3 transition hover:border-brand-300">
                  <span className="service-icon size-9!"><Icon name={r.serviceIcon} className="size-4.5" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold">{L({ nameAr: r.serviceAr, nameEn: r.serviceEn })}</span>
                    <span className="block truncate text-xs text-slate-500">{r.customerName}</span>
                  </span>
                  <RequestStatus status={r.status} />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {!all.length && (
        <EmptyState icon={CalendarDays} title={tr('ما عندك مواعيد قادمة', 'No upcoming appointments')} description={tr('الطلبات الجديدة والمقبولة تطلع هنا على أيام الأسبوع حسب الموعد اللي يبيه العميل.', 'New and accepted requests appear here by the customer’s preferred date.')} action={<Button to="/company/requests">{tr('صندوق الطلبات', 'Requests inbox')}</Button>} />
      )}
    </div>
  );
}
