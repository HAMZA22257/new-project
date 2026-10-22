import { sql } from '../db/index.js';
import { priceGuide } from './discovery.js';

/*
  أسئلة وأجوبة صفحة الخدمة ("سباكة في الرياض"): تتكتب تلقائيًا من بيانات حقيقية (الأسعار وعدد الشركات)،
  ونفس النص يطلع في الصفحة وفي بيانات جوجل (FAQPage) — جوجل ما يقبلها إلا لو الأسئلة ظاهرة في الصفحة.
*/

const fmt = (n) => Number(n).toLocaleString('en-US');

async function countVerified(serviceId, cityId) {
  const [{ n }] = await sql`
    SELECT COUNT(DISTINCT c.id)::int AS n FROM companies c JOIN company_services cs ON cs.company_id = c.id
    WHERE c.status = 'verified' AND cs.service_id = ${serviceId}
      ${cityId ? sql`AND (c.city_id = ${cityId} OR EXISTS (SELECT 1 FROM company_service_areas sa WHERE sa.company_id = c.id AND sa.city_id = ${cityId}))` : sql``}`;
  return n;
}

/** [{ qAr, aAr, qEn, aEn }] — service/city من الكتالوج (city اختياري = كل السعودية) */
export async function serviceFaq(service, city = null) {
  const [count, cityGuide] = await Promise.all([countVerified(service.id, city?.id ?? null), priceGuide(service.id, city?.id ?? null)]);
  const guide = cityGuide || (city ? await priceGuide(service.id, null) : null);
  const whereAr = city ? `في ${city.nameAr}` : 'في السعودية';
  const whereEn = city ? `in ${city.nameEn}` : 'in Saudi Arabia';
  const guideWhereAr = cityGuide || !city ? whereAr : 'في السعودية';
  const guideWhereEn = cityGuide || !city ? whereEn : 'in Saudi Arabia';
  const items = [];

  if (guide) {
    items.push({
      qAr: `كم سعر ${service.nameAr} ${whereAr}؟`,
      aAr: `على فزعة، سعر ${service.nameAr} ${guideWhereAr} عادةً من ${fmt(guide.low)} لـ ${fmt(guide.high)} ريال، والمتوسط حوالي ${fmt(guide.median)} ريال — من ${guide.source === 'quotes' ? 'عروض أسعار حقيقية أرسلتها الشركات للعملاء' : 'الأسعار اللي معلنتها الشركات'}. السعر النهائي يعتمد على حجم الشغل، وتقدر تطلب عرض سعر مجاني من كذا شركة وتقارن.`,
      qEn: `How much does ${service.nameEn} cost ${whereEn}?`,
      aEn: `On Fazaa, ${service.nameEn} ${guideWhereEn} usually costs ${fmt(guide.low)}–${fmt(guide.high)} SAR, around ${fmt(guide.median)} SAR on average — based on ${guide.source === 'quotes' ? 'real quotes companies sent to customers' : 'prices companies list'}. The final price depends on the job; you can request free quotes from several companies and compare.`,
    });
  }
  if (count > 0) {
    items.push({
      qAr: `كم شركة ${service.nameAr} موثّقة ${whereAr}؟`,
      aAr: `فيه ${fmt(count)} ${count === 1 ? 'شركة' : count <= 10 ? 'شركات' : 'شركة'} ${service.nameAr} ${whereAr} على فزعة، وكل وحدة سجلها التجاري متحقق منه. تقدر تقارن تقييماتها وأسعارها وسرعة ردها قبل ما تختار.`,
      qEn: `How many verified ${service.nameEn} companies are there ${whereEn}?`,
      aEn: `There ${count === 1 ? 'is' : 'are'} ${fmt(count)} ${service.nameEn} ${count === 1 ? 'company' : 'companies'} ${whereEn} on Fazaa, each with a verified commercial registration. Compare their reviews, prices and response time before you choose.`,
    });
  }
  items.push(
    {
      qAr: `كيف أطلب ${service.nameAr} ${whereAr}؟`,
      aAr: `اختر الشركة اللي تناسبك واضغط "اطلب الخدمة"، واكتب تفاصيل الشغل (وصوّر المشكلة لو تبي). الشركة ترد عليك داخل فزعة بالموعد والسعر، وتقدر تطلب عروض من كذا شركة مرة وحدة وتقارن بينها.`,
      qEn: `How do I book ${service.nameEn} ${whereEn}?`,
      aEn: `Pick a company and tap "Request service", then describe the job (add photos if you like). The company replies on Fazaa with a time and price — or request quotes from several companies at once and compare.`,
    },
    {
      qAr: 'هل الطلب على فزعة مجاني؟',
      aAr: 'إيه، الطلب ومقارنة العروض مجانية للعميل. الدفع يكون للشركة مباشرة على حسب اتفاقكم.',
      qEn: 'Is requesting on Fazaa free?',
      aEn: 'Yes — requesting and comparing quotes is free for customers. You pay the company directly, as you agree.',
    },
    {
      qAr: `أقدر أطلب ${service.nameAr} مستعجل؟`,
      aAr: 'إيه، من "فزعة الآن" تشوف الشركات الفاتحة الحين والقريبة منك، وترسل طلب عاجل يوصل لهم على طول.',
      qEn: `Can I get urgent ${service.nameEn}?`,
      aEn: 'Yes — "Fazaa Now" shows companies that are open right now and close to you, and you can send an urgent request that reaches them right away.',
    }
  );
  return items;
}

/** بيانات جوجل (FAQPage) من نفس الأسئلة */
export const faqJsonLd = (items) => ({
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: items.map((x) => ({ '@type': 'Question', name: x.qAr, acceptedAnswer: { '@type': 'Answer', text: x.aAr } })),
});
