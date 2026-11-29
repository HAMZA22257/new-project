import { Check } from 'lucide-react';
import { cx } from './ui.jsx';
import { useI18n } from '../lib/i18n.jsx';

/** مزايا الباقة كما في قاعدة البيانات (حدود الصور والخدمات والمزايا) — الميزة غير المتاحة تظهر مشطوبة */
export default function PlanFeatures({ plan }) {
  const { tr } = useI18n();
  const f = plan.features || {};
  const pro = plan.tier === 'pro';
  const items = [
    plan.limits.photos == null
      ? [true, tr('صور أعمال بلا حدود', 'Unlimited portfolio images')]
      : [true, tr(`حتى ${plan.limits.photos} صور في معرض الأعمال`, `Up to ${plan.limits.photos} portfolio images`)],
    plan.limits.services == null
      ? [true, tr('خدمات وأسعار بلا حدود', 'Unlimited services & prices')]
      : [true, tr(`حتى ${plan.limits.services} خدمات`, `Up to ${plan.limits.services} services`)],
    [!!f.proBadge, tr('شارة Pro على صفحتك وبطاقتك (ثقة أكثر)', 'A Pro badge on your page and card')],
    [!!f.searchBoost, tr('ظهور أعلى في نتايج البحث', 'Higher placement in search results')],
    [!!f.featured, tr('تطلع في قسم "شركات مميزة"', 'A spot in the Featured section')],
    [pro, tr('تشوف طلبات السوق قبل غيرك بنص ساعة', 'See job-board posts 30 minutes before others')],
    [true, pro ? tr('عروض بلا حدود في سوق الطلبات', 'Unlimited job-board offers') : tr('10 عروض بالشهر في سوق الطلبات', '10 job-board offers a month')],
    [true, (f.teamMembers ?? 1) > 1 ? tr(`فريق فنيين لين ${f.teamMembers}`, `Up to ${f.teamMembers} technicians`) : tr('فني واحد في فريقك', 'One technician on your team')],
    [!!f.crm, tr('سجل عملائك: طلباتهم وملاحظاتك عنهم', 'Your customer list with notes')],
    [!!f.autoReply, tr('رد تلقائي فوري على كل طلب جديد', 'Instant auto-reply to every new request')],
    [!!f.marketCommissionDiscount, f.marketCommissionDiscount ? tr(`خصم ${f.marketCommissionDiscount}% على عمولة فزعة ماركت`, `${f.marketCommissionDiscount}% off the Fazaa Market commission`) : tr('خصم على عمولة فزعة ماركت', 'Discount on the market commission')],
    [pro, tr('أكواد خصم خاصة لعملائك', 'Your own discount codes for customers')],
    [pro, tr('Excel شهري للمحاسب', 'Monthly Excel for your accountant')],
    [true, pro ? tr('40 كتابة بالذكاء الاصطناعي باليوم', '40 AI drafts a day') : tr('10 كتابات بالذكاء الاصطناعي باليوم', '10 AI drafts a day')],
    [!!f.websiteLink, tr('روابط موقعك وحساباتك الاجتماعية', 'Website & social links on your page')],
    [true, tr(`إحصائيات آخر ${f.analyticsDays || 30} يومًا`, `${f.analyticsDays || 30} days of analytics`)],
  ];
  return (
    <ul className="my-5 space-y-2 text-[0.9375rem]">
      {items.map(([on, text]) => (
        <li key={text} className={cx('flex items-start gap-2', !on && 'text-slate-500 line-through decoration-slate-300')}>
          <Check className={cx('mt-1 size-4 shrink-0', on ? 'text-brand-600' : 'text-slate-300')} aria-hidden="true" /> {text}
        </li>
      ))}
    </ul>
  );
}
