import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Gift, Share2, Wallet as WalletIcon } from 'lucide-react';
import PageHero from '../../components/PageHero.jsx';
import { Button, ErrorAlert, PageLoader, TextArea, TextField, cx, useForm } from '../../components/ui.jsx';
import { useI18n } from '../../lib/i18n.jsx';
import { useAuth } from '../../lib/auth.jsx';
import { useToast } from '../../lib/toast.jsx';
import { get, post } from '../../lib/api.js';
import { formatDate, formatNumber, formatPrice } from '../../lib/format.js';
import { shareLink } from '../../lib/share.js';
import { usePageTitle } from '../../lib/usePageTitle.js';
import { useNavigate } from 'react-router-dom';

const REASONS = { gift: ['هدية', 'Gift'], payment: ['دفع طلب', 'Payment'], refund: ['رجع لك', 'Returned'] };

/** حسابي: رصيد فزعة — إدخال كود هدية، الحركات، والهدايا اللي اشتريتها */
export function WalletPage() {
  const { tr, locale } = useI18n();
  usePageTitle(tr('رصيدي', 'My balance'));
  const qc = useQueryClient();
  const toast = useToast();
  const params = new URLSearchParams(window.location.search);
  const f = useForm({ code: params.get('code') || '' });
  const synced = useRef(false);
  const { data } = useQuery({ queryKey: ['wallet'], queryFn: () => get('/me/wallet') });
  useEffect(() => {
    if (synced.current || !params.get('gift')) return;
    synced.current = true;
    post('/me/gifts/sync').then(() => qc.invalidateQueries({ queryKey: ['wallet'] })).catch(() => {});
  }, [qc]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!data) return <PageLoader />;
  async function redeem(e) {
    e.preventDefault();
    const res = await f.submit(() => post('/me/wallet/redeem', { code: f.values.code }));
    if (res) {
      toast.success(tr(`انضاف لرصيدك ${formatPrice(res.amount, locale)} 🎁`, `${formatPrice(res.amount, locale)} added 🎁`));
      f.setValues({ code: '' });
      qc.invalidateQueries({ queryKey: ['wallet'] });
    }
  }
  return (
    <div className="space-y-5">
      <section className="deep relative overflow-hidden rounded-[28px] p-6 sm:p-8">
        <div className="deep-lines" aria-hidden="true" />
        <div className="relative flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="flex items-center gap-2 text-white/80"><WalletIcon className="size-5" /> {tr('رصيدك في فزعة', 'Your Fazaa balance')}</p>
            <p className="mt-1 text-4xl font-extrabold tabular-nums">{formatPrice(data.balance, locale)}</p>
            <p className="mt-1 text-sm text-white/70">{tr('ينخصم لحاله لما تدفع أي طلب عن طريق فزعة (تختاره في صفحة الدفع).', 'Used when you pay any request via Fazaa (choose it at checkout).')}</p>
          </div>
          <Button variant="white" to="/gift"><Gift className="size-4.5" /> {tr('أهدِ رصيد لأحد', 'Gift a balance')}</Button>
        </div>
      </section>
      <section className="panel p-5 sm:p-6">
        <h2 className="font-bold">{tr('عندك كود هدية؟', 'Have a gift code?')}</h2>
        <form onSubmit={redeem} className="mt-3 flex flex-wrap items-end gap-2" noValidate>
          <ErrorAlert error={f.error} className="w-full" />
          <TextField className="min-w-56 flex-1" dir="ltr" label={tr('الكود', 'Code')} value={f.values.code} onChange={f.set('code')} placeholder="FZ…" />
          <Button type="submit" loading={f.submitting} disabled={f.values.code.trim().length < 6}>{tr('أضف لرصيدي', 'Add to balance')}</Button>
        </form>
      </section>
      {data.ledger.length > 0 && (
        <section className="panel p-5 sm:p-6">
          <h2 className="font-bold">{tr('الحركات', 'Activity')}</h2>
          <ul className="mt-2 divide-y divide-[var(--line)] text-sm">
            {data.ledger.map((x) => (
              <li key={x.id} className="flex justify-between py-2.5">
                <span>{tr(...REASONS[x.reason])} <span className="text-slate-500">· {formatDate(x.createdAt, locale)}</span></span>
                <b className={cx('tabular-nums', x.amount > 0 ? 'text-brand-700' : 'text-slate-700')}>{x.amount > 0 ? '+' : ''}{formatPrice(x.amount, locale)}</b>
              </li>
            ))}
          </ul>
        </section>
      )}
      {data.gifts.length > 0 && (
        <section className="panel p-5 sm:p-6">
          <h2 className="font-bold">{tr('هدايا اشتريتها', 'Gifts you bought')}</h2>
          <ul className="mt-2 space-y-2 text-sm">
            {data.gifts.map((g) => (
              <li key={g.ref} className="flex flex-wrap items-center gap-2 rounded-2xl bg-[var(--mist)] px-3.5 py-2.5">
                <span className="font-semibold">{g.recipientName} · {formatPrice(g.amount, locale)}</span>
                <span className="text-slate-500">{{ pending: tr('ينتظر الدفع', 'Pending'), paid: tr('جاهزة', 'Ready'), redeemed: tr('انستخدمت ✓', 'Redeemed ✓'), expired: tr('انتهت', 'Expired'), cancelled: tr('ملغاة', 'Cancelled') }[g.status]}</span>
                {g.code && (
                  <>
                    <code dir="ltr" className="rounded-lg bg-white px-2 py-0.5 font-bold tracking-wider">{g.code}</code>
                    <button type="button" className="link inline-flex items-center gap-1" onClick={async () => { const done = await shareLink({ title: tr('هدية من فزعة', 'A Fazaa gift'), text: tr(`أهديتك رصيد ${formatNumber(g.amount, locale)} ريال في فزعة 🎁 الكود: ${g.code}`, `A ${g.amount} SAR Fazaa gift for you 🎁 code: ${g.code}`), url: `/account/wallet?code=${g.code}` }); if (done === 'copied') toast.success(tr('نسخنا الرسالة والكود', 'Copied')); else if (done === 'failed') toast.error(tr('ما قدرنا ننسخ — انسخ الرابط من شريط المتصفح', "Couldn't copy — copy the link from the address bar")); }}><Share2 className="size-4" /> {tr('أرسلها', 'Send')}</button>
                  </>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/** "أهدِ خدمة": شراء بطاقة هدية (رصيد في فزعة) لأحد */
export function GiftPage() {
  const { tr, locale } = useI18n();
  usePageTitle(tr('أهدِ خدمة', 'Gift a service'));
  const { user } = useAuth();
  const navigate = useNavigate();
  const [amount, setAmount] = useState(100);
  const f = useForm({ recipientName: '', recipientEmail: '', message: '' });
  async function buy(e) {
    e.preventDefault();
    if (!user) return navigate(`/login?next=${encodeURIComponent('/gift')}`);
    const res = await f.submit(() => post('/me/gifts/checkout', { amount, recipientName: f.values.recipientName, recipientEmail: f.values.recipientEmail || undefined, message: f.values.message || undefined }));
    if (res?.url) window.location.assign(res.url);
  }
  return (
    <>
      <PageHero title={tr('أهدِ خدمة', 'Gift a service')} subtitle={tr('رصيد في فزعة لأهلك أو ربعك — يستخدمونه في صيانة المكيفات، السباكة، التنظيف، السيارات وأي خدمة ثانية. صالح سنة.', 'Fazaa credit for family or friends — for AC, plumbing, cleaning, cars and more. Valid for a year.')} />
      <div className="container-page max-w-2xl py-8">
        <form onSubmit={buy} className="panel space-y-4 p-5 sm:p-6" noValidate>
          <ErrorAlert error={f.error} />
          <div>
            <p className="mb-2 text-sm font-semibold">{tr('قيمة الهدية', 'Gift amount')}</p>
            <div className="flex flex-wrap gap-2">
              {[50, 100, 200, 500].map((a) => (
                <button key={a} type="button" onClick={() => setAmount(a)} className={cx('rounded-2xl px-4 py-2.5 text-lg font-extrabold tabular-nums ring-1 transition', amount === a ? 'bg-brand-600 text-white ring-brand-600' : 'bg-[var(--surface)] ring-[var(--line)] hover:ring-brand-300')}>{formatPrice(a, locale)}</button>
              ))}
            </div>
          </div>
          <TextField label={tr('اسم اللي بتهديه', 'Recipient name')} value={f.values.recipientName} onChange={f.set('recipientName')} maxLength={60} required />
          <TextField type="email" dir="ltr" label={tr('إيميله (اختياري — نرسل له الكود)', 'Their email (optional — we’ll send the code)')} value={f.values.recipientEmail} onChange={f.set('recipientEmail')} />
          <TextArea label={tr('رسالة (اختياري)', 'Message (optional)')} rows={3} maxLength={300} value={f.values.message} onChange={f.set('message')} placeholder={tr('مثلًا: عشان مكيفات البيت قبل الصيف ❤️', 'e.g. For the home ACs before summer ❤️')} />
          <Button type="submit" loading={f.submitting} disabled={f.values.recipientName.trim().length < 2}><Gift className="size-4.5" /> {tr(`ادفع ${formatPrice(amount, locale)}`, `Pay ${formatPrice(amount, locale)}`)}</Button>
          <p className="text-xs text-slate-500">{tr('بعد الدفع يطلع لك الكود في «رصيدي» وتقدر ترسله بنفسك.', 'After paying, the code appears in My balance so you can send it yourself.')}</p>
        </form>
      </div>
    </>
  );
}
