import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, HardHat, Link2, MessageCircle, Star, Trash2, UserPlus } from 'lucide-react';
import { Alert, Button, ConfirmModal, EmptyState, ErrorAlert, Modal, PageLoader, TextField, cx, useForm, Checkbox } from '../../components/ui.jsx';
import PhoneField from '../../components/PhoneField.jsx';
import { useI18n } from '../../lib/i18n.jsx';
import { useToast } from '../../lib/toast.jsx';
import { del, get, post, patch } from '../../lib/api.js';
import { errorMessage } from '../../lib/messages.js';
import { arCount, arPlural, formatNumber, timeAgo, whatsappHref } from '../../lib/format.js';
import { usePageTitle } from '../../lib/usePageTitle.js';
import { IdentityBadge } from '../../components/Identity.jsx';
import { TeamStatement } from '../../components/TeamPay.jsx';

/** رابط الدعوة: ينسخ أو ينرسل واتساب للفني (لو الإيميل ما وصله) */
function InviteLink({ link, name, phone }) {
  const { tr } = useI18n();
  const toast = useToast();
  const text = tr(`هلا ${name}، فعّل حسابك كفني في فزعة من هذا الرابط: ${link}`, `Hi ${name}, activate your Fazaa technician account: ${link}`);
  return (
    <div className="space-y-3 rounded-[20px] bg-brand-50 p-4 ring-1 ring-brand-100">
      <p className="text-[0.9375rem] text-slate-700">{tr('أرسلنا الدعوة على إيميله. وتقدر ترسل له الرابط بنفسك (صالح 7 أيام):', 'We emailed the invite. You can also send the link yourself (valid 7 days):')}</p>
      <p className="break-all rounded-xl bg-[var(--surface)] p-3 font-mono text-xs ring-1 ring-[var(--line)]" dir="ltr">{link}</p>
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="secondary"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(link);
              toast.success(tr('نسخنا الرابط', 'Link copied'));
            } catch {
              toast.error(tr('ما قدرنا ننسخ — انسخه يدويًا', 'Copy it manually'));
            }
          }}
        >
          <Copy className="size-4" /> {tr('انسخ الرابط', 'Copy link')}
        </Button>
        {phone && (
          <Button size="sm" variant="whatsapp" href={whatsappHref(phone, text)} target="_blank" rel="noopener noreferrer">
            <MessageCircle className="size-4" /> {tr('أرسله واتساب', 'Send on WhatsApp')}
          </Button>
        )}
      </div>
    </div>
  );
}

function AddMember({ onClose, onAdded }) {
  const { tr } = useI18n();
  const f = useForm({ name: '', email: '', phone: '', title: '' });
  const [invite, setInvite] = useState(null);
  async function submit(e) {
    e.preventDefault();
    const res = await f.submit((v) => post('/company/team', { name: v.name, email: v.email, phone: v.phone || null, title: v.title || null }));
    if (res?.team) {
      onAdded(res);
      setInvite({ link: res.inviteLink, name: f.values.name, phone: f.values.phone });
    }
  }
  return (
    <Modal
      open
      onClose={onClose}
      title={invite ? tr('انضاف الفني', 'Technician added') : tr('أضف فني', 'Add a technician')}
      footer={
        invite ? (
          <Button onClick={onClose}>{tr('تمام', 'Done')}</Button>
        ) : (
          <>
            <Button variant="secondary" onClick={onClose}>{tr('إلغاء', 'Cancel')}</Button>
            <Button type="submit" form="member-form" loading={f.submitting}>{tr('أضف وأرسل الدعوة', 'Add & send invite')}</Button>
          </>
        )
      }
    >
      {invite ? (
        <InviteLink link={invite.link} name={invite.name} phone={invite.phone} />
      ) : (
        <form id="member-form" onSubmit={submit} className="space-y-4" noValidate>
          <ErrorAlert error={f.error} />
          <TextField label={tr('اسم الفني', 'Name')} required maxLength={80} value={f.values.name} onChange={f.set('name')} error={f.errors.name} />
          <TextField label={tr('إيميله', 'Email')} type="email" dir="ltr" required value={f.values.email} onChange={f.set('email')} error={f.errors.email} hint={tr('يدخل فيه حسابه — لازم يكون إيميل خاص فيه.', 'Used to sign in — must be their own email.')} />
          <PhoneField label={tr('جواله (اختياري)', 'Mobile (optional)')} value={f.values.phone} onChange={f.set('phone')} error={f.errors.phone} />
          <TextField label={tr('تخصصه (اختياري)', 'Speciality (optional)')} placeholder={tr('مثلًا: فني تكييف', 'e.g. AC technician')} maxLength={60} value={f.values.title} onChange={f.set('title')} error={f.errors.title} />
        </form>
      )}
    </Modal>
  );
}

