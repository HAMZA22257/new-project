import { Link } from 'react-router-dom';
import { Gauge } from 'lucide-react';
import { cx } from './ui.jsx';
import { useI18n } from '../lib/i18n.jsx';

/** مستوى الدرجة: الكلمة واللون */
function level(score, tr) {
  if (score >= 80) return [tr('ممتاز', 'Excellent'), 'bg-brand-700 text-white'];
  if (score >= 65) return [tr('جيد جدًا', 'Very good'), 'bg-brand-600 text-white'];
  if (score >= 50) return [tr('جيد', 'Good'), 'bg-amber-100 text-amber-900'];
  return [tr('في البداية', 'Getting started'), 'bg-slate-100 text-slate-700'];
}

/** شارة "درجة فزعة" الصغيرة (البطاقات ورأس صفحة الشركة) */
export function ScoreBadge({ score, className }) {
  const { tr } = useI18n();
  if (score == null) return null;
  const [word, tone] = level(score, tr);
  return (
    <span className={cx('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold tabular-nums', tone, className)} title={tr(`درجة فزعة ${score} من 100 — ${word}`, `Fazaa score ${score}/100 — ${word}`)}>
      <Gauge className="size-3.5" aria-hidden="true" /> {score}
      <span className="sr-only">{tr('من 100 — درجة فزعة', 'out of 100 — Fazaa score')}</span>
    </span>
  );
}

const PARTS = [
  ['rating', 35, ['التقييمات', 'Reviews']],
  ['reliability', 20, ['الالتزام بالطلبات', 'Reliability']],
  ['speed', 15, ['سرعة الرد', 'Response speed']],
  ['verification', 15, ['التوثيق', 'Verification']],
  ['experience', 10, ['الخبرة على فزعة', 'Experience on Fazaa']],
  ['profile', 5, ['اكتمال الملف', 'Profile']],
];

// نصيحة لكل جزء (للوحة الشركة): وش تسوي عشان ترفعه
const TIPS = {
  rating: ['اطلب من عملائك يقيّمون بعد ما تخلص الشغل — كل تقييم ممتاز يرفع درجتك.', 'Ask customers to review after each job — every great review lifts your score.'],
  reliability: ['لا تلغي طلب بعد ما قبلته — لو ما تقدر، اعتذر قبل القبول.', 'Don’t cancel a job after accepting it — decline before accepting instead.'],
  speed: ['رد على الطلبات الجديدة خلال ساعة — فعّل إشعارات الجوال عشان توصلك على طول.', 'Reply to new requests within an hour — turn on phone notifications.'],
  verification: ['كمّل التوثيق: رقم التواصل (والسجل التجاري للمنشآت).', 'Finish verification: your contact number (and CR for businesses).'],
  experience: ['كل طلب تخلّصه على فزعة يزيد خبرتك — رد على الطلبات وخلّصها داخل المنصة.', 'Every job you complete on Fazaa adds experience — finish jobs through the platform.'],
  profile: ['ارفع 3 صور شغل على الأقل، واكتب وصف واضح، وأضف شعارك.', 'Upload at least 3 work photos, write a clear description and add your logo.'],
};

/** نصايح من أضعف جزأين (نسبة لحده الأعلى) */
export function ScoreTips({ parts, className }) {
  const { tr } = useI18n();
  if (!parts) return null;
  const conduct = Number(parts.conduct) < 0;
  const weakest = PARTS.map(([key, max]) => [key, (Number(parts[key]) || 0) / max]).filter(([, r]) => r < 0.9).sort((a, b) => a[1] - b[1]).slice(0, 2);
  if (conduct) {
    return (
      <p className={cx('rounded-2xl bg-rose-50 px-3.5 py-2.5 text-sm font-semibold text-rose-800', className)}>
        ⚠️ {tr(`درجتك نازلة ${-parts.conduct} نقطة بسبب محاولات إرسال أرقام أو التعامل برا فزعة في المحادثات. خلّ الاتفاق والدفع داخل المنصة وترجع الدرجة خلال 90 يوم.`, `Your score is down ${-parts.conduct} points for trying to share contact details or deal outside Fazaa in chats. Keep deals and payment on the platform and it recovers within 90 days.`)}
      </p>
    );
  }
  if (!weakest.length) return <p className={cx('text-sm font-semibold text-emerald-700', className)}>{tr('درجتك ممتازة في كل شي — كمّل كذا 👌', 'Excellent across the board — keep it up 👌')}</p>;
  return (
    <ul className={cx('space-y-2', className)}>
      {weakest.map(([key]) => (
        <li key={key} className="flex gap-2 rounded-2xl bg-accent-50 px-3.5 py-2.5 text-sm text-slate-800">
          <span aria-hidden="true">💡</span> {tr(...TIPS[key])}
        </li>
      ))}
    </ul>
  );
}

/** تفصيل الدرجة في صفحة الشركة: ليش هالرقم */
export function ScoreBreakdown({ score, parts, className, children }) {
  const { tr } = useI18n();
  if (score == null || !parts) return null;
  const [word] = level(score, tr);
  return (
    <section className={cx('panel p-5 sm:p-6', className)}>
      <div className="flex items-center gap-4">
        <span className="flex size-16 shrink-0 flex-col items-center justify-center rounded-full bg-brand-50 ring-4 ring-brand-100">
          <span className="text-2xl font-black tabular-nums text-brand-800">{score}</span>
          <span className="text-[0.625rem] font-semibold text-brand-700">/100</span>
        </span>
        <div>
          <h2 className="text-lg font-bold">{tr(`درجة فزعة: ${word}`, `Fazaa score: ${word}`)}</h2>
          <p className="text-sm text-slate-600">
            {tr('تتحسب تلقائيًا كل ساعة من بيانات حقيقية — ما تنشرى ولا تتعدل يدويًا.', 'Calculated automatically every hour from real data — it can’t be bought or edited.')}{' '}
            <Link to="/fazaa-score" className="link">{tr('كيف تنحسب؟', 'How it works')}</Link>
          </p>
        </div>
      </div>
      <ul className="mt-4 space-y-2.5">
        {PARTS.map(([key, max, [ar, en]]) => {
          const v = Number(parts[key]) || 0;
          return (
            <li key={key} className="text-sm">
              <div className="mb-1 flex justify-between">
                <span className="text-slate-700">{tr(ar, en)}</span>
                <span className="font-semibold tabular-nums">{v}/{max}</span>
              </div>
              <span className="block h-2 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
                <span className="block h-full rounded-full bg-brand-500" style={{ width: `${(v / max) * 100}%` }} />
              </span>
            </li>
          );
        })}
      </ul>
      {children}
    </section>
  );
}
