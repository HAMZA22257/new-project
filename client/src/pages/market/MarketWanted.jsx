import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Megaphone, MapPin, Plus, Send, Tag } from 'lucide-react';
import { Button, EmptyState, ErrorAlert, Modal, PageLoader, Pagination, Segmented, TextArea, TextField, useForm } from '../../components/ui.jsx';
import { Picker } from '../../components/Picker.jsx';
import { ListingCard } from '../../components/market/MarketUI.jsx';
import NotFound from '../NotFound.jsx';
import { useI18n } from '../../lib/i18n.jsx';
import { useAuth } from '../../lib/auth.jsx';
import { useCatalog } from '../../lib/catalog.js';
import { useMarketMeta } from '../../lib/market.js';
import { useToast } from '../../lib/toast.jsx';
import { get, post, toQuery } from '../../lib/api.js';
import { errorMessage } from '../../lib/messages.js';
import { formatNumber, formatPrice, timeAgo } from '../../lib/format.js';
import { usePageTitle } from '../../lib/usePageTitle.js';

/*
  "مطلوب": المشتري يكتب وش يبي، والبائعين يعرضون إعلاناتهم عليه،
  ويوصله إشعار أول ما ينزل إعلان يطابق طلبه (نفس التصنيف والمدينة وبحدود ميزانيته).
*/
function WantedCard({ w }) {
  const { tr, L, locale } = useI18n();
  const { cityById } = useCatalog();
  const { categoryById } = useMarketMeta();
  const cat = categoryById(w.categoryId);
  const city = cityById(w.cityId);
  return (
    <Link to={`/market/wanted/${w.id}`} className="panel lift block p-4 hover:border-[var(--market-glow)]">
      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
        {cat && <span className="inline-flex items-center gap-1"><Tag className="size-3.5" /> {L(cat)}</span>}
        {city && <span className="inline-flex items-center gap-1"><MapPin className="size-3.5" /> {L(city)}</span>}
        <span>{timeAgo(w.createdAt, locale)}</span>
        {w.status !== 'open' && <span className="rounded-full bg-slate-100 px-2 py-0.5 font-semibold text-slate-600">{w.status === 'expired' ? tr('انتهى', 'Expired') : tr('مقفل', 'Closed')}</span>}
      </div>
      <p className="mt-1.5 text-lg font-bold">{w.title}</p>
      {w.details && <p className="mt-1 line-clamp-2 text-[0.9375rem] text-slate-600">{w.details}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
        {w.quantity && <span className="rounded-full bg-[var(--mist)] px-2.5 py-0.5">{w.quantity}</span>}
        {w.budget != null && <span className="font-semibold text-ink-700">{tr(`بحدود ${formatPrice(w.budget, locale)}`, `Up to ${formatPrice(w.budget, locale)}`)}</span>}
        <span className="text-slate-500">{tr(`${formatNumber(w.offers, locale)} عرض`, `${w.offers} offers`)}</span>
      </div>
    </Link>
  );
}

export function WantedList() {
  const { tr, L } = useI18n();
  const { user } = useAuth();
  const navigate = useNavigate();
  const { cities } = useCatalog();
  const { flatCategories } = useMarketMeta();
  usePageTitle(tr('مطلوب — فزعة ماركت', 'Wanted — Fazaa Market'));
  const [tab, setTab] = useState('all');
  const [category, setCategory] = useState('');
  const [city, setCity] = useState('');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState(false);
  const all = useQuery({ queryKey: ['market-wanted', category, city, page], queryFn: () => get(`/market/wanted${toQuery({ category, city, page })}`), enabled: tab === 'all' });
  const mine = useQuery({ queryKey: ['market-wanted-mine'], queryFn: () => get('/market/wanted/mine'), enabled: tab === 'mine' && !!user });
  const q = tab === 'mine' ? mine : all;
  const items = q.data?.items || [];
  return (
    <div className="container-page space-y-5 py-8">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-3xl font-extrabold"><Megaphone className="size-7 text-[var(--market-glow)]" /> {tr('مطلوب', 'Wanted')}</h1>
          <p className="mt-1 text-slate-600">{tr('ما لقيت اللي تبيه؟ اكتبه هنا، والبائعين يعرضون عليك — ونبلّغك أول ما ينزل إعلان يطابقه.', "Can't find it? Post what you need — sellers will offer, and we'll tell you when a matching listing appears.")}</p>
        </div>
        <Button onClick={() => (user ? setOpen(true) : navigate('/login?next=/market/wanted'))}><Plus className="size-4.5" /> {tr('اكتب وش تبي', 'Post what you need')}</Button>
      </section>
      <div className="flex flex-wrap items-center gap-3">
        {user && <Segmented value={tab} onChange={setTab} options={[{ value: 'all', label: tr('كل الطلبات', 'All') }, { value: 'mine', label: tr('طلباتي', 'Mine') }]} />}
        {tab === 'all' && (
          <>
            <Picker label={tr('التصنيف', 'Category')} value={category} onChange={(v) => { setCategory(v); setPage(1); }} allLabel={tr('كل التصنيفات', 'All categories')} options={flatCategories.map((c) => ({ value: String(c.id), label: c.parent ? `${L(c.parent)} — ${L(c)}` : L(c) }))} />
            <Picker label={tr('المدينة', 'City')} value={city} onChange={(v) => { setCity(v); setPage(1); }} allLabel={tr('كل المدن', 'All cities')} options={cities.map((c) => ({ value: String(c.id), label: L(c) }))} searchable />
          </>
        )}
      </div>
      <ErrorAlert error={q.error} />
      {q.isLoading ? <PageLoader /> : items.length ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{items.map((w) => <WantedCard key={w.id} w={w} />)}</div>
          {tab === 'all' && <Pagination page={page} pageSize={q.data.pageSize} total={q.data.total} onChange={setPage} />}
        </>
      ) : (
        <EmptyState icon={Megaphone} title={tab === 'mine' ? tr('ما كتبت أي طلب للحين', "You haven't posted anything yet") : tr('ما فيه طلبات هنا للحين', 'Nothing posted here yet')} />
      )}
      {open && <WantedForm onClose={() => setOpen(false)} onCreated={(w) => navigate(`/market/wanted/${w.id}`)} />}
    </div>
  );
}

