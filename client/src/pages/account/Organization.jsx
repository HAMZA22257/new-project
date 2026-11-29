import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, Copy, Download, LogOut, MessageCircle, Trash2, UserPlus, Users } from 'lucide-react';
import { Alert, Button, ConfirmModal, EmptyState, ErrorAlert, PageLoader, Pagination, Segmented, TextField, useForm } from '../../components/ui.jsx';
import { RequestStatus } from '../../components/Dashboard.jsx';
import { useI18n } from '../../lib/i18n.jsx';
import { useToast } from '../../lib/toast.jsx';
import { del, downloadFile, get, patch, post } from '../../lib/api.js';
import { errorMessage } from '../../lib/messages.js';
import { formatDate, formatNumber, formatPrice, whatsappHref } from '../../lib/format.js';
import { usePageTitle } from '../../lib/usePageTitle.js';

/*
  حساب المنشأة (B2B): المدير يدعو زملاءه برابط، وكل طلباتهم تنحسب على المنشأة،
  ويشوف المصاريف الشهرية ويصدّر كل الطلبات، والفواتير الضريبية تطلع باسم المنشأة.
*/
export function Organization() {
  const { tr } = useI18n();
  usePageTitle(tr('حساب المنشأة', 'Organization'));
  const { data, isLoading, error } = useQuery({ queryKey: ['org'], queryFn: () => get('/orgs/mine') });
  if (isLoading) return <PageLoader />;
  if (error) return <ErrorAlert error={error} />;
  if (!data.org) return <CreateOrg />;
  return data.org.role === 'admin' ? <OrgAdmin org={data.org} /> : <OrgMember org={data.org} />;
}

function CreateOrg() {
  const { tr } = useI18n();
  const qc = useQueryClient();
  const f = useForm({ name: '', crNumber: '', vatNumber: '' });
  async function submit(e) {
    e.preventDefault();
    const v = f.values;
    const res = await f.submit(() => post('/orgs', { name: v.name, crNumber: v.crNumber || undefined, vatNumber: v.vatNumber || undefined }));
    if (res?.ok) qc.invalidateQueries({ queryKey: ['org'] });
  }
  return (
    <section className="panel max-w-2xl p-6 sm:p-7">
      <h2 className="flex items-center gap-2 text-xl font-bold"><Building2 className="size-6 text-brand-600" /> {tr('حساب منشأة', 'Organization account')}</h2>
      <p className="mt-2 text-[0.9375rem] text-slate-600">
        {tr('عندك مطعم بفروع، مكاتب، مدرسة أو عمارات؟ سوّ حساب منشأة وادعُ زملاءك: كل طلباتهم تنحسب على المنشأة، وتشوف المصاريف كل شهر في مكان واحد، والفواتير الضريبية تطلع باسم المنشأة.', 'Run branches, offices, a school or buildings? Create an organization and invite colleagues: all their requests count under it, you see monthly spending in one place, and tax invoices carry your organization name.')}
      </p>
      <form onSubmit={submit} className="mt-5 space-y-4">
        <ErrorAlert error={f.error} />
        <TextField label={tr('اسم المنشأة', 'Organization name')} value={f.values.name} onChange={f.set('name')} required maxLength={120} />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label={tr('السجل التجاري (اختياري)', 'CR number (optional)')} value={f.values.crNumber} onChange={f.set('crNumber')} inputMode="numeric" maxLength={10} dir="ltr" error={f.errors.crNumber && tr('10 أرقام', '10 digits')} />
          <TextField label={tr('الرقم الضريبي (اختياري)', 'VAT number (optional)')} value={f.values.vatNumber} onChange={f.set('vatNumber')} inputMode="numeric" maxLength={15} dir="ltr" hint={tr('يطلع في الفواتير الضريبية', 'Shown on tax invoices')} error={f.errors.vatNumber && tr('15 رقم يبدأ وينتهي بـ 3', '15 digits starting and ending with 3')} />
        </div>
        <Button type="submit" loading={f.submitting}>{tr('أنشئ حساب المنشأة', 'Create organization')}</Button>
      </form>
    </section>
  );
}

function OrgMember({ org }) {
  const { tr, locale } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const [leaving, setLeaving] = useState(false);
  return (
    <section className="panel max-w-2xl p-6">
      <h2 className="flex items-center gap-2 text-xl font-bold"><Building2 className="size-6 text-brand-600" /> {org.name}</h2>
      <p className="mt-2 text-[0.9375rem] text-slate-600">{tr('أنت عضو في هذي المنشأة: طلباتك تنحسب عليها، ومديرها يشوف قائمة الطلبات والمصاريف.', 'You are a member: your requests count under this organization and its admins see the request list and spending.')}</p>
      <Button variant="ghost" className="mt-4 text-rose-600" onClick={() => setLeaving(true)}><LogOut className="size-4.5" /> {tr('اطلع من المنشأة', 'Leave organization')}</Button>
      <ConfirmModal
        open={leaving}
        onClose={() => setLeaving(false)}
        title={tr('تطلع من المنشأة؟', 'Leave the organization?')}
        message={tr('طلباتك الجاية ما تنحسب عليها. القديمة تبقى في سجلها.', 'Future requests will not count under it. Past ones stay in its records.')}
        confirmLabel={tr('اطلع', 'Leave')}
        onConfirm={async () => {
          try {
            await post('/orgs/leave');
            qc.invalidateQueries({ queryKey: ['org'] });
          } catch (err) {
            toast.error(errorMessage(err, locale));
          }
        }}
      />
    </section>
  );
}

