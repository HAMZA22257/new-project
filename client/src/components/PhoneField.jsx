import { useEffect, useId, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Field, cx } from './ui.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { COUNTRIES, countryByIso, joinPhone, splitPhone } from '../lib/countries.js';

/**
 * حقل جوال بكود الدولة: السعودية (+966) افتراضيًا ويمكن اختيار أي دولة أخرى.
 * القيمة الخارجة دائمًا بالصيغة الدولية (+9665XXXXXXXX / +201XXXXXXXXX) أو '' — والخادم يتحقق منها.
 * لو لصق المستخدم رقمًا كاملًا بكوده (+20...) تتغير الدولة تلقائيًا.
 */
export default function PhoneField({ label, value, onChange, error, hint, required, className, placeholder, autoComplete = 'tel-national' }) {
  const { tr, isAr } = useI18n();
  const id = useId();
  const [state, setState] = useState(() => splitPhone(value));
  const lastEmitted = useRef(value || '');

  // تغيّرت القيمة من الخارج (تحميل البيانات أو إعادة ضبط النموذج): نعيد تقسيمها
  useEffect(() => {
    if ((value || '') !== lastEmitted.current) {
      lastEmitted.current = value || '';
      setState(splitPhone(value));
    }
  }, [value]);

  function emit(country, national) {
    const typedIntl = /^\s*(\+|00)/.test(national);
    const next = typedIntl ? splitPhone(national) : { country, national };
    setState(next);
    const out = joinPhone(next.country, next.national);
    lastEmitted.current = out;
    onChange?.(out);
  }

  const { country, national } = state;
  return (
    <Field label={label} error={error} hint={hint} required={required} htmlFor={id} className={className}>
      <div className="flex gap-2" dir="ltr">
        <div
          className={cx(
            'input relative flex w-auto shrink-0 items-center gap-1 pe-2.5 focus-within:border-brand-500 focus-within:ring-4 focus-within:ring-brand-100',
            error && 'input-error'
          )}
        >
          <span className="font-semibold tabular-nums">+{country.dial}</span>
          <ChevronDown className="size-4 text-slate-400" aria-hidden="true" />
          <select
            aria-label={tr('كود الدولة', 'Country code')}
            className="absolute inset-0 size-full cursor-pointer opacity-0"
            value={country.iso}
            onChange={(e) => emit(countryByIso(e.target.value), national)}
          >
            {COUNTRIES.map((c) => (
              <option key={c.iso} value={c.iso}>
                {isAr ? c.ar : c.en} (+{c.dial})
              </option>
            ))}
          </select>
        </div>
        <input
          id={id}
          type="tel"
          inputMode="tel"
          autoComplete={autoComplete}
          required={required}
          aria-invalid={!!error || undefined}
          className={cx('input min-w-0 flex-1', error && 'input-error')}
          placeholder={placeholder || country.example}
          value={national}
          onChange={(e) => emit(country, e.target.value)}
        />
      </div>
    </Field>
  );
}
