import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Search, SlidersHorizontal, MessageCircle, FileCheck2, ListChecks, Inbox, ShieldCheck, Scale, Users, Target, Mail, BadgeCheck, PhoneCall, CircleCheck, Briefcase, ClipboardList,
} from 'lucide-react';
import { Alert, Badge, Button, ErrorAlert, TextArea, TextField, useForm, cx } from '../components/ui.jsx';
import PhoneField from '../components/PhoneField.jsx';
import PageHero from '../components/PageHero.jsx';
import { CountUp } from '../components/Motion.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useAuth, useHideBusiness, useIsCustomer } from '../lib/auth.jsx';
import { useSite } from '../lib/site.jsx';
import { useCatalog } from '../lib/catalog.js';
import { post } from '../lib/api.js';
import { arCount } from '../lib/format.js';
import { usePageTitle } from '../lib/usePageTitle.js';
import { useTurnstile } from '../components/Turnstile.jsx';

/** خطوات متتالية: رقم الخطوة ثم أيقونتها وعنوانها */
function Steps({ items }) {
  return (
    <ol className="grid gap-4 sm:grid-cols-2" data-reveal>
      {items.map(([IconC, title, text], i) => (
        <li key={title} className="card flex gap-4 p-5">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand-600 text-lg font-bold text-white tabular-nums">{i + 1}</span>
          <div>
            <h3 className="flex items-center gap-2 text-lg font-bold">
              <IconC className="size-5 text-brand-600" aria-hidden="true" /> {title}
            </h3>
            <p className="mt-1 text-slate-600">{text}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

export function HowItWorks() {
  const { tr } = useI18n();
  const customer = useHideBusiness();
  usePageTitle(tr('كيف تشتغل فزعة؟', 'How it works'));
  return (
    <>
      <PageHero title={tr('كيف تشتغل فزعة؟', 'How Fazaa works')} subtitle={tr('ببساطة: دوّر، قارن، وبعدين كلّمهم.', 'Search, compare, get in touch. That’s it.')} />
      <div className="container-page space-y-14 py-12">
        <section>
          <h2 className="mb-5 text-2xl font-bold">{tr('للعملاء', 'For customers')}</h2>
          <Steps
            items={[
              [Search, tr('دوّر على الخدمة', 'Search for a service'), tr('اكتب وش تحتاج (مثل: صيانة مكيفات) واختر مدينتك. ما تحتاج حساب عشان تدوّر.', 'Tell us what you need and choose your city — no account required.')],
              [SlidersHorizontal, tr('قارن بين الشركات', 'Compare companies'), tr('استخدم الفلاتر: السعر، التقييم، المسافة، السجل الموثّق، واللي فاتحين الحين.', 'Narrow results by price, rating, distance, verification and opening hours.')],
              [MessageCircle, tr('كلّمهم أو أرسل طلب', 'Contact or send a request'), tr('اتصل أو راسلهم واتساب على طول، أو أرسل طلب خدمة وتابعه خطوة بخطوة.', 'Call or WhatsApp the company directly, or send a request and follow it step by step.')],
            ]}
          />
        </section>
        {/* العميل المسجّل ما يحتاج خطوات تسجيل الشركات */}
        {!customer && (
          <section id="companies">
          <h2 className="mb-5 text-2xl font-bold">{tr('للشركات ومقدمي الخدمات', 'For businesses')}</h2>
          <Steps
            items={[
              [FileCheck2, tr('سجّل برقم السجل التجاري', 'Register with your CR'), tr('سوّ حساب شركة وأدخل رقم السجل. نتحقق منه من المصدر الرسمي إذا توفر، أو يراجعه فريقنا.', 'Create a business account with your CR number. We verify it through official sources or a manual review.')],
              [ListChecks, tr('أكمل ملفك', 'Complete your profile'), tr('أضف الشعار والوصف والخدمات والأسعار وأوقات الدوام ومناطق الخدمة والصور.', 'Add your logo, description, services, prices, working hours, service areas and photos.')],
              [ShieldCheck, tr('المراجعة والنشر', 'Review & publish'), tr('فريق فزعة يراجع ملفك، وبعد الموافقة تطلع شركتك في نتائج البحث.', 'Our team reviews your profile. Once approved, you appear in search results.')],
              [Inbox, tr('استقبل العملاء', 'Get customers'), tr('تجيك الاتصالات ورسائل الواتساب وطلبات الخدمة، وتتابع إحصائياتك من لوحة التحكم.', 'Receive calls, WhatsApp messages and requests — and track your performance from your dashboard.')],
            ]}
          />
          <div className="mt-6">
            <Button size="lg" to="/register?type=company">{tr('سجّل شركتك مجانًا', 'List your business for free')}</Button>
          </div>
          </section>
        )}
        <section className="card p-6">
          <h2 className="flex items-center gap-2 text-xl font-bold"><Scale className="size-5 text-brand-600" /> {tr('كيف نرتّب النتائج؟', 'How we rank results')}</h2>
          <p className="mt-2 text-slate-700">
            {tr(
              'الترتيب الافتراضي يعتمد على قد إيش الشركة تطابق بحثك، وبعدها درجة فزعة: التقييمات الموثّقة، الالتزام بالطلبات، سرعة الرد، التوثيق، الخبرة، واكتمال الملف. مشتركين Pro ياخذون دفعة صغيرة في الترتيب (4 نقاط من 100) وعليهم علامة واضحة، والشركات المميزة تطلع في قسم لحاله.',
              'By default, results are ranked by how well they match your search, then by the Fazaa score: verified ratings, reliability, reply speed, verification, experience and profile completeness. Pro members get a small ranking boost (4 points out of 100) and are clearly labeled; featured companies appear in their own section.'
            )}
          </p>
        </section>
      </div>
    </>
  );
}

export function About() {
  const { tr, isAr, locale } = useI18n();
  const customer = useIsCustomer();
  const { content } = useSite();
  const { services, cities, categories } = useCatalog();
  usePageTitle(tr('عن فزعة', 'About'));
  const custom = content?.[isAr ? 'aboutAr' : 'aboutEn'];
  // معنى كل شارة في صفحات الشركات (نفس الشارات وألوانها)
  const badges = [
    ['green', BadgeCheck, tr('سجل تجاري موثّق', 'CR verified'), tr('راجعنا السجل التجاري للشركة من مصدر رسمي أو من وثيقة السجل، وتأكدنا إنه ساري.', 'We checked the company’s commercial registration against an official source or its CR document, and confirmed it’s active.')],
    ['brand', PhoneCall, tr('تواصل موثّق', 'Contact verified'), tr('تأكدنا إن رقم التواصل في صفحة الشركة فعلًا حقها.', 'We confirmed the contact number on the company page really belongs to it.')],
    ['amber', CircleCheck, tr('تقييمات عملاء موثّقة', 'Verified customer reviews'), tr('كل تقييم كتبه عميل خلّص طلب حقيقي عن طريق فزعة، ومرة وحدة لكل طلب.', 'Every review was written by a customer who completed a real request through Fazaa, once per request.')],
  ];
  const numbers = [
    [services.length, tr(arCount(services.length, 'خدمة', 'خدمات'), 'services')],
    [categories.length, tr(arCount(categories.length, 'قسم', 'أقسام'), 'categories')],
    [cities.length, tr(arCount(cities.length, 'مدينة', 'مدن'), 'cities')],
  ];
  return (
    <>
      <PageHero title={tr('عن فزعة', 'About Fazaa')} subtitle={tr('حلقة وصل موثوقة ومنظمة بين العميل ومقدم الخدمة.', 'A trusted, well-organized bridge between customers and service providers.')}>
        {services.length > 0 && (
          <dl className="animate-rise mt-8 flex flex-wrap gap-x-10 gap-y-4" style={{ '--delay': '140ms' }}>
            {numbers.map(([n, label]) => (
              <div key={label}>
                <dt className="sr-only">{label}</dt>
                <dd className="text-3xl font-extrabold text-ink-700"><CountUp value={n} locale={locale} /></dd>
                <dd className="text-sm text-slate-500">{label}</dd>
              </div>
            ))}
          </dl>
        )}
      </PageHero>
      <div className="container-page grid gap-6 py-12 md:grid-cols-3">
        {[
          [Target, tr('فكرتنا', 'Our idea'), tr('الواحد ما يدوّر على اسم شركة، يدوّر على حل لمشكلته. فزعة تجمع مقدمي الخدمات في مكان واحد عشان يسهل عليك البحث والمقارنة والاختيار.', 'People don’t search for company names — they search for solutions. Fazaa brings providers together in one place, so finding the right one is easy.')],
          [ShieldCheck, tr('الثقة أولًا', 'Trust first'), tr('نوضح لك بالضبط وش تحققنا منه في كل شركة، والتقييمات مربوطة بطلبات حقيقية مكتملة عشان نقلل التقييمات الوهمية.', 'We show exactly what we verified, and every review is tied to a completed request — so fake reviews don’t get in.')],
          [Users, tr('فزعة مو شركة صيانة', 'A platform, not a contractor'), tr('فزعة ما تبيع الخدمة بنفسها؛ الاتفاق والتنفيذ يكون على طول بينك وبين مقدم الخدمة.', 'Fazaa doesn’t sell services itself — you agree on the work directly with the provider.')],
        ].map(([IconC, title, text]) => (
          <section key={title} className="card p-6">
            <span className="flex size-11 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
              <IconC className="size-5.5" aria-hidden="true" />
            </span>
            <h2 className="mt-3 text-xl font-bold">{title}</h2>
            <p className="mt-2 text-slate-700">{text}</p>
          </section>
        ))}
      </div>
      {custom && custom.trim() && (
        <div className="container-page max-w-3xl pb-12">
          <div className="whitespace-pre-line text-[1.0625rem] leading-loose text-slate-800">{custom}</div>
        </div>
      )}

      <section className="border-y border-slate-200 bg-white py-14" data-reveal>
        <div className="container-page">
          <h2 className="text-2xl sm:text-3xl">{tr('وش تعني الشارات؟', 'What the badges mean')}</h2>
          <p className="mt-1.5 max-w-xl text-slate-600">{tr('الشارات في صفحة كل شركة توضح بالضبط وش تحققنا منه، وما نعطي أي شارة بدون تحقق فعلي.', 'The badges on each company page show exactly what we verified. We never grant one without a real check.')}</p>
          <ul className="mt-8 grid gap-4 md:grid-cols-3">
            {badges.map(([tone, IconC, label, text]) => (
              <li key={label} className="rounded-3xl border border-slate-200 p-5">
                <Badge tone={tone} icon={IconC}>{label}</Badge>
                <p className="mt-3 text-slate-700">{text}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <div className="container-page grid gap-4 py-14 md:grid-cols-2" data-reveal>
        <Link to="/services" className="card lift group flex items-center gap-4 rounded-3xl p-6">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-brand-600 text-white"><Search className="size-6" aria-hidden="true" /></span>
          <span>
            <span className="block text-lg font-bold text-ink-700">{tr('تدوّر على خدمة؟', 'Looking for a service?')}</span>
            <span className="text-slate-600">{tr('تصفّح الخدمات وقارن بين الشركات في مدينتك.', 'Browse services and compare companies in your city.')}</span>
          </span>
        </Link>
        {customer ? (
          <Link to="/account/requests" className="card lift group flex items-center gap-4 rounded-3xl p-6">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-[var(--sun)] text-ink-700"><ClipboardList className="size-6" aria-hidden="true" /></span>
            <span>
              <span className="block text-lg font-bold text-ink-700">{tr('طلباتك', 'Your requests')}</span>
              <span className="text-slate-600">{tr('تابع طلباتك وعروض الأسعار والمواعيد من مكان واحد.', 'Follow your requests, quotes and appointments in one place.')}</span>
            </span>
          </Link>
        ) : (
          <Link to="/business" className="card lift group flex items-center gap-4 rounded-3xl p-6">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-[var(--sun)] text-ink-700"><Briefcase className="size-6" aria-hidden="true" /></span>
            <span>
              <span className="block text-lg font-bold text-ink-700">{tr('عندك شركة؟', 'Own a business?')}</span>
              <span className="text-slate-600">{tr('سجّلها مجانًا وتجيك عملاء جدد.', 'List it for free and get new customers.')}</span>
            </span>
          </Link>
        )}
      </div>
    </>
  );
}

export function Contact() {
  const hideBusiness = useHideBusiness();
  const { tr, isAr } = useI18n();
  const { user } = useAuth();
  const site = useSite();
  usePageTitle(tr('كلّمنا', 'Contact us'));
  const f = useForm({ name: user?.name || '', email: user?.email || '', phone: '', subject: '', message: '', website: '' });
  const human = useTurnstile();
  const [sent, setSent] = useState(false);

  async function submit(e) {
    e.preventDefault();
    const ok = await f.submit((body) => post('/contact', { ...body, turnstileToken: human.token() }));
    human.reset();
    if (ok) setSent(true);
  }

  return (
    <>
      <PageHero title={tr('كلّمنا', 'Contact us')} subtitle={tr('عندك سؤال أو اقتراح أو مشكلة؟ يسعدنا نسمع منك.', 'Questions, ideas or feedback? We’d love to hear from you.')} />
      <div className="container-page grid gap-8 py-12 lg:grid-cols-[1fr_320px]">
        <div className="card p-6">
          {sent ? (
            <Alert tone="success" title={tr('وصلت رسالتك', 'Message received')}>
              {tr('شكرًا على تواصلك. فريق فزعة بيرد عليك على إيميلك.', 'Thank you! The Fazaa team will get back to you by email.')}
            </Alert>
          ) : (
            <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
              <ErrorAlert error={f.error} className="sm:col-span-2" />
              <TextField label={tr('الاسم', 'Name')} required value={f.values.name} onChange={f.set('name')} error={f.errors.name} maxLength={80} autoComplete="name" />
              <TextField label={tr('البريد الإلكتروني', 'Email')} type="email" required value={f.values.email} onChange={f.set('email')} error={f.errors.email} autoComplete="email" />
              <PhoneField label={tr('الجوال (اختياري)', 'Phone (optional)')} value={f.values.phone} onChange={f.set('phone')} error={f.errors.phone} />
              <TextField label={tr('الموضوع', 'Subject')} required value={f.values.subject} onChange={f.set('subject')} error={f.errors.subject} maxLength={120} />
              <TextArea className="sm:col-span-2" label={tr('رسالتك', 'Message')} required rows={6} maxLength={3000} value={f.values.message} onChange={f.set('message')} error={f.errors.message} />
              {/* حقل مخفي لاصطياد البرامج الآلية */}
              <div className="hidden" aria-hidden="true">
                <label>
                  Website <input tabIndex={-1} autoComplete="off" value={f.values.website} onChange={f.set('website')} />
                </label>
              </div>
              {human.widget && <div className="sm:col-span-2">{human.widget}</div>}
              <div className="sm:col-span-2">
                <Button type="submit" loading={f.submitting}>{tr('أرسل الرسالة', 'Send message')}</Button>
              </div>
            </form>
          )}
        </div>
        <aside className="card h-fit p-6">
          <Mail className="size-8 text-brand-600" aria-hidden="true" />
          {hideBusiness ? (
            <>
              <h2 className="mt-3 text-lg font-bold">{tr('عندك سؤال عن طلب؟', 'A question about a request?')}</h2>
              <p className="mt-1 text-slate-600">{tr('اكتب رقم الطلب في رسالتك ونرد عليك بأسرع وقت. ولمتابعة طلب مفتوح، افتحه من «طلباتي».', 'Include the request number and we will reply quickly. To follow an open request, open it from “My requests”.')}</p>
            </>
          ) : (
            <>
              <h2 className="mt-3 text-lg font-bold">{tr('للشركات', 'Businesses')}</h2>
              <p className="mt-1 text-slate-600">{tr('إذا تبي تعدل اسم الشركة أو تنقل ملكية سجل تجاري أو تحذف حساب شركة، اكتب لنا من هنا مع رقم السجل.', 'To rename a company, claim a CR or close a business account, contact us and include your CR number.')}</p>
            </>
          )}
          {(site.contact?.email || site.contact?.phone || site.contact?.whatsapp) && (
            <dl className="mt-5 space-y-2 border-t border-slate-100 pt-4 text-[0.9375rem]">
              {site.contact.email && <div><dt className="text-sm text-slate-500">{tr('البريد', 'Email')}</dt><dd><a className="link" href={`mailto:${site.contact.email}`}><bdi>{site.contact.email}</bdi></a></dd></div>}
              {site.contact.phone && <div><dt className="text-sm text-slate-500">{tr('الهاتف', 'Phone')}</dt><dd dir="ltr" className="text-start">{site.contact.phone}</dd></div>}
              {site.contact.whatsapp && <div><dt className="text-sm text-slate-500">{tr('واتساب', 'WhatsApp')}</dt><dd dir="ltr" className="text-start">{site.contact.whatsapp}</dd></div>}
              {(isAr ? site.contact.addressAr : site.contact.addressEn) && <div><dt className="text-sm text-slate-500">{tr('العنوان', 'Address')}</dt><dd>{isAr ? site.contact.addressAr : site.contact.addressEn}</dd></div>}
            </dl>
          )}
        </aside>
      </div>
    </>
  );
}

export function Legal({ kind }) {
  const { tr, isAr } = useI18n();
  const { content } = useSite();
  const terms = kind === 'terms';
  usePageTitle(terms ? tr('الشروط والأحكام', 'Terms') : tr('سياسة الخصوصية', 'Privacy'));
  const custom = content?.[`${kind}${isAr ? 'Ar' : 'En'}`];
  const sections = terms
    ? [
        [tr('طبيعة الخدمة', 'The service'), tr('فزعة منصة وسيطة لعرض مقدمي الخدمات والتواصل معهم. لا تقدم فزعة الخدمات بنفسها وليست طرفًا في الاتفاق بين العميل ومقدم الخدمة.', 'Fazaa is an intermediary platform. It does not provide services itself and is not a party to agreements between customers and providers.')],
        [tr('حدود مسؤولية فزعة', 'Limits of Fazaa’s liability'), tr('الحماية والضمان واسترجاع المبالغ تشمل فقط المبالغ المدفوعة عن طريق فزعة (بوابة الدفع داخل المنصة أو حساب فزعة الرسمي المعروض في صفحة الدفع). أي اتفاق أو دفع مباشر لمقدم الخدمة أو البائع خارج المنصة (نقدًا، تحويل بنكي، STC Pay، بطاقات شحن، أو غيرها) يتم على مسؤولية أطرافه وحدهم، ولا تطلب فزعة أي عربون أو مبلغ مقدم إلا عن طريقها، ولا تتحمل فزعة ولا الجهة المشغّلة لها أي تعويض عنه. لا تطلب فزعة من أحد كود التحقق أو بيانات البطاقة أو كلمة المرور أو موافقة نفاذ، ومشاركتها تكون على مسؤولية صاحبها. مقدم الخدمة أو البائع مسؤول وحده عن جودة عمله ومنتجاته وما يقع منه أو من عماله من ضرر أو احتيال، وتلتزم فزعة بالتعاون الكامل مع الجهات المختصة وتسليم ما لديها من بيانات عند طلبها نظامًا.', 'Protection, guarantees and refunds cover only amounts paid through Fazaa (the in-app payment gateway or Fazaa’s official account shown on the payment page). Any agreement or direct payment to the provider or seller outside the platform (cash, bank transfer, STC Pay, gift cards or other) is at the sole risk of its parties, Fazaa never asks for a deposit or advance except through itself, and neither Fazaa nor its operating entity owes any compensation for it. Fazaa never asks anyone for a verification code, card details, password or Nafath approval; sharing them is at the owner’s own risk. The provider or seller alone is responsible for the quality of their work and products and for any damage or fraud by them or their workers. Fazaa cooperates fully with the authorities and hands over data when lawfully requested.')],
        [tr('مسؤولية الشركات', 'Business responsibilities'), tr('تلتزم الشركات بصحة بياناتها وأسعارها وصورها وتحديثها، وبامتلاكها لحقوق الصور المنشورة.', 'Businesses must keep their data, prices and photos accurate and own the rights to published photos.')],
        [tr('التقييمات', 'Reviews'), tr('التقييم متاح فقط بعد إكمال طلب عبر المنصة، ويجب أن يعكس تجربة حقيقية. يحق لفزعة إخفاء التقييمات المخالفة.', 'Reviews are allowed only after a completed request and must reflect a real experience. Fazaa may hide abusive reviews.')],
        [tr('الحسابات', 'Accounts'), tr('أنت مسؤول عن سرية كلمة مرورك. يحق لفزعة تعليق الحسابات المخالفة أو المشبوهة.', 'You are responsible for your password. Fazaa may suspend abusive or suspicious accounts.')],
        [tr('البلاغات', 'Reports'), tr('يمكن الإبلاغ عن أي شركة، ويراجع فريق فزعة البلاغات ويتخذ الإجراء المناسب.', 'Anyone can report a company; our team reviews reports and acts accordingly.')],
        [tr('الأسعار والضريبة والعمولة', 'Prices, VAT and commission'), tr('تُعرض الأسعار بالريال السعودي، ويوضح كل عرض سعر هل هو شامل ضريبة القيمة المضافة (15%) أم لا. تتقاضى فزعة من مقدم الخدمة عمولة معلنة عن الطلبات المدفوعة عبر المنصة، ولا تُضاف أي رسوم خفية على العميل. تُصدر للعميل فاتورة ضريبية من مقدم الخدمة المسجل في ضريبة القيمة المضافة.', 'Prices are in SAR and each quote states whether it includes 15% VAT. Fazaa charges providers a published commission on paid jobs; customers pay no hidden fees. VAT-registered providers issue a tax invoice.')],
        [tr('الدفع والإلغاء والاسترداد', 'Payment, cancellation and refunds'), tr('الدفع الإلكتروني يتم عبر بوابة دفع مرخصة، ويُحفظ المبلغ حتى تأكيد إنجاز الخدمة ثم يُحوَّل لمقدم الخدمة. الإلغاء مجاني قبل الموعد بـ 24 ساعة أو أكثر، والإلغاء المتأخر في الحجز الفوري قد يُخصم منه العربون. إذا لم تُنفذ الخدمة أو نُفذت بشكل مخالف يمكنك فتح بلاغ خلال 7 أيام، ويُعاد المبلغ بنفس وسيلة الدفع بعد المراجعة.', 'Online payments go through a licensed gateway and are held until the job is confirmed, then released to the provider. Cancelling 24+ hours before the appointment is free; late cancellation of an instant booking may forfeit the deposit. If a job was not done or done wrongly, open an issue within 7 days and the amount is refunded to the original payment method after review.')],
        [tr('مقدمو الخدمة والعمالة', 'Providers and workers'), tr('تلتزم الشركات والفنيون بسجل تجاري ساري أو وثيقة عمل حر نظامية، وبأن يكون كل عامل يرسلونه لديه هوية أو إقامة سارية ومصرح له بالعمل وفق أنظمة وزارة الداخلية ووزارة الموارد البشرية. يحق لفزعة إيقاف أي حساب يخالف ذلك.', 'Businesses and technicians must hold a valid CR or freelance document, and every worker they send must have a valid ID or iqama and be legally permitted to work under Saudi Ministry of Interior and HR rules. Fazaa may suspend any account that breaches this.')],
        [tr('المحتوى الممنوع', 'Prohibited content'), tr('يُمنع نشر أي محتوى يخالف النظام العام أو الآداب العامة أو نظام مكافحة الجرائم المعلوماتية، أو يتضمن تشهيرًا أو انتحالًا أو احتيالًا، أو بيانات تواصل لتجاوز المنصة. تُحذف المخالفات وقد تُبلَّغ الجهات المختصة عند اللزوم.', 'No content that breaches public order, morals or the Anti-Cyber Crime Law, or that defames, impersonates, defrauds, or shares contact details to bypass the platform. Violations are removed and may be reported to the authorities.')],
        [tr('الشكاوى', 'Complaints'), tr('ترسل شكواك من صفحة «كلّمنا» أو من داخل الطلب، ونرد عليها خلال 3 أيام عمل. إذا لم تُحل يحق لك التقدم لوزارة التجارة عبر الرقم 1900 أو تطبيق «بلاغ تجاري».', 'Send complaints via Contact us or inside the request; we reply within 3 business days. If unresolved, you may contact the Ministry of Commerce on 1900 or the Balagh Tejari app.')],
        [tr('النظام الحاكم', 'Governing law'), tr('تخضع هذه الشروط لأنظمة المملكة العربية السعودية، ومنها نظام التجارة الإلكترونية ونظام حماية البيانات الشخصية، وتختص المحاكم السعودية بأي نزاع. نُبلغ المستخدمين بأي تعديل جوهري قبل سريانه.', 'These terms are governed by Saudi law, including the E-Commerce Law and the PDPL; Saudi courts have jurisdiction. Material changes are announced before they take effect.')],
      ]
    : [
        [tr('ما نجمعه', 'What we collect'), tr('الاسم والبريد الإلكتروني ورقم الجوال (اختياري)، وبيانات الطلبات التي ترسلها. لا نطلب رقم الهوية من العملاء ولا نخزن بيانات بطاقات الدفع (تحفظها بوابة الدفع المرخصة). الفنيون فقط يرفعون صورة الهوية أو الإقامة للتوثيق، وتُحذف الصورة بمجرد اتخاذ القرار ونحتفظ بآخر 4 أرقام وتاريخ الانتهاء فقط. الشركات ترفع وثيقة السجل التجاري.', 'Name, email, optional mobile, and the requests you send. We never ask customers for national ID and never store card data (the licensed gateway does). Only technicians upload an ID/iqama photo for verification; it is deleted once decided and we keep only the last 4 digits and expiry date. Businesses upload their CR document.')],
        [tr('لماذا نجمعها', 'Why we use it'), tr('لتنفيذ طلباتك وربطك بمقدم الخدمة، وإرسال الإشعارات والفواتير، ومنع الاحتيال، والوفاء بالالتزامات النظامية (مثل حفظ الفواتير). الأساس النظامي: تنفيذ الاتفاق معك، أو موافقتك، أو التزام نظامي.', 'To fulfil your requests, connect you with providers, send notifications and invoices, prevent fraud, and meet legal duties (e.g. keeping invoices). Legal basis: performing our agreement, your consent, or a legal obligation.')],
        [tr('الموقع الجغرافي', 'Location'), tr('نستخدم موقعك فقط عند موافقتك لعرض الأقرب، ولا نحفظه ولا نشاركه مع الشركات. عنوانك في الطلب لا يظهر للشركة إلا بعد قبولها الطلب.', 'Location is used only with consent to sort by distance and is never stored or shared. Your request address is shown only after acceptance.')],
        [tr('حماية البيانات', 'Security'), tr('كلمات المرور مشفرة بخوارزمية Argon2id، والاتصال مشفر عبر HTTPS، والصور تُنظف من بيانات الموقع المخفية، ووثائق السجل التجاري خاصة لا يراها إلا فريق المراجعة، والإحصائيات لا تخزن عنوان IP الحقيقي للزوار.', 'Passwords are hashed with Argon2id, traffic uses HTTPS, photos are stripped of location metadata, CR documents are private to the review team, and analytics never store visitor IPs.')],
        [tr('مع من نشارك', 'Sharing'), tr('لا نبيع بياناتك. تُشارك بيانات الطلب مع الشركة التي اخترتها فقط.', 'We never sell your data. Request details are shared only with the company you choose.')],
        [tr('مزودو الخدمة التقنية والنقل خارج المملكة', 'Processors and transfers abroad'), tr('نستعين بمزودين لاستضافة الملفات وإرسال البريد وبوابة الدفع وخدمات الذكاء الاصطناعي (فحص صور الهوية والمساعد الذكي). بعض هؤلاء قد يعالج البيانات خارج المملكة، ولا نرسل لهم إلا الحد الأدنى اللازم وبضمانات تعاقدية وفق لائحة نقل البيانات الشخصية خارج المملكة.', 'We use processors for file hosting, email, the payment gateway and AI services (ID photo checks and the assistant). Some may process data outside Saudi Arabia; we send only the minimum needed, under contractual safeguards per the PDPL transfer regulation.')],
        [tr('مدة الاحتفاظ', 'Retention'), tr('نحتفظ ببياناتك ما دام حسابك قائمًا. عند حذف الحساب تُحذف أو تُجهَّل خلال 30 يومًا، عدا ما يلزمنا النظام بحفظه كالفواتير والسجلات المالية (حتى 6 سنوات حسب أنظمة الزكاة والضريبة).', 'We keep your data while your account exists. On deletion it is erased or anonymised within 30 days, except what the law requires us to keep, such as invoices and financial records (up to 6 years under tax rules).')],
        [tr('ملفات تعريف الارتباط', 'Cookies'), tr('نستخدم ملفات ضرورية فقط لتسجيل الدخول والحماية وحفظ تفضيلاتك (اللغة وحجم الخط)، ولا نستخدم ملفات إعلانية أو تتبع من أطراف ثالثة.', 'We use only essential cookies for sign-in, security and your preferences (language, text size), with no third-party advertising or tracking cookies.')],
        [tr('حقوقك', 'Your rights'), tr('وفقًا لنظام حماية البيانات الشخصية يحق لك: العلم بكيفية معالجة بياناتك، والاطلاع عليها والحصول على نسخة منها (زر «حمّل بياناتي» في حسابك)، وتصحيحها، وطلب إتلافها بحذف حسابك، وسحب موافقتك في أي وقت. نرد على طلباتك خلال 30 يومًا، وإذا لم ترضَ بالرد يحق لك تقديم شكوى للهيئة السعودية للبيانات والذكاء الاصطناعي (سدايا).', 'Under the PDPL you may: know how your data is processed, access it and get a copy (“Download my data” in your account), correct it, have it destroyed by deleting your account, and withdraw consent anytime. We answer within 30 days; if unsatisfied you may complain to SDAIA.')],
        [tr('تسرب البيانات', 'Data breaches'), tr('إذا وقع حادث يمس بياناتك نبلغ الجهة المختصة خلال 72 ساعة ونبلغك دون تأخير بما حدث وما يجب عليك فعله.', 'If an incident affects your data we notify the regulator within 72 hours and tell you promptly what happened and what to do.')],
      ];
  // نص مخصص من لوحة الإدارة: نقسمه لأقسام (السطر القصير بدون نقطة في أول الفقرة = عنوان) عشان الفهرس
  const parsed = custom && custom.trim() ? splitSections(custom) : null;
  const list = parsed || sections.map(([title, text]) => [title, text]);
  const title = terms ? tr('الشروط والأحكام', 'Terms of use') : tr('سياسة الخصوصية', 'Privacy policy');
  return (
    <>
      <PageHero title={title} />
      {/* grid-cols-[minmax(0,1fr)] على الجوال: بدونها شريط الأقسام يوسّع العمود وتصير الصفحة أعرض من الشاشة */}
      <div className="container-page grid grid-cols-[minmax(0,1fr)] gap-8 py-10 lg:grid-cols-[240px_minmax(0,1fr)] lg:py-14">
        {list.length > 1 && (
          <nav aria-label={tr('محتويات الصفحة', 'On this page')} className="lg:sticky lg:top-28 lg:self-start">
            <p className="mb-2 text-sm font-bold text-slate-500">{tr('في هذي الصفحة', 'On this page')}</p>
            <ol className="no-scrollbar flex gap-2 overflow-x-auto lg:flex-col lg:gap-0.5">
              {list.map(([t], i) => t && (
                <li key={i} className="shrink-0">
                  <a href={`#s-${i + 1}`} className="flex items-center gap-2.5 rounded-full px-3 py-1.5 text-sm text-slate-600 ring-1 ring-[var(--line)] transition hover:bg-brand-50 hover:text-brand-800 lg:rounded-2xl lg:ring-0">
                    <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-brand-50 text-xs font-bold text-brand-700">{i + 1}</span>
                    <span className="line-clamp-1">{t}</span>
                  </a>
                </li>
              ))}
            </ol>
          </nav>
        )}
        <div className="max-w-[70ch] space-y-4">
          {list.map(([t, text], i) => (
            <section key={i} id={`s-${i + 1}`} className="panel scroll-mt-28 p-5 sm:p-7">
              {t && <h2 className="flex items-center gap-3 text-xl font-bold"><span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-brand-50 text-sm text-brand-700">{i + 1}</span>{t}</h2>}
              <p className={cx('whitespace-pre-line text-[1.0625rem] leading-loose text-slate-700', t && 'mt-3')}>{text}</p>
            </section>
          ))}
          <p className="pt-2 text-slate-600">
            {tr('لأي استفسار:', 'Questions?')} <Link to="/contact" className="link">{tr('كلّمنا', 'Contact us')}</Link>
          </p>
        </div>
      </div>
    </>
  );
}

/** يقسم النص الحر لأقسام: الفقرة اللي أول سطر فيها قصير وبدون نقطة نهاية = عنوان القسم */
export function splitSections(text) {
  const blocks = String(text).replace(/\r/g, '').split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  const clean = (line) => line.replace(/^[#\d.\-\s)]+/, '').trim() || line.trim();
  const out = [];
  for (const b of blocks) {
    const [first, ...rest] = b.split('\n');
    const isHeading = first.length <= 70 && !/[.!؟?،,:]$/.test(first.trim());
    if (isHeading && rest.length) out.push([clean(first), rest.join('\n')]);
    else if (isHeading && !rest.length) out.push([clean(first), '']);
    else if (out.length && !out[out.length - 1][1]) out[out.length - 1][1] = b;
    else out.push(['', b]);
  }
  return out;
}

