import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Eye, EyeOff, Loader2, Star, X, ChevronLeft, ChevronRight, AlertTriangle, Info, CheckCircle2, XCircle } from 'lucide-react';
import { useI18n } from '../lib/i18n.jsx';
import { errorMessage, fieldMessage } from '../lib/messages.js';
import { toneFor } from '../lib/palette.js';

const cx = (...c) => c.filter(Boolean).join(' ');
export { cx };

// ——— الأزرار ———
const VARIANTS = {
  primary: 'bg-brand-600 text-white hover:bg-brand-700 shadow-sm shadow-brand-600/25',
  accent: 'bg-coral-500 text-white hover:bg-coral-600 shadow-sm shadow-coral-500/30',
  secondary: 'bg-white text-slate-800 border border-stone-300 hover:bg-stone-50',
  soft: 'bg-brand-50 text-brand-800 hover:bg-brand-100',
  'accent-soft': 'bg-coral-50 text-coral-700 hover:bg-coral-100',
  ghost: 'text-slate-700 hover:bg-stone-100',
  danger: 'bg-rose-600 text-white hover:bg-rose-700',
  'danger-soft': 'bg-rose-50 text-rose-700 hover:bg-rose-100',
  whatsapp: 'bg-whatsapp text-white hover:brightness-95',
  dark: 'bg-slate-900 text-white hover:bg-slate-800',
  white: 'bg-white text-brand-700 hover:bg-brand-50',
};
const SIZES = {
  sm: 'h-9 px-3 text-sm gap-1.5 rounded-lg',
  md: 'h-11 px-4 text-[15px] gap-2 rounded-xl',
  lg: 'h-13 px-6 text-base gap-2 rounded-xl',
  icon: 'size-10 rounded-xl',
};

