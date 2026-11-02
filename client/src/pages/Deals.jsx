import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Clock, Share2, Users } from 'lucide-react';
import PageHero from '../components/PageHero.jsx';
import PhoneField from '../components/PhoneField.jsx';
import { Avatar, Button, EmptyState, ErrorAlert, Modal, PageLoader, TextField, useForm } from '../components/ui.jsx';
import { Picker } from '../components/Picker.jsx';
import NotFound from './NotFound.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useAuth } from '../lib/auth.jsx';
import { useCatalog } from '../lib/catalog.js';
import { useToast } from '../lib/toast.jsx';
import { del, get, post, toQuery } from '../lib/api.js';
import { errorMessage } from '../lib/messages.js';
import { formatNumber, formatPrice } from '../lib/format.js';
import { shareLink } from '../lib/share.js';
import { usePageTitle } from '../lib/usePageTitle.js';

/** كم باقي على نهاية العرض: "باقي 3 أيام" / "باقي 5 ساعات" */
export function timeLeft(endsAt, tr, locale) {
  const ms = new Date(endsAt).getTime() - Date.now();
  if (ms <= 0) return tr('انتهى', 'Ended');
  const days = Math.floor(ms / 86_400_000);
  if (days >= 1) return tr(`باقي ${formatNumber(days, locale)} يوم`, `${days} days left`);
  return tr(`باقي ${formatNumber(Math.max(1, Math.floor(ms / 3_600_000)), locale)} ساعة`, `${Math.max(1, Math.floor(ms / 3_600_000))}h left`);
}

function Progress({ d }) {
  const { tr, locale } = useI18n();
  const pct = Math.min(100, Math.round((d.joined / d.minPeople) * 100));
  return (
    <div>
      <div className="h-2.5 overflow-hidden rounded-full bg-[var(--mist)]">
        <div className="h-full rounded-full bg-brand-600 transition-[width] duration-700" style={{ width: `${pct}%` }} />
      </div>
      <p className="mt-1.5 text-xs font-semibold text-slate-600">
        {d.status === 'reached'
          ? tr(`اكتمل العدد ✓ (${formatNumber(d.joined, locale)} جار) — تقدر تنضم لين ${formatNumber(d.maxPeople, locale)}`, `Unlocked ✓ (${d.joined} neighbors) — open until ${d.maxPeople}`)
          : tr(`${formatNumber(d.joined, locale)} من ${formatNumber(d.minPeople, locale)} جيران — باقي ${formatNumber(Math.max(0, d.minPeople - d.joined), locale)} ويفتح العرض`, `${d.joined} of ${d.minPeople} neighbors — ${Math.max(0, d.minPeople - d.joined)} more to unlock`)}
      </p>
    </div>
  );
}

export function DealCard({ d }) {
  const { tr, L, locale } = useI18n();
  const { serviceById, cityById } = useCatalog();
  const s = serviceById(d.serviceId);
  const city = cityById(d.cityId);
  const area = city?.areas?.find((a) => a.id === d.areaId);
  return (
    <Link to={`/deals/${d.id}`} className="panel lift block w-72 shrink-0 p-4 hover:border-brand-300">
      <div className="flex items-center gap-2">
        <Avatar src={d.company.logo} name={d.company.name} size="size-9" className="rounded-xl" />
        <span className="truncate text-sm font-semibold">{d.company.name}</span>
      </div>
      <p className="mt-3 font-bold">{d.title}</p>
      <p className="text-sm text-slate-500">{[s && L(s), area ? L(area) : city && L(city)].filter(Boolean).join(' · ')}</p>
      <p className="mt-2 flex items-baseline gap-2">
        <span className="text-xl font-extrabold text-brand-700 tabular-nums">{formatPrice(d.dealPrice, locale)}</span>
        <span className="text-sm text-slate-400 line-through tabular-nums">{formatPrice(d.basePrice, locale)}</span>
        <span className="rounded-full bg-rose-50 px-2 py-0.5 text-xs font-bold text-rose-700">-{formatNumber(d.percent, locale)}%</span>
      </p>
      <div className="mt-3"><Progress d={d} /></div>
      <p className="mt-2 flex items-center gap-1 text-xs text-slate-500"><Clock className="size-3.5" /> {timeLeft(d.endsAt, tr, locale)}</p>
    </Link>
  );
}

