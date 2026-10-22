import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Code2, Copy, Gift, MessageCircle, Printer, QrCode, Share2, Sticker, Users } from 'lucide-react';
import { Wordmark } from '../../components/Logo.jsx';
import { Alert, Avatar, Button, PageLoader, Segmented, StatCard, cx } from '../../components/ui.jsx';
import { useI18n } from '../../lib/i18n.jsx';
import { useToast } from '../../lib/toast.jsx';
import { get } from '../../lib/api.js';
import { formatNumber, whatsappHref } from '../../lib/format.js';
import { usePageTitle } from '../../lib/usePageTitle.js';

function useCopy() {
  const { tr } = useI18n();
  const toast = useToast();
  return async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(tr('انسخ', 'Copied'));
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
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        {/* بوستر A4 */}
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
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
              <div className="rounded-[18px] bg-white p-[4%] shadow-[0_10px_30px_-12px_rgb(15_155_90/0.45)] ring-4 ring-[#12b76a]">
                <img src={qr} alt={tr('كود QR لصفحة الشركة', 'QR code to the company page')} className="aspect-square w-40" />
              </div>
              <div>
                <p className="text-[1.6rem] font-black text-[#0f9b5a]">{tr('اطلبنا على فزعة', 'Book us on Fazaa')}</p>
                <p className="mt-1 text-sm text-slate-600">{tr('امسح الكود: شوف تقييماتنا وأسعارنا واطلب الخدمة', 'Scan to see our reviews and prices and book')}</p>
              </div>
            </div>
          </div>
        </section>
        <div className="space-y-6">
          {/* ستيكر دائري */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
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
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-bold">{tr('ستيكر للسيارة', 'Car sticker')}</h3>
              <Button size="sm" variant="secondary" onClick={() => printDesign('car')}><Printer className="size-4" /> {tr('اطبع', 'Print')}</Button>
            </div>
            <div data-design="car" className="print-design mx-auto flex w-full max-w-md items-center gap-4 rounded-[22px] bg-white p-4 text-ink-700 shadow-[var(--shadow-card)] ring-4 ring-[#12b76a]">
              <img src={qr} alt="" className="aspect-square w-24 shrink-0" />
              <div className="min-w-0">
                <p className="truncate text-lg font-extrabold">{company.name}</p>
                <p className="text-xl font-black text-[#0f9b5a]">{tr('اطلبنا على فزعة', 'Book us on Fazaa')}</p>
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
      <p className="text-[15px] text-slate-600">{tr('حط هذا الكود في موقع شركتك (أو أرسله لمبرمج موقعك): يطلع كارت فيه تقييمك في فزعة وزر "اطلب على فزعة"، ويتحدث لوحده مع كل تقييم جديد.', 'Add this code to your website: a card with your Fazaa rating and a “Book on Fazaa” button that updates with every new review.')}</p>
      <Segmented value={theme} onChange={setTheme} options={[{ value: 'light', label: tr('فاتح', 'Light') }, { value: 'dark', label: tr('داكن', 'Dark') }]} />
      <div className={cx('rounded-[22px] p-6 ring-1 ring-[var(--line)]', theme === 'dark' ? 'bg-[#0d1512]' : 'bg-[var(--mist)]')}>
        <iframe src={src} title={tr('معاينة الويدجت', 'Widget preview')} width="420" height="96" className="mx-auto block max-w-full border-0" loading="lazy" />
      </div>
      <div>
        <p className="label">{tr('الكود', 'Code')}</p>
        <pre className="overflow-x-auto rounded-2xl bg-slate-900 p-4 text-xs leading-relaxed text-emerald-200" dir="ltr">{code}</pre>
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
      <div className="flex items-start gap-4 rounded-[24px] bg-linear-to-br from-[#e7f8ef] to-[color-mix(in_oklab,var(--sun)_18%,white)] p-5 ring-1 ring-brand-100">
        <span className="service-icon tone-1 size-12!"><Gift className="size-6" /></span>
        <div>
          <h3 className="text-lg font-bold">{tr(`ادعُ شركة، وخذوا الاثنين ${formatNumber(r.days, locale)} يوم Pro ببلاش`, `Invite a business — you both get ${r.days} days of Pro`)}</h3>
          <p className="text-[15px] text-slate-700">{tr('أي شركة تسجل من رابطك، أول ما تتوثّق تاخذ هي وأنت المكافأة تلقائيًا.', 'When a business you invite gets verified, you both get the reward automatically.')}</p>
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

/** "انشر شركتك": بوستر وستيكر QR للطباعة، ويدجت لموقع الشركة، وبرنامج الدعوة */
export default function CompanyGrow() {
  const { tr, locale } = useI18n();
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
            { value: 'referral', label: tr('ادعُ شركة', 'Invite a business') },
          ]}
        />
        <span className="flex items-center gap-3 text-sm text-slate-500">
          <span className="inline-flex items-center gap-1"><QrCode className="size-4" /> {tr(`${formatNumber(data.stats.qr, locale)} مسح`, `${data.stats.qr} scans`)}</span>
          <span className="inline-flex items-center gap-1"><Code2 className="size-4" /> {tr(`${formatNumber(data.stats.widget, locale)} ظهور للويدجت`, `${data.stats.widget} widget views`)}</span>
        </span>
      </div>
      {!data.verified && <Alert tone="warning">{tr('صفحتك ما تطلع للناس لين تتوثّق الشركة — تقدر تجهز وتطبع من الحين.', 'Your page goes public once verified — you can prepare and print now.')}</Alert>}
      <section className="panel p-5 sm:p-6">
        {tab === 'qr' && mine?.company && <QrDesigns company={mine.company} />}
        {tab === 'widget' && <Widget g={data} />}
        {tab === 'referral' && <Referral g={data} />}
      </section>
      <p className="flex items-center gap-1.5 text-xs text-slate-500"><Sticker className="size-3.5" /> {tr('نصيحة: الستيكر الدائري يطلع أحلى على ورق لاصق لامع.', 'Tip: round stickers look best on glossy sticker paper.')}</p>
    </div>
  );
}
