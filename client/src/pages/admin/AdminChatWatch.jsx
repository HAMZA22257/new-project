import { Link } from 'react-router-dom';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bot, MessageSquareWarning, ShieldCheck } from 'lucide-react';
import { Badge, Button, PageLoader } from '../../components/ui.jsx';
import { useI18n } from '../../lib/i18n.jsx';
import { useToast } from '../../lib/toast.jsx';
import { get, post } from '../../lib/api.js';
import { errorMessage } from '../../lib/messages.js';
import { timeAgo } from '../../lib/format.js';
import { usePageTitle } from '../../lib/usePageTitle.js';

const KIND = {
  contact_attempt: ['محاولة إرسال رقم/تواصل', 'Contact details attempt'],
  off_platform: ['اتفاق أو دفع برا فزعة', 'Off-platform deal/payment'],
  fraud: ['احتيال', 'Fraud'],
  abuse: ['إساءة', 'Abuse'],
  harassment: ['تحرش أو تهديد', 'Harassment'],
};
const TONE = { high: 'red', medium: 'amber', low: 'slate' };

/** مراقبة المحادثات: كل شي تلقائي (منع، إخفاء، تنبيه داخل المحادثة، إيقاف 24 ساعة بعد التكرار) — هنا للاطلاع بس */
export default function AdminChatWatch() {
  const { tr, locale } = useI18n();
  usePageTitle(tr('مراقبة المحادثات', 'Chat watch'));
  const qc = useQueryClient();
  const toast = useToast();
  const [all, setAll] = useState(false);
  const key = ['admin-chat-flags', all];
  const { data, isLoading } = useQuery({ queryKey: key, queryFn: () => get(`/admin/chat-flags?all=${all ? 1 : 0}`) });
  const act = async (url) => {
    try {
      await post(url);
      qc.invalidateQueries({ queryKey: ['admin-chat-flags'] });
    } catch (err) {
      toast.error(errorMessage(err, locale));
    }
  };
  if (isLoading || !data) return <PageLoader />;
  return (
    <div className="space-y-5">
      <p className="flex items-start gap-2 text-[0.9375rem] text-slate-600">
        <ShieldCheck className="mt-0.5 size-5 shrink-0 text-brand-600" />
        {tr(
          'الحماية تلقائية بالكامل: الأرقام ووسائل التواصل تنمنع قبل ما توصل (حتى لو مقسومة على كذا رسالة أو منطوقة في بصمة)، والذكاء الاصطناعي يخفي المحاولات الملتوية ويكتب تنبيه «مساعد فزعة» داخل المحادثة، و5 محاولات في يوم = إيقاف المحادثة 24 ساعة. تقدر تكتب للطرفين باسم «فريق فزعة» من صفحة الطلب.',
          'Protection is fully automatic: contact details are blocked before delivery (even split across messages or spoken in voice notes), AI hides subtle attempts and posts a “Fazaa assistant” notice in the chat, and 5 attempts a day pause the chat for 24 hours. You can write to both sides as “Fazaa team” from the request page.'
        )}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <Badge tone={data.open ? 'amber' : 'green'}>{tr(`${data.open} تنبيه جديد`, `${data.open} new`)}</Badge>
        <Badge tone={data.muted ? 'red' : 'green'}>{tr(`${data.muted} موقوف عن المحادثة`, `${data.muted} paused`)}</Badge>
        <button type="button" onClick={() => setAll((v) => !v)} className="link text-sm">
          {all ? tr('الجديد بس', 'New only') : tr('عرض الكل', 'Show all')}
        </button>
      </div>
      {data.suspects?.length > 0 && (
        <section className="panel space-y-2 p-5">
          <h2 className="font-sans text-lg font-bold">{tr('شركات يُشتبه تكمّل برا فزعة', 'Companies likely finishing outside Fazaa')}</h2>
          <p className="text-sm text-slate-500">{tr('آخر 60 يوم: طلبات انقبلت ثم انلغت بدون دفع داخل فزعة، أو مخالفات متكررة. إشارة بس، مو دليل.', 'Last 60 days: accepted requests cancelled without in-app payment, or repeated violations. A signal, not proof.')}</p>
          <ul className="divide-y divide-[var(--line)] text-sm">
            {data.suspects.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                <Link to={`/admin/companies/${s.id}`} className="link font-semibold">{s.name}</Link>
                <span className="text-slate-500">{tr(`${s.dropped} من ${s.accepted} مقبول انلغى بدون دفع · ${s.completed} مكتمل · ${s.flags} مخالفة`, `${s.dropped}/${s.accepted} accepted dropped unpaid · ${s.completed} completed · ${s.flags} flags`)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className="panel p-0">
        {data.flags.length ? (
          <ul className="divide-y divide-[var(--line)]">
            {data.flags.map((f) => (
              <li key={f.id} className="space-y-1.5 px-5 py-4">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <Badge tone={TONE[f.severity]}>{tr(...(KIND[f.kind] || [f.kind, f.kind]))}</Badge>
                  {f.source === 'report' && <Badge tone="purple">{tr('بلاغ', 'Report')}</Badge>}
                  {f.source === 'ai' && (
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-brand-700"><Bot className="size-3.5" /> {tr('الذكاء الاصطناعي', 'AI')}</span>
                  )}
                  {f.user && <Link to={`/admin/users/${f.user.id}`} className="link font-semibold">{f.user.name}</Link>}
                  {f.user && <span className="text-slate-500">· {f.user.role === 'company' ? tr('شركة', 'company') : f.user.role === 'customer' ? tr('عميل', 'customer') : f.user.role}</span>}
                  {f.ref && <Link to={`/admin/requests/${f.ref}`} className="link font-mono" dir="ltr">{f.ref}</Link>}
                  <span className="text-slate-500">· {timeAgo(f.createdAt, locale)}</span>
                </div>
                {f.excerpt && <p className="rounded-xl bg-[var(--mist)] px-3 py-2 text-[0.9375rem]"><bdi>{f.excerpt}</bdi></p>}
                {f.reason && <p className="text-sm text-slate-600">{f.reason}</p>}
                <div className="flex flex-wrap gap-2">
                  {!f.reviewed && <Button size="sm" variant="secondary" onClick={() => act(`/admin/chat-flags/${f.id}/reviewed`)}>{tr('تمت المراجعة', 'Mark reviewed')}</Button>}
                  {f.user?.mutedUntil && <Button size="sm" variant="secondary" onClick={() => act(`/admin/chat-flags/users/${f.user.id}/unmute`)}>{tr('رجّع له المحادثة', 'Unpause chat')}</Button>}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="flex items-center gap-2 p-6 text-sm text-slate-500"><MessageSquareWarning className="size-5" /> {tr('ما فيه محاولات مشبوهة 👍', 'No suspicious attempts 👍')}</p>
        )}
      </section>
    </div>
  );
}