export function Button({ variant = 'primary', size = 'md', loading, to, href, className, children, disabled, type = 'button', ...rest }) {
  const cls = cx(
    'inline-flex shrink-0 items-center justify-center whitespace-nowrap font-semibold transition select-none disabled:cursor-not-allowed disabled:opacity-60',
    VARIANTS[variant],
    SIZES[size],
    className
  );
  const content = (
    <>
      {loading && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
      {children}
    </>
  );
  if (to) return <Link to={to} className={cls} {...rest}>{content}</Link>;
  if (href) return <a href={href} className={cls} {...rest}>{content}</a>;
  return (
    <button type={type} className={cls} disabled={disabled || loading} aria-busy={loading || undefined} {...rest}>
      {content}
    </button>
  );
}

// ——— الحقول ———
export function Field({ label, error, hint, required, children, htmlFor, className }) {
  const { locale } = useI18n();
  return (
    <div className={className}>
      {label && (
        <label htmlFor={htmlFor} className="label">
          {label}
          {required && <span className="text-red-500"> *</span>}
        </label>
      )}
      {children}
      {error ? (
        <p className="mt-1.5 text-sm text-red-600" role="alert" lang={locale}>
          {fieldMessage(error, locale)}
        </p>
      ) : hint ? (
        <p className="mt-1.5 text-sm text-slate-500">{hint}</p>
      ) : null}
    </div>
  );
}

export function TextField({ label, error, hint, required, className, inputClassName, ...props }) {
  const id = useId();
  return (
    <Field label={label} error={error} hint={hint} required={required} htmlFor={id} className={className}>
      <input id={id} required={required} aria-invalid={!!error || undefined} className={cx('input', error && 'input-error', inputClassName)} {...props} />
    </Field>
  );
}

export function TextArea({ label, error, hint, required, className, rows = 4, ...props }) {
  const id = useId();
  return (
    <Field label={label} error={error} hint={hint} required={required} htmlFor={id} className={className}>
      <textarea id={id} rows={rows} required={required} aria-invalid={!!error || undefined} className={cx('input resize-y', error && 'input-error')} {...props} />
    </Field>
  );
}

export function SelectField({ label, error, hint, required, className, children, ...props }) {
  const id = useId();
  return (
    <Field label={label} error={error} hint={hint} required={required} htmlFor={id} className={className}>
      <select id={id} required={required} aria-invalid={!!error || undefined} className={cx('input appearance-auto', error && 'input-error')} {...props}>
        {children}
      </select>
    </Field>
  );
}

export function Checkbox({ label, description, className, ...props }) {
  return (
    <label className={cx('flex cursor-pointer items-start gap-3', className)}>
      <input type="checkbox" className="mt-1 size-5 shrink-0 cursor-pointer rounded border-slate-300 accent-brand-600" {...props} />
      <span>
        <span className="text-[15px] text-slate-800">{label}</span>
        {description && <span className="block text-sm text-slate-500">{description}</span>}
      </span>
    </label>
  );
}

export function PasswordField({ label, error, hint, className, ...props }) {
  const id = useId();
  const [show, setShow] = useState(false);
  const { tr } = useI18n();
  return (
    <Field label={label} error={error} hint={hint} htmlFor={id} className={className}>
      <div className="relative">
        <input
          id={id}
          type={show ? 'text' : 'password'}
          dir="ltr"
          className={cx('input pe-12 text-start', error && 'input-error')}
          aria-invalid={!!error || undefined}
          {...props}
        />
        <button
          type="button"
          onClick={() => setShow((s) => !s)}
          className="absolute inset-y-0 end-0 flex w-12 items-center justify-center text-slate-500 hover:text-slate-800"
          aria-label={show ? tr('إخفاء كلمة المرور', 'Hide password') : tr('إظهار كلمة المرور', 'Show password')}
        >
          {show ? <EyeOff className="size-5" /> : <Eye className="size-5" />}
        </button>
      </div>
    </Field>
  );
}

/** مؤشر قوة كلمة المرور (إرشادي فقط؛ القرار النهائي في الخادم) */
export function PasswordStrength({ value }) {
  const { tr } = useI18n();
  const v = value || '';
  let score = 0;
  if (v.length >= 8) score++;
  if (v.length >= 12) score++;
  if (/[a-z]/i.test(v) && /\d/.test(v)) score++;
  if (/[^a-z0-9]/i.test(v) || /[A-Z]/.test(v)) score++;
  const labels = [
    tr('ضعيفة جدًا', 'Very weak'),
    tr('ضعيفة', 'Weak'),
    tr('متوسطة', 'Fair'),
    tr('جيدة', 'Good'),
    tr('قوية', 'Strong'),
  ];
  const colors = ['bg-red-500', 'bg-red-500', 'bg-amber-500', 'bg-emerald-500', 'bg-emerald-600'];
  if (!v) return <p className="mt-1.5 text-sm text-slate-500">{tr('8 أحرف على الأقل. الأفضل جملة يسهل تذكرها مع أرقام.', 'At least 8 characters. A memorable phrase with numbers works best.')}</p>;
  return (
    <div className="mt-2">
      <div className="flex gap-1" aria-hidden="true">
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className={cx('h-1.5 flex-1 rounded-full', i < score ? colors[score] : 'bg-slate-200')} />
        ))}
      </div>
      <p className="mt-1 text-sm text-slate-600">
        {tr('قوة كلمة المرور:', 'Strength:')} <span className="font-semibold">{labels[score]}</span>
      </p>
    </div>
  );
}

// ——— عناصر العرض ———
export function Badge({ tone = 'slate', children, className, icon: IconC, title }) {
  const tones = {
    slate: 'bg-slate-100 text-slate-700',
    brand: 'bg-brand-50 text-brand-700',
    green: 'bg-emerald-50 text-emerald-700',
    amber: 'bg-amber-50 text-amber-800',
    red: 'bg-red-50 text-red-700',
    purple: 'bg-violet-50 text-violet-700',
  };
  return (
    <span title={title} className={cx('inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold', tones[tone], className)}>
      {IconC && <IconC className="size-3.5" aria-hidden="true" />}
      {children}
    </span>
  );
}

export function Spinner({ className = 'size-6' }) {
  return <Loader2 className={cx('animate-spin text-brand-600', className)} aria-hidden="true" />;
}

export function PageLoader() {
  const { tr } = useI18n();
  return (
    <div className="flex min-h-[40vh] items-center justify-center" role="status">
      <Spinner className="size-8" />
      <span className="sr-only">{tr('جارِ التحميل...', 'Loading...')}</span>
    </div>
  );
}

