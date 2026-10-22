import { Link, Route, Routes } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Bell, CalendarClock, ClipboardList, HardHat, ShieldCheck, Siren, Truck } from 'lucide-react';
import { DashboardShell, RequestStatus } from '../../components/Dashboard.jsx';
import RequestDetail from '../../components/RequestDetail.jsx';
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
      <Segmented
        value={status}
        onChange={setStatus}
        options={[
          { value: 'open', label: tr('مفتوحة', 'Open') },
          { value: 'done', label: tr('خلصت', 'Done') },
          { value: 'all', label: tr('الكل', 'All') },
        ]}
      />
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
        <Route path="notifications" element={<Notifications />} />
        <Route path="security" element={<Security />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </DashboardShell>
  );
}
