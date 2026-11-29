import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CalendarClock, HardHat } from 'lucide-react';
import { Avatar, PageLoader } from '../components/ui.jsx';
import { RequestStatus, RequestSteps } from '../components/Dashboard.jsx';
import { OnTheWayBanner } from '../components/RequestExtras.jsx';
import { appointmentText } from '../components/RequestChat.jsx';
import NotFound from './NotFound.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { get } from '../lib/api.js';
import { usePageTitle } from '../lib/usePageTitle.js';

/** صفحة متابعة الطلب اللي يشاركها العميل مع أهله — بدون تسجيل دخول وبدون أي بيانات شخصية */
export default function Track() {
  const { token } = useParams();
  const { tr, locale, isAr } = useI18n();
  usePageTitle(tr('متابعة طلب', 'Request tracking'));
  const { data, isLoading, error } = useQuery({
    queryKey: ['track', token],
    queryFn: () => get(`/track/${token}`),
    // تتحدث لحالها كل دقيقة (لو الفني طلع في الطريق مثلًا)
    refetchInterval: 60_000,
    retry: false,
  });
  if (isLoading) return <PageLoader />;
  if (error || !data?.track) return <NotFound />;
  const t = data.track;
  const service = isAr ? t.service.nameAr : t.service.nameEn || t.service.nameAr;
  const stopped = ['rejected', 'cancelled'].includes(t.status);
  return (
    <div className="container-page max-w-2xl space-y-5 py-8">
      <header className="panel flex items-center gap-4 p-5">
        <Avatar src={t.company.logo} name={t.company.name} size="size-14" className="rounded-2xl" />
        <div className="min-w-0 flex-1">
          <p className="text-sm text-slate-500">{tr(`طلب ${t.ref}`, `Request ${t.ref}`)}</p>
          <h1 className="text-xl font-extrabold">{service}</h1>
          <Link to={`/companies/${t.company.slug}`} className="link text-[0.9375rem]">{t.company.name}</Link>
        </div>
        <RequestStatus status={t.status} />
      </header>
      <OnTheWayBanner r={t} />
      {!stopped && (
        <section className="panel p-5">
          <RequestSteps status={t.status} events={t.events} />
        </section>
      )}
      <section className="panel space-y-3 p-5 text-[0.9375rem]">
        <p className="flex items-center gap-2">
          <CalendarClock className="size-4.5 text-brand-600" />
          {t.appointment ? tr(`موعد الزيارة: ${appointmentText(t.appointment, tr, locale)}`, `Visit: ${appointmentText(t.appointment, tr, locale)}`) : tr('ما تحدد موعد الزيارة للحين', 'No visit time set yet')}
        </p>
        {t.technician && <p className="flex items-center gap-2"><HardHat className="size-4.5 text-brand-600" /> {tr(`الفني: ${t.technician}`, `Technician: ${t.technician}`)}</p>}
      </section>
      <p className="text-center text-sm text-slate-500">{tr('الصفحة تتحدث لحالها. صاحب الطلب يقدر يوقف الرابط متى ما بغى.', 'This page updates by itself. The requester can stop this link anytime.')}</p>
    </div>
  );
}
