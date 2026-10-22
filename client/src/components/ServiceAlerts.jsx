import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BellPlus, BellRing, Check, MapPin, Trash2 } from 'lucide-react';
import Icon from './Icon.jsx';
import { Button, EmptyState } from './ui.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useAuth } from '../lib/auth.jsx';
import { useCatalog } from '../lib/catalog.js';
import { useToast } from '../lib/toast.jsx';
import { get, post, del } from '../lib/api.js';
import { errorMessage } from '../lib/messages.js';

const KEY = ['service-alerts'];

/** "نبّهني": يوصلك إشعار لما تنضم شركة جديدة لهذي الخدمة (في المدينة المختارة أو بكل المدن) — للعملاء */
export function ServiceAlertButton({ service, city }) {
  const { tr, L, locale } = useI18n();
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const { data } = useQuery({ queryKey: KEY, queryFn: () => get('/me/service-alerts'), enabled: user?.role === 'customer' });
  if (user && user.role !== 'customer') return null;
  const on = data?.alerts.some((a) => a.serviceId === service.id && (a.cityId ?? null) === (city?.id ?? null));

  async function save() {
    if (!user) return navigate(`/login?next=${encodeURIComponent(location.pathname)}`);
    setBusy(true);
    try {
      const res = await post('/me/service-alerts', { serviceId: service.id, cityId: city?.id });
      qc.setQueryData(KEY, res);
      toast.success(tr(`بنبلّغك أول ما تنضم شركة ${L(service)} جديدة${city ? ` في ${L(city)}` : ''}.`, `We’ll tell you when a new ${L(service)} company joins${city ? ` in ${L(city)}` : ''}.`));
    } catch (err) {
      toast.error(errorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Button variant={on ? 'soft' : 'secondary'} onClick={save} loading={busy} disabled={on}>
      {on ? <Check className="size-4.5" /> : <BellPlus className="size-4.5" />} {on ? tr('بنبلّغك بالجديد', 'Alert on') : tr('نبّهني بالشركات الجديدة', 'Notify me of new companies')}
    </Button>
  );
}

/** تنبيهاتي (في صفحة المحفوظة) */
export function ServiceAlertsList() {
  const { tr, L } = useI18n();
  const { cityById } = useCatalog();
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: KEY, queryFn: () => get('/me/service-alerts') });
  const alerts = data?.alerts || [];
  async function remove(id) {
    const res = await del(`/me/service-alerts/${id}`).catch(() => null);
    if (res) qc.setQueryData(KEY, res);
  }
  return (
    <section className="mt-10">
      <h2 className="mb-3 flex items-center gap-2 text-lg font-bold"><BellRing className="size-5 text-brand-600" /> {tr('تنبيهات الشركات الجديدة', 'New-company alerts')}</h2>
      {alerts.length ? (
        <ul className="grid gap-3 sm:grid-cols-2">
          {alerts.map((a, i) => {
            const city = a.cityId ? cityById(a.cityId) : null;
            return (
              <li key={a.id} className="flex items-center gap-3 rounded-[22px] border border-[var(--line)] bg-[var(--surface)] p-3.5">
                <span className={`service-icon tone-${i % 5}`}><Icon name={a.service.icon} className="size-5" /></span>
                <Link to={`/services/${a.service.slug}${a.citySlug ? `/${a.citySlug}` : ''}`} className="min-w-0 flex-1">
                  <span className="block truncate font-bold hover:text-brand-700">{L(a.service)}</span>
                  <span className="flex items-center gap-1 text-sm text-slate-500"><MapPin className="size-3.5" />{city ? L(city) : tr('كل المدن', 'All cities')}</span>
                </Link>
                <button type="button" onClick={() => remove(a.id)} className="rounded-full p-2 text-slate-400 transition hover:bg-red-50 hover:text-red-600" aria-label={tr('احذف التنبيه', 'Delete alert')}>
                  <Trash2 className="size-4" />
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState icon={BellRing} title={tr('ما عندك تنبيهات', 'No alerts yet')} description={tr('في صفحة أي خدمة اضغط "نبّهني بالشركات الجديدة" ويوصلك إشعار أول ما تنضم شركة في مدينتك.', 'On any service page tap “Notify me” to hear when a new company joins in your city.')} />
      )}
    </section>
  );
}
