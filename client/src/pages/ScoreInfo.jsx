import { Link } from 'react-router-dom';
import { Gauge, ShieldCheck } from 'lucide-react';
import { useI18n } from '../lib/i18n.jsx';
import { usePageTitle } from '../lib/usePageTitle.js';

const PARTS = [
  ['التقييمات', 'Reviews', 35, 'متوسط تقييمات العملاء الحقيقيين (كل تقييم مربوط بطلب خلص). نحسبه بطريقة عادلة: تقييم واحد 5 نجوم ما يرفع الشركة فوق شركة عندها 50 تقييم ممتاز.', 'Average rating from real customers (each tied to a completed job), weighted so a single 5-star review can’t outrank fifty great ones.'],
  ['الالتزام', 'Reliability', 20, 'الطلبات اللي خلّصتها الشركة مقابل اللي لغتها بعد ما قبلتها (آخر 6 شهور).', 'Jobs completed versus jobs cancelled after accepting (last 6 months).'],
  ['سرعة الرد', 'Response speed', 15, 'كم تاخذ الشركة عادةً عشان ترد على طلب جديد. الأسرع ياخذ نقاط أكثر.', 'How long the company usually takes to answer a new request. Faster earns more.'],
  ['التوثيق', 'Verification', 15, 'السجل التجاري (عن طريق وزارة التجارة) ورقم التواصل — وللفني المستقل: جواله ووثيقة العمل الحر.', 'Commercial registration (via the Ministry of Commerce) and contact number — for independent technicians: their mobile and freelance document.'],
  ['الخبرة على فزعة', 'Experience on Fazaa', 10, 'عدد الطلبات اللي خلّصتها الشركة عن طريق فزعة.', 'Number of jobs completed through Fazaa.'],
  ['اكتمال الملف', 'Profile', 5, 'صور أعمال، ووصف واضح، وشعار.', 'Work photos, a clear description and a logo.'],
];

/** صفحة عامة: كيف تنحسب "درجة فزعة" — شفافية للعملاء والشركات */
export default function ScoreInfo() {
  const { tr } = useI18n();
  usePageTitle(tr('كيف تنحسب درجة فزعة؟', 'How the Fazaa score works'));
  return (
    <div className="container-page max-w-3xl py-10">
      <span className="service-icon tone-0 size-14!"><Gauge className="size-7" /></span>
      <h1 className="mt-4 text-3xl font-bold">{tr('كيف تنحسب درجة فزعة؟', 'How the Fazaa score works')}</h1>
      <p className="mt-3 text-lg leading-relaxed text-slate-700">
        {tr('درجة فزعة رقم من 100 يلخص جودة كل شركة أو فني — من بيانات حقيقية بس، وتتحدث تلقائيًا كل ساعة. ما تنشرى، وما يقدر أحد يعدّلها يدويًا (ولا حتى إحنا).', 'The Fazaa score is a number out of 100 that sums up each company’s or technician’s quality — from real data only, updated automatically every hour. It can’t be bought or edited by hand (not even by us).')}
      </p>
      <ul className="mt-8 space-y-3">
        {PARTS.map(([ar, en, pts, textAr, textEn]) => (
          <li key={en} className="panel flex gap-4 p-5">
            <span className="flex size-14 shrink-0 flex-col items-center justify-center rounded-2xl bg-brand-50 font-black text-brand-800">
              <span className="text-xl tabular-nums">{pts}</span>
              <span className="text-[0.625rem] font-semibold">{tr('نقطة', 'pts')}</span>
            </span>
            <div>
              <h2 className="text-lg font-bold">{tr(ar, en)}</h2>
              <p className="mt-1 text-slate-600">{tr(textAr, textEn)}</p>
            </div>
          </li>
        ))}
      </ul>
      <div className="panel mt-8 space-y-3 p-5">
        <h2 className="flex items-center gap-2 text-lg font-bold"><ShieldCheck className="size-5 text-brand-600" /> {tr('أسئلة سريعة', 'Quick questions')}</h2>
        <p><b>{tr('الشركة الجديدة كم تاخذ؟', 'What does a new company get?')}</b> {tr('تبدأ في النص تقريبًا، عشان ما تنظلم ولا تتقدم على اللي أثبتوا نفسهم — وترتفع مع أول طلبات وتقييمات.', 'It starts around the middle, so it is neither punished nor ahead of proven companies — and rises with its first jobs and reviews.')}</p>
        <p><b>{tr('هل Pro يرفع الدرجة؟', 'Does Pro raise the score?')}</b> {tr('لا. الدرجة جودة بس. Pro يعطي ظهور أعلى بسيط بين الشركات المتقاربة في البحث، لكن ما يلمس الدرجة نفسها.', 'No. The score is quality only. Pro gives a small boost among similar companies in search, but never touches the score itself.')}</p>
        <p><b>{tr('أنا شركة — كيف أرفعها؟', 'I’m a company — how do I raise it?')}</b> {tr('لوحتك فيها درجتك بالتفصيل ونصايح من أضعف نقطتين عندك. وإذا نزلت 5 نقاط في أسبوع يوصلك تنبيه بالسبب.', 'Your dashboard shows your score in detail with tips for your two weakest parts, and you get an alert with the reason if it drops 5 points in a week.')}</p>
      </div>
      <p className="mt-6"><Link to="/search?sort=score" className="link">{tr('شوف الشركات الأعلى درجة', 'See the highest-scoring companies')}</Link></p>
    </div>
  );
}
