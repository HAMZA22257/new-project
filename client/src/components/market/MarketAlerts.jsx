import { useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BellPlus, BellRing, Check, MapPin, Search, Tag, Trash2 } from 'lucide-react';
import { Button, EmptyState } from '../ui.jsx';
import { useI18n } from '../../lib/i18n.jsx';
import { useAuth } from '../../lib/auth.jsx';
import { useCatalog } from '../../lib/catalog.js';
import { useToast } from '../../lib/toast.jsx';
import { get, post, del } from '../../lib/api.js';
import { errorMessage } from '../../lib/messages.js';
import { useMarketMeta, money } from '../../lib/market.js';

const KEY = ['market-alerts'];

/** زر "نبّهني لما ينزل": يحفظ البحث الحالي ويوصلك إشعار أول ما ينزل إعلان يطابقه */
export function AlertButton({ params }) {
  const { tr, locale } = useI18n();
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const filters = { q: params.get('q') || undefined, category: params.get('category') || undefined, city: params.get('city') || undefined, priceMax: params.get('priceMax') || undefined };
  const empty = !filters.q && !filters.category && !filters.city;

  async function save() {
    if (!user) return navigate(`/login?next=${encodeURIComponent(location.pathname + location.search)}`);
    setBusy(true);
    try {
      await post('/market/alerts', filters);
      qc.invalidateQueries({ queryKey: KEY });
      setDone(true);
      toast.success(tr('تم! أول ما ينزل إعلان يطابق بحثك يوصلك إشعار وإيميل.', 'Done! We’ll notify you when a matching listing is posted.'));
    } catch (err) {
      toast.error(errorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  }
  if (empty) return null;
  return (
    <Button variant={done ? 'soft' : 'secondary'} onClick={save} loading={busy} disabled={done}>
      {done ? <Check className="size-4.5" /> : <BellPlus className="size-4.5" />} {done ? tr('بننبهك', 'Alert saved') : tr('نبّهني لما ينزل', 'Notify me')}
    </Button>
  );
}

/** قائمة التنبيهات المحفوظة (في صفحة المحفوظة) */
export function AlertsList() {
  const { tr, L, locale } = useI18n();
  const { cityById } = useCatalog();
  const { categoryById } = useMarketMeta();
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: KEY, queryFn: () => get('/market/alerts') });
  const alerts = data?.alerts || [];
  async function remove(id) {
    await del(`/market/alerts/${id}`).catch(() => {});
    qc.invalidateQueries({ queryKey: KEY });
  }
  return (
    <section className="mt-8">
      <h2 className="mb-3 flex items-center gap-2 text-xl font-bold"><BellRing className="size-5 text-brand-600" /> {tr('تنبيهاتي', 'My alerts')}</h2>
      {alerts.length ? (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {alerts.map((a) => {
            const cat = a.categoryId ? categoryById(a.categoryId) : null;
            const city = a.cityId ? cityById(a.cityId) : null;
            return (
              <li key={a.id} className="flex items-start gap-3 rounded-[22px] border border-[var(--line)] bg-[var(--surface)] p-4">
                <span className="service-icon tone-1 size-10!"><BellRing className="size-4.5" /></span>
                <div className="min-w-0 flex-1 space-y-1 text-sm">
                  {a.q && <p className="flex items-center gap-1.5 font-bold text-slate-900"><Search className="size-3.5 text-slate-400" />{a.q}</p>}
                  {cat && <p className="flex items-center gap-1.5 text-slate-700"><Tag className="size-3.5 text-slate-400" />{L(cat)}</p>}
                  {city && <p className="flex items-center gap-1.5 text-slate-700"><MapPin className="size-3.5 text-slate-400" />{L(city)}</p>}
                  {a.priceMax && <p className="text-slate-600">{tr(`حتى ${money(a.priceMax, locale)} للوحدة`, `Up to ${money(a.priceMax, locale)} per unit`)}</p>}
                </div>
                <button type="button" onClick={() => remove(a.id)} className="rounded-full p-2 text-slate-400 transition hover:bg-red-50 hover:text-red-600" aria-label={tr('احذف التنبيه', 'Delete alert')}>
                  <Trash2 className="size-4" />
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState icon={BellRing} title={tr('ما عندك تنبيهات', 'No alerts yet')} description={tr('دوّر على مادة في السوق واضغط "نبّهني لما ينزل" — وأول ما ينزل إعلان مطابق يوصلك إشعار.', 'Search the market and tap “Notify me” to get alerted about new matching listings.')} action={<Button variant="secondary" to="/market/search">{tr('دوّر في السوق', 'Search the market')}</Button>} />
      )}
    </section>
  );
}
