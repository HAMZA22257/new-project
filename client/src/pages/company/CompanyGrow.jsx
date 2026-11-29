import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Code2, Copy, Gift, Globe, Megaphone, TrendingUp, MessageCircle, Printer, QrCode, Share2, Sticker, Users } from 'lucide-react';
import { Wordmark } from '../../components/Logo.jsx';
import CouponManager from '../../components/CouponManager.jsx';
import { Alert, Avatar, Button, ErrorAlert, PageLoader, Segmented, StatCard, TextArea, TextField, cx, useForm } from '../../components/ui.jsx';
import { useI18n } from '../../lib/i18n.jsx';
import { useToast } from '../../lib/toast.jsx';
import { get, post } from '../../lib/api.js';
import { formatDate, formatNumber, whatsappHref } from '../../lib/format.js';
import { usePageTitle } from '../../lib/usePageTitle.js';
import { shareLink } from '../../lib/share.js';
import { useCatalog } from '../../lib/catalog.js';
import { Link } from 'react-router-dom';

function useCopy() {
  const { tr } = useI18n();
  const toast = useToast();
  return async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(tr('نسخنا النص', 'Copied'));
    } catch {
      toast.error(tr('ما قدرنا ننسخ — انسخه يدويًا', 'Copy it manually'));
    }
  };
}

/** يطبع تصميم واحد بس (بوستر أو ستيكر) */
function printDesign(id) {
  document.body.dataset.printTarget = id;
  document.body.classList.add('printing-design');
  const done = () => {
    document.body.classList.remove('printing-design');
    delete document.body.dataset.printTarget;
    window.removeEventListener('afterprint', done);
  };
  window.addEventListener('afterprint', done);
  window.print();
}

