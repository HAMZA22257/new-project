import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Upload, Trash2, LocateFixed, BadgeCheck, PhoneCall, RefreshCw, Clock3, CheckCircle2, FileText, MessageCircle, Palmtree, MapPin , Wrench } from 'lucide-react';
import { Alert, Avatar, Badge, Button, Checkbox, ErrorAlert, SelectField, TextArea, TextField, useForm, cx } from '../../components/ui.jsx';
import { AiWriteButton } from '../../components/AiWrite.jsx';
import { Picker } from '../../components/Picker.jsx';
import PhoneField from '../../components/PhoneField.jsx';
import { useI18n } from '../../lib/i18n.jsx';
import { normalize, useCatalog } from '../../lib/catalog.js';
import { useToast } from '../../lib/toast.jsx';
import { get, patch, post, put, del, upload } from '../../lib/api.js';
import { errorMessage } from '../../lib/messages.js';
import { DAYS, displayPhone, formatDate } from '../../lib/format.js';
import { usePageTitle } from '../../lib/usePageTitle.js';
import { SavedRepliesManager } from '../../components/SavedReplies.jsx';
import { CompanyExtrasEditor } from '../../components/CompanyExtras.jsx';

const PAYMENTS = [
  ['cash', 'نقدًا', 'Cash'],
  ['mada', 'مدى', 'mada'],
  ['card', 'بطاقة ائتمانية', 'Credit card'],
  ['apple_pay', 'Apple Pay', 'Apple Pay'],
  ['stc_pay', 'STC Pay', 'STC Pay'],
  ['bank_transfer', 'تحويل بنكي', 'Bank transfer'],
  ['tabby', 'تابي', 'Tabby'],
  ['tamara', 'تمارا', 'Tamara'],
];

function useRefreshCompany() {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: ['my-company'] });
    qc.invalidateQueries({ queryKey: ['me'] });
  };
}