function WantedForm({ onClose, onCreated }) {
  const { tr, L } = useI18n();
  const { cities } = useCatalog();
  const { flatCategories } = useMarketMeta();
  const { user } = useAuth();
  const f = useForm({ title: '', categoryId: '', cityId: String(user?.cityId || ''), quantity: '', budget: '', details: '' });
  async function submit(e) {
    e.preventDefault();
    const v = f.values;
    const res = await f.submit(() => post('/market/wanted', { title: v.title, categoryId: Number(v.categoryId), cityId: Number(v.cityId), quantity: v.quantity, budget: v.budget ? Number(v.budget) : undefined, details: v.details }));
    if (res?.wanted) onCreated(res.wanted);
  }
  return (
    <Modal open onClose={onClose} title={tr('وش تبي؟', 'What do you need?')}>
      <form onSubmit={submit} className="space-y-4">
        <ErrorAlert error={f.error} />
        <TextField label={tr('العنوان', 'Title')} value={f.values.title} onChange={f.set('title')} placeholder={tr('مثل: حديد تسليح 12 ملم', 'e.g. 12mm rebar')} maxLength={120} required error={f.errors.title && tr('اكتب 4 حروف أو أكثر', 'At least 4 characters')} />
        <Picker label={tr('التصنيف', 'Category')} value={f.values.categoryId} onChange={f.set('categoryId')} placeholder={tr('اختر التصنيف', 'Choose a category')} options={flatCategories.map((c) => ({ value: String(c.id), label: c.parent ? `${L(c.parent)} — ${L(c)}` : L(c) }))} searchable />
        <Picker label={tr('المدينة', 'City')} value={f.values.cityId} onChange={f.set('cityId')} placeholder={tr('اختر المدينة', 'Choose a city')} options={cities.map((c) => ({ value: String(c.id), label: L(c) }))} searchable />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label={tr('الكمية (اختياري)', 'Quantity (optional)')} value={f.values.quantity} onChange={f.set('quantity')} placeholder={tr('مثل: 3 طن', 'e.g. 3 tons')} maxLength={60} />
          <TextField label={tr('ميزانيتك (ريال، اختياري)', 'Budget (SAR, optional)')} type="number" inputMode="decimal" min="1" value={f.values.budget} onChange={f.set('budget')} />
        </div>
        <TextArea label={tr('تفاصيل (اختياري)', 'Details (optional)')} rows={3} maxLength={1000} value={f.values.details} onChange={f.set('details')} hint={tr('لا تكتب رقمك — البائعين يعرضون عليك هنا، وتتواصل معهم من صفحة الإعلان.', "Don't include your number — sellers offer here and you contact them from the listing.")} />
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>{tr('إلغاء', 'Cancel')}</Button>
          <Button type="submit" loading={f.submitting} disabled={!f.values.categoryId || !f.values.cityId}><Send className="size-4.5 rtl:-scale-x-100" /> {tr('انشر', 'Post')}</Button>
        </div>
      </form>
    </Modal>
  );
}