/** فريق الشركة: حسابات للفنيين، كل فني يشوف الطلبات اللي توزعها عليه بس */
/** توزيع الطلبات تلقائيًا: لما تقبل طلب يروح للفني اللي شغله أقل */
function AutoAssign() {
  const { tr, locale } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const { data } = useQuery({ queryKey: ['my-company'], queryFn: () => get('/company') });
  const on = !!data?.company?.autoAssign;
  async function toggle(e) {
    try {
      await patch('/company', { autoAssign: e.target.checked });
      qc.invalidateQueries({ queryKey: ['my-company'] });
    } catch (err) {
      toast.error(errorMessage(err, locale));
    }
  }
  if (!data) return null;
  return (
    <section className="panel p-5">
      <Checkbox checked={on} onChange={toggle} label={tr('وزّع الطلبات على الفنيين تلقائيًا', 'Assign requests to technicians automatically')} description={tr('لما تقبل طلب، يروح على طول للفني اللي عنده شغل أقل (وبعدين اللي صار له أطول وقت بدون طلب). تقدر تغيّره من صفحة الطلب.', 'When you accept a request it goes to the technician with the fewest open jobs. You can still change it on the request page.')} />
    </section>
  );
}

export default function CompanyTeam() {
  const { tr, locale } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  usePageTitle(tr('الفريق', 'Team'));
  const { data, isLoading } = useQuery({ queryKey: ['company-team'], queryFn: () => get('/company/team') });
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState(null);
  const [invite, setInvite] = useState(null);
  if (isLoading) return <PageLoader />;
  const team = data?.team || [];
  const full = team.length >= (data?.max || 10);

  async function resend(m) {
    try {
      const res = await post(`/company/team/${m.userId}/invite`);
      if (!res.inviteLink) return toast.success(tr('أرسلنا له رابط تغيير كلمة المرور على بريده', 'We emailed them a password reset link'));
      setInvite({ link: res.inviteLink, name: m.name, phone: m.phone });
    } catch (err) {
      toast.error(errorMessage(err, locale));
    }
  }

  return (
    <div className="space-y-5">
      <section className="panel flex flex-wrap items-center gap-4 p-5 sm:p-6">
        <span className="service-icon tone-0 size-12!"><HardHat className="size-6" /></span>
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-bold">{tr('فريقك من الفنيين', 'Your technicians')}</h2>
          <p className="text-[0.9375rem] text-slate-600">{tr('أضف فنيينك، ووزّع الطلبات عليهم من صفحة كل طلب. كل فني يشوف طلباته بس، ويبلّغ العميل إنه في الطريق ويراسله.', 'Add your technicians and assign requests from each request page. Each sees only their jobs and can message the customer.')}</p>
        </div>
        <Button onClick={() => setAdding(true)} disabled={full}><UserPlus className="size-4.5" /> {tr('أضف فني', 'Add technician')}</Button>
      </section>
      <AutoAssign />
      {full && <Alert tone="info">{tr(`وصلت حد باقتك (${data.max === 1 ? 'فني واحد' : `${formatNumber(data.max, locale)} ${data.max === 2 ? 'فنيين' : arCount(data.max, 'فني', 'فنيين')}`}). رقّ باقتك عشان تضيف أكثر.`, `You reached your plan’s limit (${data.max} technician${data.max === 1 ? '' : 's'}). Upgrade to add more.`)}</Alert>}
      {team.length ? (
        <ul className="grid gap-3 sm:grid-cols-2">
          {team.map((m) => (
            <li key={m.userId} className="panel flex items-start gap-3 p-4">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-brand-50 font-bold text-brand-700">{m.name.slice(0, 1)}</span>
              <div className="min-w-0 flex-1">
                <p className="font-bold">{m.name}</p>
                <p className="truncate text-sm text-slate-500" dir="ltr">{m.email}</p>
                <div className="mt-1.5 flex flex-wrap gap-1.5 text-xs">
                  {m.title && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-700">{m.title}</span>}
                  <span className={cx('rounded-full px-2 py-0.5 font-semibold', m.joined ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800')}>
                    {m.joined ? tr('فعّل حسابه', 'Active') : tr('ما فعّل حسابه للحين', 'Invite pending')}
                  </span>
                  {m.identityVerified && <IdentityBadge />}
                  {m.ratingCount > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 font-semibold text-amber-800" title={tr('متوسط تقييم العملاء للطلبات اللي اشتغلها', 'Average customer rating on their jobs')}>
                      <Star className="size-3.5 fill-current" aria-hidden="true" /> {formatNumber(m.rating, locale)} <span className="font-normal">({tr(arPlural(m.ratingCount, { one: 'تقييم واحد', two: 'تقييمين', few: 'تقييمات', many: 'تقييم' }, locale), `${m.ratingCount} reviews`)})</span>
                    </span>
                  )}
                  {m.completedJobs > 0 && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-700">{tr(`${formatNumber(m.completedJobs, locale)} طلب خلّصه`, `${m.completedJobs} jobs done`)}</span>}
                  {m.openJobs > 0 && <span className="rounded-full bg-brand-50 px-2 py-0.5 font-semibold text-brand-800">{tr(`${formatNumber(m.openJobs, locale)} طلب مفتوح`, `${m.openJobs} open jobs`)}</span>}
                  {m.lastLoginAt && <span className="text-slate-500">{tr(`آخر دخول ${timeAgo(m.lastLoginAt, locale)}`, `Last seen ${timeAgo(m.lastLoginAt, locale)}`)}</span>}
                </div>
                {!m.joined && (
                  <button type="button" onClick={() => resend(m)} className="link mt-2 inline-flex items-center gap-1 text-sm"><Link2 className="size-4" /> {tr('رابط دعوة جديد', 'New invite link')}</button>
                )}
              </div>
              <button type="button" onClick={() => setRemoving(m)} className="rounded-full p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600" aria-label={tr(`شيل ${m.name} من الفريق`, `Remove ${m.name}`)}>
                <Trash2 className="size-4.5" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState icon={HardHat} title={tr('ما أضفت فنيين للحين', 'No technicians yet')} description={tr('لو عندك فنيين يطلعون للعملاء، أضفهم هنا ووزّع عليهم الطلبات.', 'If you have technicians who visit customers, add them and assign jobs.')} />
      )}
      {team.length > 0 && <TeamStatement />}
      {adding && <AddMember onClose={() => setAdding(false)} onAdded={(res) => qc.setQueryData(['company-team'], (old) => ({ ...(old || {}), team: res.team }))} />}
      {invite && (
        <Modal open onClose={() => setInvite(null)} title={tr('رابط الدعوة', 'Invite link')} footer={<Button onClick={() => setInvite(null)}>{tr('تمام', 'Done')}</Button>}>
          <InviteLink link={invite.link} name={invite.name} phone={invite.phone} />
        </Modal>
      )}
      <ConfirmModal
        open={!!removing}
        onClose={() => setRemoving(null)}
        title={tr('شيل الفني من الفريق', 'Remove technician')}
        message={tr('بيتوقف حسابه، وطلباته المفتوحة ترجع لك.', 'Their account stops and their open jobs come back to you.')}
        confirmLabel={tr('شيله', 'Remove')}
        onConfirm={async () => {
          try {
            const res = await del(`/company/team/${removing.userId}`);
            qc.setQueryData(['company-team'], (old) => ({ ...(old || {}), team: res.team }));
          } catch (err) {
            toast.error(errorMessage(err, locale));
          }
          setRemoving(null);
        }}
      />
    </div>
  );
}
