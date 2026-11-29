import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Copy, Gift, MessageCircle, } from 'lucide-react';
import { Button } from './ui.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useToast } from '../lib/toast.jsx';
import { get } from '../lib/api.js';
import { formatDate, formatNumber, formatPrice, whatsappHref } from '../lib/format.js';
import { Link } from 'react-router-dom';

const REASONS = {
  request_completed: ['طلب خلص', 'Completed request'],
  review: ['تقييم', 'Review'],
  referral_inviter: ['صديق دعوته', 'Friend you invited'],
  referral_invitee: ['أول طلب (دعوة صديق)', 'First request (invite)'],
  missed_appointment: ['تعويض: الشركة ما وصلت في موعدها', 'Compensation: missed appointment'],
  company_invite: ['ترحيب: جيت عن طريق شركة', 'Welcome: joined via a company'],
  redeem: ['خصم على دفعة', 'Used on a payment'],
  redeem_refund: ['رجعت النقاط', 'Points returned'],
};

/** نقاط فزعة + رابط دعوة الأصدقاء (صفحة حسابي) */
export function LoyaltyCard() {
  const { tr, locale } = useI18n();
  const toast = useToast();
  const [showAll, setShowAll] = useState(false);
  const { data } = useQuery({ queryKey: ['loyalty'], queryFn: () => get('/me/loyalty'), staleTime: 60_000 });
  if (!data) return null;
  const link = `${window.location.origin}/?ref=${data.referral.code}`;
  const r = data.rules;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      toast.success(tr('نسخنا رابط الدعوة', 'Invite link copied'));
    } catch {
      toast.error(tr('ما قدرنا ننسخ — انسخه يدويًا', "Couldn't copy — copy it manually"));
    }
  };
  const history = showAll ? data.history : data.history.slice(0, 4);
  return (
    <section className="grid gap-4 lg:grid-cols-2">
      <div className="panel p-5 sm:p-6">
        <p className="flex items-center gap-2 font-bold"><MessageCircle className="size-5 text-amber-500" /> {tr('نقاط فزعة', 'Fazaa points')}</p>
        <p className="mt-2">
          <b className="text-4xl font-extrabold tabular-nums text-ink-700">{formatNumber(data.balance, locale)}</b>{' '}
          <span className="text-slate-600">{tr('نقطة', 'points')}</span>
          {data.worth > 0 && <span className="ms-2 rounded-full bg-amber-50 px-2.5 py-0.5 text-sm font-semibold text-amber-800">{tr(`تسوى ${formatPrice(data.worth, locale)}`, `Worth ${formatPrice(data.worth, locale)}`)}</span>}
        </p>
        <p className="mt-2 text-sm text-slate-600">
          {tr(
            `+${r.requestCompleted} لكل طلب يخلص وتدفعه عن طريق فزعة، +${r.review} لكل تقييم. كل ${r.block} نقطة = خصم ${r.sarPerBlock} ريال لما تدفع عن طريق فزعة.`,
            `+${r.requestCompleted} per completed request paid via Fazaa, +${r.review} per review. Every ${r.block} points = SAR ${r.sarPerBlock} off when you pay via Fazaa.`
          )}
        </p>
        {data.tier && (
          <p className="mt-3 flex flex-wrap items-center gap-2 text-sm">
            {data.tier.name && <span className={data.tier.name === 'gold' ? 'rounded-full bg-amber-100 px-2.5 py-0.5 font-bold text-amber-900' : 'rounded-full bg-slate-100 px-2.5 py-0.5 font-bold text-slate-700'}>{data.tier.name === 'gold' ? tr('🥇 عميل ذهبي — نقاط ×1.5', '🥇 Gold — 1.5× points') : tr('🥈 عميل فضي — نقاط ×1.25', '🥈 Silver — 1.25× points')}</span>}
            {data.tier.next && <span className="text-slate-600">{tr(`باقي ${data.tier.next.at - data.tier.completed} طلب وتصير ${data.tier.next.name === 'gold' ? 'ذهبي' : 'فضي'}`, `${data.tier.next.at - data.tier.completed} more jobs to ${data.tier.next.name}`)}</span>}
            <Link to="/account/year" className="link ms-auto">{tr('سنتك مع فزعة ←', 'Your year with Fazaa →')}</Link>
          </p>
        )}
        {history.length > 0 && (
          <ul className="mt-4 space-y-1.5 text-sm">
            {history.map((h, i) => (
              <li key={i} className="flex items-center justify-between gap-3">
                <span className="text-slate-700">{tr(...(REASONS[h.reason] || [h.reason, h.reason]))}{h.ref && <span className="ms-1 font-mono text-xs text-slate-500">{h.ref}</span>}</span>
                <span className="flex items-center gap-3">
                  <span className="text-xs text-slate-500">{formatDate(h.createdAt, locale)}</span>
                  <b className={h.points > 0 ? 'tabular-nums text-brand-700' : 'tabular-nums text-slate-600'}>{h.points > 0 ? '+' : ''}{formatNumber(h.points, locale)}</b>
                </span>
              </li>
            ))}
          </ul>
        )}
        {data.history.length > 4 && <button type="button" onClick={() => setShowAll((v) => !v)} className="link mt-2 text-sm">{showAll ? tr('أقل', 'Less') : tr('شوف الكل', 'See all')}</button>}
      </div>
      <div className="panel p-5 sm:p-6">
        <p className="flex items-center gap-2 font-bold"><Gift className="size-5 text-brand-600" /> {tr('ادعُ صديق', 'Invite a friend')}</p>
        <p className="mt-2 text-[0.9375rem] text-slate-600">
          {tr(`لما صديقك يسجّل من رابطك ويخلص أول طلب يدفعه عن طريق فزعة، أنت وهو تاخذون ${formatNumber(r.referral, locale)} نقطة.`, `When a friend signs up with your link and finishes their first request paid via Fazaa, you both get ${r.referral} points.`)}
        </p>
        <p className="mt-3 select-all break-all rounded-xl bg-[var(--mist)] px-3 py-2 text-sm ring-1 ring-[var(--line)]" dir="ltr">{link}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button href={whatsappHref('', tr(`جرّب فزعة — تلقى فيه شركات موثّقة لأي خدمة لبيتك وسيارتك: ${link}`, `Try Fazaa — verified companies for any home or car service: ${link}`))} target="_blank" rel="noopener noreferrer" variant="whatsapp" size="sm">
            <MessageCircle className="size-4" /> {tr('أرسله واتساب', 'Send on WhatsApp')}
          </Button>
          <Button variant="secondary" size="sm" onClick={copy}><Copy className="size-4" /> {tr('انسخ الرابط', 'Copy link')}</Button>
        </div>
        {data.referral.invited > 0 && (
          <p className="mt-3 text-sm text-slate-600">{tr(`سجّل من رابطك ${formatNumber(data.referral.invited, locale)}، و${formatNumber(data.referral.rewarded, locale)} خلّصوا أول طلب.`, `${data.referral.invited} signed up with your link, ${data.referral.rewarded} finished a first request.`)}</p>
        )}
      </div>
    </section>
  );
}
