import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowUp, ArrowDown, Palette, Type, Home, Phone, Megaphone, ToggleRight, Search as SearchIcon, BadgeInfo, Upload, HelpCircle, Plus, Trash2, MessageCircle, Wrench, Link2, Copy } from 'lucide-react';
import { Alert, Button, Checkbox, ErrorAlert, PageLoader, SelectField, Stars, TextArea, TextField, useForm, cx } from '../../components/ui.jsx';
import { formatNumber } from '../../lib/format.js';
import { LogoImage } from '../../components/Logo.jsx';
import { FONT_FAMILIES, LATIN_FONT_FAMILIES } from '../../lib/site.jsx';
import { loadAllFonts } from '../../lib/fonts.js';
import { useI18n } from '../../lib/i18n.jsx';
import { useCatalog } from '../../lib/catalog.js';
import { useToast } from '../../lib/toast.jsx';
import { get, put, del, patch, post, upload } from '../../lib/api.js';
import { errorMessage } from '../../lib/messages.js';
import { copyText } from '../../lib/share.js';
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
      toast.success(tr('انحفظ وطلع التغيير في الموقع', 'Saved — the site is updated'));
    }
  }
  return { ...f, save };
}

function SaveBar({ f }) {
  const { tr } = useI18n();
  return (
    <div className="mt-5 flex items-center gap-3">
      <Button type="submit" loading={f.submitting}>{tr('احفظ', 'Save')}</Button>
      <ErrorAlert error={f.error} className="flex-1" />
    </div>
  );
}

function ColorField({ label, value, onChange, error }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      <span className="flex items-center gap-2">
        <input type="color" value={value} onChange={(e) => onChange(e.target.value)} className="h-11 w-14 cursor-pointer rounded-2xl border border-slate-300 bg-white p-1" aria-label={label} />
        <input dir="ltr" className={cx('input font-mono', error && 'input-error')} value={value} onChange={(e) => onChange(e.target.value)} maxLength={7} />
      </span>
    </label>
  );
}

const PRESET_NAMES = {
  fazaa: ['أخضر فزعة (افتراضي)', 'Fazaa green (default)'],
  mint: ['النعناعي السابق', 'Previous mint'],
  palm: ['أخضر النخل', 'Palm green'],
  teal: ['أزرق مخضر (القديم)', 'Teal (old)'],
  calm: ['هادئ', 'Calm'],
  navy: ['كحلي', 'Navy'],
  slate: ['رمادي رسمي', 'Slate'],
  sage: ['أخضر هادئ', 'Sage'],
  sand: ['بني رملي', 'Sand'],
  plum: ['بنفسجي داكن', 'Plum'],
};

