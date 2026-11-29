import { useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { LifeBuoy, Plus, Send } from 'lucide-react';
import { Button, EmptyState, ErrorAlert, Modal, PageLoader, SelectField, TextArea, TextField, cx, useForm } from '../../components/ui.jsx';
import NotFound from '../NotFound.jsx';
import { useI18n } from '../../lib/i18n.jsx';
import { get, post } from '../../lib/api.js';
import { formatDateTime } from '../../lib/format.js';
import { usePageTitle } from '../../lib/usePageTitle.js';

export const SUPPORT_CATEGORIES = { request: ['طلب خدمة', 'A request'], payment: ['دفع أو استرداد', 'Payment or refund'], account: ['حسابي', 'My account'], company: ['شركة أو فني', 'A company or technician'], other: ['شي ثاني', 'Something else'] };
const STATUS = { new: ['وصلتنا — بنرد قريب', 'Received — we’ll reply soon', 'bg-amber-50 text-amber-800'], read: ['قرأناها', 'Read', 'bg-slate-100 text-slate-700'], answered: ['ردّينا عليك', 'Answered', 'bg-emerald-50 text-emerald-800'], archived: ['انقفلت', 'Closed', 'bg-slate-100 text-slate-500'] };

/** "الدعم": محادثاتك مع إدارة فزعة */
export function SupportList() {
  const { tr, locale } = useI18n();
  usePageTitle(tr('الدعم', 'Support'));
  const navigate = useNavigate();
  // جاي من المساعد ("بلّغ عن مشكلة"): البلاغ يفتح معبّى برقم الطلب
  const preset = useLocation().state?.ticket || null;
  const [creating, setCreating] = useState(!!preset);
  const { data } = useQuery({ queryKey: ['support'], queryFn: () => get('/me/support') });
  if (!data) return <PageLoader />;
  return (
    <div className="space-y-4">
      <section className="panel flex flex-wrap items-center gap-4 p-5">
        <span className="service-icon tone-0 size-12!"><LifeBuoy className="size-6" /></span>
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-bold">{tr('الدعم', 'Support')}</h2>
          <p className="text-sm text-slate-600">{tr('عندك مشكلة أو سؤال؟ اكتب لنا هنا ونرد عليك في نفس المكان (وبالإيميل).', 'A problem or question? Write to us here and we reply in the same place (and by email).')}</p>
        </div>
        <Button onClick={() => setCreating(true)}><Plus className="size-4.5" /> {tr('رسالة جديدة', 'New message')}</Button>
      </section>
      {data.tickets.length ? (
        <ul className="space-y-2">
          {data.tickets.map((t) => (
            <li key={t.id}>
              <Link to={`/account/support/${t.id}`} className="panel flex flex-wrap items-center justify-between gap-2 p-4 hover:border-brand-300">
                <span className="min-w-0">
                  <span className="block truncate font-bold">{t.subject}</span>
                  <span className="text-xs text-slate-500">{formatDateTime(t.updatedAt, locale)}</span>
                </span>
                <span className={cx('rounded-full px-2.5 py-1 text-xs font-bold', STATUS[t.status][2])}>{tr(STATUS[t.status][0], STATUS[t.status][1])}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState icon={LifeBuoy} title={tr('ما عندك رسائل', 'No messages yet')} description={tr('لو احتجت شي، إحنا هنا.', 'If you need anything, we’re here.')} />
      )}
      {creating && <NewTicket initial={preset} onClose={() => setCreating(false)} onCreated={(id) => navigate(`/account/support/${id}`)} />}
    </div>
  );
}

function NewTicket({ initial, onClose, onCreated }) {
  const { tr } = useI18n();
  const f = useForm({ category: initial?.category || 'request', subject: initial?.subject || '', message: '', requestRef: initial?.requestRef || '' });
  async function submit(e) {
    e.preventDefault();
    const v = f.values;
    const res = await f.submit(() => post('/me/support', { category: v.category, subject: v.subject, message: v.message, requestRef: v.requestRef.trim().toUpperCase() || undefined }));
    if (res?.id) onCreated(res.id);
  }
  return (
    <Modal open onClose={onClose} title={tr('رسالة للدعم', 'Message support')}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <ErrorAlert error={f.error} />
        <SelectField label={tr('عن وش؟', 'About')} value={f.values.category} onChange={f.set('category')}>
          {Object.entries(SUPPORT_CATEGORIES).map(([k, [ar, en]]) => <option key={k} value={k}>{tr(ar, en)}</option>)}
        </SelectField>
        {['request', 'payment'].includes(f.values.category) && <TextField dir="ltr" label={tr('رقم الطلب (اختياري)', 'Request number (optional)')} value={f.values.requestRef} onChange={f.set('requestRef')} placeholder="SL-XXXXXXXX" maxLength={11} />}
        <TextField label={tr('العنوان', 'Subject')} value={f.values.subject} onChange={f.set('subject')} maxLength={120} required />
        <TextArea label={tr('وش صار؟', 'What happened?')} rows={5} maxLength={3000} value={f.values.message} onChange={f.set('message')} required />
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>{tr('إلغاء', 'Cancel')}</Button>
          <Button type="submit" loading={f.submitting} disabled={f.values.subject.trim().length < 3 || f.values.message.trim().length < 10}><Send className="size-4.5 rtl:-scale-x-100" /> {tr('أرسل', 'Send')}</Button>
        </div>
      </form>
    </Modal>
  );
}

export function SupportThread() {
  const { id } = useParams();
  const { tr, locale } = useI18n();
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery({ queryKey: ['support', id], queryFn: () => get(`/me/support/${id}`) });
  const f = useForm({ body: '' });
  usePageTitle(data?.ticket.subject || tr('الدعم', 'Support'));
  if (isLoading) return <PageLoader />;
  if (error || !data) return <NotFound />;
  const t = data.ticket;
  async function reply(e) {
    e.preventDefault();
    const res = await f.submit(() => post(`/me/support/${id}/reply`, { body: f.values.body }));
    if (res) {
      f.setValues({ body: '' });
      qc.invalidateQueries({ queryKey: ['support'] });
    }
  }
  const bubble = (fromAdmin) => cx('max-w-[85%] rounded-[20px] px-4 py-3', fromAdmin ? 'bg-brand-50 ring-1 ring-brand-100' : 'ms-auto bg-[var(--mist)]');
  return (
    <div className="space-y-4">
      <Link to="/account/support" className="text-sm font-semibold text-brand-700 hover:underline">← {tr('كل الرسائل', 'All messages')}</Link>
      <section className="panel space-y-3 p-5">
        <h2 className="text-lg font-bold">{t.subject}</h2>
        <div className={bubble(false)}>
          <p className="whitespace-pre-line text-[0.9375rem]">{t.message}</p>
          <p className="mt-1 text-xs text-slate-500">{formatDateTime(t.createdAt, locale)}</p>
        </div>
        {data.replies.map((r) => (
          <div key={r.id} className={bubble(r.fromAdmin)}>
            {r.fromAdmin && <p className="mb-0.5 text-xs font-bold text-brand-800">{tr('دعم فزعة', 'Fazaa support')}</p>}
            <p className="whitespace-pre-line text-[0.9375rem]">{r.body}</p>
            <p className="mt-1 text-xs text-slate-500">{formatDateTime(r.createdAt, locale)}</p>
          </div>
        ))}
        {t.status !== 'archived' ? (
          <form onSubmit={reply} className="space-y-2 border-t border-[var(--line)] pt-3" noValidate>
            <ErrorAlert error={f.error} />
            <TextArea label={tr('ردك', 'Your reply')} rows={3} maxLength={3000} value={f.values.body} onChange={f.set('body')} />
            <Button type="submit" loading={f.submitting} disabled={!f.values.body.trim()}><Send className="size-4.5 rtl:-scale-x-100" /> {tr('أرسل', 'Send')}</Button>
          </form>
        ) : (
          <p className="text-sm text-slate-500">{tr('هالمحادثة انقفلت — لو تحتاج شي افتح رسالة جديدة.', 'This conversation is closed — open a new one if needed.')}</p>
        )}
      </section>
    </div>
  );
}
