import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowUp, ArrowDown, Palette, Type, Home, Phone, Megaphone, ToggleRight, Search as SearchIcon, BadgeInfo, Upload } from 'lucide-react';
import { Alert, Button, Checkbox, ErrorAlert, PageLoader, SelectField, TextArea, TextField, useForm, cx } from '../../components/ui.jsx';
import { SaduBand, LogoMark } from '../../components/Logo.jsx';
import { useI18n } from '../../lib/i18n.jsx';
import { useCatalog } from '../../lib/catalog.js';
import { useToast } from '../../lib/toast.jsx';
import { get, put, del, upload } from '../../lib/api.js';
import { errorMessage } from '../../lib/messages.js';
import { usePageTitle } from '../../lib/usePageTitle.js';

function Section({ icon: IconC, title, description, children }) {
  return (
    <section className="card p-5 sm:p-6">
      <h2 className="flex items-center gap-2 font-sans text-lg font-bold">
        <IconC className="size-5 text-brand-600" aria-hidden="true" /> {title}
      </h2>
      {description && <p className="mt-1 text-sm text-slate-500">{description}</p>}
      <div className="mt-5">{children}</div>
    </section>
  );
}

/** نموذج قسم واحد: يحفظ عبر PUT /admin/site/:section ويحدّث الموقع فورًا */
function useSectionForm(section, initial) {
  const qc = useQueryClient();
  const toast = useToast();
  const { tr } = useI18n();
  const f = useForm(initial);
  useEffect(() => {
    f.setValues(initial);
  }, [JSON.stringify(initial)]); // eslint-disable-line react-hooks/exhaustive-deps
  async function save(e, transform = (v) => v) {
    e?.preventDefault();
    const res = await f.submit((v) => put(`/admin/site/${section}`, transform(v)));
    if (res?.ok) {
      qc.invalidateQueries({ queryKey: ['site-settings'] });
      qc.invalidateQueries({ queryKey: ['admin-site'] });
      toast.success(tr('تم الحفظ وظهر التغيير في الموقع', 'Saved — the site is updated'));
    }
  }
  return { ...f, save };
}

function SaveBar({ f }) {
  const { tr } = useI18n();
  return (
    <div className="mt-5 flex items-center gap-3">
      <Button type="submit" loading={f.submitting}>{tr('حفظ', 'Save')}</Button>
      <ErrorAlert error={f.error} className="flex-1" />
    </div>
  );
}

function ColorField({ label, value, onChange, error }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      <span className="flex items-center gap-2">
        <input type="color" value={value} onChange={(e) => onChange(e.target.value)} className="h-11 w-14 cursor-pointer rounded-lg border border-slate-300 bg-white p-1" aria-label={label} />
        <input dir="ltr" className={cx('input font-mono', error && 'input-error')} value={value} onChange={(e) => onChange(e.target.value)} maxLength={7} />
      </span>
    </label>
  );
}

function ThemeEditor({ data, presets }) {
  const { tr } = useI18n();
  const f = useSectionForm('theme', data);
  const v = f.values;
  const setColor = (key) => (val) => f.setValues((s) => ({ ...s, [key]: val, preset: 'custom' }));
  const applyPreset = (name) => f.setValues({ preset: name, ...presets[name] });

  // معاينة حية بدون حفظ
  const preview = { '--brand': v.brand, '--pop': v.pop, '--sun': v.sun, '--canvas': v.canvas };

  return (
    <Section icon={Palette} title={tr('الألوان والمظهر', 'Colors & theme')} description={tr('كل ألوان الموقع تُشتق من هذه الأربعة. تأكد أن اللون الأساسي داكن بما يكفي ليُقرأ النص الأبيض عليه.', 'All site colors derive from these four. Keep the brand color dark enough for white text.')}>
      <form onSubmit={(e) => f.save(e)}>
        <div className="flex flex-wrap gap-2">
          {Object.entries(presets).map(([name, p]) => (
            <button key={name} type="button" onClick={() => applyPreset(name)} className={cx('flex items-center gap-2 rounded-xl border px-3 py-2 text-sm', v.preset === name ? 'border-brand-600 ring-2 ring-brand-100' : 'border-slate-200')}>
              <span className="flex">
                {['brand', 'pop', 'sun', 'canvas'].map((k) => <span key={k} className="size-4 rounded-full ring-2 ring-white" style={{ background: p[k] }} />)}
              </span>
              {name}
            </button>
          ))}
        </div>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <ColorField label={tr('اللون الأساسي (الأزرار والروابط)', 'Brand (buttons & links)')} value={v.brand} onChange={setColor('brand')} error={f.errors.brand} />
          <ColorField label={tr('لون التمييز (السدو)', 'Accent (Sadu red)')} value={v.pop} onChange={setColor('pop')} error={f.errors.pop} />
          <ColorField label={tr('لون النجوم والتنبيهات', 'Stars & highlights')} value={v.sun} onChange={setColor('sun')} error={f.errors.sun} />
          <ColorField label={tr('خلفية الصفحات', 'Page background')} value={v.canvas} onChange={setColor('canvas')} error={f.errors.canvas} />
        </div>
        <div className="mt-5 overflow-hidden rounded-xl border border-slate-200" style={preview}>
          <SaduBand />
          <div className="space-y-3 p-4" style={{ background: v.canvas }}>
            <p className="font-display text-xl font-bold text-ink-700">{tr('معاينة: محتاج خدمة؟', 'Preview: Need a service?')}</p>
            <div className="flex flex-wrap gap-2">
              <span className="rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white">{tr('زر أساسي', 'Primary button')}</span>
              <span className="rounded-xl bg-brand-50 px-4 py-2 text-sm font-semibold text-brand-800">{tr('زر ثانوي', 'Soft button')}</span>
              <span className="rounded-full bg-coral-50 px-3 py-1 text-sm font-semibold text-coral-700">{tr('شارة', 'Badge')}</span>
              <span className="text-accent-500">★★★★★</span>
            </div>
          </div>
        </div>
        <SaveBar f={f} />
      </form>
    </Section>
  );
}