function OrgAdmin({ org }) {
  const { tr, locale } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const [link, setLink] = useState(null);
  const [removing, setRemoving] = useState(null);
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);
  const spend = useQuery({ queryKey: ['org-spend'], queryFn: () => get('/orgs/spend') });
  const reqs = useQuery({ queryKey: ['org-requests', status, page], queryFn: () => get(`/orgs/requests?status=${status}&page=${page}`) });
  const refresh = () => qc.invalidateQueries({ queryKey: ['org'] });
  async function invite() {
    try {
      const res = await post('/orgs/invite');
      setLink(res.link);
      refresh();
    } catch (err) {
      toast.error(errorMessage(err, locale));
    }
  }
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      toast.success(tr('نسخنا الرابط', 'Link copied'));
    } catch {
      toast.error(tr('ما قدرنا ننسخ — انسخه يدويًا', "Couldn't copy — copy it manually"));
    }
  };
  async function exportCsv() {
    try {
      await downloadFile('/orgs/requests.csv');
    } catch (err) {
      toast.error(errorMessage(err, locale));
    }
  }
  const total = (spend.data?.months || []).reduce((s, m) => s + m.spent, 0);

  return (
    <div className="space-y-5">
      <section className="panel p-5 sm:p-6">
        <h2 className="flex items-center gap-2 text-xl font-bold"><Building2 className="size-6 text-brand-600" /> {org.name}</h2>
        <p className="mt-1 text-sm text-slate-500">
          {org.crNumber && tr(`السجل: ${org.crNumber}`, `CR: ${org.crNumber}`)}
          {org.vatNumber && ` · ${tr(`الرقم الضريبي: ${org.vatNumber}`, `VAT: ${org.vatNumber}`)}`}
        </p>
      </section>

      <section className="panel p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="flex items-center gap-2 font-bold"><Users className="size-5 text-brand-600" /> {tr(`الأعضاء (${formatNumber(org.members.length, locale)})`, `Members (${org.members.length})`)}</h3>
          <Button variant="secondary" onClick={invite}><UserPlus className="size-4.5" /> {org.inviteActive ? tr('رابط دعوة جديد', 'New invite link') : tr('ادعُ زميل', 'Invite a colleague')}</Button>
        </div>
        {link && (
          <Alert tone="info" className="mt-3">
            <p className="text-sm">{tr('أرسل هذا الرابط لزملائك (صالح 7 أيام). كل واحد يسجّل حساب عميل ويفتحه:', 'Send this link to colleagues (valid 7 days). Each signs up as a customer and opens it:')}</p>
            <p className="mt-2 select-all break-all rounded-lg bg-[var(--surface)] px-2 py-1.5 text-sm" dir="ltr">{link}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button size="sm" variant="whatsapp" href={whatsappHref('', tr(`انضم لحساب ${org.name} في فزعة: ${link}`, `Join ${org.name} on Fazaa: ${link}`))} target="_blank" rel="noopener noreferrer"><MessageCircle className="size-4" /> {tr('واتساب', 'WhatsApp')}</Button>
              <Button size="sm" variant="secondary" onClick={copy}><Copy className="size-4" /> {tr('انسخ', 'Copy')}</Button>
            </div>
          </Alert>
        )}
        <ul className="mt-4 divide-y divide-[var(--line)]">
          {org.members.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center gap-3 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{m.name} {m.isOwner && <span className="text-xs text-slate-500">({tr('المالك', 'owner')})</span>}</p>
                <p className="truncate text-sm text-slate-500" dir="ltr">{m.email}</p>
              </div>
              <span className="text-sm text-slate-600">{tr(`${formatNumber(m.requests, locale)} طلب`, `${m.requests} requests`)}</span>
              {!m.isOwner && (
                <>
                  <button type="button" className="link text-sm" onClick={async () => { try { await patch(`/orgs/members/${m.id}`, { role: m.role === 'admin' ? 'member' : 'admin' }); refresh(); } catch (err) { toast.error(errorMessage(err, locale)); } }}>
                    {m.role === 'admin' ? tr('شيل الإدارة', 'Remove admin') : tr('خله مدير', 'Make admin')}
                  </button>
                  <button type="button" onClick={() => setRemoving(m)} className="rounded-full p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600" aria-label={tr(`شيل ${m.name}`, `Remove ${m.name}`)}><Trash2 className="size-4.5" /></button>
                </>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section className="panel p-5 sm:p-6">
        <h3 className="font-bold">{tr('المصاريف آخر 12 شهر', 'Spending (last 12 months)')}</h3>
        {spend.data?.months?.length ? (
          <>
            <p className="mt-1 text-2xl font-extrabold tabular-nums text-brand-800">{formatPrice(total, locale)}</p>
            <table className="mt-3 w-full text-sm">
              <thead><tr className="text-slate-500"><th className="py-1.5 text-start">{tr('الشهر', 'Month')}</th><th className="text-center">{tr('الطلبات', 'Requests')}</th><th className="text-center">{tr('المكتملة', 'Completed')}</th><th className="text-end">{tr('المصروف', 'Spent')}</th></tr></thead>
              <tbody>
                {spend.data.months.map((m) => (
                  <tr key={m.month} className="border-t border-[var(--line)]"><td className="py-1.5 font-mono" dir="ltr">{m.month}</td><td className="text-center tabular-nums">{formatNumber(m.requests, locale)}</td><td className="text-center tabular-nums">{formatNumber(m.completed, locale)}</td><td className="text-end font-semibold tabular-nums">{formatPrice(m.spent, locale)}</td></tr>
                ))}
              </tbody>
            </table>
          </>
        ) : <p className="mt-2 text-sm text-slate-500">{tr('ما فيه طلبات للحين.', 'No requests yet.')}</p>}
      </section>

      <section className="panel p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-bold">{tr('كل طلبات المنشأة', 'All organization requests')}</h3>
          <div className="flex flex-wrap items-center gap-2">
            <Segmented value={status} onChange={(v) => { setStatus(v); setPage(1); }} options={[{ value: 'all', label: tr('الكل', 'All') }, { value: 'open', label: tr('مفتوحة', 'Open') }, { value: 'completed', label: tr('مكتملة', 'Completed') }]} />
            <Button size="sm" variant="secondary" onClick={exportCsv}><Download className="size-4" /> CSV</Button>
          </div>
        </div>
        {reqs.isLoading ? <PageLoader /> : reqs.data?.requests.length ? (
          <>
            <ul className="mt-3 divide-y divide-[var(--line)]">
              {reqs.data.requests.map((x) => (
                <li key={x.ref} className="flex flex-wrap items-center gap-3 py-2.5 text-[0.9375rem]">
                  <span className="font-mono text-xs text-slate-500">{x.ref}</span>
                  <span className="min-w-0 flex-1"><b>{tr(x.serviceAr, x.serviceEn || x.serviceAr)}</b> · {x.company}<span className="block text-xs text-slate-500">{x.member} · {formatDate(x.createdAt, locale)}</span></span>
                  {x.amount != null && <span className="font-semibold tabular-nums">{formatPrice(x.amount, locale)}</span>}
                  <RequestStatus status={x.status} />
                </li>
              ))}
            </ul>
            <Pagination page={page} pageSize={reqs.data.pageSize} total={reqs.data.total} onChange={setPage} />
          </>
        ) : <EmptyState icon={Building2} title={tr('ما فيه طلبات', 'No requests')} />}
      </section>

      <ConfirmModal
        open={!!removing}
        onClose={() => setRemoving(null)}
        title={tr(`تشيل ${removing?.name || ''}؟`, `Remove ${removing?.name || ''}?`)}
        message={tr('طلباته الجاية ما تنحسب على المنشأة.', 'Their future requests will not count under the organization.')}
        confirmLabel={tr('شيل', 'Remove')}
        onConfirm={async () => {
          try {
            await del(`/orgs/members/${removing.id}`);
            setRemoving(null);
            refresh();
          } catch (err) {
            toast.error(errorMessage(err, locale));
          }
        }}
      />
    </div>
  );
}

export function JoinOrganization() {
  const { token } = useParams();
  const { tr, locale } = useI18n();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  usePageTitle(tr('انضم لمنشأة', 'Join organization'));
  async function join() {
    setBusy(true);
    try {
      const res = await post('/orgs/join', { token });
      qc.invalidateQueries({ queryKey: ['org'] });
      toast.success(tr(`انضميت لـ ${res.name} 👍`, `You joined ${res.name} 👍`));
      navigate('/account/org');
    } catch (err) {
      toast.error(errorMessage(err, locale));
      setBusy(false);
    }
  }
  return (
    <section className="panel max-w-xl p-6">
      <h2 className="flex items-center gap-2 text-xl font-bold"><Building2 className="size-6 text-brand-600" /> {tr('دعوة لحساب منشأة', 'Organization invite')}</h2>
      <p className="mt-2 text-[0.9375rem] text-slate-600">{tr('لما تنضم، طلباتك الجاية تنحسب على المنشأة ومديرها يشوفها. تقدر تطلع متى ما بغيت.', 'Once you join, your future requests count under the organization and its admins can see them. You can leave anytime.')}</p>
      <Button className="mt-4" onClick={join} loading={busy}>{tr('انضم', 'Join')}</Button>
    </section>
  );
}