function QrDesigns({ company }) {
  const { tr } = useI18n();
  const qr = '/api/company/qr.svg';
  return (
    <div className="space-y-6">
      <Alert tone="info">{tr('اطبعها وحطها في المحل أو على السيارة. العميل يمسح الكود بكاميرا جواله ويفتح صفحتك على طول — ونعدّ لك كم واحد مسحها.', 'Print it for your shop or car. Customers scan with their phone camera and land on your page — we count every scan.')}</Alert>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        {/* بوستر A4 */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-bold">{tr('بوستر للمحل (A4)', 'Shop poster (A4)')}</h3>
            <Button size="sm" onClick={() => printDesign('poster')}><Printer className="size-4" /> {tr('اطبع', 'Print')}</Button>
          </div>
          <div data-design="poster" className="print-design mx-auto aspect-[210/297] w-full max-w-sm overflow-hidden rounded-[22px] bg-white text-center text-ink-700 shadow-[var(--shadow-card)] ring-1 ring-[var(--line)]">
            <div className="flex h-full flex-col items-center justify-between bg-linear-to-b from-[#e7f8ef] via-white to-white p-[7%]">
              <Wordmark className="h-[8%] text-ink-700" title="فزعة" />
              <div className="flex flex-col items-center gap-[3%]">
                <Avatar src={company.logo} name={company.name} size="size-16" className="rounded-2xl" />
                <p className="text-[1.35rem] font-extrabold leading-tight">{company.name}</p>
              </div>
              <div className="rounded-[18px] bg-white p-[4%] shadow-[0_10px_30px_-12px_rgb(55_85_52/0.45)] ring-4 ring-[#375534]">
                <img src={qr} alt={tr('كود QR لصفحة الشركة', 'QR code to the company page')} className="aspect-square w-40" />
              </div>
              <div>
                <p className="text-[1.6rem] font-black text-[#375534]">{tr('اطلبنا على فزعة', 'Book us on Fazaa')}</p>
                <p className="mt-1 text-sm text-slate-600">{tr('امسح الكود: شوف تقييماتنا وأسعارنا واطلب الخدمة', 'Scan to see our reviews and prices and book')}</p>
              </div>
            </div>
          </div>
        </section>
        <div className="space-y-6">
          {/* ستيكر دائري */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-bold">{tr('ستيكر دائري (10 سم)', 'Round sticker (10 cm)')}</h3>
              <Button size="sm" variant="secondary" onClick={() => printDesign('round')}><Printer className="size-4" /> {tr('اطبع', 'Print')}</Button>
            </div>
            <div data-design="round" className="print-design mx-auto flex aspect-square w-52 flex-col items-center justify-center gap-1.5 rounded-full bg-brand-600 p-6 text-center text-white shadow-[var(--shadow-card)]">
              <div className="rounded-2xl bg-white p-2"><img src={qr} alt="" className="aspect-square w-24" /></div>
              <p className="text-sm font-black">{tr('قيّمنا واطلب على فزعة', 'Rate & book us on Fazaa')}</p>
            </div>
          </section>
          {/* ستيكر سيارة */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-bold">{tr('ستيكر للسيارة', 'Car sticker')}</h3>
              <Button size="sm" variant="secondary" onClick={() => printDesign('car')}><Printer className="size-4" /> {tr('اطبع', 'Print')}</Button>
            </div>
            <div data-design="car" className="print-design mx-auto flex w-full max-w-md items-center gap-4 rounded-[22px] bg-white p-4 text-ink-700 shadow-[var(--shadow-card)] ring-4 ring-[#375534]">
              <img src={qr} alt="" className="aspect-square w-24 shrink-0" />
              <div className="min-w-0">
                <p className="truncate text-lg font-extrabold">{company.name}</p>
                <p className="text-xl font-black text-[#375534]">{tr('اطلبنا على فزعة', 'Book us on Fazaa')}</p>
                <Wordmark className="mt-1 h-6 text-ink-700" title="فزعة" />
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

function Widget({ g }) {
  const { tr } = useI18n();
  const copy = useCopy();
  const [theme, setTheme] = useState('light');
  const src = `${g.embedUrl}${theme === 'dark' ? '?theme=dark' : ''}`;
  const code = `<iframe src="${src}" width="420" height="96" style="border:0;max-width:100%" title="فزعة" loading="lazy"></iframe>`;
  return (
    <div className="space-y-5">
      <p className="text-[0.9375rem] text-slate-600">{tr('حط هذا الكود في موقع شركتك (أو أرسله لمبرمج موقعك): يطلع كارت فيه تقييمك في فزعة وزر "اطلب على فزعة"، ويتحدث لوحده مع كل تقييم جديد.', 'Add this code to your website: a card with your Fazaa rating and a “Book on Fazaa” button that updates with every new review.')}</p>
      <Segmented value={theme} onChange={setTheme} options={[{ value: 'light', label: tr('فاتح', 'Light') }, { value: 'dark', label: tr('داكن', 'Dark') }]} />
      <div className={cx('rounded-[22px] p-6 ring-1 ring-[var(--line)]', theme === 'dark' ? 'bg-[#0d1512]' : 'bg-[var(--mist)]')}>
        <iframe src={src} title={tr('معاينة الويدجت', 'Widget preview')} width="420" height="96" className="mx-auto block max-w-full border-0" loading="lazy" />
      </div>
      <div>
        <p className="label">{tr('الكود', 'Code')}</p>
        <pre className="overflow-x-auto rounded-2xl bg-slate-900 p-4 text-xs leading-relaxed text-emerald-200" tabIndex={0} dir="ltr">{code}</pre>
        <Button className="mt-2" variant="secondary" onClick={() => copy(code)}><Copy className="size-4" /> {tr('انسخ الكود', 'Copy code')}</Button>
      </div>
    </div>
  );
}

function Referral({ g }) {
  const { tr, locale } = useI18n();
  const copy = useCopy();
  const r = g.referral;
  const text = tr(`سجّل شركتك في فزعة مجانًا عن طريق رابطي، وناخذ أنا وأنت شهر Pro ببلاش: ${r.link}`, `List your business on Fazaa with my link and we both get a free Pro month: ${r.link}`);
  return (
    <div className="space-y-5">
      <div className="flex items-start gap-4 rounded-[24px] bg-linear-to-br from-brand-50 to-accent-50 p-5 ring-1 ring-brand-100">
        <span className="service-icon tone-1 size-12!"><Gift className="size-6" /></span>
        <div>
          <h3 className="text-lg font-bold">{tr(`ادعُ شركة، وخذوا الاثنين ${formatNumber(r.days, locale)} يوم Pro ببلاش`, `Invite a business — you both get ${r.days} days of Pro`)}</h3>
          <p className="text-[0.9375rem] text-slate-700">{tr('أي شركة تسجل من رابطك، أول ما تتوثّق تاخذ هي وأنت المكافأة تلقائيًا.', 'When a business you invite gets verified, you both get the reward automatically.')}</p>
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard label={tr('كود الدعوة', 'Your code')} value={<bdi className="font-mono tracking-widest">{r.code}</bdi>} icon={Share2} />
        <StatCard label={tr('سجلوا برابطك', 'Signed up')} value={formatNumber(r.invited, locale)} icon={Users} />
        <StatCard label={tr('أخذتوا المكافأة', 'Rewarded')} value={formatNumber(r.rewarded, locale)} icon={Gift} />
      </div>
      <div>
        <p className="label">{tr('رابط الدعوة', 'Invite link')}</p>
        <p className="break-all rounded-2xl bg-[var(--mist)] p-3 font-mono text-sm ring-1 ring-[var(--line)]" dir="ltr">{r.link}</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => copy(r.link)}><Copy className="size-4" /> {tr('انسخ الرابط', 'Copy link')}</Button>
          <Button variant="whatsapp" href={whatsappHref('', text)} target="_blank" rel="noopener noreferrer"><MessageCircle className="size-4" /> {tr('أرسله واتساب', 'Share on WhatsApp')}</Button>
        </div>
      </div>
    </div>
  );
}

/** "فرص لشركتك": الطلب في مدينتك مقابل عدد الشركات — وين تكسب أكثر */
function Opportunities() {
  const { tr, L, locale } = useI18n();
  const { serviceById } = useCatalog();
  const { data } = useQuery({ queryKey: ['opportunities'], queryFn: () => get('/company/opportunities'), staleTime: 10 * 60_000 });
  if (!data?.items.length) return null;
  return (
    <section className="panel p-5 sm:p-6">
      <h2 className="flex items-center gap-2 font-bold"><TrendingUp className="size-5 text-brand-600" /> {tr('فرص لشركتك', 'Opportunities for you')}</h2>
      <p className="mt-1 text-sm text-slate-600">{tr('خدمات عليها طلب في مدينتك آخر 30 يوم، مع عدد الشركات اللي تقدمها — كل ما قلّت الشركات زادت فرصتك.', 'Services in demand in your city (last 30 days) and how many companies offer them — fewer companies, better odds.')}</p>
      <ul className="mt-3 space-y-2">
        {data.items.map((x) => {
          const s = serviceById(x.serviceId);
          if (!s) return null;
          return (
            <li key={x.serviceId} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[var(--mist)] px-4 py-2.5">
              <span className="font-semibold">{L(s)} {x.mine && <span className="ms-1 rounded-full bg-brand-50 px-2 py-0.5 text-xs text-brand-800">{tr('من خدماتك', 'You offer it')}</span>}</span>
              <span className="text-sm text-slate-600">{tr(`${formatNumber(x.requests, locale)} طلب · ${formatNumber(x.companies, locale)} شركة`, `${x.requests} requests · ${x.companies} companies`)}</span>
              {!x.mine && <Link to="/company/offerings" className="link text-sm">{tr('أضفها لخدماتك', 'Add it')}</Link>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** "ذكّر عملاءك": رسالة لعملاءك اللي خلصوا معك طلب — إشعار وإيميل، مرتين بالشهر */
function Campaigns() {
  const { tr, locale } = useI18n();
  const toast = useToast();
  const qc = useQueryClient();
  const [audience, setAudience] = useState('all');
  const { data } = useQuery({ queryKey: ['campaigns', audience], queryFn: () => get(`/company/campaigns?audience=${audience}`) });
  const f = useForm({ title: '', body: '' });
  if (!data) return <PageLoader />;
  async function send(e) {
    e.preventDefault();
    const res = await f.submit(() => post('/company/campaigns', { title: f.values.title, body: f.values.body, audience }));
    if (res?.recipients) {
      toast.success(tr(`وصلت رسالتك لـ ${formatNumber(res.recipients, locale)} عميل 👍`, `Sent to ${res.recipients} customers 👍`));
      f.setValues({ title: '', body: '' });
      qc.invalidateQueries({ queryKey: ['campaigns'] });
    }
  }
  const left = Math.max(0, data.limit - data.used);
  return (
    <div className="space-y-4">
      <div>
        <h3 className="flex items-center gap-2 font-bold"><Megaphone className="size-5 text-brand-600" /> {tr('ذكّر عملاءك', 'Message your customers')}</h3>
        <p className="mt-1 text-sm text-slate-600">{tr('رسالة لعملاءك اللي خلصوا معك طلب: عرض، تذكير بموعد صيانة، أو خبر جديد. توصلهم إشعار وإيميل، وأي عميل يقدر يوقفها.', 'A message to customers who completed a request with you: an offer, a maintenance reminder or news. Sent as a notification and email; anyone can opt out.')}</p>
      </div>
      <Segmented value={audience} onChange={setAudience} options={[{ value: 'all', label: tr('كل عملائي', 'All my customers') }, { value: 'inactive', label: tr('اللي ما رجعوا من 3 شهور', 'Not back in 3 months') }]} />
      <p className="text-sm font-semibold">{tr(`بتوصل لـ ${formatNumber(data.audience, locale)} عميل · باقي لك ${formatNumber(left, locale)} رسالة هالشهر`, `Reaches ${data.audience} customers · ${left} left this month`)}</p>
      {left > 0 ? (
        <form onSubmit={send} className="space-y-3" noValidate>
          <ErrorAlert error={f.error} />
          <TextField label={tr('العنوان', 'Title')} value={f.values.title} onChange={f.set('title')} maxLength={80} placeholder={tr('مثلًا: موسم تنظيف المكيفات بدأ ❄️', 'e.g. AC cleaning season is here ❄️')} />
          <TextArea label={tr('الرسالة', 'Message')} rows={3} maxLength={500} value={f.values.body} onChange={f.set('body')} placeholder={tr('مثلًا: خصم 15% لعملائنا هالأسبوع — اطلب من صفحتنا في فزعة', 'e.g. 15% off for our customers this week — order from our Fazaa page')} hint={tr('بدون أرقام جوال أو روابط', 'No phone numbers or links')} />
          <Button type="submit" loading={f.submitting} disabled={!data.audience || f.values.title.trim().length < 3 || f.values.body.trim().length < 10}>{tr('أرسل', 'Send')}</Button>
        </form>
      ) : (
        <Alert tone="info">{tr('خلّصت رسايل هالشهر — ترجع أول الشهر الجاي.', 'You’ve used this month’s messages.')}</Alert>
      )}
      {data.campaigns.length > 0 && (
        <ul className="space-y-2 border-t border-[var(--line)] pt-4 text-sm">
          {data.campaigns.map((c) => (
            <li key={c.id} className="flex flex-wrap justify-between gap-2"><span className="font-semibold">{c.title}</span><span className="text-slate-500">{tr(`وصلت لـ ${formatNumber(c.recipients, locale)} · ${formatDate(c.createdAt, locale)}`, `${c.recipients} reached · ${formatDate(c.createdAt, locale)}`)}</span></li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** "انشر شركتك": بوستر وستيكر QR للطباعة، ويدجت لموقع الشركة، وبرنامج الدعوة */
export default function CompanyGrow() {
  const { tr, locale } = useI18n();
  const toast = useToast();
  usePageTitle(tr('انشر شركتك', 'Grow'));
  const { data: mine } = useQuery({ queryKey: ['my-company'], queryFn: () => get('/company') });
  const { data, isLoading } = useQuery({ queryKey: ['company-growth'], queryFn: () => get('/company/growth') });
  const [tab, setTab] = useState('qr');
  useEffect(() => () => document.body.classList.remove('printing-design'), []);
  if (isLoading || !data) return <PageLoader />;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: 'qr', label: tr('بوستر وستيكر QR', 'QR poster & stickers') },
            { value: 'widget', label: tr('ويدجت لموقعك', 'Website widget') },
            { value: 'campaign', label: tr('ذكّر عملاءك', 'Message customers') },
            { value: 'referral', label: tr('ادعُ شركة', 'Invite a business') },
            { value: 'coupons', label: tr('أكواد خصم', 'Discount codes') },
          ]}
        />
        <span className="flex items-center gap-3 text-sm text-slate-500">
          <span className="inline-flex items-center gap-1"><QrCode className="size-4" /> {tr(`${formatNumber(data.stats.qr, locale)} مسح`, `${data.stats.qr} scans`)}</span>
          <span className="inline-flex items-center gap-1"><Code2 className="size-4" /> {tr(`${formatNumber(data.stats.widget, locale)} ظهور للويدجت`, `${data.stats.widget} widget views`)}</span>
        </span>
      </div>
      <Opportunities />
      <section className="panel flex flex-wrap items-center gap-4 p-5">
        <span className="service-icon tone-0 size-12!"><Globe className="size-6" /></span>
        <div className="min-w-0 flex-1 basis-56">
          <h2 className="font-bold">{tr('موقعك الخاص', 'Your own website')}</h2>
          <p className="text-sm text-slate-600">{tr('صفحة شركتك لحالها بدون أي شركة ثانية — حطها في انستقرام وقوقل ماب وبطاقة العمل.', 'Your company page on its own, no other companies — put it on Instagram, Google Maps and business cards.')}</p>
          <p className="mt-1 truncate text-sm font-semibold text-brand-700" dir="ltr">{data.subdomainUrl || data.miniUrl}</p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" href={data.miniUrl} target="_blank" rel="noopener">{tr('افتح', 'Open')}</Button>
          <Button onClick={async () => { const done = await shareLink({ title: tr('موقعنا', 'Our website'), url: data.subdomainUrl || data.miniUrl }); if (done === 'copied') toast.success(tr('نسخنا الرابط', 'Link copied')); else if (done === 'failed') toast.error(tr('ما قدرنا ننسخ — انسخ الرابط من شريط المتصفح', "Couldn't copy — copy the link from the address bar")); }}><Share2 className="size-4.5" /> {tr('شارك', 'Share')}</Button>
        </div>
      </section>
      <section className="panel flex flex-wrap items-center gap-4 p-5">
        <span className="service-icon tone-1 size-12!"><Gift className="size-6" /></span>
        <div className="min-w-0 flex-1 basis-56">
          <h2 className="font-bold">{tr('جيب عملاءك لفزعة', 'Bring your customers to Fazaa')}</h2>
          <p className="text-sm text-slate-600">{tr('أرسل هالرابط لعملاءك (واتساب أو رسالة): اللي يسجّل منه ياخذ 50 نقطة هدية ويتابع شركتك — توصله عروضك وتقدر ترسل له «ذكّر عملاءك».', 'Send this link to your customers: anyone who signs up gets 50 points and follows you — they get your offers and messages.')}</p>
          <p className="mt-1 text-sm font-semibold">{tr(`سجّل منه ${formatNumber(data.invitedCustomers || 0, locale)} عميل`, `${data.invitedCustomers || 0} customers joined`)}</p>
        </div>
        <Button onClick={async () => { const done = await shareLink({ title: tr('تعال فزعة', 'Join Fazaa'), text: tr('سجّل في فزعة من هالرابط وخذ 50 نقطة هدية، وتابع عروضنا:', 'Join Fazaa from this link, get 50 points and follow our offers:'), url: data.customerInviteUrl }); if (done === 'copied') toast.success(tr('نسخنا الرسالة والرابط', 'Copied')); else if (done === 'failed') toast.error(tr('ما قدرنا ننسخ — انسخ الرابط من شريط المتصفح', "Couldn't copy — copy the link from the address bar")); }}><Share2 className="size-4.5" /> {tr('شارك الرابط', 'Share link')}</Button>
      </section>
      {!data.verified && <Alert tone="warning">{tr('صفحتك ما تطلع للناس لين تتوثّق الشركة — تقدر تجهز وتطبع من الحين.', 'Your page goes public once verified — you can prepare and print now.')}</Alert>}
      <section className="panel p-5 sm:p-6">
        {tab === 'qr' && mine?.company && <QrDesigns company={mine.company} />}
        {tab === 'widget' && <Widget g={data} />}
        {tab === 'referral' && <Referral g={data} />}
        {tab === 'campaign' && <Campaigns />}
        {tab === 'coupons' && <CouponManager company />}
      </section>
      <p className="flex items-center gap-1.5 text-xs text-slate-500"><Sticker className="size-3.5" /> {tr('نصيحة: الستيكر الدائري يطلع أحلى على ورق لاصق لامع.', 'Tip: round stickers look best on glossy sticker paper.')}</p>
    </div>
  );
}