export function WantedPage() {
  const { id } = useParams();
  const { tr, locale } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const { data, isLoading, error } = useQuery({ queryKey: ['market-wanted', id], queryFn: () => get(`/market/wanted/${id}`), retry: false });
  const [listingId, setListingId] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  usePageTitle(data?.wanted?.title || tr('مطلوب', 'Wanted'));
  if (isLoading) return <PageLoader />;
  if (error || !data) return <NotFound />;
  const w = data.wanted;
  const refresh = () => qc.invalidateQueries({ queryKey: ['market-wanted', id] });
  async function act(fn, ok) {
    setBusy(true);
    try {
      await fn();
      refresh();
      toast.success(ok);
      return true;
    } catch (err) {
      toast.error(errorMessage(err, locale));
      return false;
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="container-page max-w-4xl space-y-5 py-8">
      <Link to="/market/wanted" className="link text-sm">{tr('← كل الطلبات', '← All wanted')}</Link>
      <WantedCard w={w} />
      {w.mine && w.status === 'open' && (
        <Button variant="secondary" loading={busy} onClick={() => act(() => post(`/market/wanted/${w.id}/close`), tr('قفلنا الطلب', 'Closed'))}>{tr('لقيت اللي أبيه — اقفل الطلب', 'Found it — close')}</Button>
      )}
      {data.myListings.length > 0 && (
        <section className="panel space-y-3 p-5">
          <h2 className="font-bold">{tr('اعرض إعلانك على هذا الطلب', 'Offer one of your listings')}</h2>
          <Picker label={tr('الإعلان', 'Listing')} value={listingId} onChange={setListingId} placeholder={tr('اختر إعلان', 'Choose a listing')} options={data.myListings.map((l) => ({ value: String(l.id), label: `${l.title} — ${formatPrice(l.unitPrice, locale)}` }))} />
          <TextField label={tr('ملاحظة (اختياري)', 'Note (optional)')} value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />
          <Button disabled={!listingId} loading={busy} onClick={() => act(() => post(`/market/wanted/${w.id}/offers`, { listingId: Number(listingId), note }), tr('وصل عرضك 👍', 'Offer sent 👍')).then((ok) => { if (ok) { setListingId(''); setNote(''); } })}>
            <Send className="size-4.5 rtl:-scale-x-100" /> {tr('أرسل العرض', 'Send offer')}
          </Button>
        </section>
      )}
      {data.offers.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-xl font-bold">{w.mine ? tr('العروض اللي وصلتك', 'Offers you received') : tr('عروضك', 'Your offers')}</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {data.offers.map((l) => (
              <div key={l.id}>
                <ListingCard listing={l} />
                {l.note && <p className="mt-1.5 px-1 text-sm text-slate-600">“{l.note}”</p>}
              </div>
            ))}
          </div>
        </section>
      )}
      {w.mine && !data.offers.length && <p className="text-slate-600">{tr('ما وصلك عروض للحين — بنبلّغك أول ما يوصل عرض أو ينزل إعلان يطابق طلبك.', "No offers yet — we'll tell you as soon as one arrives or a matching listing appears.")}</p>}
    </div>
  );
}
