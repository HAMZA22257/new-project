import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, SlidersHorizontal, MessageCircle, ThumbsUp, FileCheck2, ListChecks, Inbox, ShieldCheck, Scale, Users, Target, Mail } from 'lucide-react';
import { Alert, Button, ErrorAlert, TextArea, TextField, useForm, cx } from '../components/ui.jsx';
import { tone } from '../lib/palette.js';
import { useI18n } from '../lib/i18n.jsx';
import { useAuth } from '../lib/auth.jsx';
import { useSite } from '../lib/site.jsx';
import { post } from '../lib/api.js';
import { usePageTitle } from '../lib/usePageTitle.js';

function PageHeader({ title, subtitle }) {
  return (
    <div className="hero-bg border-b border-ink-100">
      <div className="container-page py-12 sm:py-16">
        <h1 className="text-3xl font-bold sm:text-4xl">{title}</h1>
        {subtitle && <p className="mt-3 max-w-2xl text-lg text-slate-600">{subtitle}</p>}
      </div>
    </div>
  );
}

function Steps({ items }) {
  return (
    <ol className="grid gap-4 sm:grid-cols-2">
      {items.map(([IconC, title, text], i) => (
        <li key={title} className="card flex gap-4 p-5">
          <span className={cx('flex size-12 shrink-0 items-center justify-center rounded-xl', tone(i).soft, tone(i).icon)}>
            <IconC className="size-6" aria-hidden="true" />
          </span>
          <div>
            <p className={cx('text-sm font-semibold', tone(i).icon)}>{i + 1}</p>
            <h3 className="text-lg font-bold">{title}</h3>
            <p className="mt-1 text-slate-600">{text}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

export function HowItWorks() {
  const { tr } = useI18n();
  usePageTitle(tr('كيف يعمل صلّح؟', 'How it works'));
  return (
    <>
      <PageHeader title={tr('كيف يعمل صلّح؟', 'How Sallah works')} subtitle={tr('ببساطة: ابحث، قارن، تواصل، ثم قيّم.', 'Simply: search, compare, contact, then review.')} />
      <div className="container-page space-y-14 py-12">
        <section>
          <h2 className="mb-5 text-2xl font-bold">{tr('للعملاء', 'For customers')}</h2>
          <Steps
            items={[
              [Search, tr('ابحث عن الخدمة', 'Search for a service'), tr('اكتب ما تحتاجه (مثل: صيانة مكيفات) واختر مدينتك. لا تحتاج حسابًا للبحث.', 'Type what you need and choose your city. No account needed.')],
              [SlidersHorizontal, tr('قارن بين الشركات', 'Compare companies'), tr('استخدم الفلاتر: السعر، التقييم، المسافة، السجل المتحقق منه، والمفتوح الآن.', 'Filter by price, rating, distance, verification and opening hours.')],
              [MessageCircle, tr('تواصل أو أرسل طلبًا', 'Contact or send a request'), tr('اتصل أو راسل عبر واتساب مباشرة، أو أرسل طلب خدمة وتابع حالته خطوة بخطوة.', 'Call or WhatsApp directly, or send a request and track its status.')],
              [ThumbsUp, tr('قيّم التجربة', 'Rate your experience'), tr('بعد إنجاز الطلب يمكنك تقييم الجودة والالتزام والتعامل والسعر.', 'After completion, rate quality, punctuality, conduct and value.')],
            ]}
          />
        </section>
        <section id="companies">
          <h2 className="mb-5 text-2xl font-bold">{tr('للشركات ومقدمي الخدمات', 'For businesses')}</h2>
          <Steps
            items={[
              [FileCheck2, tr('سجّل برقم السجل التجاري', 'Register with your CR'), tr('أنشئ حساب شركة وأدخل رقم السجل. نتحقق منه من المصدر الرسمي عند توفره أو عبر مراجعة فريقنا.', 'Create a business account and enter your CR number. We verify it officially or via manual review.')],
              [ListChecks, tr('أكمل ملفك', 'Complete your profile'), tr('أضف الشعار والوصف والخدمات والأسعار وساعات العمل ومناطق الخدمة والصور.', 'Add logo, description, services, prices, hours, areas and photos.')],
              [ShieldCheck, tr('المراجعة والنشر', 'Review & publish'), tr('يراجع فريق صلّح ملفك، وبعد الموافقة تظهر شركتك في نتائج البحث.', 'Our team reviews your profile, then it goes live in search.')],
              [Inbox, tr('استقبل العملاء', 'Get customers'), tr('استقبل الاتصالات ورسائل واتساب وطلبات الخدمة، وتابع إحصائياتك من لوحة التحكم.', 'Receive calls, WhatsApp messages and requests, and track your stats.')],
            ]}
          />
          <div className="mt-6">
            <Button size="lg" to="/register?type=company">{tr('سجّل شركتك مجانًا', 'List your company free')}</Button>
          </div>
        </section>
        <section className="card p-6">
          <h2 className="flex items-center gap-2 text-xl font-bold"><Scale className="size-5 text-brand-600" /> {tr('كيف نرتب النتائج؟', 'How we rank results')}</h2>
          <p className="mt-2 text-slate-700">
            {tr(
              'الترتيب الافتراضي يعتمد على مدى تطابق الشركة مع بحثك، وتقييمات العملاء الموثّقة (مع مراعاة عدد التقييمات)، وحالة التحقق. لا توجد أي نتائج مدفوعة حاليًا، وإذا أضفنا ظهورًا مدفوعًا مستقبلًا سيكون موسومًا بوضوح.',
              'Default ranking uses relevance, verified customer ratings (weighted by count) and verification status. There are no paid placements; any future sponsored listing will be clearly labeled.'
            )}
          </p>
        </section>
      </div>
    </>
  );
}

export function About() {
  const { tr, isAr } = useI18n();
  const { content } = useSite();
  usePageTitle(tr('عن صلّح', 'About'));
  const custom = content?.[isAr ? 'aboutAr' : 'aboutEn'];
  return (
    <>
      <PageHeader title={tr('عن صلّح', 'About Sallah')} subtitle={tr('حلقة وصل موثوقة ومنظمة بين العميل ومقدم الخدمة.', 'A trusted, organized link between customers and service providers.')} />
      <div className="container-page grid gap-6 py-12 md:grid-cols-3">
        {[
          [Target, tr('فكرتنا', 'Our idea'), tr('المستخدم لا يبحث عن اسم شركة، بل عن حل لمشكلته. صلّح يجمع مقدمي الخدمات في مكان واحد ليسهل البحث والمقارنة والاختيار.', "People don't search for company names — they search for solutions. Sallah brings providers together to make searching and choosing easy.")],
          [ShieldCheck, tr('الثقة أولًا', 'Trust first'), tr('نوضح بدقة ما تم التحقق منه في كل شركة، والتقييمات مرتبطة بطلبات حقيقية مكتملة لتقليل التقييمات الوهمية.', 'We show exactly what was verified, and reviews are tied to completed requests to prevent fake ones.')],
          [Users, tr('صلّح ليس شركة صيانة', "We're not a maintenance company"), tr('صلّح لا يبيع الخدمة بنفسه؛ الاتفاق والتنفيذ يتم مباشرة بينك وبين مقدم الخدمة.', "Sallah doesn't sell services; agreements are made directly between you and the provider.")],
        ].map(([IconC, title, text], i) => (
          <section key={title} className="card p-6">
            <span className={cx('flex size-12 items-center justify-center rounded-xl', tone(i).soft, tone(i).icon)}>
              <IconC className="size-6" aria-hidden="true" />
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
    </>
  );
}

export function Contact() {
  const { tr, isAr } = useI18n();
  const { user } = useAuth();
  const site = useSite();
  usePageTitle(tr('تواصل معنا', 'Contact us'));
  const f = useForm({ name: user?.name || '', email: user?.email || '', phone: '', subject: '', message: '', website: '' });
  const [sent, setSent] = useState(false);

  async function submit(e) {
    e.preventDefault();
    const ok = await f.submit((body) => post('/contact', body));
    if (ok) setSent(true);
  }

  return (
    <>
      <PageHeader title={tr('تواصل معنا', 'Contact us')} subtitle={tr('عندك سؤال أو اقتراح أو مشكلة؟ نسعد بسماعك.', 'Questions, ideas or issues? We would love to hear from you.')} />
      <div className="container-page grid gap-8 py-12 lg:grid-cols-[1fr_320px]">
        <div className="card p-6">
          {sent ? (
            <Alert tone="success" title={tr('وصلت رسالتك', 'Message received')}>
              {tr('شكرًا لتواصلك. سيرد عليك فريق صلّح على بريدك الإلكتروني.', 'Thanks! The Sallah team will reply by email.')}
            </Alert>
          ) : (
            <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
              <ErrorAlert error={f.error} className="sm:col-span-2" />
              <TextField label={tr('الاسم', 'Name')} required value={f.values.name} onChange={f.set('name')} error={f.errors.name} maxLength={80} autoComplete="name" />
              <TextField label={tr('البريد الإلكتروني', 'Email')} type="email" required value={f.values.email} onChange={f.set('email')} error={f.errors.email} autoComplete="email" />
              <TextField label={tr('الجوال (اختياري)', 'Phone (optional)')} type="tel" value={f.values.phone} onChange={f.set('phone')} error={f.errors.phone} placeholder="05XXXXXXXX" />
              <TextField label={tr('الموضوع', 'Subject')} required value={f.values.subject} onChange={f.set('subject')} error={f.errors.subject} maxLength={120} />
              <TextArea className="sm:col-span-2" label={tr('رسالتك', 'Message')} required rows={6} maxLength={3000} value={f.values.message} onChange={f.set('message')} error={f.errors.message} />
              {/* حقل مخفي لاصطياد البرامج الآلية */}
              <div className="hidden" aria-hidden="true">
                <label>
                  Website <input tabIndex={-1} autoComplete="off" value={f.values.website} onChange={f.set('website')} />
                </label>
              </div>
              <div className="sm:col-span-2">
                <Button type="submit" loading={f.submitting}>{tr('إرسال الرسالة', 'Send message')}</Button>
              </div>
            </form>
          )}
        </div>
        <aside className="card h-fit p-6">
          <Mail className="size-8 text-brand-600" aria-hidden="true" />
          <h2 className="mt-3 text-lg font-bold">{tr('للشركات', 'Businesses')}</h2>
          <p className="mt-1 text-slate-600">{tr('لتعديل اسم الشركة أو نقل ملكية سجل تجاري أو حذف حساب شركة، اكتب لنا من هنا مع رقم السجل.', 'To rename a company, claim a CR or delete a business account, write to us with your CR number.')}</p>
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
  if (custom && custom.trim()) {
    return (
      <>
        <PageHeader title={terms ? tr('الشروط والأحكام', 'Terms of use') : tr('سياسة الخصوصية', 'Privacy policy')} />
        <div className="container-page max-w-3xl py-12">
          <div className="whitespace-pre-line text-[17px] leading-loose text-slate-800">{custom}</div>
          <p className="mt-8 text-slate-600">
            {tr('لأي استفسار:', 'Questions?')} <Link to="/contact" className="link">{tr('تواصل معنا', 'Contact us')}</Link>
          </p>
        </div>
      </>
    );
  }
  const sections = terms
    ? [
        [tr('طبيعة الخدمة', 'The service'), tr('صلّح منصة وسيطة لعرض مقدمي الخدمات والتواصل معهم. لا تقدم صلّح الخدمات بنفسها وليست طرفًا في الاتفاق بين العميل ومقدم الخدمة.', 'Sallah is an intermediary platform. It does not provide services itself and is not a party to agreements between customers and providers.')],
        [tr('مسؤولية الشركات', 'Business responsibilities'), tr('تلتزم الشركات بصحة بياناتها وأسعارها وصورها وتحديثها، وبامتلاكها لحقوق الصور المنشورة.', 'Businesses must keep their data, prices and photos accurate and own the rights to published photos.')],
        [tr('التقييمات', 'Reviews'), tr('التقييم متاح فقط بعد إكمال طلب عبر المنصة، ويجب أن يعكس تجربة حقيقية. يحق لصلّح إخفاء التقييمات المخالفة.', 'Reviews are allowed only after a completed request and must reflect a real experience. Sallah may hide abusive reviews.')],
        [tr('الحسابات', 'Accounts'), tr('أنت مسؤول عن سرية كلمة مرورك. يحق لصلّح تعليق الحسابات المخالفة أو المشبوهة.', 'You are responsible for your password. Sallah may suspend abusive or suspicious accounts.')],
        [tr('البلاغات', 'Reports'), tr('يمكن الإبلاغ عن أي شركة، ويراجع فريق صلّح البلاغات ويتخذ الإجراء المناسب.', 'Anyone can report a company; our team reviews reports and acts accordingly.')],
      ]
    : [
        [tr('ما نجمعه', 'What we collect'), tr('الاسم والبريد الإلكتروني ورقم الجوال (اختياري)، وبيانات الطلبات التي ترسلها. لا نطلب رقم الهوية ولا نخزن بيانات بطاقات الدفع.', 'Name, email, optional mobile, and the requests you send. We never ask for national ID or store card data.')],
        [tr('الموقع الجغرافي', 'Location'), tr('نستخدم موقعك فقط عند موافقتك لعرض الأقرب، ولا نحفظه ولا نشاركه مع الشركات. عنوانك في الطلب لا يظهر للشركة إلا بعد قبولها الطلب.', 'Location is used only with consent to sort by distance and is never stored or shared. Your request address is shown only after acceptance.')],
        [tr('حماية البيانات', 'Security'), tr('كلمات المرور مشفرة بخوارزمية Argon2id، والاتصال مشفر عبر HTTPS، والصور تُنظف من بيانات الموقع المخفية، ووثائق السجل التجاري خاصة لا يراها إلا فريق المراجعة، والإحصائيات لا تخزن عنوان IP الحقيقي للزوار.', 'Passwords are hashed with Argon2id, traffic uses HTTPS, photos are stripped of location metadata, CR documents are private to the review team, and analytics never store visitor IPs.')],
        [tr('مع من نشارك', 'Sharing'), tr('لا نبيع بياناتك. تُشارك بيانات الطلب مع الشركة التي اخترتها فقط.', 'We never sell your data. Request details are shared only with the company you choose.')],
        [tr('حقوقك', 'Your rights'), tr('يمكنك تعديل بياناتك أو حذف حسابك من صفحة الملف الشخصي في أي وقت، وفقًا لنظام حماية البيانات الشخصية في المملكة.', 'You can edit your data or delete your account anytime, in line with Saudi PDPL.')],
      ];
  return (
    <>
      <PageHeader title={terms ? tr('الشروط والأحكام', 'Terms of use') : tr('سياسة الخصوصية', 'Privacy policy')} />
      <div className="container-page max-w-3xl space-y-6 py-12">
        <Alert tone="warning">{tr('نسخة أولية — يُنصح بمراجعتها من مستشار قانوني قبل الإطلاق الرسمي.', 'Initial version — have it reviewed by a legal advisor before launch.')}</Alert>
        {sections.map(([title, text]) => (
          <section key={title}>
            <h2 className="text-xl font-bold">{title}</h2>
            <p className="mt-2 text-slate-700">{text}</p>
          </section>
        ))}
        <p className="text-slate-600">
          {tr('لأي استفسار:', 'Questions?')} <Link to="/contact" className="link">{tr('تواصل معنا', 'Contact us')}</Link>
        </p>
      </div>
    </>
  );
}

