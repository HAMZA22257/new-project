import { Children, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation } from 'react-router-dom';
import { Eye, EyeOff, Loader2, Star, X, ChevronLeft, ChevronRight, AlertTriangle, Info, CheckCircle2, XCircle } from 'lucide-react';
import { useI18n } from '../lib/i18n.jsx';
import { errorMessage, fieldMessage } from '../lib/messages.js';
import { Picker } from './Picker.jsx';

const cx = (...c) => c.filter(Boolean).join(' ');
export { cx };

// ——— الأزرار ———
const VARIANTS = {
  primary: 'btn-depth bg-brand-600 text-white hover:bg-brand-700 shadow-[0_10px_22px_-12px] shadow-brand-600/70 hover:shadow-[0_14px_28px_-12px]',
  accent: 'btn-depth bg-coral-600 text-white hover:bg-coral-700 shadow-[0_10px_22px_-12px] shadow-coral-500/70',
  secondary: 'bg-white text-slate-800 border border-[var(--line)] hover:border-brand-300 hover:bg-brand-50/40',
  ink: 'bg-[var(--ink)] text-white hover:brightness-125 dark:text-[#0d1310]',
  soft: 'bg-brand-50 text-brand-800 hover:bg-brand-100',
  'accent-soft': 'bg-coral-50 text-coral-700 hover:bg-coral-100',
  ghost: 'text-slate-700 hover:bg-stone-100',
  danger: 'bg-rose-600 text-white hover:bg-rose-700',
  'danger-soft': 'bg-rose-50 text-rose-700 hover:bg-rose-100',
  whatsapp: 'bg-whatsapp text-white hover:brightness-95',
  dark: 'bg-ink-900 text-white ring-1 ring-white/10 hover:bg-ink-700',
  white: 'bg-white text-brand-800 hover:bg-brand-50',
  // على الخلفيات الداكنة
  'outline-light': 'text-white ring-1 ring-white/30 hover:bg-white/10',
};
// أزرار دائرية الأطراف (شكل شبابي ودود)، ترتفع قليلًا عند المرور وتنضغط عند الضغط
const SIZES = {
  sm: 'h-9 px-3.5 text-sm gap-1.5 rounded-full',
  md: 'h-11 px-5 text-[0.9375rem] gap-2 rounded-full',
  lg: 'h-13 px-7 text-base gap-2 rounded-full',
  icon: 'size-10 rounded-full',
};

