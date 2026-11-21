import { Link, Route, Routes } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Bell, CalendarClock, ClipboardList, HardHat, MapPinned, Route as RouteIcon, ShieldCheck, Siren, Truck, Wallet } from 'lucide-react';
import { DashboardShell, RequestStatus } from '../../components/Dashboard.jsx';
import RequestDetail from '../../components/RequestDetail.jsx';
import { MyEarnings } from '../../components/TeamPay.jsx';
import CalendarFeedButton from '../../components/CalendarFeedButton.jsx';
import Icon from '../../components/Icon.jsx';
import { PushPrompt } from '../../components/PushCard.jsx';
import { EmptyState, PageLoader, Segmented, cx } from '../../components/ui.jsx';
import { Notifications } from '../account/AccountRoutes.jsx';
import Security from '../account/Security.jsx';
import NotFound from '../NotFound.jsx';
import { appointmentText } from '../../components/RequestChat.jsx';
import { useI18n } from '../../lib/i18n.jsx';
import { useAuth } from '../../lib/auth.jsx';
import { useCatalog } from '../../lib/catalog.js';
import { get } from '../../lib/api.js';
import { formatDate } from '../../lib/format.js';
import { usePageTitle } from '../../lib/usePageTitle.js';
import { useState } from 'react';

const SLOT_ORDER = { morning: 0, afternoon: 1, evening: 2, any: 3 };
const todayRiyadh = () => new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);

/** ترتيب المحطات داخل نفس فترة الموعد: الأقرب فالأقرب (موقع العميل في المحادثة، أو مركز الحي، أو المدينة) */
export function orderStops(stops) {
  const dist = (a, b) => (a.pt && b.pt ? Math.hypot(a.pt.lat - b.pt.lat, (a.pt.lng - b.pt.lng) * Math.cos((a.pt.lat * Math.PI) / 180)) : 0);
  const out = [];
  const groups = new Map();
  for (const st of stops) {
    const k = SLOT_ORDER[st.j.appointmentTime] ?? 3;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(st);
  }
  for (const k of [...groups.keys()].sort((a, b) => a - b)) {
    const left = [...groups.get(k)];
    while (left.length) {
      const from = out[out.length - 1];
      let best = 0;
      if (from?.pt) for (let i = 1; i < left.length; i++) if (dist(from, left[i]) < dist(from, left[best])) best = i;
      out.push(left.splice(best, 1)[0]);
    }
  }
  return out;
}