/** شريط "عروض الحي" في الرئيسية */
export function DealsStrip() {
  const { tr } = useI18n();
  const { data } = useQuery({ queryKey: ['deals-home'], queryFn: () => get('/deals'), staleTime: 2 * 60_000 });
  const deals = data?.deals || [];
  if (!deals.length) return null;
  return (
    <section className="container-page py-10" data-reveal>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h2 className="flex items-center gap-2 text-2xl font-extrabold"><Users className="size-6 text-brand-600" /> {tr('عروض الحي', 'Neighborhood deals')}</h2>
        <Link to="/deals" className="link text-sm">{tr('كل العروض', 'All deals')}</Link>
      </div>
      <p className="mt-1 text-slate-600">{tr('انضم مع جيرانك ويطلع لكم خصم جماعي.', 'Join with your neighbors and unlock a group discount.')}</p>
      <div className="no-scrollbar -mx-4 mt-5 flex gap-3 overflow-x-auto px-4 pb-2">{deals.map((d) => <DealCard key={d.id} d={d} />)}</div>
    </section>
  );
}

export default function DealsPage() {
  const { tr, L } = useI18n();
  usePageTitle(tr('عروض الحي', 'Neighborhood deals'));
  const { cities } = useCatalog();
  const [city, setCity] = useState('');
  const { data, isLoading } = useQuery({ queryKey: ['deals', city], queryFn: () => get(`/deals${toQuery({ city: city || undefined })}`) });
  return (
    <>
      <PageHero title={tr('عروض الحي', 'Neighborhood deals')} subtitle={tr('شركات موثّقة تعطي خصم جماعي لما يشترك عدد من الجيران — انضم وشارك الرابط مع جيرانك. ما تدفع شي لين يكتمل العدد.', 'Verified companies give a group discount when enough neighbors join — join and share the link. Nothing to pay until it unlocks.')} />
      <div className="container-page space-y-5 py-8">
        <div className="w-full sm:w-64">
          <Picker label={tr('المدينة', 'City')} value={city} onChange={setCity} allLabel={tr('كل المدن', 'All cities')} options={cities.map((c) => ({ value: c.slug, label: L(c) }))} searchable />
        </div>
        {isLoading ? <PageLoader /> : data?.deals.length ? (
          <div className="flex flex-wrap gap-3">{data.deals.map((d) => <DealCard key={d.id} d={d} />)}</div>
        ) : (
          <EmptyState icon={Users} title={tr('ما في عروض حي للحين', 'No neighborhood deals yet')} description={tr('أول ما تفتح شركة عرض في منطقتك يطلع هنا.', 'When a company opens a deal in your area it shows here.')} />
        )}
      </div>
    </>
  );
}