function LogoUploader({ company }) {
  const { tr, locale } = useI18n();
  const toast = useToast();
  const refresh = useRefreshCompany();
  const [busy, setBusy] = useState(false);

  async function onFile(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    try {
      const form = new FormData();
      form.append('logo', file);
      await upload('/company/logo', form);
      refresh();
      toast.success(tr('تحدّث الشعار', 'Logo updated'));
    } catch (err) {
      toast.error(errorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex items-center gap-4">
      <Avatar src={company.logo} name={company.name} size="size-20" className="text-3xl" />
      <div className="flex flex-wrap gap-2">
        <label className={cx('inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold hover:bg-slate-50', busy && 'opacity-60')}>
          <Upload className="size-4" /> {company.logo ? tr('غيّر الشعار', 'Change logo') : tr('ارفع الشعار', 'Upload logo')}
          <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={onFile} disabled={busy} />
        </label>
        {company.logo && (
          <Button variant="ghost" size="sm" onClick={async () => { await del('/company/logo'); refresh(); }}>
            <Trash2 className="size-4" /> {tr('احذف', 'Remove')}
          </Button>
        )}
        <p className="w-full text-sm text-slate-500">{tr('صورة مربعة، JPG أو PNG، لين 4 ميجابايت.', 'Square image, JPG or PNG, up to 4 MB.')}</p>
      </div>
    </div>
  );
}

/** وضع الإجازة: الطلبات توقف لين تاريخ الرجوع، والعميل يشوف متى ترجع */
function VacationCard({ company: c }) {
  const { tr, locale } = useI18n();
  const toast = useToast();
  const refresh = useRefreshCompany();
  const today = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);
  const active = c.vacationUntil && c.vacationUntil >= today;
  const [until, setUntil] = useState(c.vacationUntil || '');
  const [note, setNote] = useState(c.vacationNote || '');
  const [busy, setBusy] = useState(false);
  async function save(on) {
    setBusy(true);
    try {
      await patch('/company', on ? { vacationUntil: until, vacationNote: note.trim() || null } : { vacationUntil: null, vacationNote: null });
      refresh();
      toast.success(on ? tr(`الطلبات موقفة لين ${formatDate(until, locale)}`, `Requests paused until ${formatDate(until, locale)}`) : tr('أهلًا بعودتك! رجعت الطلبات تستقبل', 'Welcome back! Requests are on again'));
      if (!on) {
        setUntil('');
        setNote('');
      }
    } catch (err) {
      toast.error(errorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className={cx('card space-y-4 p-5 sm:p-6', active && 'ring-2 ring-amber-300')}>
      <div className="flex items-start gap-3">
        <span className="service-icon tone-1 size-11!"><Palmtree className="size-5" /></span>
        <div>
          <h2 className="text-lg font-bold">{tr('وضع الإجازة', 'Vacation mode')}</h2>
          <p className="text-sm text-slate-600">
            {active
              ? tr(`شغّال: الطلبات موقفة لين ${formatDate(c.vacationUntil, locale)}، والعميل يشوف متى ترجع.`, `On: requests are paused until ${formatDate(c.vacationUntil, locale)}.`)
              : tr('مسافر أو مشغول؟ وقّف الطلبات لين تاريخ معيّن، وترجع لوحدها بعده.', 'Away or busy? Pause requests until a date — they resume automatically.')}
          </p>
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-[200px_1fr]">
        <TextField type="date" label={tr('راجعين يوم', 'Back on')} min={today} value={until} onChange={(e) => setUntil(e.target.value)} />
        <TextField label={tr('رسالة للعملاء (اختياري)', 'Message to customers (optional)')} maxLength={200} placeholder={tr('مثلًا: إجازة العيد، نرجع نستقبل طلباتكم بعدها', 'e.g. Eid holiday — back soon')} value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => save(true)} loading={busy} disabled={!until}>{active ? tr('حدّث الإجازة', 'Update') : tr('شغّل وضع الإجازة', 'Turn on vacation mode')}</Button>
        {active && <Button variant="secondary" onClick={() => save(false)} loading={busy}>{tr('رجعنا — أوقف الإجازة', 'We’re back — turn off')}</Button>}
      </div>
    </section>
  );
}

export function CompanyProfile({ company: c }) {
  const { tr, L } = useI18n();
  const { cities } = useCatalog();
  const toast = useToast();
  const refresh = useRefreshCompany();
  usePageTitle(tr('بيانات الشركة', 'Company info'));
  const nameLocked = ['submitted', 'under_review', 'verified'].includes(c.status);
  const f = useForm({
    name: c.name,
    slug: c.slug,
    description: c.description || '',
    phone: c.phone || '',
    whatsapp: c.whatsapp || '',
    email: c.email || '',
    website: c.website || '',
    x: c.socials?.x || '',
    instagram: c.socials?.instagram || '',
    snapchat: c.socials?.snapchat || '',
    tiktok: c.socials?.tiktok || '',
    linkedin: c.socials?.linkedin || '',
    cityId: String(c.cityId || ''),
    address: c.address || '',
    lat: c.lat ?? '',
    lng: c.lng ?? '',
    foundedYear: c.foundedYear ?? '',
    paymentMethods: c.paymentMethods || [],
    acceptsRequests: c.acceptsRequests,
    femaleTeam: !!c.femaleTeam,
    weeklyReport: c.weeklyReport ?? true,
    vatNumber: c.vatNumber || '',
  });
  const [locating, setLocating] = useState(false);
  const v = f.values;

  async function save(e) {
    e.preventDefault();
    const body = {
      ...(nameLocked ? {} : { name: v.name }),
      slug: v.slug,
      description: v.description,
      phone: v.phone,
      whatsapp: v.whatsapp || null,
      email: v.email || null,
      website: v.website || null,
      socials: { x: v.x || null, instagram: v.instagram || null, snapchat: v.snapchat || null, tiktok: v.tiktok || null, linkedin: v.linkedin || null },
      cityId: Number(v.cityId),
      address: v.address || null,
      lat: v.lat === '' ? null : Number(v.lat),
      lng: v.lng === '' ? null : Number(v.lng),
      foundedYear: v.foundedYear === '' ? null : Number(v.foundedYear),
      paymentMethods: v.paymentMethods,
      acceptsRequests: v.acceptsRequests,
      femaleTeam: v.femaleTeam,
      weeklyReport: v.weeklyReport,
      vatNumber: v.vatNumber.trim() || null,
    };
    const res = await f.submit(() => patch('/company', body));
    if (res?.company) {
      refresh();
      toast.success(tr('انحفظت بيانات الشركة', 'Company info saved'));
    }
  }

  function locate() {
    if (!navigator.geolocation) return;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        f.setValues((s) => ({ ...s, lat: pos.coords.latitude.toFixed(5), lng: pos.coords.longitude.toFixed(5) }));
        setLocating(false);
      },
      () => setLocating(false),
      { enableHighAccuracy: true, timeout: 15_000 }
    );
  }

  const togglePay = (key) =>
    f.setValues((s) => ({ ...s, paymentMethods: s.paymentMethods.includes(key) ? s.paymentMethods.filter((p) => p !== key) : [...s.paymentMethods, key] }));

  return (
    <div className="space-y-6">
    <form onSubmit={save} className="space-y-6" noValidate>
      <section className="card space-y-5 p-5 sm:p-6">
        <h2 className="text-lg font-bold">{tr('الهوية', 'Identity')}</h2>
        <LogoUploader company={c} />
        <ErrorAlert error={f.error} />
        <TextField label={tr('اسم الشركة', 'Company name')} value={v.name} onChange={f.set('name')} error={f.errors.name} disabled={nameLocked} hint={nameLocked ? tr('عشان تغيّر الاسم بعد الإرسال للمراجعة كلّم الإدارة.', 'Contact support to rename after submission.') : undefined} />
        <TextField label={tr('رابط صفحتك', 'Your page link')} dir="ltr" value={v.slug} onChange={f.set('slug')} error={f.errors.slug} hint={`${window.location.origin}/companies/${v.slug || '...'}`} />
        <TextArea label={tr('عن الشركة', 'About the company')} rows={5} maxLength={3000} value={v.description} onChange={f.set('description')} error={f.errors.description} hint={tr(`${v.description.length} حرف — اكتب وش يميزك، خبرتك، والضمان اللي تقدمه.`, `${v.description.length} characters — describe your strengths, experience and warranty.`)} />
        {c?.id && <AiWriteButton kind="description" label={v.description ? tr('حسّن الوصف', 'Improve it') : tr('اكتب الوصف لي', 'Write it for me')} onResult={(res) => f.setValues((s) => ({ ...s, description: res.text }))} />}
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField type="number" label={tr('سنة التأسيس (اختياري)', 'Year founded (optional)')} min="1950" max={new Date().getFullYear()} value={v.foundedYear} onChange={f.set('foundedYear')} error={f.errors.foundedYear} />
          <TextField
            label={tr('الرقم الضريبي (اختياري)', 'VAT number (optional)')}
            dir="ltr"
            inputMode="numeric"
            maxLength={15}
            placeholder="3XXXXXXXXXXXXX3"
            value={v.vatNumber}
            onChange={f.set('vatNumber')}
            error={f.errors.vatNumber && tr('15 رقم، يبدأ وينتهي بـ 3', '15 digits starting and ending with 3')}
            hint={tr('يطلع في عروض الأسعار المطبوعة.', 'Shown on printed quotes.')}
          />
        </div>
      </section>

      <section className="card grid gap-4 p-5 sm:grid-cols-2 sm:p-6">
        <h2 className="text-lg font-bold sm:col-span-2">{tr('التواصل', 'Contact')}</h2>
        <PhoneField label={tr('رقم الهاتف', 'Phone')} required value={v.phone} onChange={f.set('phone')} error={f.errors.phone} hint={tr('إذا غيّرت الرقم تنشال شارة التوثيق لين توثّقه من جديد.', 'Changing it removes the verified badge until re-verified.')} />
        <PhoneField label={tr('واتساب (جوال)', 'WhatsApp (mobile)')} value={v.whatsapp} onChange={f.set('whatsapp')} error={f.errors.whatsapp} />
        <TextField type="email" label={tr('إيميل الشركة (اختياري)', 'Business email (optional)')} hint={tr('يطلع للعملاء في صفحتك — حط إيميل الشركة مو إيميلك الشخصي.', 'Shown on your public page — use a business address, not your personal one.')} value={v.email} onChange={f.set('email')} error={f.errors.email} />
        <TextField type="url" label={tr('الموقع الإلكتروني', 'Website')} placeholder="https://" value={v.website} onChange={f.set('website')} error={f.errors.website} />
        {[['x', 'X'], ['instagram', 'Instagram'], ['snapchat', 'Snapchat'], ['tiktok', 'TikTok'], ['linkedin', 'LinkedIn']].map(([k, label]) => (
          <TextField key={k} type="url" label={label} placeholder="https://" value={v[k]} onChange={f.set(k)} error={f.errors[`socials.${k}`]} />
        ))}
      </section>

      <section className="card grid gap-4 p-5 sm:grid-cols-2 sm:p-6">
        <h2 className="text-lg font-bold sm:col-span-2">{tr('الموقع', 'Location')}</h2>
        <div>
          <p className="label">{tr('المدينة الرئيسية', 'Main city')}</p>
          <Picker label={tr('المدينة الرئيسية', 'Main city')} icon={MapPin} searchable value={v.cityId} onChange={(val) => f.setValues((x) => ({ ...x, cityId: val }))} options={cities.map((ci) => ({ value: String(ci.id), label: L(ci) }))} />
          {f.errors.cityId && <p className="mt-1 text-sm text-red-600">{tr('اختر المدينة', 'Choose a city')}</p>}
        </div>
        <TextField label={tr('العنوان (اختياري)', 'Address (optional)')} maxLength={300} value={v.address} onChange={f.set('address')} error={f.errors.address} />
        <div className="sm:col-span-2">
          <p className="label">{tr('الموقع على الخريطة (عشان النتائج تترتب حسب المسافة)', 'Map location (for distance sorting)')}</p>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" onClick={locate} loading={locating}><LocateFixed className="size-4.5" /> {tr('استخدم موقعي الحين', 'Use my current location')}</Button>
            {v.lat !== '' && (
              <>
                <span className="text-sm text-slate-600" dir="ltr">{v.lat}, {v.lng}</span>
                <Button variant="ghost" size="sm" onClick={() => f.setValues((s) => ({ ...s, lat: '', lng: '' }))}>{tr('شيل', 'Clear')}</Button>
              </>
            )}
          </div>
          {f.errors.lat && <p className="mt-1 text-sm text-red-600">{tr('الموقع برا المملكة أو مو صالح', 'Location invalid or outside KSA')}</p>}
        </div>
      </section>

      <section className="card space-y-4 p-5 sm:p-6">
        <h2 className="text-lg font-bold">{tr('طرق الدفع والطلبات', 'Payments & requests')}</h2>
        <div className="flex flex-wrap gap-2">
          {PAYMENTS.map(([key, ar, en]) => (
            <button key={key} type="button" onClick={() => togglePay(key)} className={cx('chip', v.paymentMethods.includes(key) && 'chip-active')} aria-pressed={v.paymentMethods.includes(key)}>
              {tr(ar, en)}
            </button>
          ))}
        </div>
        <Checkbox
          label={tr('استقبل طلبات الخدمة من داخل فزعة', 'Accept service requests through Fazaa')}
          description={tr('إذا وقّفتها يطلع للعملاء زر الاتصال والواتساب بس.', 'When off, customers can only call or WhatsApp you.')}
          checked={v.acceptsRequests}
          onChange={f.set('acceptsRequests')}
        />
        <Checkbox
          label={tr('عندنا فريق نسائي (فنيات)', 'We have a female team')}
          description={tr('يطلع لك شارة «فريق نسائي» وتظهر لمن يدور على فنيات — كثير بيوت تفضّلها.', 'Shows a “Female team” badge and appears for customers filtering for it.')}
          checked={v.femaleTeam}
          onChange={f.set('femaleTeam')}
        />
        <Checkbox
          label={tr('أرسل لي تقرير أسبوعي بالإيميل', 'Email me a weekly report')}
          description={tr('ملخص كل أسبوع: الزيارات والاتصالات والطلبات، ونصيحة وحدة ترفع ترتيبك.', 'A weekly summary of views, calls and requests, plus one tip to rank higher.')}
          checked={v.weeklyReport}
          onChange={f.set('weeklyReport')}
        />
      </section>

      <div className="above-nav sticky bottom-0 -mx-4 border-t border-slate-200 bg-white px-4 py-3 sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0">
        <Button type="submit" size="lg" loading={f.submitting}>{tr('احفظ كل التغييرات', 'Save all changes')}</Button>
      </div>
    </form>
    <CompanyExtrasEditor company={c} onSaved={refresh} />
    <VacationCard company={c} />
    {/* الردود الجاهزة لها نموذجها الخاص (برا نموذج بيانات الشركة) */}
    <SavedRepliesManager />
    </div>
  );
}

