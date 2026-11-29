import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ShieldAlert } from 'lucide-react';
import { Badge, PageLoader } from '../../components/ui.jsx';
import { useI18n } from '../../lib/i18n.jsx';
import { get } from '../../lib/api.js';
import { formatDate } from '../../lib/format.js';
import { usePageTitle } from '../../lib/usePageTitle.js';

function Group({ title, hint, rows }) {
  const { tr, locale } = useI18n();
  return (
    <section className="panel space-y-3 p-5 sm:p-6">
      <div>
        <h2 className="font-sans text-lg font-bold">{title} <Badge tone={rows.length ? 'amber' : 'green'}>{rows.length}</Badge></h2>
        <p className="mt-1 text-sm text-slate-500">{hint}</p>
      </div>
      {rows.length ? (
        <ul className="divide-y divide-[var(--line)] rounded-2xl ring-1 ring-[var(--line)]">
          {rows.map((r) => (
            <li key={r.key} className="space-y-1.5 px-4 py-3">
              <bdi dir="ltr" className="font-mono text-sm font-bold">{r.key}</bdi>
              <ul className="flex flex-wrap gap-2 text-sm">
                {r.users.map((u) => (
                  <li key={u.id}>
                    <Link to={`/admin/users/${u.id}`} className="link">{u.name}</Link>
                    <span className="text-slate-500"> · {u.role === 'company' ? tr('شركة', 'company') : tr('عميل', 'customer')} · {formatDate(u.createdAt, locale)}</span>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-slate-500">{tr('ما فيه شي مشبوه هنا 👍', 'Nothing suspicious here 👍')}</p>
      )}
    </section>
  );
}

/** تنبيهات الاحتيال: حسابات كثيرة بنفس الجوال أو الجهاز، وكود «أول طلب» من نفس الجوال أكثر من مرة */
export default function AdminFraud() {
  const { tr } = useI18n();
  usePageTitle(tr('تنبيهات الاحتيال', 'Fraud signals'));
  const { data, isLoading } = useQuery({ queryKey: ['admin-fraud'], queryFn: () => get('/admin/fraud') });
  if (isLoading || !data) return <PageLoader />;
  return (
    <div className="space-y-6">
      <p className="flex items-start gap-2 text-[0.9375rem] text-slate-600"><ShieldAlert className="mt-0.5 size-5 shrink-0 text-amber-600" /> {tr('هذي إشارات بس، مو دليل: ممكن عائلة وحدة تستخدم نفس الجهاز. راجع الحساب قبل أي إيقاف.', 'These are signals, not proof — a family can share a device. Review before suspending.')}</p>
      <Group title={tr('نفس رقم الجوال لأكثر من حساب', 'One phone, several accounts')} hint={tr('حسابين أو أكثر مسجّلين بنفس الجوال.', 'Two or more accounts with the same phone.')} rows={data.phones} />
      <Group title={tr('نفس الجهاز لـ 3 حسابات أو أكثر', 'One device, 3+ accounts')} hint={tr('حسابات دخلت من نفس المتصفح أو الجوال.', 'Accounts signed in from the same browser or phone.')} rows={data.devices} />
      <Group title={tr('كود «أول طلب» تكرر من نفس الجوال', 'First-order code reused from one phone')} hint={tr('أكثر من حساب بنفس الجوال استخدموا نفس كود الخصم الخاص بأول طلب.', 'Several accounts with one phone used the same first-order code.')} rows={data.coupons} />
    </div>
  );
}
