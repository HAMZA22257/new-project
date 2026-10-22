import { Landmark } from 'lucide-react';
import { cx } from './ui.jsx';
import { useI18n } from '../lib/i18n.jsx';

/*
  علامات طرق الدفع المقبولة — كتابة بألوان كل طريقة (بدون نسخ شعاراتها الرسمية).
  card = الدفع الإلكتروني عبر ميسّر (مدى، فيزا، ماستركارد، Apple Pay، STC Pay)، bank = التحويل البنكي.
*/
const CARD_MARKS = [
  ['mada', <span key="m" style={{ color: '#259bd6' }}>mada</span>],
  ['visa', <span key="v" className="italic" style={{ color: '#1a1f71' }}>VISA</span>],
  [
    'mastercard',
    <span key="mc" className="flex items-center" aria-hidden="true">
      <span className="size-4 rounded-full" style={{ background: '#eb001b' }} />
      <span className="-ms-1.5 size-4 rounded-full mix-blend-multiply" style={{ background: '#f79e1b' }} />
    </span>,
  ],
  ['applepay', <span key="ap" className="text-slate-900">Apple&nbsp;Pay</span>],
  ['stcpay', <span key="stc" style={{ color: '#4f008c' }}>stc&nbsp;pay</span>],
];
const NAMES = { mada: 'mada', visa: 'Visa', mastercard: 'Mastercard', applepay: 'Apple Pay', stcpay: 'STC Pay' };

export default function PaymentMethods({ card = true, bank = false, className }) {
  const { tr } = useI18n();
  return (
    <ul className={cx('flex flex-wrap items-center gap-2', className)} aria-label={tr('طرق الدفع المقبولة', 'Accepted payment methods')}>
      {card &&
        CARD_MARKS.map(([key, mark]) => (
          <li key={key} className="pm dark:bg-white" title={NAMES[key]}>
            {mark}
            <span className="sr-only">{NAMES[key]}</span>
          </li>
        ))}
      {bank && (
        <li className="pm text-slate-700" style={{ direction: 'inherit', fontFamily: 'inherit', fontWeight: 700 }}>
          <Landmark className="size-3.5 text-brand-600" aria-hidden="true" /> {tr('تحويل بنكي', 'Bank transfer')}
        </li>
      )}
    </ul>
  );
}
