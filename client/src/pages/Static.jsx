import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Search, SlidersHorizontal, MessageCircle, FileCheck2, ListChecks, Inbox, ShieldCheck, Scale, Users, Target, Mail, BadgeCheck, PhoneCall, CircleCheck, Briefcase,
} from 'lucide-react';
import { Alert, Badge, Button, ErrorAlert, TextArea, TextField, useForm, cx } from '../components/ui.jsx';
import PhoneField from '../components/PhoneField.jsx';
import PageHero from '../components/PageHero.jsx';
import { CountUp } from '../components/Motion.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useAuth } from '../lib/auth.jsx';
import { useSite } from '../lib/site.jsx';
import { useCatalog } from '../lib/catalog.js';
import { post } from '../lib/api.js';
import { arCount } from '../lib/format.js';
import { usePageTitle } from '../lib/usePageTitle.js';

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
          <div className="whitespace-pre-line text-[17px] leading-loose text-slate-800">{custom}</div>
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
        <Link to="/business" className="card lift group flex items-center gap-4 rounded-3xl p-6">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-[var(--sun)] text-ink-700"><Briefcase className="size-6" aria-hidden="true" /></span>
          <span>
            <span className="block text-lg font-bold text-ink-700">{tr('عندك شركة؟', 'Own a business?')}</span>
            <span className="text-slate-600">{tr('سجّلها مجانًا وتجيك عملاء جدد.', 'List it for free and get new customers.')}</span>
          </span>
        </Link>
      </div>
    </>
  );
}

export function Contact() {
  const { tr, isAr } = useI18n();
  const { user } = useAuth();
  const site = useSite();
  usePageTitle(tr('كلّمنا', 'Contact us'));
  const f = useForm({ name: user?.name || '', email: user?.email || '', phone: '', subject: '', message: '', website: '' });
  const [sent, setSent] = useState(false);

  async function submit(e) {
    e.preventDefault();
    const ok = await f.submit((body) => post('/contact', body));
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
              <div className="sm:col-span-2">
                <Button type="submit" loading={f.submitting}>{tr('أرسل الرسالة', 'Send message')}</Button>
              </div>
            </form>
          )}
        </div>
        <aside className="card h-fit p-6">
          <Mail className="size-8 text-brand-600" aria-hidden="true" />
          <h2 className="mt-3 text-lg font-bold">{tr('للشركات', 'Businesses')}</h2>
          <p className="mt-1 text-slate-600">{tr('إذا تبي تعدل اسم الشركة أو تنقل ملكية سجل تجاري أو تحذف حساب شركة، اكتب لنا من هنا مع رقم السجل.', 'To rename a company, claim a CR or close a business account, contact us and include your CR number.')}</p>
          {(site.contact?.email || site.contact?.phone || site.contact?.whatsapp) && (
            <dl className="mt-5 space-y-2 border-t border-slate-100 pt-4 text-[15px]">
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
        [tr('مسؤولية الشركات', 'Business responsibilities'), tr('تلتزم الشركات بصحة بياناتها وأسعارها وصورها وتحديثها، وبامتلاكها لحقوق الصور المنشورة.', 'Businesses must keep their data, prices and photos accurate and own the rights to published photos.')],
        [tr('التقييمات', 'Reviews'), tr('التقييم متاح فقط بعد إكمال طلب عبر المنصة، ويجب أن يعكس تجربة حقيقية. يحق لفزعة إخفاء التقييمات المخالفة.', 'Reviews are allowed only after a completed request and must reflect a real experience. Fazaa may hide abusive reviews.')],
        [tr('الحسابات', 'Accounts'), tr('أنت مسؤول عن سرية كلمة مرورك. يحق لفزعة تعليق الحسابات المخالفة أو المشبوهة.', 'You are responsible for your password. Fazaa may suspend abusive or suspicious accounts.')],
        [tr('البلاغات', 'Reports'), tr('يمكن الإبلاغ عن أي شركة، ويراجع فريق فزعة البلاغات ويتخذ الإجراء المناسب.', 'Anyone can report a company; our team reviews reports and acts accordingly.')],
      ]
    : [
        [tr('ما نجمعه', 'What we collect'), tr('الاسم والبريد الإلكتروني ورقم الجوال (اختياري)، وبيانات الطلبات التي ترسلها. لا نطلب رقم الهوية ولا نخزن بيانات بطاقات الدفع.', 'Name, email, optional mobile, and the requests you send. We never ask for national ID or store card data.')],
        [tr('الموقع الجغرافي', 'Location'), tr('نستخدم موقعك فقط عند موافقتك لعرض الأقرب، ولا نحفظه ولا نشاركه مع الشركات. عنوانك في الطلب لا يظهر للشركة إلا بعد قبولها الطلب.', 'Location is used only with consent to sort by distance and is never stored or shared. Your request address is shown only after acceptance.')],
        [tr('حماية البيانات', 'Security'), tr('كلمات المرور مشفرة بخوارزمية Argon2id، والاتصال مشفر عبر HTTPS، والصور تُنظف من بيانات الموقع المخفية، ووثائق السجل التجاري خاصة لا يراها إلا فريق المراجعة، والإحصائيات لا تخزن عنوان IP الحقيقي للزوار.', 'Passwords are hashed with Argon2id, traffic uses HTTPS, photos are stripped of location metadata, CR documents are private to the review team, and analytics never store visitor IPs.')],
        [tr('مع من نشارك', 'Sharing'), tr('لا نبيع بياناتك. تُشارك بيانات الطلب مع الشركة التي اخترتها فقط.', 'We never sell your data. Request details are shared only with the company you choose.')],
        [tr('حقوقك', 'Your rights'), tr('يمكنك تعديل بياناتك أو حذف حسابك من صفحة الملف الشخصي في أي وقت، وفقًا لنظام حماية البيانات الشخصية في المملكة.', 'You can edit your data or delete your account anytime, in line with Saudi PDPL.')],
      ];
  // نص مخصص من لوحة الإدارة: نقسمه لأقسام (السطر القصير بدون نقطة في أول الفقرة = عنوان) عشان الفهرس
  const parsed = custom && custom.trim() ? splitSections(custom) : null;
  const list = parsed || sections.map(([title, text]) => [title, text]);
  const title = terms ? tr('الشروط والأحكام', 'Terms of use') : tr('سياسة الخصوصية', 'Privacy policy');
  return (
    <>
      <PageHero title={title} />
      <div className="container-page grid gap-8 py-10 lg:grid-cols-[240px_minmax(0,1fr)] lg:py-14">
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
          {!parsed && <Alert tone="warning">{tr('نسخة أولية — يُنصح بمراجعتها من مستشار قانوني قبل الإطلاق الرسمي.', 'Initial version — have it reviewed by a legal advisor before launch.')}</Alert>}
          {list.map(([t, text], i) => (
            <section key={i} id={`s-${i + 1}`} className="panel scroll-mt-28 p-5 sm:p-7">
              {t && <h2 className="flex items-center gap-3 text-xl font-bold"><span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-brand-50 text-sm text-brand-700">{i + 1}</span>{t}</h2>}
              <p className={cx('whitespace-pre-line text-[17px] leading-loose text-slate-700', t && 'mt-3')}>{text}</p>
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

