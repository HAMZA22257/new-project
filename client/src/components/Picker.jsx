import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import { useI18n } from '../lib/i18n.jsx';
import { normalize } from '../lib/catalog.js';
import { cx, useCloseGhost } from './ui.jsx';
import { intl } from '../lib/format.js';

/** لوحة القائمة: تختفي بنفس حركة النوافذ لما تتسكر */
function FadingPanel({ host, ...props }) {
  const ref = useRef(null);
  useCloseGhost(ref, true, host);
  return <div ref={ref} {...props} />;
}

/** هل الشاشة صغيرة (جوال)؟ — القائمة تطلع من تحت كلوحة بدل قائمة منسدلة */
function useIsPhone() {
  const query = '(max-width: 639px)';
  const [phone, setPhone] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setPhone(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return phone;
}

/** يقفل القائمة عند الضغط برا أو Escape */
function useDismiss(open, refs, onClose) {
  useEffect(() => {
    if (!open) return undefined;
    const down = (e) => {
      if (refs.every((r) => !r.current || !r.current.contains(e.target))) onClose();
    };
    const key = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('pointerdown', down);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', down);
      document.removeEventListener('keydown', key);
    };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** هيكل مشترك: زر بشكل الحقل + قائمة بزوايا دائرية (أو لوحة من تحت في الجوال) */
function PopoverShell({ id, icon: IconC, label, display, placeholder, disabled, open, setOpen, title, children, className, triggerClassName, wide = false, invalid }) {
  const { tr } = useI18n();
  const phone = useIsPhone();
  const wrap = useRef(null);
  const panel = useRef(null);
  useDismiss(open && !phone, [wrap, panel], () => setOpen(false));
  useEffect(() => {
    if (!open || !phone) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const key = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('keydown', key);
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener('keydown', key);
    };
  }, [open, phone]); // eslint-disable-line react-hooks/exhaustive-deps

  const body = (
    <div ref={panel} id={`${id}-panel`} role="dialog" aria-label={title || label} className="flex max-h-[inherit] flex-col">
      {children}
    </div>
  );

  return (
    <div ref={wrap} className={cx('relative', className)}>
      <button
        type="button"
        id={id}
        disabled={disabled}
        onClick={() => setOpen(!open)}
        aria-haspopup="dialog"
        aria-invalid={invalid || undefined}
        aria-expanded={open}
        aria-controls={`${id}-panel`}
        className={cx(
          invalid && 'border-red-500!',
          'picker-trigger group flex h-13 w-full items-center gap-2.5 rounded-full border border-transparent bg-slate-50 ps-4 pe-3 text-start text-base transition hover:border-[var(--line)] disabled:cursor-not-allowed disabled:opacity-55',
          open && 'border-brand-300 bg-[var(--input-bg)] ring-4 ring-brand-100',
          triggerClassName
        )}
      >
        {IconC && <IconC className={cx('size-5 shrink-0 transition', display ? 'text-brand-600' : 'text-slate-400')} aria-hidden="true" />}
        <span className="min-w-0 flex-1">
          <span className="sr-only">{label}: </span>
          <span className={cx('block truncate', display ? 'font-semibold text-slate-900' : 'text-slate-500')}>{display || placeholder}</span>
        </span>
        <ChevronDown className={cx('size-4.5 shrink-0 text-slate-400 transition duration-300', open && 'rotate-180 text-brand-600')} aria-hidden="true" />
      </button>
      {open && !phone && (
        <FadingPanel host={wrap} className={cx('picker-pop absolute top-full z-40 mt-2 max-h-[min(420px,70vh)] overflow-hidden rounded-[24px] border border-[var(--line)] bg-[var(--surface)] p-2 shadow-[var(--shadow-float)]', wide ? 'start-0 w-[min(340px,90vw)]' : 'inset-x-0 min-w-56')}>
          {body}
        </FadingPanel>
      )}
      {open &&
        phone &&
        createPortal(
          <FadingPanel className="fixed inset-0 z-[60]" role="presentation">
            <button type="button" className="sheet-backdrop absolute inset-0 bg-black/35" onClick={() => setOpen(false)} aria-label={tr('إغلاق', 'Close')} />
            <div className="sheet-panel absolute inset-x-0 bottom-0 flex max-h-[80dvh] flex-col rounded-t-[30px] bg-[var(--surface)] px-3 pb-[max(env(safe-area-inset-bottom),12px)] shadow-2xl">
              <div className="relative flex items-center justify-between px-2 pb-1 pt-4">
                <span className="absolute start-1/2 top-2 h-1.5 w-12 -translate-x-1/2 rounded-full bg-slate-200 rtl:translate-x-1/2" aria-hidden="true" />
                <h2 className="text-lg font-bold">{title || label}</h2>
                <button type="button" onClick={() => setOpen(false)} className="rounded-full p-2 text-slate-500 hover:bg-slate-100" aria-label={tr('إغلاق', 'Close')}><X className="size-5" /></button>
              </div>
              <div className="flex min-h-0 flex-1 flex-col">{body}</div>
            </div>
          </FadingPanel>,
          document.body
        )}
    </div>
  );
}

/**
 * قائمة اختيار بشكل الموقع (بدل قائمة المتصفح): بحث داخلها، أيقونة لكل خيار، وعلامة على المختار.
 * options: [{ value, label, hint?, icon? }] — value '' = "الكل"
 */
export function Picker({ label, icon, value, onChange, options, allLabel, placeholder, searchable, disabled, title, className, triggerClassName, wide, header, invalid }) {
  const { tr } = useI18n();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const listRef = useRef(null);
  const items = useMemo(() => {
    const all = allLabel ? [{ value: '', label: allLabel }, ...options] : options;
    const n = normalize(q);
    return n ? all.filter((o) => o.value === '' || normalize(o.label).includes(n) || normalize(o.hint || '').includes(n)) : all;
  }, [options, allLabel, q]);
  const current = options.find((o) => o.value === value);
  const showSearch = searchable ?? options.length > 8;

  useEffect(() => {
    if (!open) {
      setQ('');
      return;
    }
    const i = Math.max(0, items.findIndex((o) => o.value === value));
    setActive(i);
    requestAnimationFrame(() => listRef.current?.querySelector(`[data-i="${i}"]`)?.scrollIntoView({ block: 'nearest' }));
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  function choose(o) {
    onChange(o.value);
    setOpen(false);
  }
  function onKey(e) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((i) => Math.min(items.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter' && items[active]) {
      e.preventDefault();
      choose(items[active]);
    }
  }
  useEffect(() => {
    listRef.current?.querySelector(`[data-i="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  return (
    <PopoverShell
      id={id}
      icon={icon}
      label={label}
      title={title}
      display={current?.label || (value === '' && allLabel && !placeholder ? allLabel : '')}
      placeholder={placeholder || allLabel || label}
      disabled={disabled}
      open={open}
      setOpen={setOpen}
      className={className}
      triggerClassName={triggerClassName}
      wide={wide}
      invalid={invalid}
    >
      <div onKeyDown={onKey} className="flex min-h-0 flex-1 flex-col">
        {showSearch && (
          <label className="relative mb-2 block shrink-0">
            <span className="sr-only">{tr('ابحث', 'Search')}</span>
            <Search className="pointer-events-none absolute inset-y-0 start-3.5 my-auto size-4.5 text-slate-400" aria-hidden="true" />
            <input
              autoFocus
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setActive(0);
              }}
              placeholder={tr('اكتب للبحث…', 'Type to search…')}
              className="h-11 w-full rounded-full border border-[var(--line)] bg-[var(--input-bg)] ps-10 pe-4 text-[0.9375rem] focus:border-brand-400 focus:outline-none focus:ring-4 focus:ring-brand-100"
            />
          </label>
        )}
        {header && <div className="mb-1.5 shrink-0">{header(() => setOpen(false))}</div>}
        <ul ref={listRef} role="listbox" aria-label={label} tabIndex={showSearch ? -1 : 0} autoFocus={!showSearch} className="min-h-0 flex-1 space-y-0.5 overflow-y-auto overscroll-contain focus:outline-none">
          {items.map((o, i) => {
            const selected = o.value === value;
            const OIcon = o.icon;
            return (
              <li key={o.value || '__all'} role="option" aria-selected={selected} data-i={i}>
                <button
                  type="button"
                  onMouseEnter={() => setActive(i)}
                  onClick={() => choose(o)}
                  className={cx(
                    'flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-start text-[0.9375rem] transition',
                    i === active ? 'bg-brand-50' : 'hover:bg-brand-50/70',
                    selected && 'font-bold text-brand-800'
                  )}
                >
                  {OIcon ? (
                    <span className={cx('flex size-8 shrink-0 items-center justify-center rounded-xl', selected ? 'bg-brand-500 text-white' : 'bg-brand-50 text-brand-700')}><OIcon className="size-4.5" /></span>
                  ) : (
                    <span className={cx('size-2 shrink-0 rounded-full', selected ? 'bg-brand-500' : 'bg-slate-200')} aria-hidden="true" />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{o.label}</span>
                    {o.hint && <span className="block truncate text-xs font-normal text-slate-500">{o.hint}</span>}
                  </span>
                  {selected && <Check className="size-4.5 shrink-0 text-brand-600" strokeWidth={2.6} />}
                </button>
              </li>
            );
          })}
          {!items.length && <li className="px-3 py-6 text-center text-sm text-slate-500">{tr('ما لقينا شي بهذا الاسم', 'Nothing matches')}</li>}
        </ul>
      </div>
    </PopoverShell>
  );
}

/** الميزانية: اختيارات جاهزة بضغطة + رقم تكتبه بنفسك */
export function BudgetPicker({ label, icon, value, onChange, presets = [100, 200, 300, 500, 1000], className, triggerClassName }) {
  const { tr, locale } = useI18n();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [custom, setCustom] = useState(value || '');
  useEffect(() => {
    if (open) setCustom(value || '');
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const fmt = (n) => intl('NumberFormat', locale === 'ar' ? 'ar-SA' : 'en-US').format(Number(n));
  const display = value ? tr(`حتى ${fmt(value)} ريال`, `Up to SAR ${fmt(value)}`) : '';
  const pick = (v) => {
    onChange(v ? String(v) : '');
    setOpen(false);
  };
  return (
    <PopoverShell id={id} icon={icon} label={label} title={tr('ميزانيتك', 'Your budget')} display={display} placeholder={tr('أي ميزانية', 'Any budget')} open={open} setOpen={setOpen} className={className} triggerClassName={triggerClassName}>
      <div className="p-1.5">
        <p className="mb-2.5 text-sm text-slate-500">{tr('نطلع لك الشركات اللي أسعارها تبدأ ضمن ميزانيتك.', 'We’ll show companies whose prices start within your budget.')}</p>
        <div className="grid grid-cols-3 gap-2">
          <button type="button" onClick={() => pick('')} className={cx('budget-chip', !value && 'budget-chip-on')}>{tr('أي ميزانية', 'Any')}</button>
          {presets.map((p) => (
            <button key={p} type="button" onClick={() => pick(p)} className={cx('budget-chip', Number(value) === p && 'budget-chip-on')}>
              {tr(`حتى ${fmt(p)}`, `≤ ${fmt(p)}`)}
            </button>
          ))}
        </div>
        <form
          className="mt-3 flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const n = Math.round(Number(custom));
            pick(n > 0 ? n : '');
          }}
        >
          <label className="relative flex-1">
            <span className="sr-only">{tr('ميزانية بالريال', 'Budget in SAR')}</span>
            <input
              type="number"
              inputMode="numeric"
              min="1"
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
              placeholder={tr('أو اكتب مبلغ', 'Or type an amount')}
              className="h-11 w-full rounded-full border border-[var(--line)] bg-[var(--input-bg)] ps-4 pe-14 text-[0.9375rem] focus:border-brand-400 focus:outline-none focus:ring-4 focus:ring-brand-100"
            />
            <span className="pointer-events-none absolute inset-y-0 end-4 my-auto h-fit text-sm text-slate-500">{tr('ريال', 'SAR')}</span>
          </label>
          <button type="submit" className="h-11 rounded-full bg-brand-600 px-5 font-bold text-white transition hover:bg-brand-700">{tr('تم', 'Done')}</button>
        </form>
      </div>
    </PopoverShell>
  );
}
