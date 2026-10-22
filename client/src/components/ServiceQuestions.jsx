import { Minus, Plus } from 'lucide-react';
import { cx } from './ui.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { formatNumber } from '../lib/format.js';

/**
 * أسئلة الخدمة الجاهزة وقت الطلب (مثل: نوع المكيف وعدد الوحدات) — تساعد الشركة تفهم الطلب وتسعّره صح من أول مرة.
 * value = { questionId: قيمة } — الخيار يُحفظ برقمه، والعدد رقم، والنص نص قصير.
 */
export default function ServiceQuestions({ service, value, onChange, errors = {}, className }) {
  const { tr, isAr, locale } = useI18n();
  const questions = service?.questions || [];
  if (!questions.length) return null;
  const set = (id, v) => onChange({ ...value, [id]: v });
  const label = (q) => (isAr ? q.ar : q.en || q.ar);

  return (
    <fieldset className={cx('space-y-4 rounded-[22px] bg-[var(--mist)] p-4 ring-1 ring-[var(--line)] sm:col-span-2', className)}>
      <legend className="sr-only">{tr('أسئلة سريعة عن طلبك', 'Quick questions about your request')}</legend>
      <p className="text-sm font-semibold text-slate-600">{tr('أسئلة سريعة تساعد الشركة تعطيك سعر أدق', 'Quick questions so companies can price it right')}</p>
      {questions.map((q) => {
        const err = errors[`answers.${q.id}`];
        const id = `q-${q.id}`;
        return (
          <div key={q.id}>
            <p id={id} className="label">
              {label(q)} {q.required && <span className="text-rose-600" aria-hidden="true">*</span>}
            </p>
            {q.kind === 'choice' ? (
              <div role="radiogroup" aria-labelledby={id} className="flex flex-wrap gap-2">
                {(q.options || []).map((o, i) => {
                  const on = String(value[q.id] ?? '') === String(i);
                  return (
                    <button
                      key={i}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => set(q.id, on && !q.required ? '' : String(i))}
                      className={cx('rounded-full px-3.5 py-1.5 text-sm font-semibold ring-1 transition', on ? 'bg-brand-600 text-white ring-brand-600' : 'bg-[var(--surface)] text-slate-700 ring-[var(--line)] hover:ring-brand-300')}
                    >
                      {isAr ? o.ar : o.en || o.ar}
                    </button>
                  );
                })}
              </div>
            ) : q.kind === 'number' ? (
              <div className="inline-flex items-center gap-1 rounded-full bg-[var(--surface)] p-1 ring-1 ring-[var(--line)]" aria-labelledby={id}>
                <button type="button" className="flex size-9 items-center justify-center rounded-full text-slate-600 hover:bg-brand-50 hover:text-brand-700 disabled:opacity-40" disabled={!value[q.id] || Number(value[q.id]) <= (q.min ?? 1)} onClick={() => set(q.id, String(Math.max(q.min ?? 1, Number(value[q.id] || 0) - 1)))} aria-label={tr('أقل', 'Less')}>
                  <Minus className="size-4" />
                </button>
                <input
                  type="number"
                  inputMode="numeric"
                  min={q.min ?? 1}
                  max={q.max ?? 50}
                  value={value[q.id] ?? ''}
                  onChange={(e) => set(q.id, e.target.value)}
                  placeholder="—"
                  aria-labelledby={id}
                  className="w-14 bg-transparent text-center text-base font-bold tabular-nums outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
                />
                <button type="button" className="flex size-9 items-center justify-center rounded-full text-slate-600 hover:bg-brand-50 hover:text-brand-700 disabled:opacity-40" disabled={Number(value[q.id] || 0) >= (q.max ?? 50)} onClick={() => set(q.id, String(Math.min(q.max ?? 50, Number(value[q.id] || 0) + 1)))} aria-label={tr('أكثر', 'More')}>
                  <Plus className="size-4" />
                </button>
              </div>
            ) : (
              <input type="text" maxLength={q.max || 60} value={value[q.id] ?? ''} onChange={(e) => set(q.id, e.target.value)} aria-labelledby={id} className="input" />
            )}
            {err && <p className="mt-1.5 text-sm text-red-600">{err === 'required' ? tr('اختر إجابة', 'Pick an answer') : tr(`القيمة غير صحيحة (لين ${formatNumber(q.max ?? 50, locale)})`, 'Invalid value')}</p>}
          </div>
        );
      })}
    </fieldset>
  );
}

/** هل كل الأسئلة الإلزامية مجاوبة؟ */
export function answersComplete(service, value) {
  return (service?.questions || []).every((q) => !q.required || (value[q.id] != null && value[q.id] !== ''));
}

/** للإرسال مع الطلب (FormData) — نرسل بس لو للخدمة أسئلة */
export function appendAnswers(form, service, value) {
  if (!service?.questions?.length) return;
  const clean = Object.fromEntries(Object.entries(value || {}).filter(([, v]) => v !== '' && v != null));
  form.append('answers', JSON.stringify(clean));
}
