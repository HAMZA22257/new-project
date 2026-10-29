import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { UserPlus, UserCog } from 'lucide-react';
import { Button, Checkbox, EmptyState, ErrorAlert, PageLoader, TextField, cx, useForm } from '../../components/ui.jsx';
import { useI18n } from '../../lib/i18n.jsx';
import { useToast } from '../../lib/toast.jsx';
import { get, patch, post } from '../../lib/api.js';
import { errorMessage } from '../../lib/messages.js';
import { timeAgo } from '../../lib/format.js';
import { usePageTitle } from '../../lib/usePageTitle.js';

export const SCOPE_LABELS = {
  support: ['الدعم والطلبات', 'Support & requests'],
  moderation: ['التقييمات والبلاغات والهويات', 'Reviews, reports & IDs'],
  companies: ['الشركات', 'Companies'],
  finance: ['المدفوعات والباقات والأكواد', 'Payments, plans & codes'],
  content: ['محتوى الموقع والتصنيفات', 'Site content & catalog'],
};

/** مساعدين الإدارة (للصاحب بس): كل واحد يشوف أقسامه بس، وكل شي ينسجّل في سجل العمليات */
export default function AdminAssistants() {
  const { tr, locale } = useI18n();
  usePageTitle(tr('مساعدين الإدارة', 'Admin assistants'));
  const qc = useQueryClient();
  const toast = useToast();
  const { data, isLoading } = useQuery({ queryKey: ['admin-assistants'], queryFn: () => get('/admin/assistants') });
  const [link, setLink] = useState(null);
  const f = useForm({ name: '', email: '', scopes: [] });
  const toggleScope = (list, s) => (list.includes(s) ? list.filter((x) => x !== s) : [...list, s]);
  async function add(e) {
    e.preventDefault();
    const res = await f.submit(() => post('/admin/assistants', f.values));
    if (res?.inviteLink) {
      setLink(res.inviteLink);
      f.setValues({ name: '', email: '', scopes: [] });
      qc.invalidateQueries({ queryKey: ['admin-assistants'] });
    }
  }
  async function update(a, body) {
    try {
      await patch(`/admin/assistants/${a.id}`, body);
      qc.invalidateQueries({ queryKey: ['admin-assistants'] });
    } catch (err) {
      toast.error(errorMessage(err, locale));
    }
  }
  if (isLoading) return <PageLoader />;
  return (
    <div className="space-y-5">
      <section className="panel space-y-4 p-5 sm:p-6">
        <h2 className="flex items-center gap-2 text-lg font-bold"><UserPlus className="size-5 text-brand-600" /> {tr('أضف مساعد', 'Add an assistant')}</h2>
        <p className="text-sm text-slate-600">{tr('يوصله رابط يحط فيه كلمة مروره، ولازم يفعّل التحقق بخطوتين. يشوف بس الأقسام اللي تختارها.', 'They get a link to set a password and must enable 2-step verification. They only see the sections you choose.')}</p>
        <form onSubmit={add} className="grid gap-3 sm:grid-cols-2" noValidate>
          <ErrorAlert error={f.error} className="sm:col-span-2" />
          <TextField label={tr('الاسم', 'Name')} value={f.values.name} onChange={f.set('name')} maxLength={80} />
          <TextField type="email" dir="ltr" label={tr('الإيميل', 'Email')} value={f.values.email} onChange={f.set('email')} error={f.errors.email && tr('الإيميل غلط أو مستخدم', 'Invalid or taken')} />
          <div className="grid gap-2 sm:col-span-2 sm:grid-cols-2">
            {Object.entries(SCOPE_LABELS).map(([k, [ar, en]]) => (
              <Checkbox key={k} label={tr(ar, en)} checked={f.values.scopes.includes(k)} onChange={() => f.setValues((s) => ({ ...s, scopes: toggleScope(s.scopes, k) }))} />
            ))}
          </div>
          <Button type="submit" loading={f.submitting} disabled={!f.values.name.trim() || !f.values.email.trim() || !f.values.scopes.length} className="sm:col-span-2 sm:justify-self-start">{tr('أضف وأرسل الدعوة', 'Add & send invite')}</Button>
        </form>
        {link && <p className="break-all rounded-2xl bg-[var(--mist)] p-3 text-sm" dir="ltr">{link}</p>}
      </section>
      {data?.assistants.length ? (
        <ul className="space-y-3">
          {data.assistants.map((a) => (
            <li key={a.id} className={cx('panel p-4', a.status !== 'active' && 'opacity-60')}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-bold">{a.name} <span className="text-sm font-normal text-slate-500" dir="ltr">{a.email}</span></p>
                <span className="text-xs text-slate-500">{a.lastLoginAt ? tr(`آخر دخول ${timeAgo(a.lastLoginAt, locale)}`, `Last seen ${timeAgo(a.lastLoginAt, locale)}`) : tr('ما دخل للحين', 'Not signed in yet')}{!a.mfa && tr(' · ما فعّل التحقق بخطوتين', ' · 2FA not set')}</span>
              </div>
              <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
                {Object.entries(SCOPE_LABELS).map(([k, [ar, en]]) => (
                  <Checkbox key={k} label={tr(ar, en)} checked={a.scopes.includes(k)} onChange={() => { const next = toggleScope(a.scopes, k); if (next.length) update(a, { scopes: next }); }} />
                ))}
              </div>
              <Button size="sm" variant="ghost" className="mt-2" onClick={() => update(a, { active: a.status !== 'active' })}>{a.status === 'active' ? tr('وقّف حسابه', 'Suspend') : tr('رجّع حسابه', 'Reactivate')}</Button>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState icon={UserCog} title={tr('ما عندك مساعدين للحين', 'No assistants yet')} description={tr('لما يكبر الشغل، أضف مساعد للدعم أو مراجعة التقييمات أو المدفوعات.', 'As you grow, add help for support, reviews or payments.')} />
      )}
    </div>
  );
}