function FontChoices({ name, legend, fonts, families, value, onChange, sample }) {
  return (
    <fieldset className="mt-5">
      <legend className="label">{legend}</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {Object.keys(fonts).map((key) => (
          <label key={key} className={cx('flex cursor-pointer items-center gap-3 rounded-2xl border px-3 py-2.5', value === key ? 'border-brand-600 ring-2 ring-brand-100' : 'border-[var(--line)]')}>
            <input type="radio" name={name} className="accent-brand-600" checked={value === key} onChange={() => onChange(key)} />
            <span className="flex-1">
              <span className="block text-lg" style={{ fontFamily: families[key] }}>{sample}</span>
              <span className="text-xs text-slate-500">{fonts[key]}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function ThemeEditor({ data, presets, fonts, latinFonts }) {
  const { tr, isAr } = useI18n();
  const f = useSectionForm('theme', data);
  const v = f.values;
  const setColor = (key) => (val) => f.setValues((s) => ({ ...s, [key]: val, preset: 'custom' }));
  const applyPreset = (name) => f.setValues((s) => ({ ...s, preset: name, ...presets[name] }));
  // معاينة الخطوط: نحمّلها كلها هنا فقط (الموقع نفسه يحمّل الخط المختار بس)
  useEffect(() => loadAllFonts(), []);

  // معاينة حية بدون حفظ (الألوان والخطين) — theme-scope يعيد اشتقاق درجات الألوان من القيم المؤقتة
  const arabic = FONT_FAMILIES[v.font] || FONT_FAMILIES.almarai;
  const latin = LATIN_FONT_FAMILIES[v.latinFont] || LATIN_FONT_FAMILIES.figtree;
  const preview = { '--brand': v.brand, '--pop': v.pop, '--sun': v.sun, '--canvas': v.canvas, fontFamily: isAr ? `${arabic}, ${latin}` : `${latin}, ${arabic}` };

  return (
    <Section icon={Palette} title={tr('الألوان والخط', 'Colors & font')} description={tr('كل ألوان الموقع تطلع من هذي الأربعة. تأكد إن اللون الأساسي غامق كفاية عشان ينقرأ النص الأبيض عليه.', 'All site colors derive from these four. Keep the brand color dark enough for white text.')}>
      <form onSubmit={(e) => f.save(e)}>
        <div className="flex flex-wrap gap-2">
          {Object.entries(presets).map(([name, p]) => (
            <button key={name} type="button" onClick={() => applyPreset(name)} className={cx('flex items-center gap-2 rounded-full border px-3.5 py-2 text-sm', v.preset === name ? 'border-brand-600 ring-2 ring-brand-100' : 'border-[var(--line)]')}>
              <span className="flex">
                {['brand', 'pop', 'sun', 'canvas'].map((k) => <span key={k} className="size-4 rounded-full ring-2 ring-white" style={{ background: p[k] }} />)}
              </span>
              {PRESET_NAMES[name] ? tr(...PRESET_NAMES[name]) : name}
            </button>
          ))}
        </div>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <ColorField label={tr('اللون الأساسي (الأزرار والروابط)', 'Brand (buttons & links)')} value={v.brand} onChange={setColor('brand')} error={f.errors.brand} />
          <ColorField label={tr('اللون الثانوي', 'Secondary color')} value={v.pop} onChange={setColor('pop')} error={f.errors.pop} />
          <ColorField label={tr('لون النجوم', 'Stars color')} value={v.sun} onChange={setColor('sun')} error={f.errors.sun} />
          <ColorField label={tr('خلفية الصفحات', 'Page background')} value={v.canvas} onChange={setColor('canvas')} error={f.errors.canvas} />
        </div>
        <FontChoices
          name="font"
          legend={tr('الخط العربي', 'Arabic font')}
          fonts={fonts}
          families={FONT_FAMILIES}
          value={v.font}
          onChange={(key) => f.setValues((s) => ({ ...s, font: key }))}
          sample="فزعة — خدمات موثوقة في مدينتك"
        />
        <FontChoices
          name="latinFont"
          legend={tr('الخط الإنجليزي', 'English font')}
          fonts={latinFonts}
          families={LATIN_FONT_FAMILIES}
          value={v.latinFont}
          onChange={(key) => f.setValues((s) => ({ ...s, latinFont: key }))}
          sample="Fazaa — trusted services near you"
        />
        <div className="theme-scope mt-5 overflow-hidden rounded-xl border border-[var(--line)]" style={preview}>
          <div className="h-1 bg-brand-600" />
          <div className="space-y-3 p-4" style={{ background: v.canvas }}>
            <p className="text-xl font-bold text-[#1f2a24]">{tr('معاينة: محتاج خدمة؟', 'Preview: Need something done?')}</p>
            <p className="text-[#47524b]">{tr('دوّر على الشركات ومقدمي الخدمات في مدينتك وقارن الأسعار والتقييمات.', 'Find companies in your city and compare prices and reviews.')}</p>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white">{tr('زر أساسي', 'Primary button')}</span>
              <span className="rounded-lg bg-brand-50 px-4 py-2 text-sm font-semibold text-brand-800">{tr('زر ثانوي', 'Soft button')}</span>
              <span className="rounded-full bg-coral-50 px-3 py-1 text-sm font-semibold text-coral-700">{tr('شارة', 'Badge')}</span>
              <Stars value={4.5} />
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
      toast.success(tr('انرفع الشعار وطلع في الموقع', 'Logo uploaded — the site is updated'));
    } catch (err) {
      toast.error(errorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mb-5 flex flex-wrap items-center gap-4 rounded-xl border border-[var(--line)] p-4">
      <div className="flex h-20 w-36 items-center justify-center overflow-hidden rounded-xl bg-slate-50 p-2 ring-1 ring-slate-200">
        {data.logo ? <img src={data.logo} alt="" className="max-h-full max-w-full object-contain" /> : <LogoImage className="max-h-full max-w-full" />}
      </div>
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{tr('شعار المنصة', 'Platform logo')}</p>
        <p className="text-sm text-slate-500">{tr('PNG بخلفية شفافة أفضل (أو JPG / WebP) — لين 4MB. يطلع فوق وتحت في الموقع وفي تبويب المتصفح.', 'Transparent PNG works best (or JPG / WebP), up to 4MB. Shown in the header, footer and browser tab.')}</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <label className={cx('inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-brand-600 px-3 text-sm font-semibold text-white hover:bg-brand-700', busy && 'pointer-events-none opacity-60')}>
            <Upload className="size-4" /> {busy ? tr('قاعد نرفع…', 'Uploading…') : data.logo ? tr('غيّر الشعار', 'Change logo') : tr('ارفع الشعار', 'Upload logo')}
            <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" disabled={busy} onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ''; }} />
          </label>
          {data.logo && (
            <Button size="sm" variant="ghost" onClick={async () => { try { await del('/admin/site/logo'); refresh(); } catch (err) { toast.error(errorMessage(err, locale)); } }}>
              {tr('ارجع للشعار الافتراضي', 'Use default logo')}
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
            label={tr('الشعار فيه اسم المنصة (لا تكرر الاسم جنبه)', 'The logo already includes the name (hide the text next to it)')}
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
        <Comp label={`${tr(labelAr, labelEn)} (${tr('عربي', 'Arabic')})`} rows={area ? rows : undefined} maxLength={max} value={f.values[`${key}Ar`] || ''} onChange={f.set(`${key}Ar`)} error={f.errors[`${key}Ar`]} />
        <Comp label={`${labelEn} (${tr('إنجليزي', 'English')})`} dir="ltr" rows={area ? rows : undefined} maxLength={max} value={f.values[`${key}En`] || ''} onChange={f.set(`${key}En`)} error={f.errors[`${key}En`]} />
      </>
    );
  };
  return (
    <Section icon={Type} title={tr('المحتوى والصفحات', 'Content & pages')} description={tr('نصوص الصفحة الرئيسية، وصفحات "عن المنصة" والشروط والخصوصية. خلّ الحقل فاضي عشان يستخدم النص الافتراضي.', 'Homepage text and the About, Terms and Privacy pages. Leave empty to use the default text.')}>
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
  urgent: ['خدمات الطوارئ (فزعة الآن)', 'Emergency services (Fazaa Now)'],
  featured: ['الشركات المميزة (Pro)', 'Featured companies (Pro)'],
  how: ['كيف تشتغل', 'How it works'],
  cities: ['المدن اللي نغطيها', 'Cities we cover'],
  tips: ['أحدث نصائح فزعة', 'Latest Fazaa tips'],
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
    <Section icon={Home} title={tr('أقسام الصفحة الرئيسية', 'Homepage sections')} description={tr('رتّب الأقسام وطلّعها أو خبّها. البحث يطلع دايم فوق.', 'Order, show or hide sections. Search always stays at the top.')}>
      <form onSubmit={(e) => f.save(e)}>
        <ul className="divide-y divide-slate-100 rounded-xl border border-[var(--line)]">
          {list.map((s, i) => (
            <li key={s.key} className="flex items-center gap-3 px-3 py-2.5">
              <Checkbox
                label={tr(...(SECTION_NAMES[s.key] || [s.key, s.key]))}
                checked={s.enabled}
                onChange={(e) => f.setValues((st) => ({ ...st, sections: st.sections.map((x) => (x.key === s.key ? { ...x, enabled: e.target.checked } : x)) }))}
                className="flex-1"
              />
              <Button variant="ghost" size="icon" onClick={() => move(i, -1)} disabled={i === 0} aria-label={tr('حرّك لفوق', 'Move up')}><ArrowUp className="size-4" /></Button>
              <Button variant="ghost" size="icon" onClick={() => move(i, 1)} disabled={i === list.length - 1} aria-label={tr('حرّك لتحت', 'Move down')}><ArrowDown className="size-4" /></Button>
            </li>
          ))}
        </ul>
        <p className="label mt-5">{tr('الخدمات السريعة تحت مربع البحث (لين 10)', 'Quick services under the search box (up to 10)')}</p>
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
        <TextField label={tr('اسم المنشأة كما في السجل التجاري', 'Legal entity name (as in CR)')} value={f.values.legalName} onChange={f.set('legalName')} error={f.errors.legalName} />
        <TextField label={tr('رقم السجل التجاري (10 أرقام)', 'CR number (10 digits)')} dir="ltr" inputMode="numeric" value={f.values.crNumber} onChange={f.set('crNumber')} error={f.errors.crNumber} />
        <TextField label={tr('الرقم الضريبي (15 رقم)', 'VAT number (15 digits)')} dir="ltr" inputMode="numeric" value={f.values.vatNumber} onChange={f.set('vatNumber')} error={f.errors.vatNumber} />
        <TextField type="url" label={tr('رابط شهادة توثيق المتجر (المركز السعودي للأعمال)', 'E-commerce certificate link (Saudi Business Center)')} placeholder="https://" value={f.values.ecomUrl} onChange={f.set('ecomUrl')} error={f.errors.ecomUrl} />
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

/** روابط الشركات والفنيين: ما تظهر في الموقع، الإدارة ترسلها بنفسها */
function BusinessLinks() {
  const { tr } = useI18n();
  const toast = useToast();
  const { data, error } = useQuery({ queryKey: ['admin-business-links'], queryFn: () => get('/admin/site/business-links') });
  const names = {
    'company-register': tr('تسجيل شركة', 'Company sign-up'),
    'company-login': tr('دخول الشركات', 'Company sign-in'),
    'tech-register': tr('تسجيل فني', 'Technician sign-up'),
    'tech-login': tr('دخول الفنيين', 'Technician sign-in'),
  };
  async function copy(url) {
    try {
      await copyText(url);
      toast.success(tr('انتسخ الرابط', 'Link copied'));
    } catch {
      toast.error(tr('ما قدرنا ننسخ، انسخه بيدك', 'Could not copy, copy it manually'));
    }
  }
  return (
    <Section icon={Link2} title={tr('روابط الشركات والفنيين', 'Company & technician links')} description={tr('ما تظهر للزوار. انسخ الرابط وأرسله، أو خلّهم يمسحون الرمز بالجوال.', 'Hidden from visitors. Copy a link and send it, or let them scan the code.')}>
      <ErrorAlert error={error} />
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {data?.links.map((l) => (
          <li key={l.key} className="flex flex-col items-center gap-3 rounded-2xl border border-slate-200 p-4 text-center">
            <h3 className="font-sans font-bold">{names[l.key]}</h3>
            <img src={l.qr} alt={tr(`رمز QR: ${names[l.key]}`, `QR code: ${names[l.key]}`)} width="160" height="160" className="rounded-lg bg-white" />
            <span dir="ltr" className="break-all text-xs text-slate-500">{l.url}</span>
            <Button size="sm" variant="secondary" className="mt-auto" onClick={() => copy(l.url)}>
              <Copy className="size-4" aria-hidden="true" /> {tr('انسخ الرابط', 'Copy link')}
            </Button>
          </li>
        ))}
      </ul>
    </Section>
  );
}

/** صفحات الحملات الموسمية: رابط خاص (/c/...) فيه خدمات وشركات وعروض وكود خصم */
function CampaignPages() {
  const { tr, L } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const { services, cities } = useCatalog();
  const { data } = useQuery({ queryKey: ['admin-campaign-pages'], queryFn: () => get('/admin/campaign-pages') });
  const [adding, setAdding] = useState(false);
  const blank = { slug: '', title: '', subtitle: '', body: '', emoji: '', serviceIds: [], cityId: '', couponCode: '', startsOn: '', endsOn: '' };
  const f = useForm(blank);
  async function create(e) {
    e.preventDefault();
    const v = f.values;
    const res = await f.submit(() =>
      post('/admin/campaign-pages', {
        slug: v.slug.trim(), title: v.title, subtitle: v.subtitle || null, body: v.body || null, emoji: v.emoji || null, serviceIds: v.serviceIds.map(Number),
        cityId: v.cityId ? Number(v.cityId) : undefined, couponCode: v.couponCode.trim() || undefined, startsOn: v.startsOn || undefined, endsOn: v.endsOn || undefined,
      })
    );
    if (res?.pages) {
      qc.setQueryData(['admin-campaign-pages'], res);
      f.setValues(blank);
      setAdding(false);
      toast.success(tr('انعملت الصفحة', 'Page created'));
    }
  }
  const pages = data?.pages || [];
  return (
    <Section icon={Megaphone} title={tr('صفحات الحملات الموسمية', 'Seasonal campaign pages')} description={tr('صفحة برابط خاص (مثلًا /c/summer) فيها خدمات الحملة وأفضل الشركات والعروض الشغّالة وكود خصم — للإعلانات والسوشال.', 'A page with its own link (e.g. /c/summer) with services, top companies, live offers and a discount code — for ads and social.')}>
      {pages.length > 0 && (
        <ul className="mb-3 space-y-2">
          {pages.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-2 rounded-2xl bg-[var(--mist)] px-4 py-2.5 text-sm">
              <span className="font-semibold">{p.emoji} {p.title}</span>
              <a href={`/c/${p.slug}`} target="_blank" rel="noopener noreferrer" className="link" dir="ltr">/c/{p.slug}</a>
              {p.couponCode && <bdi className="rounded bg-white px-2 font-mono text-xs">{p.couponCode}</bdi>}
              <button type="button" className="link ms-auto" onClick={async () => qc.setQueryData(['admin-campaign-pages'], await patch(`/admin/campaign-pages/${p.id}`, { isActive: !p.isActive }))}>{p.isActive ? tr('وقّفها', 'Pause') : tr('شغّلها', 'Resume')}</button>
            </li>
          ))}
        </ul>
      )}
      {adding ? (
        <form onSubmit={create} className="grid gap-3 sm:grid-cols-2" noValidate>
          <ErrorAlert error={f.error} className="sm:col-span-2" />
          <TextField label={tr('الرابط (إنجليزي)', 'Link (English)')} dir="ltr" value={f.values.slug} onChange={(e) => f.setValues((s) => ({ ...s, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') }))} placeholder="summer-ac" error={f.errors.slug && tr('حروف إنجليزية صغيرة وأرقام وشرطة، أو مستخدم', 'Lowercase letters, digits, dashes — or taken')} />
          <TextField label={tr('العنوان', 'Title')} value={f.values.title} onChange={f.set('title')} maxLength={80} placeholder={tr('جهّز مكيفاتك قبل الصيف ☀️', 'Get your ACs ready for summer ☀️')} />
          <TextField label={tr('سطر تحت العنوان (اختياري)', 'Subtitle (optional)')} value={f.values.subtitle} onChange={f.set('subtitle')} maxLength={200} />
          <TextField label={tr('رمز تعبيري (اختياري)', 'Emoji (optional)')} value={f.values.emoji} onChange={f.set('emoji')} maxLength={8} placeholder="☀️" />
          <TextArea className="sm:col-span-2" label={tr('نص الصفحة (اختياري)', 'Body (optional)')} rows={3} maxLength={2000} value={f.values.body} onChange={f.set('body')} />
          <div className="sm:col-span-2">
            <p className="label">{tr('خدمات الحملة', 'Campaign services')}</p>
            <div className="flex max-h-40 flex-wrap gap-1.5 overflow-auto">
              {services.map((s) => {
                const on = f.values.serviceIds.includes(String(s.id));
                return <button key={s.id} type="button" onClick={() => f.setValues((v) => ({ ...v, serviceIds: on ? v.serviceIds.filter((x) => x !== String(s.id)) : [...v.serviceIds, String(s.id)] }))} className={on ? 'rounded-full bg-brand-600 px-3 py-1 text-sm font-semibold text-white' : 'rounded-full bg-[var(--surface)] px-3 py-1 text-sm ring-1 ring-[var(--line)]'}>{L(s)}</button>;
              })}
            </div>
          </div>
          <label className="block text-sm font-semibold">
            {tr('المدينة (اختياري)', 'City (optional)')}
            <select className="mt-1.5 h-11 w-full rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-3" value={f.values.cityId} onChange={f.set('cityId')}>
              <option value="">{tr('كل المدن', 'All cities')}</option>
              {cities.map((c) => <option key={c.id} value={c.id}>{L(c)}</option>)}
            </select>
          </label>
          <TextField dir="ltr" label={tr('كود خصم العملاء (اختياري)', 'Customer discount code (optional)')} value={f.values.couponCode} onChange={(e) => f.setValues((s) => ({ ...s, couponCode: e.target.value.toUpperCase() }))} placeholder="SUMMER20" />
          <TextField type="date" label={tr('تبدأ (اختياري)', 'Starts (optional)')} value={f.values.startsOn} onChange={f.set('startsOn')} />
          <TextField type="date" label={tr('تنتهي (اختياري)', 'Ends (optional)')} value={f.values.endsOn} onChange={f.set('endsOn')} />
          <div className="flex gap-2 sm:col-span-2">
            <Button type="submit" loading={f.submitting} disabled={!f.values.slug || f.values.title.trim().length < 3}>{tr('اعمل الصفحة', 'Create page')}</Button>
            <Button variant="ghost" onClick={() => setAdding(false)}>{tr('إلغاء', 'Cancel')}</Button>
          </div>
        </form>
      ) : (
        <Button variant="secondary" onClick={() => setAdding(true)}>{tr('صفحة حملة جديدة', 'New campaign page')}</Button>
      )}
    </Section>
  );
}

function AnnouncementEditor({ data }) {
  const { tr } = useI18n();
  const f = useSectionForm('announcement', data);
  return (
    <Section icon={Megaphone} title={tr('شريط الإعلان أعلى الموقع', 'Top announcement bar')}>
      <form onSubmit={(e) => f.save(e)} className="grid gap-4 sm:grid-cols-2">
        <Checkbox className="sm:col-span-2" label={tr('طلّع الإعلان', 'Show announcement')} checked={f.values.enabled} onChange={f.set('enabled')} />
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

/** وضع الصيانة: الزوار يشوفون "نرجع بعد دقايق"، والإدارة تكمل شغلها */
function MaintenanceEditor({ data }) {
  const { tr } = useI18n();
  const f = useSectionForm('maintenance', data);
  return (
    <Section icon={Wrench} title={tr('وضع الصيانة', 'Maintenance mode')}>
      <form onSubmit={(e) => f.save(e)} className="grid gap-4 sm:grid-cols-2">
        <Alert tone="warning" className="sm:col-span-2">
          {tr('لما تشغّله: كل الزوار والعملاء والشركات يشوفون صفحة «نرجع بعد دقايق» ولا يقدرون يسوون أي شي، وأنت (الإدارة) تكمل عادي. لا تنسَ تطفيه بعد ما تخلص.', 'When on, every visitor, customer and company sees a “back in a few minutes” page and cannot do anything, while admins keep working. Remember to turn it off when you are done.')}
        </Alert>
        <Checkbox className="sm:col-span-2" label={tr('شغّل وضع الصيانة الحين', 'Turn maintenance mode on now')} checked={f.values.enabled} onChange={f.set('enabled')} />
        <TextField label={tr('رسالة للزوار (عربي، اختياري)', 'Message for visitors (Arabic, optional)')} maxLength={300} value={f.values.messageAr} onChange={f.set('messageAr')} error={f.errors.messageAr} placeholder={tr('نسوي تحديث سريع للموقع. جرّب بعد دقايق.', 'A quick update — try again in a few minutes.')} />
        <TextField label={tr('رسالة للزوار (إنجليزي، اختياري)', 'Message for visitors (English, optional)')} dir="ltr" maxLength={300} value={f.values.messageEn} onChange={f.set('messageEn')} error={f.errors.messageEn} />
        <div className="sm:col-span-2"><SaveBar f={f} /></div>
      </form>
    </Section>
  );
}

const FEATURE_NAMES = {
  serviceRequests: ['طلبات الخدمة من المنصة', 'Service requests through the platform'],
  reviews: ['التقييمات', 'Reviews'],
  reports: ['البلاغات', 'Reports'],
  featuredListings: ['قسم الشركات المميزة (Pro)', 'Featured (Pro) listings'],
  subscriptions: ['الاشتراكات المدفوعة', 'Paid subscriptions'],
  customerRegistration: ['تسجيل العملاء', 'Customer registration'],
  companyRegistration: ['تسجيل الشركات', 'Company registration'],
  whatsappBot: ['مساعد فزعة يرد على واتساب (الرقم المربوط)', 'Fazaa assistant replies on WhatsApp (linked number)'],
  publicContacts: ['جوال وواتساب وإيميل الشركات تظهر للعامة (مقفول = التواصل داخل فزعة بس)', 'Show company phone/WhatsApp publicly (off = contact only through Fazaa)'],
};

function FeaturesEditor({ data }) {
  const { tr } = useI18n();
  const f = useSectionForm('features', data);
  return (
    <Section icon={ToggleRight} title={tr('تشغيل وإيقاف المزايا', 'Enable / disable features')} description={tr('الإيقاف ينطبق في الخادم بعد: الطلبات المقابلة تنرفض، مو بس تختفي الأزرار.', 'Disabling is enforced by the server too — the related requests are rejected, not just hidden.')}>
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

const EMPTY_FAQ = { audience: 'customers', qAr: '', aAr: '', qEn: '', aEn: '' };

function FaqEditor({ data }) {
  const { tr } = useI18n();
  const f = useSectionForm('faq', data);
  const items = f.values.items || [];
  const update = (i, patch) => f.setValues((s) => ({ ...s, items: s.items.map((it, j) => (j === i ? { ...it, ...patch } : it)) }));
  const remove = (i) => f.setValues((s) => ({ ...s, items: s.items.filter((_, j) => j !== i) }));
  const move = (i, d) =>
    f.setValues((s) => {
      const next = [...s.items];
      const j = i + d;
      if (j < 0 || j >= next.length) return s;
      [next[i], next[j]] = [next[j], next[i]];
      return { ...s, items: next };
    });
  const fieldError = (i, key) => f.errors[`items.${i}.${key}`];
  return (
    <Section icon={HelpCircle} title={tr('الأسئلة الشائعة', 'FAQ')} description={tr('تطلع في صفحة /faq. السؤال والإجابة بالعربي مطلوبة، والإنجليزي اختياري (يطلع العربي إذا خلّيته فاضي).', 'Shown on the /faq page. Arabic question and answer are required; English is optional (Arabic is shown if left empty).')}>
      <form onSubmit={(e) => f.save(e)} className="space-y-4">
        {items.map((it, i) => (
          <div key={i} className="rounded-xl border border-[var(--line)] p-4">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <span className="flex size-7 items-center justify-center rounded-full bg-brand-50 text-sm font-bold text-brand-700">{i + 1}</span>
              <select className="input h-9 w-auto py-1 text-sm" value={it.audience} onChange={(e) => update(i, { audience: e.target.value })} aria-label={tr('الفئة', 'Audience')}>
                <option value="customers">{tr('للعملاء', 'Customers')}</option>
                <option value="companies">{tr('للشركات', 'Businesses')}</option>
              </select>
              <span className="ms-auto flex gap-1">
                <Button variant="ghost" size="icon" onClick={() => move(i, -1)} disabled={i === 0} aria-label={tr('حرّك لفوق', 'Move up')}><ArrowUp className="size-4" /></Button>
                <Button variant="ghost" size="icon" onClick={() => move(i, 1)} disabled={i === items.length - 1} aria-label={tr('حرّك لتحت', 'Move down')}><ArrowDown className="size-4" /></Button>
                <Button variant="ghost" size="icon" onClick={() => remove(i)} aria-label={tr('احذف السؤال', 'Delete question')}><Trash2 className="size-4 text-red-600" /></Button>
              </span>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <TextField label={tr('السؤال (عربي)', 'Question (Arabic)')} maxLength={200} value={it.qAr} onChange={(e) => update(i, { qAr: e.target.value })} error={fieldError(i, 'qAr')} />
              <TextField label={tr('السؤال (إنجليزي)', 'Question (English)')} dir="ltr" maxLength={200} value={it.qEn} onChange={(e) => update(i, { qEn: e.target.value })} error={fieldError(i, 'qEn')} />
              <TextArea label={tr('الإجابة (عربي)', 'Answer (Arabic)')} rows={3} maxLength={2000} value={it.aAr} onChange={(e) => update(i, { aAr: e.target.value })} error={fieldError(i, 'aAr')} />
              <TextArea label={tr('الإجابة (إنجليزي)', 'Answer (English)')} dir="ltr" rows={3} maxLength={2000} value={it.aEn} onChange={(e) => update(i, { aEn: e.target.value })} error={fieldError(i, 'aEn')} />
            </div>
          </div>
        ))}
        <Button variant="secondary" onClick={() => f.setValues((s) => ({ ...s, items: [...(s.items || []), { ...EMPTY_FAQ }] }))} disabled={items.length >= 40}>
          <Plus className="size-4" /> {tr('أضف سؤال', 'Add question')}
        </Button>
        <SaveBar f={f} />
      </form>
    </Section>
  );
}

/** مساعد فزعة: هل الذكاء الاصطناعي مفعّل، ووش سأل الناس وما فهمه (أضفها ككلمات للخدمة أو كسؤال شائع) */
function AssistantInsights() {
  const { tr, locale, L } = useI18n();
  const { services } = useCatalog();
  const qc = useQueryClient();
  const toast = useToast();
  const [pick, setPick] = useState({});
  const link = async (phrase) => {
    try {
      await post('/admin/assistant/misses/link', { phrase, serviceId: Number(pick[phrase]) });
      toast.success(tr('انضافت ككلمة للخدمة — المساعد والبحث يفهمونها الحين', 'Added as a keyword — the assistant and search understand it now'));
      qc.invalidateQueries({ queryKey: ['admin-assistant'] });
    } catch (err) {
      toast.error(errorMessage(err, locale));
    }
  };
  const { data } = useQuery({ queryKey: ['admin-assistant'], queryFn: () => get('/admin/assistant') });
  if (!data) return null;
  return (
    <Section
      icon={MessageCircle}
      title={tr('مساعد فزعة', 'Fazaa assistant')}
      description={
        data.provider === 'claude'
          ? tr('الذكاء الاصطناعي (Claude) شغّال: الرسايل اللي ما تفهمها القواعد تروح له.', 'AI (Claude) is on: messages the rules don’t understand go to it.')
          : data.provider === 'free'
            ? tr('الذكاء الاصطناعي المجاني (Groq) شغّال: يفهم الرسايل والصور، وحدّه 1000 سؤال في اليوم. لردود أذكى ضيف ANTHROPIC_API_KEY.', 'Free AI (Groq) is on: it understands messages and photos, up to 1000 questions a day. Add ANTHROPIC_API_KEY for smarter replies.')
            : tr('شغّال بدون ذكاء اصطناعي (يفهم كلمات الخدمات والأسئلة الشائعة). للفهم الكامل ببلاش: ضيف مفتاح Groq في STT_API_KEY، أو ANTHROPIC_API_KEY.', 'Running without AI (understands service keywords and FAQs). For full understanding for free add a Groq key in STT_API_KEY, or ANTHROPIC_API_KEY.')
      }
    >
      {data.usage && (
        <p className={cx('mb-3 text-sm font-semibold tabular-nums', data.usage.used >= data.usage.limit * 0.8 ? 'text-amber-700' : 'text-slate-600')}>
          {tr(`أسئلة الذكاء الاصطناعي اليوم: ${formatNumber(data.usage.used, locale)} من ${formatNumber(data.usage.limit, locale)}`, `AI questions today: ${formatNumber(data.usage.used, locale)} of ${formatNumber(data.usage.limit, locale)}`)}
          {data.usage.used >= data.usage.limit && tr(' — وصلنا الحد، المساعد يرد بالقواعد لين بكرة', ' — limit reached, rules-only until tomorrow')}
        </p>
      )}
      <p className="mb-2 font-semibold">{tr('أكثر اللي سألوه وما فهمه:', 'Most asked but not understood:')}</p>
      {data.misses.length ? (
        <ul className="divide-y divide-[var(--line)] rounded-2xl ring-1 ring-[var(--line)]">
          {data.misses.map((m) => (
            <li key={m.phrase} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
              <span className="min-w-0 flex-1 truncate">{m.phrase}</span>
              <span className="text-sm tabular-nums text-slate-500">{tr(`${m.hits} مرة`, `${m.hits}×`)}</span>
              <select value={pick[m.phrase] || ''} onChange={(e) => setPick((p) => ({ ...p, [m.phrase]: e.target.value }))} className="input h-9 w-40 py-1 text-sm" aria-label={tr('الخدمة اللي يقصدها', 'The service it means')}>
                <option value="">{tr('يقصد خدمة…', 'Means service…')}</option>
                {services.map((s) => <option key={s.id} value={s.id}>{L(s)}</option>)}
              </select>
              <Button size="sm" variant="secondary" disabled={!pick[m.phrase]} onClick={() => link(m.phrase)}>{tr('أضف', 'Add')}</Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-slate-500">{tr('ما فيه شي للحين — المساعد فاهم كل اللي انسأل.', 'Nothing yet — the assistant understood everything.')}</p>
      )}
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
      <Alert tone="info">{tr('كل التغييرات هنا تنحفظ في قاعدة البيانات وتطلع للزوار على طول، وتنسجّل في سجل العمليات.', 'Changes are saved to the database, go live immediately, and are recorded in the audit log.')}</Alert>
      <BusinessLinks />
      <ThemeEditor data={data.theme} presets={data.presets} fonts={data.fonts || {}} latinFonts={data.latinFonts || {}} />
      <BrandingEditor data={data.branding} />
      <HomeEditor data={data.home} />
      <ContentEditor data={data.content} />
      <FeaturesEditor data={data.features} />
      <AnnouncementEditor data={data.announcement} />
      <MaintenanceEditor data={data.maintenance} />
      <CampaignPages />
      <ContactEditor data={data.contact} />
      <FaqEditor data={data.faq} />
      <AssistantInsights />
      <SeoEditor data={data.seo} />
    </div>
  );
}