/** مسار اليوم: مواعيد اليوم بالترتيب، وزر يفتح المسار كامل في خرائط قوقل */
function DayRoute({ jobs }) {
  const { tr, L } = useI18n();
  const { cityById } = useCatalog();
  const today = todayRiyadh();
  const raw = jobs
    .filter((j) => ['accepted', 'in_progress'].includes(j.status) && String(j.appointmentDate || '').slice(0, 10) === today)
    .sort((a, b) => (SLOT_ORDER[a.appointmentTime] ?? 3) - (SLOT_ORDER[b.appointmentTime] ?? 3))
    .map((j) => {
      const city = cityById(j.cityId);
      const area = city?.areas?.find((a) => a.id === j.areaId);
      const place = j.loc ? `${j.loc.lat},${j.loc.lng}` : [j.address, area ? area.nameAr : j.district, city?.nameAr].filter(Boolean).join('، ');
      const pt = j.loc || (area?.lat != null ? { lat: area.lat, lng: area.lng } : city?.lat != null ? { lat: city.lat, lng: city.lng } : null);
      return { j, place, pt, label: [area ? L(area) : j.district, L(city)].filter(Boolean).join(' — ') };
    })
    .filter((x) => x.place);
  const stops = orderStops(raw);
  if (!stops.length) return null;
  const last = stops[stops.length - 1];
  const url = `https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=${encodeURIComponent(last.place)}${stops.length > 1 ? `&waypoints=${encodeURIComponent(stops.slice(0, -1).map((s) => s.place).join('|'))}` : ''}`;
  return (
    <section className="panel p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="flex items-center gap-2 font-bold"><RouteIcon className="size-5 text-brand-600" /> {tr(`مسار اليوم (${stops.length})`, `Today’s route (${stops.length})`)}</p>
        <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-full bg-brand-600 px-3.5 text-sm font-semibold text-white transition hover:bg-brand-700"><MapPinned className="size-4" /> {tr('افتح المسار في الخرائط', 'Open route in Maps')}</a>
      </div>
      <ol className="mt-3 space-y-1.5 text-sm">
        {stops.map((s, i) => (
          <li key={s.j.ref} className="flex items-center gap-2">
            <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-brand-50 text-xs font-bold text-brand-700">{i + 1}</span>
            <Link to={`/team/jobs/${s.j.ref}`} className="truncate hover:underline">{L({ nameAr: s.j.serviceAr, nameEn: s.j.serviceEn })} · {s.label}</Link>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** مهامي: الطلبات اللي وزّعها صاحب الشركة على الفني، الأقرب موعدًا أول */
function Jobs() {
  const { tr, L, locale } = useI18n();
  const { cityById } = useCatalog();
  const [status, setStatus] = useState('open');
  usePageTitle(tr('مهامي', 'My jobs'));
  const { data, isLoading } = useQuery({ queryKey: ['staff-jobs', status], queryFn: () => get(`/staff/jobs?status=${status}`), refetchInterval: 60_000 });
  return (
    <div className="space-y-4">
      <PushPrompt text={tr('فعّل الإشعارات عشان يوصلك كل طلب يتوزع عليك على جوالك.', 'Turn on notifications to get every new job on your phone.')} />
      <div className="flex justify-end"><CalendarFeedButton /></div>
      <Segmented
        value={status}
        onChange={setStatus}
        options={[
          { value: 'open', label: tr('مفتوحة', 'Open') },
          { value: 'done', label: tr('خلصت', 'Done') },
          { value: 'all', label: tr('الكل', 'All') },
        ]}
      />
      {status === 'open' && data?.jobs && <DayRoute jobs={data.jobs} />}
      {isLoading ? (
        <PageLoader />
      ) : data?.jobs.length ? (
        <ul className="reveal-items space-y-3">
          {data.jobs.map((j, i) => {
            const city = cityById(j.cityId);
            const area = city?.areas?.find((a) => a.id === j.areaId);
            return (
              <li key={j.ref} style={{ '--i': i % 6 }}>
                <Link to={`/team/jobs/${j.ref}`} className="panel spot flex items-start gap-3 p-4 transition hover:-translate-y-0.5 hover:border-brand-300">
                  <span className="service-icon size-11!"><Icon name={j.serviceIcon} className="size-5" /></span>
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 font-bold">
                      {L({ nameAr: j.serviceAr, nameEn: j.serviceEn })}
                      {j.urgent && <span className="inline-flex items-center gap-1 rounded-full bg-coral-50 px-2 py-0.5 text-xs font-bold text-coral-700"><Siren className="size-3.5" /> {tr('عاجل', 'Urgent')}</span>}
                      {j.onTheWay && j.status === 'accepted' && <span className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-2 py-0.5 text-xs font-bold text-brand-800"><Truck className="size-3.5" /> {tr('في الطريق', 'On the way')}</span>}
                    </p>
                    <p className="text-sm text-slate-600">{j.customerName} · {[L(city), area ? L(area) : j.district].filter(Boolean).join(' — ')}</p>
                    <p className="mt-1 flex items-center gap-1.5 text-sm font-semibold text-brand-800">
                      <CalendarClock className="size-4" />
                      {j.appointmentDate ? appointmentText({ date: j.appointmentDate, time: j.appointmentTime }, tr, locale) : j.preferredDate ? tr(`يناسب العميل: ${formatDate(j.preferredDate, locale)}`, `Preferred: ${formatDate(j.preferredDate, locale)}`) : tr('ما تحدد موعد', 'No time set')}
                    </p>
                  </div>
                  <RequestStatus status={j.status} />
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState icon={ClipboardList} title={status === 'open' ? tr('ما عندك مهام مفتوحة', 'No open jobs') : tr('ما فيه طلبات هنا', 'Nothing here')} description={tr('أول ما يوزّع عليك صاحب الشركة طلب، يطلع هنا ويوصلك إشعار.', 'When the owner assigns you a job it appears here and you get notified.')} />
      )}
    </div>
  );
}

/** حساب الفني: مهامه + الإشعارات + الأمان */
export default function StaffRoutes() {
  const { tr } = useI18n();
  const { user } = useAuth();
  const nav = [
    { to: '/team', end: true, label: tr('مهامي', 'My jobs'), icon: ClipboardList },
    { to: '/team/earnings', label: tr('أرباحي', 'My earnings'), icon: Wallet },
    { to: '/team/notifications', label: tr('الإشعارات', 'Notifications'), icon: Bell, badge: user.unreadNotifications },
    { to: '/team/security', label: tr('الأمان', 'Security'), icon: ShieldCheck },
  ];
  return (
    <DashboardShell
      title={tr(`هلا ${user.name.split(' ')[0]}`, `Hi, ${user.name.split(' ')[0]}`)}
      subtitle={
        user.team && (
          <span className={cx('inline-flex items-center gap-1.5')}>
            <HardHat className="size-4" /> {tr(`فني في ${user.team.name}`, `Technician at ${user.team.name}`)}
          </span>
        )
      }
      nav={nav}
    >
      <Routes>
        <Route index element={<Jobs />} />
        <Route path="jobs/:ref" element={<RequestDetail side="company" />} />
        <Route path="earnings" element={<MyEarnings />} />
        <Route path="notifications" element={<Notifications />} />
        <Route path="security" element={<Security />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </DashboardShell>
  );
}
