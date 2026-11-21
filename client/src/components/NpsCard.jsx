import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Button, cx } from './ui.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useToast } from '../lib/toast.jsx';
import { post } from '../lib/api.js';
import { errorMessage } from '../lib/messages.js';

/** «كم تنصح غيرك بفزعة؟» من 0 لـ 10 — يطلع مرة وحدة تحت الطلب المكتمل */
export default function NpsCard({ r }) {
  const { tr, locale } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const [score, setScore] = useState(null);
  const [comment, setComment] = useState('');
  const [sending, setSending] = useState(false);
  async function send() {
    setSending(true);
    try {
      await post(`/requests/${r.ref}/nps`, { score, comment: comment.trim() || undefined });
      toast.success(tr('شكرًا لك 🙏 رأيك يساعدنا نتحسن', 'Thank you 🙏 your feedback helps us improve'));
      qc.invalidateQueries({ queryKey: ['request', r.ref] });
    } catch (err) {
      toast.error(errorMessage(err, locale));
    } finally {
      setSending(false);
    }
  }
  return (
    <section className="panel space-y-3 p-5 sm:p-6" aria-label={tr('رأيك في فزعة', 'Your opinion of Fazaa')}>
      <h3 className="font-bold">{tr('كم تنصح أصحابك وأهلك بفزعة؟', 'How likely are you to recommend Fazaa?')}</h3>
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={tr('من 0 إلى 10', '0 to 10')}>
        {Array.from({ length: 11 }, (_, n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={score === n}
            onClick={() => setScore(n)}
            className={cx('size-10 rounded-full text-sm font-bold ring-1 transition', score === n ? 'bg-brand-600 text-white ring-brand-600' : 'bg-[var(--mist)] text-slate-700 ring-[var(--line)] hover:ring-brand-300')}
          >
            {n}
          </button>
        ))}
      </div>
      <div className="flex justify-between text-xs text-slate-500">
        <span>{tr('0 = ما أنصح أبد', '0 = not at all')}</span>
        <span>{tr('10 = أنصح فيها أكيد', '10 = definitely')}</span>
      </div>
      {score != null && (
        <>
          <label className="block">
            <span className="sr-only">{tr('ملاحظة (اختياري)', 'Comment (optional)')}</span>
            <textarea rows={2} maxLength={500} value={comment} onChange={(e) => setComment(e.target.value)} placeholder={tr('وش أكثر شي نحسّنه؟ (اختياري)', 'What should we improve most? (optional)')} className="input w-full" />
          </label>
          <Button onClick={send} loading={sending}>{tr('أرسل', 'Send')}</Button>
        </>
      )}
    </section>
  );
}