const SPECIAL_LABELS = { ramadan: ['دوام رمضان', 'Ramadan hours'], eid: ['دوام العيد', 'Eid hours'], national: ['دوام اليوم الوطني', 'National Day hours'], other: ['دوام خاص', 'Special hours'] };

/** "دوام رمضان والعيد": يطلع على بطاقتك وصفحتك قبل الفترة بأسبوع لين تخلص */
function SpecialHours({ company: c }) {
  const { tr } = useI18n();
  const toast = useToast();
  const refresh = useRefreshCompany();
  const sh = c.specialHours;
  const f = useForm({ label: sh?.label || 'ramadan', from: sh?.from || '', to: sh?.to || '', text: sh?.text || '' });
  async function save(e) {
    e.preventDefault();
    const res = await f.submit(() => put('/company/special-hours', f.values));
    if (res) {
      refresh();
      toast.success(tr('انحفظ الدوام الخاص', 'Special hours saved'));
    }
  }
  async function clear() {
    await del('/company/special-hours').catch(() => {});
    f.setValues({ label: 'ramadan', from: '', to: '', text: '' });
    refresh();
  }
  return (
    <section className="panel space-y-3 p-5 sm:p-6">
      <h2 className="text-lg font-bold">{tr('دوام رمضان والعيد', 'Ramadan & Eid hours')}</h2>
      <p className="text-sm text-slate-600">{tr('دوامك يتغير في رمضان أو العيد؟ اكتبه هنا ويطلع للعملاء على بطاقتك وصفحتك لحاله.', 'Different hours in Ramadan or Eid? Write them here and customers see them automatically.')}</p>
      <form onSubmit={save} className="grid gap-3 sm:grid-cols-2" noValidate>
        <ErrorAlert error={f.error} className="sm:col-span-2" />
        <SelectField label={tr('المناسبة', 'Occasion')} value={f.values.label} onChange={f.set('label')}>
          {Object.entries(SPECIAL_LABELS).map(([k, [ar, en]]) => <option key={k} value={k}>{tr(ar, en)}</option>)}
        </SelectField>
        <TextField label={tr('الدوام', 'Hours')} value={f.values.text} onChange={f.set('text')} maxLength={100} placeholder={tr('مثلًا: من 9 مساءً لين 3 الفجر', 'e.g. 9 PM to 3 AM')} />
        <TextField type="date" label={tr('من', 'From')} value={f.values.from} onChange={f.set('from')} />
        <TextField type="date" label={tr('لين', 'Until')} value={f.values.to} onChange={f.set('to')} />
        <div className="flex gap-2 sm:col-span-2">
          <Button type="submit" loading={f.submitting} disabled={!f.values.from || !f.values.to || f.values.text.trim().length < 3}>{tr('احفظ', 'Save')}</Button>
          {sh && <Button variant="ghost" onClick={clear}>{tr('شيل الدوام الخاص', 'Remove')}</Button>}
        </div>
      </form>
    </section>
  );
}