export function Button({ variant = 'primary', size = 'md', loading, to, href, className, children, disabled, type = 'button', ...rest }) {
  const cls = cx(
    'inline-flex shrink-0 items-center justify-center whitespace-nowrap font-semibold transition duration-200 select-none hover:-translate-y-px active:translate-y-0 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:translate-y-0 disabled:active:scale-100',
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
          {required && <span className="text-red-600"> *</span>}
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

/**
 * مسافة داخلية بجهة الصفحة الفعلية (يمين في العربي، يسار في الإنجليزي) — لازم تكون فعلية وليست منطقية
 * لأن حقول البريد وكلمة المرور اتجاهها LTR دائمًا حتى في الصفحات العربية.
 */
function sidePad(isRtl, start, end, style) {
  return { ...(start && { [isRtl ? 'paddingRight' : 'paddingLeft']: start }), ...(end && { [isRtl ? 'paddingLeft' : 'paddingRight']: end }), ...style };
}

function FieldIcon({ icon: IconC, isRtl }) {
  return <IconC className={cx('pointer-events-none absolute top-1/2 size-[18px] -translate-y-1/2 text-slate-400', isRtl ? 'right-3.5' : 'left-3.5')} aria-hidden="true" />;
}

/** icon = أيقونة اختيارية داخل الحقل في بدايته */
export function TextField({ label, error, hint, required, className, inputClassName, icon, style, ...props }) {
  const id = useId();
  const { isRtl } = useI18n();
  const input = (
    <input id={id} required={required} aria-invalid={!!error || undefined} className={cx('input', error && 'input-error', inputClassName)} style={icon ? sidePad(isRtl, '2.75rem', null, style) : style} {...props} />
  );
  return (
    <Field label={label} error={error} hint={hint} required={required} htmlFor={id} className={className}>
      {icon ? (
        <div className="relative">
          <FieldIcon icon={icon} isRtl={isRtl} />
          {input}
        </div>
      ) : (
        input
      )}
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

export function SelectField({ label, error, hint, required, className, children, searchable, ...props }) {
  const id = useId();
  // القوائم الطويلة (مدن وأحياء): قائمة الموقع ببحث داخلها. onChange يوصله نفس شكل حدث <select>
  if (searchable) {
    const options = Children.toArray(children).map((o) => ({ value: String(o.props.value), label: [o.props.children].flat().join('') }));
    return (
      <Field label={label} error={error} hint={hint} required={required} className={className}>
        <Picker label={label} searchable invalid={!!error} options={options} value={String(props.value ?? '')} onChange={(v) => props.onChange({ target: { value: v } })} />
      </Field>
    );
  }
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
        <span className="text-[0.9375rem] text-slate-800">{label}</span>
        {description && <span className="block text-sm text-slate-500">{description}</span>}
      </span>
    </label>
  );
}

export function PasswordField({ label, error, hint, className, icon, ...props }) {
  const id = useId();
  const [show, setShow] = useState(false);
  const { tr, isRtl } = useI18n();
  return (
    <Field label={label} error={error} hint={hint} htmlFor={id} className={className}>
      <div className="relative">
        {icon && <FieldIcon icon={icon} isRtl={isRtl} />}
        <input
          id={id}
          type={show ? 'text' : 'password'}
          dir="ltr"
          className={cx('input', error && 'input-error')}
          style={sidePad(isRtl, icon ? '2.75rem' : null, '3rem')}
          aria-invalid={!!error || undefined}
          {...props}
        />
        {/* زر الإظهار في نهاية الحقل بجهة الصفحة (الحقل نفسه LTR دائمًا) */}
        <button
          type="button"
          onClick={() => setShow((s) => !s)}
          className={cx('absolute inset-y-0 flex w-12 items-center justify-center text-slate-500 hover:text-slate-800', isRtl ? 'left-0' : 'right-0')}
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
  if (!v) return <p className="mt-1.5 text-sm text-slate-500">{tr('8 أحرف على الأقل. الأفضل جملة سهل تتذكرها مع أرقام.', 'At least 8 characters. A memorable phrase with numbers works best.')}</p>;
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
    purple: 'bg-accent-100 text-ink-700',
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

/** التحميل: هيكل رمادي متحرك بشكل الصفحة (عنوان وبطاقات) بدل الدائرة — الصفحة تبان أسرع وما تنط لما تجهز */
export function PageLoader() {
  const { tr } = useI18n();
  return (
    <div className="page-loader min-h-[40vh] space-y-4 py-2" role="status" aria-busy="true">
      <div className="skeleton h-7 w-1/3 rounded-xl" />
      <div className="skeleton h-4 w-2/3 rounded-lg" />
      <div className="grid gap-3 pt-2 sm:grid-cols-2">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="panel flex items-center gap-3 p-4">
            <div className="skeleton size-12 shrink-0 rounded-2xl" />
            <div className="flex-1 space-y-2">
              <div className="skeleton h-4 w-3/4 rounded-lg" />
              <div className="skeleton h-3 w-1/2 rounded-lg" />
            </div>
          </div>
        ))}
      </div>
      <span className="sr-only">{tr('لحظات…', 'Loading…')}</span>
    </div>
  );
}

/** حالة فاضية: أيقونة داخل دوائر هادئة، وجملة توضح وش يصير هنا، وزر للخطوة الجاية */
export function EmptyState({ icon: IconC, title, description, action, className }) {
  return (
    <div className={cx('empty-state relative flex flex-col items-center overflow-hidden rounded-[24px] border border-[var(--line)] bg-[var(--surface)] px-6 py-14 text-center', className)}>
      <div className="street-grid pointer-events-none absolute inset-0 opacity-60" aria-hidden="true" />
      {IconC && (
        <span className="relative mb-5 flex size-20 items-center justify-center rounded-full bg-brand-50 text-brand-700 ring-8 ring-brand-50/50">
          <span className="absolute inset-0 rounded-full border-2 border-dashed border-brand-200 empty-orbit" aria-hidden="true" />
          <IconC className="size-8" aria-hidden="true" />
        </span>
      )}
      <h3 className="relative text-lg font-bold">{title}</h3>
      {description && <p className="relative mt-1.5 max-w-md leading-relaxed text-slate-600">{description}</p>}
      {action && <div className="relative mt-6">{action}</div>}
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
      <div className="min-w-0 flex-1 text-[0.9375rem]">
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
  if (src) return <img src={src} alt="" className={cx(size, 'shrink-0 rounded-lg border border-slate-200 bg-white object-cover', className)} loading="lazy" />;
  // بدون شعار: أول حرف على لون هادي ثابت لكل اسم، فالقوائم ما تطلع كلها نفس المربع
  const tone = [...String(name || '')].reduce((n, ch) => n + ch.charCodeAt(0), 0) % 5;
  return (
    <span className={cx(size, `tone-${tone}`, 'flex shrink-0 items-center justify-center rounded-lg text-xl font-bold', className)} aria-hidden="true">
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
    <div className={cx('no-scrollbar inline-flex max-w-full gap-1 overflow-x-auto rounded-full bg-[color-mix(in_oklab,var(--brand)_7%,var(--color-canvas))] p-1 ring-1 ring-[var(--line)]', className)} role="tablist">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="tab"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={cx(
            'shrink-0 whitespace-nowrap rounded-full px-4 py-1.5 text-sm font-semibold transition duration-300',
            value === o.value ? 'bg-[var(--surface)] text-brand-800 shadow-[0_4px_12px_-6px_rgb(12_40_46/0.35)]' : 'text-slate-600 hover:text-slate-900'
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
  const { tr, isRtl } = useI18n();
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  const Prev = isRtl ? ChevronRight : ChevronLeft;
  const Next = isRtl ? ChevronLeft : ChevronRight;
  return (
    <nav className="mt-8 flex items-center justify-center gap-2" aria-label={tr('الصفحات', 'Pagination')}>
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

/** لحظة ما ينشال العنصر من الصفحة: نسخة منه تختفي بحركة قصيرة بدل ما ينقطع فجأة (النوافذ وقوائم الاختيار) */
export function useCloseGhost(rootRef, open, host) {
  const openRef = useRef(open);
  const openedAt = useRef(0);
  openRef.current = open;
  useLayoutEffect(() => {
    if (open) openedAt.current = Date.now();
  }, [open]);
  useLayoutEffect(
    () => () => {
      const el = rootRef.current;
      if (!el || !openRef.current || Date.now() - openedAt.current < 150 || import.meta.env.MODE === 'test') return;
      const ghost = el.cloneNode(true);
      ghost.classList.add('modal-closing');
      ghost.removeAttribute('role');
      ghost.removeAttribute('aria-modal');
      ghost.setAttribute('aria-hidden', 'true');
      ghost.inert = true;
      ghost.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
      (host?.current || document.body).append(ghost);
      setTimeout(() => ghost.remove(), 180);
    },
    []
  );
}

export function Modal({ open, onClose, title, children, footer, size = 'max-w-lg' }) {
  const ref = useRef(null);
  const { tr } = useI18n();
  const inMarket = useLocation().pathname.startsWith('/market');
  // آخر onClose في ref: لو الصفحة تعيد الرسم مع كل حرف (onClose جديد كل مرة)، ما نرجّع المؤشر لأول خانة
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  // نوافذ تنشال من الصفحة كلها وهي مفتوحة ({x && <Modal open />}): نسخة منها تختفي بنفس الحركة
  const rootRef = useRef(null);
  useCloseGhost(rootRef, open);
  // الإغلاق بحركة قصيرة: تبقى مرسومة بآخر محتوى لحظة ما تنقفل
  const [mounted, setMounted] = useState(open);
  const last = useRef({ title, children, footer });
  if (open) last.current = { title, children, footer };
  useEffect(() => {
    if (open) {
      setMounted(true);
      return undefined;
    }
    const t = setTimeout(() => setMounted(false), 170);
    return () => clearTimeout(t);
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement;
    const onKey = (e) => e.key === 'Escape' && closeRef.current?.();
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    setTimeout(() => ref.current?.querySelector('input, select, textarea, button:not([data-close])')?.focus(), 30);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
      prev?.focus?.();
    };
  }, [open]);
  if (!open && !mounted) return null;
  const view = last.current;
  // تُرسم في body: لا تتأثر بحركات الصفحة ولا تختفي تحت الهيدر. داخل الماركت تحتفظ بألوانه
  return createPortal(
    <div ref={rootRef} className={cx('fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4', inMarket && 'market-scope', !open && 'modal-closing')} role="dialog" aria-modal="true" aria-label={title}>
      <div className="modal-backdrop page-enter absolute inset-0 bg-black/55 lg:backdrop-blur-[2px]" onClick={onClose} />
      <div ref={ref} className={cx('modal-panel animate-rise relative flex max-h-[92vh] w-full flex-col rounded-t-2xl bg-white shadow-xl sm:rounded-2xl', size)}>
        <div className="flex items-center justify-between gap-4 border-b border-slate-100 px-5 py-4">
          <h2 className="text-lg font-bold">{view.title}</h2>
          <button type="button" data-close onClick={onClose} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100" aria-label={tr('إغلاق', 'Close')}>
            <X className="size-5" />
          </button>
        </div>
        <div className="overflow-y-auto px-5 py-5">{view.children}</div>
        {view.footer && <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 px-5 py-4 safe-bottom">{view.footer}</div>}
      </div>
    </div>,
    document.body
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

export function StatCard({ label, value, icon: IconC, hint, tone = 'brand' }) {
  // لون واحد رسمي لكل الأيقونات، والأحمر فقط لما يحتاج انتباهًا (بلاغات، نزاعات)
  const formal = 'bg-slate-100 text-brand-700';
  const tones = {
    brand: formal,
    green: formal,
    amber: formal,
    red: 'bg-rose-50 text-rose-700',
    slate: formal,
    sky: formal,
    violet: formal,
    coral: formal,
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
  // كل محاولة إرسال فيها أخطاء تنزّل الصفحة (أو النافذة) لأول خانة غلط وتحط المؤشر فيها
  const [failed, setFailed] = useState(0);
  useEffect(() => {
    if (!failed) return;
    const scope = [...document.querySelectorAll('[role="dialog"]')].pop() || document;
    // أول خطأ في الصفحة من فوق لتحت (خانة، أو نص خطأ تحت أسئلة وخيارات ما لها حقل)
    const el = scope.querySelector('[aria-invalid="true"], [role="alert"], p.text-red-600, p.text-rose-600');
    if (!el) return;
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    if (el.matches('input, textarea, select')) el.focus({ preventScroll: true });
  }, [failed]);

  const set = (name) => (e) => {
    const v = e?.target ? (e.target.type === 'checkbox' ? e.target.checked : e.target.value) : e;
    setValues((s) => ({ ...s, [name]: v }));
    if (errors[name]) setErrors((s) => ({ ...s, [name]: undefined }));
  };

  // ضغطتان أو Enter مرتين قبل ما يتقفل الزر: الإرسال الثاني ما يطلع
  const busy = useRef(false);
  async function submit(fn) {
    if (busy.current) return undefined;
    busy.current = true;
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
      setFailed((n) => n + 1);
      return undefined;
    } finally {
      busy.current = false;
      setSubmitting(false);
    }
  }

  return { values, setValues, set, errors, setErrors, error, setError, meta, submitting, submit };
}