export function EmptyState({ icon: IconC, title, description, action, className }) {
  return (
    <div className={cx('flex flex-col items-center rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center', className)}>
      {IconC && (
        <span className="mb-4 flex size-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
          <IconC className="size-7" aria-hidden="true" />
        </span>
      )}
      <h3 className="text-lg font-bold">{title}</h3>
      {description && <p className="mt-1 max-w-md text-slate-600">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Alert({ tone = 'info', title, children, className, action }) {
  const map = {
    info: ['border-brand-200 bg-brand-50 text-brand-900', Info],
    success: ['border-emerald-200 bg-emerald-50 text-emerald-900', CheckCircle2],
    warning: ['border-amber-200 bg-amber-50 text-amber-900', AlertTriangle],
    error: ['border-red-200 bg-red-50 text-red-900', XCircle],
  };
  const [cls, IconC] = map[tone];
  return (
    <div className={cx('flex gap-3 rounded-xl border p-4', cls, className)} role={tone === 'error' ? 'alert' : 'status'}>
      <IconC className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1 text-[15px]">
        {title && <p className="font-bold">{title}</p>}
        {children && <div className={title ? 'mt-0.5' : ''}>{children}</div>}
        {action && <div className="mt-3">{action}</div>}
      </div>
    </div>
  );
}

export function ErrorAlert({ error, className }) {
  const { locale } = useI18n();
  if (!error) return null;
  return (
    <Alert tone="error" className={className}>
      {errorMessage(error, locale)}
    </Alert>
  );
}

export function Avatar({ src, name, size = 'size-14', className }) {
  if (src) return <img src={src} alt="" className={cx(size, 'shrink-0 rounded-2xl border border-stone-200 bg-white object-cover', className)} loading="lazy" />;
  return (
    <span className={cx(size, 'flex shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br text-xl font-bold text-white', toneFor(name).grad, className)} aria-hidden="true">
      {String(name || '?').trim().slice(0, 1)}
    </span>
  );
}

export function Stars({ value = 0, size = 'size-4', className }) {
  const full = Math.round(value * 2) / 2;
  return (
    <span className={cx('inline-flex items-center gap-0.5', className)} aria-hidden="true">
      {[1, 2, 3, 4, 5].map((i) => (
        <Star
          key={i}
          className={cx(size, i <= full ? 'fill-accent-400 text-accent-400' : i - 0.5 === full ? 'fill-accent-400/50 text-accent-400' : 'fill-slate-200 text-slate-200')}
        />
      ))}
    </span>
  );
}

export function StarInput({ value, onChange, label }) {
  const { tr } = useI18n();
  return (
    <div>
      <p className="label">{label}</p>
      <div className="flex gap-1" role="radiogroup" aria-label={label}>
        {[1, 2, 3, 4, 5].map((i) => (
          <button
            key={i}
            type="button"
            role="radio"
            aria-checked={value === i}
            aria-label={tr(`${i} من 5`, `${i} of 5`)}
            onClick={() => onChange(i)}
            className="rounded-lg p-1 transition hover:scale-110"
          >
            <Star className={cx('size-8', i <= value ? 'fill-accent-400 text-accent-400' : 'fill-slate-100 text-slate-300')} />
          </button>
        ))}
      </div>
    </div>
  );
}

export function Segmented({ options, value, onChange, className }) {
  return (
    <div className={cx('inline-flex flex-wrap gap-1 rounded-xl bg-stone-100 p-1', className)} role="tablist">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="tab"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={cx(
            'rounded-lg px-3 py-1.5 text-sm font-semibold transition',
            value === o.value ? 'bg-white text-brand-800 shadow-sm ring-1 ring-brand-100' : 'text-slate-600 hover:text-slate-900'
          )}
        >
          {o.label}
          {o.count != null && <span className="ms-1.5 rounded-full bg-slate-200/80 px-1.5 text-xs text-slate-700">{o.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Pagination({ page, pageSize, total, onChange }) {
  const { tr, isAr } = useI18n();
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  const Prev = isAr ? ChevronRight : ChevronLeft;
  const Next = isAr ? ChevronLeft : ChevronRight;
  return (
    <nav className="mt-8 flex items-center justify-center gap-2" aria-label={tr('التنقل بين الصفحات', 'Pagination')}>
      <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => onChange(page - 1)}>
        <Prev className="size-4" /> {tr('السابق', 'Previous')}
      </Button>
      <span className="px-3 text-sm text-slate-600">
        {tr(`صفحة ${page} من ${pages}`, `Page ${page} of ${pages}`)}
      </span>
      <Button variant="secondary" size="sm" disabled={page >= pages} onClick={() => onChange(page + 1)}>
        {tr('التالي', 'Next')} <Next className="size-4" />
      </Button>
    </nav>
  );
}

export function Modal({ open, onClose, title, children, footer, size = 'max-w-lg' }) {
  const ref = useRef(null);
  const { tr } = useI18n();
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement;
    const onKey = (e) => e.key === 'Escape' && onClose?.();
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    setTimeout(() => ref.current?.querySelector('input, select, textarea, button:not([data-close])')?.focus(), 30);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
      prev?.focus?.();
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-slate-900/50 backdrop-blur-[2px]" onClick={onClose} />
      <div ref={ref} className={cx('relative flex max-h-[92vh] w-full flex-col rounded-t-2xl bg-white shadow-xl sm:rounded-2xl', size)}>
        <div className="flex items-center justify-between gap-4 border-b border-slate-100 px-5 py-4">
          <h2 className="text-lg font-bold">{title}</h2>
          <button type="button" data-close onClick={onClose} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100" aria-label={tr('إغلاق', 'Close')}>
            <X className="size-5" />
          </button>
        </div>
        <div className="overflow-y-auto px-5 py-5">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 px-5 py-4 safe-bottom">{footer}</div>}
      </div>
    </div>
  );
}

export function ConfirmModal({ open, onClose, onConfirm, title, message, confirmLabel, tone = 'danger', loading }) {
  const { tr } = useI18n();
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{tr('إلغاء', 'Cancel')}</Button>
          <Button variant={tone} onClick={onConfirm} loading={loading}>{confirmLabel || tr('تأكيد', 'Confirm')}</Button>
        </>
      }
    >
      <p className="text-slate-700">{message}</p>
    </Modal>
  );
}

export function SectionTitle({ title, subtitle, action }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2 className="text-xl font-bold sm:text-2xl">{title}</h2>
        {subtitle && <p className="mt-1 text-slate-600">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function StatCard({ label, value, icon: IconC, hint, tone = 'brand' }) {
  const tones = {
    brand: 'bg-brand-50 text-brand-600',
    green: 'bg-emerald-50 text-emerald-600',
    amber: 'bg-amber-50 text-amber-600',
    red: 'bg-rose-50 text-rose-600',
    slate: 'bg-stone-100 text-slate-600',
    sky: 'bg-sky-50 text-sky-600',
    violet: 'bg-violet-50 text-violet-600',
    coral: 'bg-coral-50 text-coral-600',
  };
  return (
    <div className="card p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm text-slate-600">{label}</p>
          <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">{value}</p>
          {hint && <p className="mt-0.5 text-xs text-slate-500">{hint}</p>}
        </div>
        {IconC && (
          <span className={cx('flex size-10 shrink-0 items-center justify-center rounded-xl', tones[tone])}>
            <IconC className="size-5" aria-hidden="true" />
          </span>
        )}
      </div>
    </div>
  );
}

/** حالة نموذج بسيطة مع أخطاء الحقول القادمة من الخادم */
export function useForm(initial) {
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [meta, setMeta] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const set = (name) => (e) => {
    const v = e?.target ? (e.target.type === 'checkbox' ? e.target.checked : e.target.value) : e;
    setValues((s) => ({ ...s, [name]: v }));
    if (errors[name]) setErrors((s) => ({ ...s, [name]: undefined }));
  };

  async function submit(fn) {
    setSubmitting(true);
    setError(null);
    setMeta(null);
    setErrors({});
    try {
      return await fn(values);
    } catch (err) {
      setMeta(err?.data || null);
      if (err?.fields && Object.keys(err.fields).length) setErrors(err.fields);
      if (err?.code !== 'validation_failed' || !Object.keys(err.fields || {}).length) setError(err);
      return undefined;
    } finally {
      setSubmitting(false);
    }
  }

  return { values, setValues, set, errors, setErrors, error, setError, meta, submitting, submit };
}