export function HoursAreas({ company: c }) {
  const { tr, L, locale } = useI18n();
  const { cities } = useCatalog();
  const toast = useToast();
  const refresh = useRefreshCompany();
  usePageTitle(tr('ساعات العمل والمناطق', 'Hours & areas'));
  const initial = [0, 1, 2, 3, 4, 5, 6].map((day) => {
    const h = c.hours.find((x) => x.day === day);
    const allDay = h && h.opens === '00:00' && h.closes === '24:00';
    return { day, isClosed: h ? h.isClosed : false, allDay, opens: h?.opens || '08:00', closes: allDay ? '22:00' : h?.closes || '22:00' };
  });
  const [hours, setHours] = useState(initial);
  // مناطق الخدمة: Map(cityId → Set(areaIds)) — مجموعة فارغة تعني المدينة كاملة
  const [areas, setAreas] = useState(() => {
    const m = new Map();
    for (const a of c.serviceAreas || []) {
      if (!m.has(a.cityId)) m.set(a.cityId, new Set());
      if (a.areaId) m.get(a.cityId).add(a.areaId);
    }
    if (!m.size && c.cityId) m.set(c.cityId, new Set());
    return m;
  });
  const [openCity, setOpenCity] = useState(null);
  const [areaQuery, setAreaQuery] = useState('');
  const [saving, setSaving] = useState(false);

  const toggleCity = (id) =>
    setAreas((prev) => {
      const m = new Map(prev);
      if (m.has(id)) m.delete(id);
      else m.set(id, new Set());
      return m;
    });
  const toggleArea = (cityId, areaId) =>
    setAreas((prev) => {
      const m = new Map(prev);
      const set = new Set(m.get(cityId) || []);
      set.has(areaId) ? set.delete(areaId) : set.add(areaId);
      m.set(cityId, set);
      return m;
    });

  const setDay = (day, patchObj) => setHours((list) => list.map((h) => (h.day === day ? { ...h, ...patchObj } : h)));

  async function save() {
    setSaving(true);
    try {
      await put('/company/hours', {
        hours: hours.map((h) => ({ day: h.day, isClosed: h.isClosed, opens: h.isClosed ? null : h.allDay ? '00:00' : h.opens, closes: h.isClosed ? null : h.allDay ? '24:00' : h.closes })),
      });
      await put('/company/areas', { areas: [...areas.entries()].map(([cityId, set]) => ({ cityId, areaIds: [...set] })) });
      refresh();
      toast.success(tr('انحفظ', 'Saved'));
    } catch (err) {
      toast.error(err.fields && Object.keys(err.fields).length ? tr('تأكد من أوقات الفتح والتسكير لكل يوم', 'Check opening/closing times') : errorMessage(err, locale));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <SpecialHours company={c} />
      <section className="card p-5 sm:p-6">
        <h2 className="text-lg font-bold">{tr('ساعات العمل', 'Working hours')}</h2>
        <p className="text-sm text-slate-500">{tr('بتوقيت الرياض. تقدر تحدد دوام بعد نص الليل (مثلًا: 4 م – 2 ص).', 'Riyadh time. Overnight shifts are supported.')}</p>
        <ul className="mt-4 divide-y divide-slate-100">
          {hours.map((h) => (
            <li key={h.day} className="flex flex-wrap items-center gap-3 py-3">
              <span className="w-24 font-semibold">{tr(...DAYS[h.day])}</span>
              <Checkbox label={tr('مسكّر', 'Closed')} checked={h.isClosed} onChange={(e) => setDay(h.day, { isClosed: e.target.checked })} />
              {!h.isClosed && (
                <>
                  <Checkbox label={tr('24 ساعة', '24h')} checked={h.allDay} onChange={(e) => setDay(h.day, { allDay: e.target.checked })} />
                  {!h.allDay && (
                    <span className="flex items-center gap-2" dir="ltr">
                      <input type="time" className="input w-32" value={h.opens} onChange={(e) => setDay(h.day, { opens: e.target.value })} aria-label={tr('وقت الفتح', 'Opens')} />
                      <span>–</span>
                      <input type="time" className="input w-32" value={h.closes} onChange={(e) => setDay(h.day, { closes: e.target.value })} aria-label={tr('وقت التسكير', 'Closes')} />
                    </span>
                  )}
                </>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section className="card p-5 sm:p-6">
        <h2 className="font-sans text-lg font-bold">{tr('مناطق الخدمة', 'Service areas')}</h2>
        <p className="text-sm text-slate-500">
          {tr('اختر المدن اللي تخدمها. لكل مدينة: خلّها "كل الأحياء" أو حدد أحياء معينة عشان تطلع بس للي يدوّر في هذي الأحياء.', 'Pick the cities you serve. For each city keep "all districts" or choose specific districts.')}
        </p>
        <Picker
          className="mt-4 max-w-sm"
          label={tr('أضف مدينة تخدمها', 'Add a city you serve')}
          placeholder={tr('أضف مدينة تخدمها', 'Add a city you serve')}
          searchable
          value=""
          onChange={toggleCity}
          options={cities.filter((c) => !areas.has(c.id)).map((c) => ({ value: c.id, label: L(c) }))}
        />
        <div className="mt-3 flex flex-wrap gap-2">
          {cities.filter((c) => areas.has(c.id)).map((ci) => (
            <button key={ci.id} type="button" onClick={() => toggleCity(ci.id)} className="chip chip-active" aria-pressed="true" title={tr('اضغط للإزالة', 'Tap to remove')}>
              {L(ci)} ✕
            </button>
          ))}
        </div>
        {areas.size > 0 && (
          <ul className="mt-5 divide-y divide-slate-100 rounded-xl border border-slate-200">
            {[...areas.entries()].map(([cityId, set]) => {
              const ci = cities.find((x) => x.id === cityId);
              if (!ci) return null;
              const expanded = openCity === cityId;
              return (
                <li key={cityId} className="p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold">{L(ci)}</span>
                    <span className="text-sm text-slate-500">
                      {set.size ? tr(`${set.size} حي محدد`, `${set.size} districts`) : tr('كل الأحياء', 'All districts')}
                    </span>
                    {ci.areaCount > 0 && (
                      <Button variant="ghost" size="sm" onClick={() => { setOpenCity(expanded ? null : cityId); setAreaQuery(''); }} aria-expanded={expanded}>
                        {expanded ? tr('خبّ الأحياء', 'Hide districts') : tr('حدد أحياء', 'Choose districts')}
                      </Button>
                    )}
                  </div>
                  {expanded && (
                    <div className="mt-3 flex max-h-72 flex-wrap gap-2 overflow-y-auto">
                      {ci.areas.length > 12 && (
                        <input type="search" className="input" value={areaQuery} onChange={(e) => setAreaQuery(e.target.value)} placeholder={tr('ابحث عن حي…', 'Search districts…')} aria-label={tr('ابحث عن حي', 'Search districts')} />
                      )}
                      {ci.areas.filter((a) => normalize(`${a.nameAr} ${a.nameEn}`).includes(normalize(areaQuery))).map((a) => (
                        <button key={a.id} type="button" onClick={() => toggleArea(cityId, a.id)} className={cx('chip', set.has(a.id) && 'chip-active')} aria-pressed={set.has(a.id)}>
                          {L(a)}
                        </button>
                      ))}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <Button size="lg" onClick={save} loading={saving} disabled={!areas.size}>{tr('احفظ', 'Save')}</Button>
    </div>
  );
}

const DOC_STATUS = {
  pending: ['بانتظار المراجعة', 'Awaiting review', 'amber'],
  accepted: ['مقبولة', 'Accepted', 'green'],
  rejected: ['مرفوضة', 'Rejected', 'red'],
};

const HISTORY_LABELS = {
  created: ['إنشاء الملف', 'Profile created'],
  submit: ['إرسال للمراجعة', 'Submitted for review'],
  start_review: ['بدء المراجعة', 'Review started'],
  approve: ['الموافقة والنشر', 'Approved & published'],
  reject: ['طلب تعديلات', 'Changes requested'],
  suspend: ['تعليق', 'Suspended'],
  reinstate: ['إعادة تفعيل', 'Reinstated'],
  document_uploaded: ['رفع وثيقة', 'Document uploaded'],
  document_accepted: ['قبول الوثيقة', 'Document accepted'],
  document_rejected: ['رفض الوثيقة', 'Document rejected'],
  cr_verified: ['التحقق من السجل', 'CR verified'],
  cr_unverified: ['إلغاء التحقق من السجل', 'CR verification removed'],
  cr_check_failed: ['فحص السجل ما نجح', 'CR check failed'],
  cr_changed: ['تغيير رقم السجل', 'CR number changed'],
  contact_verified: ['التحقق من التواصل', 'Contact verified'],
  contact_unverified: ['إلغاء التحقق من التواصل', 'Contact verification removed'],
};

/**
 * خطوات التوثيق عبر واتساب: رمز + زر يفتح واتساب برسالة جاهزة إلى رقم فزعة.
 * auto = رقم فزعة مربوط بالموقع فيتم التوثيق تلقائيًا خلال ثوانٍ من وصول الرسالة (والصفحة تتحدث وحدها).
 */
function WhatsappVerification({ company: c, request, onRequest, busy, auto }) {
  const { tr, locale } = useI18n();
  const pending = c.contactRequest?.pending;
  if (request) {
    return (
      <div className="mt-4 space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4">
        <p className="font-semibold text-slate-900">{tr('آخر خطوة: أرسل الرسالة من الواتساب', 'Last step: send the message on WhatsApp')}</p>
        <ol className="list-decimal space-y-1 ps-5 text-[0.9375rem] text-slate-700">
          <li>
            {tr('اضغط الزر وأرسل الرسالة الجاهزة مثل ما هي', 'Tap the button and send the ready message as is')}{' '}
            <strong>{tr('من نفس الرقم المسجل', 'from the registered number')}</strong> <bdi dir="ltr">{displayPhone(request.phone)}</bdi>.
          </li>
          <li>
            {auto
              ? tr('التوثيق يصير تلقائيًا خلال ثواني من وصول رسالتك، وتوصلك رسالة تأكيد على الواتساب.', 'Your number is verified automatically seconds after the message arrives, and you get a confirmation on WhatsApp.')
              : tr('فريق فزعة يوثّق رقمك بعد ما توصل الرسالة، ويوصلك إشعار وإيميل.', 'The Fazaa team verifies your number once the message arrives, and you get a notification and email.')}
          </li>
        </ol>
        {auto && (
          <p className="flex items-center gap-2 text-sm text-emerald-800">
            <RefreshCw className="size-4 animate-spin [animation-duration:2.5s]" aria-hidden="true" /> {tr('ننتظر رسالتك... الصفحة بتتحدّث لحالها.', 'Waiting for your message... this page updates on its own.')}
          </p>
        )}
        {auto && (
          <p className="text-xs text-slate-500">
            {tr(
              'إذا ما توثّق خلال دقيقة: تأكد إنك أرسلت الرسالة مثل ما هي من نفس الرقم المسجّل، وبدون ما تخفي رقمك باسم مستخدم.',
              'Not verified within a minute? Make sure you sent the message unchanged from the registered number, without hiding your number behind a username.'
            )}
          </p>
        )}
        <p className="text-sm text-slate-600">
          {tr('رمز التوثيق:', 'Verification code:')} <span dir="ltr" className="font-mono text-lg font-bold tracking-widest text-slate-900">{request.code}</span>
          {' · '}
          {tr(`صالح لين ${formatDate(request.expiresAt, locale)}`, `Valid until ${formatDate(request.expiresAt, locale)}`)}
        </p>
        <Button variant="whatsapp" href={request.whatsappUrl} target="_blank" rel="noopener noreferrer">
          <MessageCircle className="size-4.5" /> {tr('افتح الواتساب وأرسل الرسالة', 'Open WhatsApp and send')}
        </Button>
      </div>
    );
  }
  return (
    <div className="mt-4 space-y-3">
      {pending ? (
        <Alert tone="info" title={auto ? tr('ننتظر رسالتك على الواتساب', 'Waiting for your WhatsApp message') : tr('طلب التوثيق قيد المراجعة', 'Verification request under review')}>
          {tr(
            `طلبت التوثيق عن طريق الواتساب بتاريخ ${formatDate(c.contactRequest.requestedAt, locale)}. إذا ما أرسلت الرسالة للحين، اضغط الزر تحت وخذ رمز جديد وأرسلها.`,
            `You requested WhatsApp verification on ${formatDate(c.contactRequest.requestedAt, locale)}. If you haven’t sent the message yet, use the button below to get a new code and send it.`
          )}
        </Alert>
      ) : (
        <p className="text-[0.9375rem] text-slate-700">
          {auto
            ? tr(
                'وثّق رقمك برسالة واتساب وحدة: نعطيك رمز، وترسله من رقم شركتك لواتساب فزعة، ويتوثّق تلقائيًا خلال ثواني.',
                'Verify your number with one WhatsApp message: we give you a code, you send it from your company number to Fazaa on WhatsApp, and it’s verified automatically within seconds.'
              )
            : tr(
                'وثّق رقمك برسالة واتساب وحدة: نعطيك رمز، وترسله من رقم شركتك لواتساب فزعة. وصول الرسالة من رقمك يثبت إنه حقك.',
                'Verify your number with one WhatsApp message: we give you a code and you send it from your company number to Fazaa on WhatsApp. A message from your number proves it’s yours.'
              )}
        </p>
      )}
      <Button variant="whatsapp" onClick={onRequest} loading={busy}>
        <MessageCircle className="size-4.5" /> {pending ? tr('أرسل الرسالة مرة ثانية', 'Send the message again') : tr('وثّق رقمك بالواتساب', 'Verify via WhatsApp')}
      </Button>
    </div>
  );
}

export function Verification({ data }) {
  const { tr, locale } = useI18n();
  const toast = useToast();
  const refresh = useRefreshCompany();
  usePageTitle(tr('التوثيق', 'Verification'));
  const c = data.company;
  const [codeSent, setCodeSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const f = useForm({ code: '' });
  const editable = ['draft', 'rejected'].includes(c.status);

  async function sendCode() {
    setBusy(true);
    try {
      const res = await post('/company/phone/send-code');
      setCodeSent(true);
      if (res.delivery === 'console') toast.success(tr('الرمز ما انرسل للجوال: تلقاه في نافذة فزعة السوداء (دوّر على dev-sms).', 'Not sent to the phone — the code is in the black Fazaa window (look for dev-sms).'));
      else if (res.delivery === 'whatsapp') toast.success(tr('أرسلنا رمز التحقق على الواتساب', 'We sent the code on WhatsApp'));
      else toast.success(tr('أرسلنا رمز التحقق برسالة نصية', 'Code sent by SMS'));
    } catch (err) {
      toast.error(errorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  }

  // التوثيق عبر واتساب: الشركة ترسل رسالة فيها رمز من رقمها إلى رقم فزعة (يوثّقها الموقع تلقائيًا أو تؤكدها الإدارة)
  const [waRequest, setWaRequest] = useState(null);
  const waAuto = !!data.integrations?.whatsappAuto;
  const waWaiting = !c.contactVerified && waAuto && !!(waRequest || c.contactRequest?.pending);
  // متابعة كل 3 ثوانٍ لحد ما توصل الرسالة ويتوثق الرقم (نفس استعلام بيانات الشركة فتتحدث الصفحة كلها)
  useQuery({ queryKey: ['my-company'], queryFn: () => get('/company'), enabled: waWaiting, refetchInterval: waWaiting ? 3000 : false });
  const wasVerified = useRef(c.contactVerified);
  useEffect(() => {
    if (c.contactVerified && !wasVerified.current) {
      toast.success(tr('توثّق رقمك عن طريق الواتساب', 'Your number was verified via WhatsApp'));
      setWaRequest(null);
    }
    wasVerified.current = c.contactVerified;
  }, [c.contactVerified, toast, tr]);
  async function requestWhatsapp() {
    setBusy(true);
    try {
      const res = await post('/company/phone/whatsapp-request');
      setWaRequest(res);
      refresh();
    } catch (err) {
      toast.error(errorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  }

  async function verify(e) {
    e.preventDefault();
    const ok = await f.submit((v) => post('/company/phone/verify', { code: v.code.trim() }));
    if (ok) {
      refresh();
      toast.success(tr('تحققنا من رقمك', 'Phone verified'));
    }
  }

  async function recheck() {
    setBusy(true);
    try {
      const res = await post('/company/recheck-cr');
      refresh();
      toast.success(res.result.found && res.result.active ? tr('تحققنا من السجل', 'CR verified') : tr('فحصنا، وما قدرنا نتحقق من السجل', 'Checked — not verified'));
    } catch (err) {
      toast.error(errorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  }

  async function uploadDoc(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading(true);
    try {
      const form = new FormData();
      form.append('file', file);
      await upload('/company/documents', form);
      refresh();
      toast.success(tr('انرفعت الوثيقة. الإدارة بتراجعها بعد ما ترسل ملفك.', 'Document uploaded. It will be reviewed after you submit.'));
    } catch (err) {
      toast.error(errorMessage(err, locale));
    } finally {
      setUploading(false);
    }
  }

  async function removeDoc(id) {
    try {
      await del(`/company/documents/${id}`);
      refresh();
    } catch (err) {
      toast.error(errorMessage(err, locale));
    }
  }

  return (
    <div className="space-y-6">
      <Alert tone="info">{tr('الشارات توضح للعملاء بالضبط وش تحققنا منه. ما نعطي أي شارة بدون تحقق فعلي من فريقنا أو من مصدر رسمي.', 'Badges tell customers exactly what was verified. None are granted without a real check by our team or an official source.')}</Alert>

      {c.kind === 'individual' ? (
        <section className="card p-5 sm:p-6">
          <div className="flex gap-3">
            <Wrench className="size-9 shrink-0 text-brand-600" />
            <div>
              <h2 className="text-lg font-bold">{tr('فني مستقل — ما تحتاج سجل تجاري', 'Independent technician — no CR needed')}</h2>
              <p className="text-slate-600">
                {tr('توثيقك يكون برقم جوالك تحت: أول ما يتوثّق ويكتمل ملفك، تطلع للعملاء على طول بشارة "فني مستقل · جوال موثّق".', 'You are verified by your mobile number below: once it is verified and your profile is complete, you go live with an “Independent technician · verified mobile” badge.')}
              </p>
              {c.freelanceDoc && <p className="mt-1 text-sm text-slate-500">{tr('رقم وثيقة العمل الحر:', 'Freelance document number:')} <bdi dir="ltr">{c.freelanceDoc}</bdi></p>}
            </div>
          </div>
        </section>
      ) : (
        <section className="card p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex gap-3">
              <BadgeCheck className={cx('size-9 shrink-0', c.crVerified ? 'text-brand-600' : 'text-slate-300')} />
              <div>
                <h2 className="font-sans text-lg font-bold">{tr('السجل التجاري', 'Commercial registration')}</h2>
                <p className="text-slate-600"><bdi>{c.crNumber}</bdi>{c.crLegalName && ` — ${c.crLegalName}`}</p>
                {c.crStatus && <p className="text-sm text-slate-500">{tr('الحالة في وزارة التجارة: ', 'Ministry of Commerce status: ')}{c.crStatus}</p>}
              </div>
            </div>
            {c.crVerified ? <Badge tone="green" icon={CheckCircle2}>{tr('موثّق', 'Verified')}</Badge> : <Badge tone="amber" icon={Clock3}>{tr('ينتظر التحقق', 'Pending')}</Badge>}
          </div>
          <p className="mt-4 text-[0.9375rem] text-slate-700">
            {c.crVerified
              ? c.crVerifyMethod === 'wathq'
                ? tr(`تحققنا عن طريق منصة واثق الرسمية بتاريخ ${formatDate(c.crVerifiedAt, locale)}.`, `Verified via the official Wathq platform on ${formatDate(c.crVerifiedAt, locale)}.`)
                : tr(`فريقنا راجع وثيقة السجل وتحقق منها بتاريخ ${formatDate(c.crVerifiedAt, locale)}.`, `Our team reviewed and verified your CR document on ${formatDate(c.crVerifiedAt, locale)}.`)
              : data.integrations?.wathq
                ? tr('نطابق رقم السجل واسم المنشأة مع وزارة التجارة تلقائيًا. إذا عدّلت بياناتك في السجل اضغط "أعد الفحص".', 'We match your CR number and business name with the Ministry of Commerce automatically. If you updated your CR, press "Re-check".')
                : tr('بنطابق سجلك مع وزارة التجارة تلقائيًا أول ما يتوفر الربط، وننشر صفحتك على طول. رفع الوثيقة اختياري.', 'We’ll match your CR with the Ministry of Commerce automatically as soon as the link is available, then publish your page. Uploading a document is optional.')}
          </p>
  
          <div className="mt-5">
            <h3 className="mb-2 font-semibold">{tr('وثائق السجل التجاري', 'CR documents')}</h3>
            {c.documents.length === 0 ? (
              <p className="text-sm text-slate-500">{tr('ما رفعت أي وثيقة للحين.', 'No documents uploaded yet.')}</p>
            ) : (
              <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                {c.documents.map((d) => {
                  const [ar, en, toneName] = DOC_STATUS[d.status] || [d.status, d.status, 'slate'];
                  return (
                    <li key={d.id} className="flex flex-wrap items-center gap-3 px-3 py-2.5 text-[0.9375rem]">
                      <FileText className="size-5 text-slate-400" aria-hidden="true" />
                      <a href={`/api/company/documents/${d.id}`} target="_blank" rel="noopener noreferrer" className="link">
                        {d.mime === 'application/pdf' ? 'PDF' : tr('صورة', 'Image')} · {formatDate(d.createdAt, locale)}
                      </a>
                      <Badge tone={toneName}>{tr(ar, en)}</Badge>
                      {d.note && <span className="w-full text-sm text-red-700">{d.note}</span>}
                      {d.status !== 'accepted' && (
                        <Button variant="ghost" size="sm" className="ms-auto text-red-600" onClick={() => removeDoc(d.id)}>
                          <Trash2 className="size-4" /> {tr('احذف', 'Delete')}
                        </Button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            {c.status !== 'suspended' && (
              <label className={cx('mt-3 inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold hover:bg-slate-50', uploading && 'pointer-events-none opacity-60')}>
                <Upload className="size-4" /> {uploading ? tr('قاعد نرفع...', 'Uploading...') : tr('ارفع وثيقة (PDF أو صورة، لين 10 ميجابايت)', 'Upload document (PDF or image, up to 10 MB)')}
                <input type="file" accept="application/pdf,image/jpeg,image/png,image/webp" className="sr-only" onChange={uploadDoc} disabled={uploading} />
              </label>
            )}
            <p className="mt-2 text-xs text-slate-500">{tr('الوثائق خاصة: ما تطلع في صفحتك العامة.', 'Documents are private and never shown on your public page.')}</p>
          </div>
  
          {!c.crVerified && data.integrations?.wathq && editable && (
            <Button variant="secondary" className="mt-4" onClick={recheck} loading={busy}><RefreshCw className="size-4.5" /> {tr('أعد الفحص عن طريق واثق', 'Re-check via Wathq')}</Button>
          )}
        </section>
      )}

      <section className="card p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex gap-3">
            <PhoneCall className={cx('size-9 shrink-0', c.contactVerified ? 'text-brand-600' : 'text-slate-300')} />
            <div>
              <h2 className="font-sans text-lg font-bold">{tr('رقم التواصل', 'Contact number')}</h2>
              <p className="text-slate-600" dir="ltr">{displayPhone(c.phone)}</p>
            </div>
          </div>
          {c.contactVerified ? <Badge tone="green" icon={CheckCircle2}>{tr('موثّق', 'Verified')}</Badge> : <Badge tone="amber" icon={Clock3}>{tr('مو موثّق', 'Not verified')}</Badge>}
        </div>
        {!c.contactVerified && c.phoneIsMobile && data.integrations?.phoneChannel !== 'whatsapp' && data.integrations?.whatsappInbound ? (
          <WhatsappVerification company={c} request={waRequest} onRequest={requestWhatsapp} busy={busy} auto={waAuto} />
        ) : !c.contactVerified &&
          (c.phoneIsMobile ? (
            <div className="mt-4 space-y-3">
              {!data.integrations?.sms && (
                <Alert tone="warning">{tr('خدمة الرسائل النصية مو مفعّلة للحين. فريقنا بيتحقق من الرقم باتصال وقت المراجعة.', 'SMS is not configured yet. Our team will verify the number by phone during review.')}</Alert>
              )}
              {data.integrations?.phoneChannel === 'console' && (
                <Alert tone="warning" title={tr('إرسال رموز الواتساب مو مفعّل على هذا الجهاز للحين', 'WhatsApp codes are not set up on this computer yet')}>
                  {tr(
                    'الرمز ما بيوصل للجوال. مؤقتًا ينكتب في نافذة فزعة السوداء (دوّر على dev-sms). عشان تفعّل الإرسال على الواتساب: افتح SETUP-FAZAA.bat واختر 5. أو الإدارة تقدر توثّق الرقم بعد ما تتصل بالشركة.',
                    'The code will not reach the phone. For now it is printed in the black Fazaa window (look for dev-sms). To send it on WhatsApp, run SETUP-FAZAA.bat and choose 5 — or an admin can verify the number after calling the company.'
                  )}
                </Alert>
              )}
              {data.integrations?.sms && (!codeSent ? (
                <Button onClick={sendCode} loading={busy} variant={data.integrations?.phoneChannel === 'whatsapp' ? 'whatsapp' : 'primary'}>
                  {data.integrations?.phoneChannel === 'whatsapp' ? tr('أرسل الرمز على الواتساب', 'Send the code on WhatsApp') : tr('أرسل رمز التحقق', 'Send verification code')}
                </Button>
              ) : (
                <form onSubmit={verify} className="flex flex-wrap items-end gap-2" noValidate>
                  <TextField label={tr('الرمز المرسل (6 أرقام)', '6-digit code')} inputMode="numeric" autoComplete="one-time-code" maxLength={6} dir="ltr" className="w-48" value={f.values.code} onChange={f.set('code')} error={f.errors.code} />
                  <Button type="submit" loading={f.submitting}>{tr('تحقق', 'Verify')}</Button>
                  <Button variant="ghost" onClick={sendCode} loading={busy}>{tr('أعد الإرسال', 'Resend')}</Button>
                  <ErrorAlert error={f.error} className="w-full" />
                </form>
              ))}
            </div>
          ) : (
            <p className="mt-4 text-[0.9375rem] text-slate-700">{tr('الرقم أرضي أو موحد، عشان كذا فريقنا بيتحقق منه باتصال وقت المراجعة.', 'Landline and unified (920) numbers are verified by our team with a phone call.')}</p>
          ))}
      </section>

      {c.verificationHistory?.length > 0 && (
        <section className="card p-5 sm:p-6">
          <h2 className="mb-4 font-sans text-lg font-bold">{tr('سجل التوثيق', 'Verification history')}</h2>
          <ol className="space-y-3 border-s-2 border-ink-100 ps-4">
            {c.verificationHistory.map((h, i) => (
              <li key={i} className="relative">
                <span className="absolute -start-[1.4rem] top-1.5 size-2.5 rounded-full bg-brand-600" aria-hidden="true" />
                <p className="font-medium">{tr(...(HISTORY_LABELS[h.action] || [h.action, h.action]))}</p>
                {h.note && <p className="text-sm text-slate-600">{h.note}</p>}
                <p className="text-xs text-slate-500">{formatDate(h.createdAt, locale, { hour: '2-digit', minute: '2-digit' })}</p>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}
