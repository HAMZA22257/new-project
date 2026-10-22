import { ChevronDown } from 'lucide-react';

/** سؤال واحد قابل للفتح والإغلاق (عنصر details الأصلي: يعمل بلوحة المفاتيح وقارئ الشاشة) */
export default function FaqItem({ q, a, defaultOpen }) {
  return (
    <details className="faq-item group rounded-2xl border border-slate-200 bg-white transition open:border-brand-200 open:shadow-sm" open={defaultOpen}>
      <summary className="flex cursor-pointer list-none items-center gap-3 px-5 py-4 font-semibold text-slate-900 [&::-webkit-details-marker]:hidden">
        <span className="flex-1">{q}</span>
        <ChevronDown className="size-5 shrink-0 text-slate-400 transition duration-300 group-open:rotate-180 group-open:text-brand-600" aria-hidden="true" />
      </summary>
      <p className="faq-answer whitespace-pre-line px-5 pb-5 leading-relaxed text-slate-600">{a}</p>
    </details>
  );
}