function LogoUploader({ data }) {
  const { tr, locale } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['site-settings'] });
    qc.invalidateQueries({ queryKey: ['admin-site'] });
  };
  async function onFile(file) {
    if (!file) return;
    setBusy(true);
    try {
      const form = new FormData();
      form.append('logo', file);
      await upload('/admin/site/logo', form);
      refresh();
      toast.success(tr('تم رفع الشعار وظهر في الموقع', 'Logo uploaded — the site is updated'));
    } catch (err) {
      toast.error(errorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mb-5 flex flex-wrap items-center gap-4 rounded-xl border border-slate-200 p-4">
      <div className="flex size-20 items-center justify-center overflow-hidden rounded-xl bg-slate-50 ring-1 ring-slate-200">
        {data.logo ? <img src={data.logo} alt="" className="max-h-full max-w-full object-contain" /> : <LogoMark className="size-12" />}
      </div>
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{tr('شعار المنصة', 'Platform logo')}</p>
        <p className="text-sm text-slate-500">{tr('PNG بخلفية شفافة أفضل (أو JPG / WebP) — حتى 4MB. يظهر في أعلى وأسفل الموقع وفي تبويب المتصفح.', 'Transparent PNG works best (or JPG / WebP), up to 4MB. Shown in the header, footer and browser tab.')}</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <label className={cx('inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-brand-600 px-3 text-sm font-semibold text-white hover:bg-brand-700', busy && 'pointer-events-none opacity-60')}>
            <Upload className="size-4" /> {busy ? tr('جارِ الرفع...', 'Uploading...') : data.logo ? tr('تغيير الشعار', 'Change logo') : tr('رفع الشعار', 'Upload logo')}
            <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" disabled={busy} onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ''; }} />
          </label>
          {data.logo && (
            <Button size="sm" variant="ghost" onClick={async () => { try { await del('/admin/site/logo'); refresh(); } catch (err) { toast.error(errorMessage(err, locale)); } }}>
              {tr('الرجوع للشعار الافتراضي', 'Use default logo')}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

function BrandingEditor({ data }) {
  const { tr } = useI18n();
  const f = useSectionForm('branding', data);
  return (
    <Section icon={BadgeInfo} title={tr('الهوية', 'Branding')}>
      <LogoUploader data={data} />
      <form onSubmit={(e) => f.save(e)} className="grid gap-4 sm:grid-cols-2">
        {data.logo && (
          <Checkbox
            className="sm:col-span-2"
            label={tr('الشعار يحتوي اسم المنصة (لا تكرر الاسم بجانبه)', 'The logo already includes the name (hide the text next to it)')}
            checked={!!f.values.logoHasName}
            onChange={f.set('logoHasName')}
          />
        )}
        <TextField label={tr('اسم المنصة (عربي)', 'Name (Arabic)')} value={f.values.nameAr} onChange={f.set('nameAr')} error={f.errors.nameAr} maxLength={40} />
        <TextField label={tr('اسم المنصة (إنجليزي)', 'Name (English)')} dir="ltr" value={f.values.nameEn} onChange={f.set('nameEn')} error={f.errors.nameEn} maxLength={40} />
        <TextField label={tr('الوصف المختصر (عربي)', 'Tagline (Arabic)')} value={f.values.taglineAr} onChange={f.set('taglineAr')} error={f.errors.taglineAr} maxLength={160} />
        <TextField label={tr('الوصف المختصر (إنجليزي)', 'Tagline (English)')} dir="ltr" value={f.values.taglineEn} onChange={f.set('taglineEn')} error={f.errors.taglineEn} maxLength={160} />
        <div className="sm:col-span-2"><SaveBar f={f} /></div>
      </form>
    </Section>
  );
}

function ContentEditor({ data }) {
  const { tr } = useI18n();
  const f = useSectionForm('content', data);
  const pair = (key, labelAr, labelEn, max, area = false, rows = 3) => {
    const Comp = area ? TextArea : TextField;
    return (
      <>
        <Comp label={`${labelAr} (${tr('عربي', 'Arabic')})`} rows={area ? rows : undefined} maxLength={max} value={f.values[`${key}Ar`] || ''} onChange={f.set(`${key}Ar`)} error={f.errors[`${key}Ar`]} />
        <Comp label={`${labelEn} (${tr('إنجليزي', 'English')})`} dir="ltr" rows={area ? rows : undefined} maxLength={max} value={f.values[`${key}En`] || ''} onChange={f.set(`${key}En`)} error={f.errors[`${key}En`]} />
      </>
    );
  };
  return (
    <Section icon={Type} title={tr('المحتوى والصفحات', 'Content & pages')} description={tr('نصوص الصفحة الرئيسية، وصفحات "عن المنصة" والشروط والخصوصية. اترك الحقل فارغًا لاستخدام النص الافتراضي.', 'Homepage text and the About, Terms and Privacy pages. Leave empty to use the default text.')}>
      <form onSubmit={(e) => f.save(e)} className="grid gap-4 sm:grid-cols-2">
        {pair('heroBadge', 'شارة أعلى الصفحة', 'Hero badge', 80)}
        {pair('heroTitle', 'العنوان الرئيسي', 'Hero title', 80)}
        {pair('heroHighlight', 'السطر الثاني للعنوان', 'Hero second line', 80)}
        {pair('heroSubtitle', 'الوصف تحت العنوان', 'Hero subtitle', 300, true, 2)}
        {pair('ctaTitle', 'عنوان دعوة الشركات', 'Business CTA title', 120)}
        {pair('ctaText', 'نص دعوة الشركات', 'Business CTA text', 400, true, 2)}
        {pair('about', 'صفحة "عن المنصة"', 'About page', 8000, true, 6)}
        {pair('terms', 'الشروط والأحكام', 'Terms of use', 30000, true, 8)}
        {pair('privacy', 'سياسة الخصوصية', 'Privacy policy', 30000, true, 8)}
        <p className="text-sm text-slate-500 sm:col-span-2">{tr('راجع الشروط وسياسة الخصوصية مع مستشار قانوني قبل الإطلاق (نظام حماية البيانات الشخصية PDPL).', 'Review the terms and privacy policy with a lawyer before launch (Saudi PDPL).')}</p>
        <div className="sm:col-span-2"><SaveBar f={f} /></div>
      </form>
    </Section>
  );
}

const SECTION_NAMES = {
  trust: ['شريط الثقة (التحقق، التقييمات، الترتيب العادل)', 'Trust strip'],
  categories: ['التصنيفات والخدمات', 'Categories & services'],
  featured: ['الشركات المميزة (Pro)', 'Featured companies (Pro)'],
  how: ['كيف يعمل', 'How it works'],
  companiesCta: ['دعوة الشركات للتسجيل', 'Business sign-up call'],
};

function HomeEditor({ data }) {
  const { tr, L } = useI18n();
  const { services } = useCatalog();
  const f = useSectionForm('home', data);
  const list = f.values.sections || [];
  const move = (i, d) =>
    f.setValues((s) => {
      const next = [...s.sections];
      const j = i + d;
      if (j < 0 || j >= next.length) return s;
      [next[i], next[j]] = [next[j], next[i]];
      return { ...s, sections: next };
    });
  const toggleQuick = (slug) =>
    f.setValues((s) => ({ ...s, quickServices: s.quickServices.includes(slug) ? s.quickServices.filter((x) => x !== slug) : [...s.quickServices, slug].slice(0, 10) }));

  return (
    <Section icon={Home} title={tr('أقسام الصفحة الرئيسية', 'Homepage sections')} description={tr('رتّب الأقسام وأظهرها أو أخفها. البحث يظهر دائمًا في الأعلى.', 'Order, show or hide sections. Search always stays at the top.')}>
      <form onSubmit={(e) => f.save(e)}>
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
          {list.map((s, i) => (
            <li key={s.key} className="flex items-center gap-3 px-3 py-2.5">
              <Checkbox
                label={tr(...(SECTION_NAMES[s.key] || [s.key, s.key]))}
                checked={s.enabled}
                onChange={(e) => f.setValues((st) => ({ ...st, sections: st.sections.map((x) => (x.key === s.key ? { ...x, enabled: e.target.checked } : x)) }))}
                className="flex-1"
              />
              <Button variant="ghost" size="icon" onClick={() => move(i, -1)} disabled={i === 0} aria-label={tr('تحريك لأعلى', 'Move up')}><ArrowUp className="size-4" /></Button>
              <Button variant="ghost" size="icon" onClick={() => move(i, 1)} disabled={i === list.length - 1} aria-label={tr('تحريك لأسفل', 'Move down')}><ArrowDown className="size-4" /></Button>
            </li>
          ))}
        </ul>
        <p className="label mt-5">{tr('الخدمات السريعة تحت مربع البحث (حتى 10)', 'Quick services under the search box (up to 10)')}</p>
        <div className="flex flex-wrap gap-2">
          {services.map((s) => (
            <button key={s.slug} type="button" onClick={() => toggleQuick(s.slug)} className={cx('chip', f.values.quickServices?.includes(s.slug) && 'chip-active')} aria-pressed={f.values.quickServices?.includes(s.slug)}>
              {L(s)}
            </button>
          ))}
        </div>
        <SaveBar f={f} />
      </form>
    </Section>
  );
}

function ContactEditor({ data }) {
  const { tr } = useI18n();
  const f = useSectionForm('contact', data);
  return (
    <Section icon={Phone} title={tr('بيانات التواصل والحسابات', 'Contact details & social')}>
      <form onSubmit={(e) => f.save(e)} className="grid gap-4 sm:grid-cols-2">
        <TextField type="email" label={tr('البريد', 'Email')} value={f.values.email} onChange={f.set('email')} error={f.errors.email} />
        <TextField type="tel" label={tr('الهاتف', 'Phone')} value={f.values.phone} onChange={f.set('phone')} error={f.errors.phone} />
        <TextField type="tel" label={tr('واتساب', 'WhatsApp')} value={f.values.whatsapp} onChange={f.set('whatsapp')} error={f.errors.whatsapp} />
        <div />
        <TextField label={tr('العنوان (عربي)', 'Address (Arabic)')} value={f.values.addressAr} onChange={f.set('addressAr')} error={f.errors.addressAr} />
        <TextField label={tr('العنوان (إنجليزي)', 'Address (English)')} dir="ltr" value={f.values.addressEn} onChange={f.set('addressEn')} error={f.errors.addressEn} />
        {['x', 'instagram', 'snapchat', 'tiktok', 'linkedin'].map((k) => (
          <TextField key={k} type="url" label={k === 'x' ? 'X' : k[0].toUpperCase() + k.slice(1)} placeholder="https://" value={f.values[k]} onChange={f.set(k)} error={f.errors[k]} />
        ))}
        <div className="sm:col-span-2"><SaveBar f={f} /></div>
      </form>
    </Section>
  );
}

function AnnouncementEditor({ data }) {
  const { tr } = useI18n();
  const f = useSectionForm('announcement', data);
  return (
    <Section icon={Megaphone} title={tr('شريط الإعلان أعلى الموقع', 'Top announcement bar')}>
      <form onSubmit={(e) => f.save(e)} className="grid gap-4 sm:grid-cols-2">
        <Checkbox className="sm:col-span-2" label={tr('إظهار الإعلان', 'Show announcement')} checked={f.values.enabled} onChange={f.set('enabled')} />
        <TextField label={tr('النص (عربي)', 'Text (Arabic)')} maxLength={200} value={f.values.textAr} onChange={f.set('textAr')} error={f.errors.textAr} />
        <TextField label={tr('النص (إنجليزي)', 'Text (English)')} dir="ltr" maxLength={200} value={f.values.textEn} onChange={f.set('textEn')} error={f.errors.textEn} />
        <SelectField label={tr('اللون', 'Color')} value={f.values.tone} onChange={f.set('tone')}>
          <option value="brand">{tr('الأساسي', 'Brand')}</option>
          <option value="pop">{tr('التمييز', 'Accent')}</option>
          <option value="sun">{tr('زعفراني', 'Saffron')}</option>
          <option value="dark">{tr('داكن', 'Dark')}</option>
        </SelectField>
        <TextField label={tr('الرابط (اختياري: /صفحة أو https://)', 'Link (optional: /page or https://)')} dir="ltr" value={f.values.link} onChange={f.set('link')} error={f.errors.link} />
        <div className="sm:col-span-2"><SaveBar f={f} /></div>
      </form>
    </Section>
  );
}

const FEATURE_NAMES = {
  serviceRequests: ['طلبات الخدمة عبر المنصة', 'Service requests through the platform'],
  reviews: ['التقييمات', 'Reviews'],
  reports: ['البلاغات', 'Reports'],
  featuredListings: ['قسم الشركات المميزة (Pro)', 'Featured (Pro) listings'],
  subscriptions: ['الاشتراكات المدفوعة', 'Paid subscriptions'],
  customerRegistration: ['تسجيل العملاء', 'Customer registration'],
  companyRegistration: ['تسجيل الشركات', 'Company registration'],
};

function FeaturesEditor({ data }) {
  const { tr } = useI18n();
  const f = useSectionForm('features', data);
  return (
    <Section icon={ToggleRight} title={tr('تشغيل وإيقاف المزايا', 'Enable / disable features')} description={tr('الإيقاف يُطبق في الخادم أيضًا: الطلبات المقابلة تُرفض وليس فقط تختفي الأزرار.', 'Disabling is enforced by the server too — the related requests are rejected, not just hidden.')}>
      <form onSubmit={(e) => f.save(e)}>
        <div className="grid gap-3 sm:grid-cols-2">
          {Object.entries(FEATURE_NAMES).map(([key, [ar, en]]) => (
            <Checkbox key={key} label={tr(ar, en)} checked={!!f.values[key]} onChange={f.set(key)} />
          ))}
        </div>
        <SaveBar f={f} />
      </form>
    </Section>
  );
}

function SeoEditor({ data }) {
  const { tr } = useI18n();
  const f = useSectionForm('seo', data);
  return (
    <Section icon={SearchIcon} title={tr('محركات البحث', 'Search engines (SEO)')}>
      <form onSubmit={(e) => f.save(e)} className="grid gap-4 sm:grid-cols-2">
        <TextField label={tr('عنوان الموقع (عربي)', 'Site title (Arabic)')} maxLength={120} value={f.values.titleAr} onChange={f.set('titleAr')} error={f.errors.titleAr} />
        <TextField label={tr('عنوان الموقع (إنجليزي)', 'Site title (English)')} dir="ltr" maxLength={120} value={f.values.titleEn} onChange={f.set('titleEn')} error={f.errors.titleEn} />
        <TextArea label={tr('الوصف (عربي)', 'Description (Arabic)')} rows={2} maxLength={300} value={f.values.descriptionAr} onChange={f.set('descriptionAr')} error={f.errors.descriptionAr} />
        <TextArea label={tr('الوصف (إنجليزي)', 'Description (English)')} dir="ltr" rows={2} maxLength={300} value={f.values.descriptionEn} onChange={f.set('descriptionEn')} error={f.errors.descriptionEn} />
        <div className="sm:col-span-2"><SaveBar f={f} /></div>
      </form>
    </Section>
  );
}

export default function AdminSite() {
  const { tr } = useI18n();
  usePageTitle(tr('محتوى الموقع والمظهر', 'Site content & theme'));
  const { data, isLoading, error } = useQuery({ queryKey: ['admin-site'], queryFn: () => get('/admin/site') });
  if (isLoading) return <PageLoader />;
  if (error) return <ErrorAlert error={error} />;
  return (
    <div className="space-y-6">
      <Alert tone="info">{tr('كل التغييرات هنا تُحفظ في قاعدة البيانات وتظهر للزوار مباشرة، وتُسجل في سجل العمليات.', 'Changes are saved to the database, go live immediately, and are recorded in the audit log.')}</Alert>
      <ThemeEditor data={data.theme} presets={data.presets} />
      <BrandingEditor data={data.branding} />
      <HomeEditor data={data.home} />
      <ContentEditor data={data.content} />
      <FeaturesEditor data={data.features} />
      <AnnouncementEditor data={data.announcement} />
      <ContactEditor data={data.contact} />
      <SeoEditor data={data.seo} />
    </div>
  );
}