export function DealPage() {
  const { id } = useParams();
  const { tr, L, locale } = useI18n();
  const { user } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const qc = useQueryClient();
  const { serviceById, cityById } = useCatalog();
  const [joining, setJoining] = useState(false);
  const { data, isLoading, error } = useQuery({ queryKey: ['deal', id], queryFn: () => get(`/deals/${id}`) });
  usePageTitle(data?.deal.title || tr('عروض الحي', 'Neighborhood deals'));
  if (isLoading) return <PageLoader />;
  if (error || !data) return <NotFound />;
  const d = data.deal;
  const s = serviceById(d.serviceId);
  const city = cityById(d.cityId);
  const area = city?.areas?.find((a) => a.id === d.areaId);
  const open = ['open', 'reached'].includes(d.status) && d.joined < d.maxPeople;
  const share = async () => {
    const done = await shareLink({ title: d.title, text: tr(`جيراننا! ${d.company.name} عاملة خصم ${d.percent}% على ${d.title} لو اشتركنا ${d.minPeople} — انضموا:`, `Neighbors! ${d.company.name} gives ${d.percent}% off ${d.title} if ${d.minPeople} of us join:`), url: `/deals/${d.id}` });
    if (done === 'copied') toast.success(tr('نسخنا الرسالة — الصقها في قروب الحي', 'Copied — paste it in your neighborhood group')); else if (done === 'failed') toast.error(tr('ما قدرنا ننسخ — انسخ الرابط من شريط المتصفح', "Couldn't copy — copy the link from the address bar"));
  };
  async function leave() {
    try {
      await del(`/deals/${d.id}/join`);
      qc.invalidateQueries({ queryKey: ['deal', id] });
    } catch (err) {
      toast.error(errorMessage(err, locale));
    }
  }
  return (
    <div className="container-page grid gap-6 py-8 lg:grid-cols-[1fr_320px]">
      <section className="panel space-y-4 p-5 sm:p-6">
        <Link to={`/companies/${d.company.slug}`} className="flex items-center gap-3">
          <Avatar src={d.company.logo} name={d.company.name} size="size-11" className="rounded-xl" />
          <span className="font-bold">{d.company.name}</span>
        </Link>
        <h1 className="text-2xl font-extrabold">{d.title}</h1>
        <p className="text-slate-600">{[s && L(s), area ? L(area) : null, city && L(city)].filter(Boolean).join(' · ')}</p>
        {d.details && <p className="whitespace-pre-line leading-8 text-slate-700">{d.details}</p>}
        <p className="flex flex-wrap items-baseline gap-3">
          <span className="text-3xl font-extrabold text-brand-700 tabular-nums">{formatPrice(d.dealPrice, locale)}</span>
          <span className="text-lg text-slate-400 line-through tabular-nums">{formatPrice(d.basePrice, locale)}</span>
          <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-sm font-bold text-rose-700">{tr(`خصم ${formatNumber(d.percent, locale)}%`, `${d.percent}% off`)}</span>
        </p>
        <Progress d={d} />
        <p className="flex items-center gap-1 text-sm text-slate-500"><Clock className="size-4" /> {timeLeft(d.endsAt, tr, locale)}</p>
      </section>
      <aside className="space-y-3">
        <div className="panel space-y-3 p-5">
          {data.joined ? (
            <>
              <p className="font-bold text-brand-700">{tr('أنت منضم ✓', 'You’re in ✓')}</p>
              {data.requestRef ? (
                <Button className="w-full" to={`/account/requests/${data.requestRef}`}>{tr('افتح طلبك', 'Open your request')}</Button>
              ) : (
                <>
                  <p className="text-sm text-slate-600">{tr('أول ما يكتمل العدد ينفتح طلبك لحاله ويوصلك إشعار.', 'Your request opens automatically once enough neighbors join.')}</p>
                  {d.status === 'open' && <Button variant="ghost" size="sm" onClick={leave}>{tr('اطلع من العرض', 'Leave the deal')}</Button>}
                </>
              )}
            </>
          ) : open ? (
            <Button className="w-full" onClick={() => (user ? setJoining(true) : navigate(`/login?next=${encodeURIComponent(`/deals/${d.id}`)}`))}><Users className="size-4.5" /> {tr('انضم للعرض', 'Join the deal')}</Button>
          ) : (
            <p className="text-sm font-semibold text-slate-500">{d.status === 'failed' ? tr('العرض انتهى وما اكتمل العدد.', 'This deal ended without enough neighbors.') : tr('العرض مقفل.', 'This deal is closed.')}</p>
          )}
          <Button variant="secondary" className="w-full" onClick={share}><Share2 className="size-4.5" /> {tr('شارك مع جيرانك', 'Share with neighbors')}</Button>
          <p className="text-xs text-slate-500">{tr('ما تدفع شي الحين — الدفع بعد الخدمة مثل أي طلب.', 'Nothing to pay now — you pay after the service like any request.')}</p>
        </div>
      </aside>
      {joining && <JoinModal d={d} onClose={() => setJoining(false)} onJoined={() => { setJoining(false); qc.invalidateQueries({ queryKey: ['deal', id] }); }} />}
    </div>
  );
}

function JoinModal({ d, onClose, onJoined }) {
  const { tr } = useI18n();
  const { user } = useAuth();
  const toast = useToast();
  const f = useForm({ contactPhone: user?.phone || '', address: '' });
  async function submit(e) {
    e.preventDefault();
    const res = await f.submit(() => post(`/deals/${d.id}/join`, { contactPhone: f.values.contactPhone, address: f.values.address || undefined }));
    if (res) {
      toast.success(res.reached ? tr('انضميت واكتمل العدد 🎉 انفتح طلبك', 'Joined and unlocked 🎉 your request is open') : tr('انضميت 👍 شارك الرابط مع جيرانك عشان يكتمل أسرع', 'Joined 👍 share the link so it unlocks faster'));
      onJoined();
    }
  }
  return (
    <Modal open onClose={onClose} title={tr('انضم للعرض', 'Join the deal')}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <ErrorAlert error={f.error} />
        <PhoneField label={tr('جوالك (يوصل للشركة بعد ما يكتمل العدد)', 'Your mobile (shared once unlocked)')} value={f.values.contactPhone} onChange={f.set('contactPhone')} error={f.errors.contactPhone} required />
        <TextField label={tr('العنوان (اختياري)', 'Address (optional)')} value={f.values.address} onChange={f.set('address')} maxLength={300} />
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>{tr('إلغاء', 'Cancel')}</Button>
          <Button type="submit" loading={f.submitting}>{tr('انضم', 'Join')}</Button>
        </div>
      </form>
    </Modal>
  );
}
