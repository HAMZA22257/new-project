import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bot, MessageSquareText, Plus, Trash2, Zap } from 'lucide-react';
import { Picker } from './Picker.jsx';
import { Button, ErrorAlert, TextArea, TextField, useForm, cx } from './ui.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { get, post, put, del } from '../lib/api.js';

const KEY = ['company-replies'];

/** شريط الردود الجاهزة: ضغطة على رد تحطه في الحقل (عرض السعر أو سبب الاعتذار) */
export function SavedReplyChips({ onPick, className }) {
  const { tr } = useI18n();
  const { data } = useQuery({ queryKey: KEY, queryFn: () => get('/company/replies'), staleTime: 60_000 });
  const replies = data?.replies || [];
  return (
    <div className={cx('flex flex-wrap items-center gap-1.5', className)}>
      <span className="flex items-center gap-1 text-xs font-semibold text-slate-500"><Zap className="size-3.5 text-amber-500" aria-hidden="true" /> {tr('ردود جاهزة:', 'Saved replies:')}</span>
      {replies.map((r) => (
        <button key={r.id} type="button" onClick={() => onPick(r.body)} title={r.body} className="rounded-full border border-[var(--line)] bg-[var(--surface)] px-3 py-1 text-xs font-semibold text-slate-700 transition hover:border-brand-300 hover:bg-brand-50 hover:text-brand-800">
          {r.title}
        </button>
      ))}
      <Link to="/company/profile#replies" className="rounded-full px-2 py-1 text-xs font-semibold text-brand-700 hover:underline">
        {replies.length ? tr('إدارة', 'Manage') : tr('+ أضف رد جاهز', '+ Add a saved reply')}
      </Link>
    </div>
  );
}

/** إدارة الردود الجاهزة (في بيانات الشركة) */
export function SavedRepliesManager() {
  const { tr } = useI18n();
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: KEY, queryFn: () => get('/company/replies') });
  const f = useForm({ title: '', body: '' });
  const [open, setOpen] = useState(false);
  const replies = data?.replies || [];

  async function add(e) {
    e.preventDefault();
    const res = await f.submit((v) => post('/company/replies', { title: v.title.trim(), body: v.body.trim() }));
    if (res?.reply) {
      f.setValues({ title: '', body: '' });
      setOpen(false);
      qc.invalidateQueries({ queryKey: KEY });
    }
  }
  async function remove(id) {
    await del(`/company/replies/${id}`).catch(() => {});
    qc.invalidateQueries({ queryKey: KEY });
  }
  async function setAuto(id) {
    await put('/company/auto-reply', { replyId: id ? Number(id) : null }).catch(() => {});
    qc.invalidateQueries({ queryKey: KEY });
  }

  return (
    <section id="replies" className="panel scroll-mt-28 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="service-icon tone-1"><MessageSquareText className="size-5" /></span>
          <div>
            <h2 className="text-lg font-bold">{tr('الردود الجاهزة', 'Saved replies')}</h2>
            <p className="text-[0.9375rem] text-slate-600">{tr('اكتب ردودك المتكررة مرة وحدة، وحطها في عرض السعر أو الاعتذار بضغطة.', 'Write your common replies once, then insert them into quotes or declines with one tap.')}</p>
          </div>
        </div>
        {!open && <Button size="sm" variant="secondary" onClick={() => setOpen(true)}><Plus className="size-4" /> {tr('رد جديد', 'New reply')}</Button>}
      </div>
      {open && (
        <form onSubmit={add} className="mt-4 space-y-3 rounded-[22px] bg-brand-50/50 p-4" noValidate>
          <ErrorAlert error={f.error} />
          <TextField label={tr('اسم مختصر', 'Short name')} maxLength={60} value={f.values.title} onChange={f.set('title')} error={f.errors.title} placeholder={tr('مثلًا: تأكيد موعد', 'e.g. Confirm visit')} />
          <TextArea label={tr('نص الرد', 'Reply text')} rows={3} maxLength={1000} value={f.values.body} onChange={f.set('body')} error={f.errors.body} placeholder={tr('مثلًا: هلا والله، نقدر نجيك بكرة العصر إن شاء الله.', 'e.g. We can visit tomorrow afternoon.')} />
          <div className="flex gap-2">
            <Button type="submit" loading={f.submitting} disabled={f.values.title.trim().length < 2 || f.values.body.trim().length < 2}>{tr('احفظ الرد', 'Save reply')}</Button>
            <Button variant="ghost" onClick={() => setOpen(false)}>{tr('إلغاء', 'Cancel')}</Button>
          </div>
        </form>
      )}
      {replies.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-[22px] bg-brand-50/60 p-3.5">
          <span className="flex items-center gap-2 text-[0.9375rem] font-semibold text-slate-800"><Bot className="size-5 text-brand-600" /> {tr('رد تلقائي فوري على كل طلب جديد:', 'Instant auto-reply to every new request:')}</span>
          <Picker
            className="min-w-56 flex-1"
            label={tr('الرد التلقائي', 'Auto-reply')}
            value={data?.autoReplyId ? String(data.autoReplyId) : ''}
            onChange={setAuto}
            allLabel={tr('بدون رد تلقائي', 'No auto-reply')}
            options={replies.map((r) => ({ value: String(r.id), label: r.title, hint: r.body }))}
          />
        </div>
      )}
      {replies.length > 0 ? (
        <ul className="mt-4 grid gap-2 sm:grid-cols-2">
          {replies.map((r) => (
            <li key={r.id} className="flex items-start gap-3 rounded-[20px] border border-[var(--line)] p-3.5">
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{r.title}</p>
                <p className="line-clamp-2 text-sm text-slate-600">{r.body}</p>
              </div>
              <button type="button" onClick={() => remove(r.id)} className="rounded-full p-2 text-slate-400 transition hover:bg-red-50 hover:text-red-600" aria-label={tr(`احذف ${r.title}`, `Delete ${r.title}`)}>
                <Trash2 className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        !open && <p className="mt-4 text-sm text-slate-500">{tr('ما عندك ردود جاهزة للحين.', 'No saved replies yet.')}</p>
      )}
    </section>
  );
}
