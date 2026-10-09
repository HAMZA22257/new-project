import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Upload, Trash2, LocateFixed, BadgeCheck, PhoneCall, RefreshCw, Clock3, CheckCircle2, FileText } from 'lucide-react';
import { Alert, Avatar, Badge, Button, Checkbox, ErrorAlert, SelectField, TextArea, TextField, useForm, cx } from '../../components/ui.jsx';
import { useI18n } from '../../lib/i18n.jsx';
import { useCatalog } from '../../lib/catalog.js';
import { useToast } from '../../lib/toast.jsx';
import { patch, post, put, del, upload } from '../../lib/api.js';
import { errorMessage } from '../../lib/messages.js';
import { DAYS, displayPhone, formatDate } from '../../lib/format.js';
import { usePageTitle } from '../../lib/usePageTitle.js';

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

const local = (p) => (p ? displayPhone(p).replace(/\s/g, '') : '');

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
      toast.success(tr('تم تحديث الشعار', 'Logo updated'));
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
          <Upload className="size-4" /> {company.logo ? tr('تغيير الشعار', 'Change logo') : tr('رفع الشعار', 'Upload logo')}
          <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={onFile} disabled={busy} />
        </label>
        {company.logo && (
          <Button variant="ghost" size="sm" onClick={async () => { await del('/company/logo'); refresh(); }}>
            <Trash2 className="size-4" /> {tr('حذف', 'Remove')}
          </Button>
        )}
        <p className="w-full text-sm text-slate-500">{tr('صورة مربعة، JPG أو PNG، حتى 4 ميجابايت.', 'Square image, JPG or PNG, up to 4 MB.')}</p>
      </div>
    </div>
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
    phone: local(c.phone) || c.phone || '',
    whatsapp: local(c.whatsapp),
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
    };
    const res = await f.submit(() => patch('/company', body));
    if (res?.company) {
      refresh();
      toast.success(tr('تم حفظ بيانات الشركة', 'Company info saved'));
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
    <form onSubmit={save} className="space-y-6" noValidate>
      <section className="card space-y-5 p-5 sm:p-6">
        <h2 className="text-lg font-bold">{tr('الهوية', 'Identity')}</h2>
        <LogoUploader company={c} />
        <ErrorAlert error={f.error} />
        <TextField label={tr('اسم الشركة', 'Company name')} value={v.name} onChange={f.set('name')} error={f.errors.name} disabled={nameLocked} hint={nameLocked ? tr('لتغيير الاسم بعد الإرسال للمراجعة تواصل مع الإدارة.', 'Contact support to rename after submission.') : undefined} />
        <TextField label={tr('رابط صفحتك', 'Your page link')} dir="ltr" value={v.slug} onChange={f.set('slug')} error={f.errors.slug} hint={`${window.location.origin}/companies/${v.slug || '...'}`} />
        <TextArea label={tr('عن الشركة', 'About the company')} rows={5} maxLength={3000} value={v.description} onChange={f.set('description')} error={f.errors.description} hint={tr(`${v.description.length} حرف — اكتب ما تتميز به، خبرتك، والضمان الذي تقدمه.`, `${v.description.length} chars — describe your strengths, experience and warranty.`)} />
        <TextField type="number" label={tr('سنة التأسيس (اختياري)', 'Year founded (optional)')} min="1950" max={new Date().getFullYear()} value={v.foundedYear} onChange={f.set('foundedYear')} error={f.errors.foundedYear} />
      </section>

      <section className="card grid gap-4 p-5 sm:grid-cols-2 sm:p-6">
        <h2 className="text-lg font-bold sm:col-span-2">{tr('التواصل', 'Contact')}</h2>
        <TextField type="tel" label={tr('رقم الهاتف', 'Phone')} required value={v.phone} onChange={f.set('phone')} error={f.errors.phone} hint={tr('تغيير الرقم يلغي شارة التحقق حتى تتحقق منه من جديد.', 'Changing it removes the verified badge until re-verified.')} />
        <TextField type="tel" label={tr('واتساب (جوال)', 'WhatsApp (mobile)')} placeholder="05XXXXXXXX" value={v.whatsapp} onChange={f.set('whatsapp')} error={f.errors.whatsapp} />
        <TextField type="email" label={tr('البريد الإلكتروني', 'Email')} value={v.email} onChange={f.set('email')} error={f.errors.email} />
        <TextField type="url" label={tr('الموقع الإلكتروني', 'Website')} placeholder="https://" value={v.website} onChange={f.set('website')} error={f.errors.website} />
        {[['x', 'X'], ['instagram', 'Instagram'], ['snapchat', 'Snapchat'], ['tiktok', 'TikTok'], ['linkedin', 'LinkedIn']].map(([k, label]) => (
          <TextField key={k} type="url" label={label} placeholder="https://" value={v[k]} onChange={f.set(k)} error={f.errors[`socials.${k}`]} />
        ))}
      </section>

      <section className="card grid gap-4 p-5 sm:grid-cols-2 sm:p-6">
        <h2 className="text-lg font-bold sm:col-span-2">{tr('الموقع', 'Location')}</h2>
        <SelectField label={tr('المدينة الرئيسية', 'Main city')} value={v.cityId} onChange={f.set('cityId')} error={f.errors.cityId}>
          {cities.map((ci) => <option key={ci.id} value={ci.id}>{L(ci)}</option>)}
        </SelectField>
        <TextField label={tr('العنوان (اختياري)', 'Address (optional)')} maxLength={300} value={v.address} onChange={f.set('address')} error={f.errors.address} />
        <div className="sm:col-span-2">
          <p className="label">{tr('الموقع على الخريطة (لفرز النتائج حسب المسافة)', 'Map location (for distance sorting)')}</p>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" onClick={locate} loading={locating}><LocateFixed className="size-4.5" /> {tr('استخدم موقعي الحالي', 'Use my current location')}</Button>
            {v.lat !== '' && (
              <>
                <span className="text-sm text-slate-600" dir="ltr">{v.lat}, {v.lng}</span>
                <Button variant="ghost" size="sm" onClick={() => f.setValues((s) => ({ ...s, lat: '', lng: '' }))}>{tr('إزالة', 'Clear')}</Button>
              </>
            )}
          </div>
          {f.errors.lat && <p className="mt-1 text-sm text-red-600">{tr('الموقع خارج المملكة أو غير صالح', 'Location invalid or outside KSA')}</p>}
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
          label={tr('استقبال طلبات الخدمة من داخل صلّح', 'Accept service requests through Sallah')}
          description={tr('عند الإيقاف يظهر للعملاء زر الاتصال وواتساب فقط.', 'When off, customers only see call/WhatsApp.')}
          checked={v.acceptsRequests}
          onChange={f.set('acceptsRequests')}
        />
      </section>

      <div className="sticky bottom-0 -mx-4 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0">
        <Button type="submit" size="lg" loading={f.submitting}>{tr('حفظ كل التغييرات', 'Save all changes')}</Button>
      </div>
    </form>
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
      toast.success(tr('تم الحفظ', 'Saved'));
    } catch (err) {
      toast.error(err.fields && Object.keys(err.fields).length ? tr('تحقق من أوقات الفتح والإغلاق لكل يوم', 'Check opening/closing times') : errorMessage(err, locale));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <section className="card p-5 sm:p-6">
        <h2 className="text-lg font-bold">{tr('ساعات العمل', 'Working hours')}</h2>
        <p className="text-sm text-slate-500">{tr('بتوقيت الرياض. يمكنك تحديد دوام بعد منتصف الليل (مثال: 4 م – 2 ص).', 'Riyadh time. Overnight shifts are supported.')}</p>
        <ul className="mt-4 divide-y divide-slate-100">
          {hours.map((h) => (
            <li key={h.day} className="flex flex-wrap items-center gap-3 py-3">
              <span className="w-24 font-semibold">{tr(...DAYS[h.day])}</span>
              <Checkbox label={tr('مغلق', 'Closed')} checked={h.isClosed} onChange={(e) => setDay(h.day, { isClosed: e.target.checked })} />
              {!h.isClosed && (
                <>
                  <Checkbox label={tr('24 ساعة', '24h')} checked={h.allDay} onChange={(e) => setDay(h.day, { allDay: e.target.checked })} />
                  {!h.allDay && (
                    <span className="flex items-center gap-2" dir="ltr">
                      <input type="time" className="input w-32" value={h.opens} onChange={(e) => setDay(h.day, { opens: e.target.value })} aria-label={tr('وقت الفتح', 'Opens')} />
                      <span>–</span>
                      <input type="time" className="input w-32" value={h.closes} onChange={(e) => setDay(h.day, { closes: e.target.value })} aria-label={tr('وقت الإغلاق', 'Closes')} />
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
          {tr('اختر المدن التي تخدمها. لكل مدينة: اتركها "كل الأحياء" أو حدد أحياء بعينها لتظهر فقط لمن يبحث في هذه الأحياء.', 'Pick the cities you serve. For each city keep "all districts" or choose specific districts.')}
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          {cities.map((ci) => {
            const on = areas.has(ci.id);
            return (
              <button key={ci.id} type="button" onClick={() => toggleCity(ci.id)} className={cx('chip', on && 'chip-active')} aria-pressed={on}>
                {L(ci)}
              </button>
            );
          })}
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
                    {ci.areas?.length > 0 && (
                      <Button variant="ghost" size="sm" onClick={() => setOpenCity(expanded ? null : cityId)} aria-expanded={expanded}>
                        {expanded ? tr('إخفاء الأحياء', 'Hide districts') : tr('تحديد أحياء', 'Choose districts')}
                      </Button>
                    )}
                  </div>
                  {expanded && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {ci.areas.map((a) => (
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
      <Button size="lg" onClick={save} loading={saving} disabled={!areas.size}>{tr('حفظ', 'Save')}</Button>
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
  cr_check_failed: ['فحص السجل لم ينجح', 'CR check failed'],
  cr_changed: ['تغيير رقم السجل', 'CR number changed'],
  contact_verified: ['التحقق من التواصل', 'Contact verified'],
  contact_unverified: ['إلغاء التحقق من التواصل', 'Contact verification removed'],
};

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
      await post('/company/phone/send-code');
      setCodeSent(true);
      toast.success(tr('أرسلنا رمز التحقق برسالة نصية', 'Code sent by SMS'));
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
      toast.success(tr('تم التحقق من رقمك', 'Phone verified'));
    }
  }

  async function recheck() {
    setBusy(true);
    try {
      const res = await post('/company/recheck-cr');
      refresh();
      toast.success(res.result.found && res.result.active ? tr('تم التحقق من السجل', 'CR verified') : tr('تم الفحص، ولم يتم التحقق من السجل', 'Checked — not verified'));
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
      toast.success(tr('تم رفع الوثيقة. ستراجعها الإدارة بعد إرسال ملفك.', 'Document uploaded. It will be reviewed after you submit.'));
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
      <Alert tone="info">{tr('الشارات توضح للعملاء بالضبط ما تم التحقق منه. لا نمنح أي شارة بدون تحقق فعلي من فريقنا أو من مصدر رسمي.', 'Badges tell customers exactly what was verified. None are granted without a real check by our team or an official source.')}</Alert>

      <section className="card p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex gap-3">
            <BadgeCheck className={cx('size-9 shrink-0', c.crVerified ? 'text-brand-600' : 'text-slate-300')} />
            <div>
              <h2 className="font-sans text-lg font-bold">{tr('السجل التجاري', 'Commercial registration')}</h2>
              <p className="text-slate-600"><bdi>{c.crNumber}</bdi>{c.crLegalName && ` — ${c.crLegalName}`}</p>
              {c.crStatus && <p className="text-sm text-slate-500">{tr('الحالة في وزارة التجارة: ', 'MoC status: ')}{c.crStatus}</p>}
            </div>
          </div>
          {c.crVerified ? <Badge tone="green" icon={CheckCircle2}>{tr('موثّق', 'Verified')}</Badge> : <Badge tone="amber" icon={Clock3}>{tr('بانتظار التحقق', 'Pending')}</Badge>}
        </div>
        <p className="mt-4 text-[15px] text-slate-700">
          {c.crVerified
            ? c.crVerifyMethod === 'wathq'
              ? tr(`تم التحقق عبر منصة واثق الرسمية بتاريخ ${formatDate(c.crVerifiedAt, locale)}.`, `Verified via the official Wathq platform on ${formatDate(c.crVerifiedAt, locale)}.`)
              : tr(`راجع فريقنا وثيقة السجل وتحقق منها بتاريخ ${formatDate(c.crVerifiedAt, locale)}.`, `Our team reviewed and verified your CR document on ${formatDate(c.crVerifiedAt, locale)}.`)
            : data.integrations?.wathq
              ? tr('يمكنك إعادة الفحص عبر واثق، أو رفع وثيقة السجل ليراجعها فريقنا.', 'You can re-run the Wathq check, or upload your CR document for manual review.')
              : tr('ارفع صورة أو ملف PDF لشهادة السجل التجاري. يراجعها فريقنا ويطابقها مع بياناتك قبل نشر صفحتك.', 'Upload a photo or PDF of your CR certificate. Our team checks it against your details before your page goes live.')}
        </p>

        <div className="mt-5">
          <h3 className="mb-2 font-semibold">{tr('وثائق السجل التجاري', 'CR documents')}</h3>
          {c.documents.length === 0 ? (
            <p className="text-sm text-slate-500">{tr('لم ترفع أي وثيقة بعد.', 'No documents uploaded yet.')}</p>
          ) : (
            <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
              {c.documents.map((d) => {
                const [ar, en, toneName] = DOC_STATUS[d.status] || [d.status, d.status, 'slate'];
                return (
                  <li key={d.id} className="flex flex-wrap items-center gap-3 px-3 py-2.5 text-[15px]">
                    <FileText className="size-5 text-slate-400" aria-hidden="true" />
                    <a href={`/api/company/documents/${d.id}`} target="_blank" rel="noopener noreferrer" className="link">
                      {d.mime === 'application/pdf' ? 'PDF' : tr('صورة', 'Image')} · {formatDate(d.createdAt, locale)}
                    </a>
                    <Badge tone={toneName}>{tr(ar, en)}</Badge>
                    {d.note && <span className="w-full text-sm text-red-700">{d.note}</span>}
                    {d.status !== 'accepted' && (
                      <Button variant="ghost" size="sm" className="ms-auto text-red-600" onClick={() => removeDoc(d.id)}>
                        <Trash2 className="size-4" /> {tr('حذف', 'Delete')}
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {c.status !== 'suspended' && (
            <label className={cx('mt-3 inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold hover:bg-slate-50', uploading && 'pointer-events-none opacity-60')}>
              <Upload className="size-4" /> {uploading ? tr('جارِ الرفع...', 'Uploading...') : tr('رفع وثيقة (PDF أو صورة، حتى 10 ميجابايت)', 'Upload document (PDF or image, up to 10 MB)')}
              <input type="file" accept="application/pdf,image/jpeg,image/png,image/webp" className="sr-only" onChange={uploadDoc} disabled={uploading} />
            </label>
          )}
          <p className="mt-2 text-xs text-slate-500">{tr('الوثائق خاصة: لا يراها إلا أنت وفريق المراجعة، ولا تظهر في صفحتك العامة.', 'Documents are private: only you and the review team can see them.')}</p>
        </div>

        {!c.crVerified && data.integrations?.wathq && editable && (
          <Button variant="secondary" className="mt-4" onClick={recheck} loading={busy}><RefreshCw className="size-4.5" /> {tr('إعادة الفحص عبر واثق', 'Re-check via Wathq')}</Button>
        )}
      </section>

      <section className="card p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex gap-3">
            <PhoneCall className={cx('size-9 shrink-0', c.contactVerified ? 'text-brand-600' : 'text-slate-300')} />
            <div>
              <h2 className="font-sans text-lg font-bold">{tr('رقم التواصل', 'Contact number')}</h2>
              <p className="text-slate-600" dir="ltr">{displayPhone(c.phone)}</p>
            </div>
          </div>
          {c.contactVerified ? <Badge tone="green" icon={CheckCircle2}>{tr('موثّق', 'Verified')}</Badge> : <Badge tone="amber" icon={Clock3}>{tr('غير موثّق', 'Not verified')}</Badge>}
        </div>
        {!c.contactVerified &&
          (c.phoneIsMobile ? (
            <div className="mt-4 space-y-3">
              {!data.integrations?.sms && (
                <Alert tone="warning">{tr('خدمة الرسائل النصية غير مفعلة بعد. سيتحقق فريقنا من الرقم باتصال أثناء المراجعة.', 'SMS is not configured yet. Our team will verify the number by phone during review.')}</Alert>
              )}
              {data.integrations?.sms && (!codeSent ? (
                <Button onClick={sendCode} loading={busy}>{tr('إرسال رمز التحقق', 'Send verification code')}</Button>
              ) : (
                <form onSubmit={verify} className="flex flex-wrap items-end gap-2" noValidate>
                  <TextField label={tr('الرمز المرسل (6 أرقام)', '6-digit code')} inputMode="numeric" autoComplete="one-time-code" maxLength={6} dir="ltr" className="w-48" value={f.values.code} onChange={f.set('code')} error={f.errors.code} />
                  <Button type="submit" loading={f.submitting}>{tr('تحقق', 'Verify')}</Button>
                  <Button variant="ghost" onClick={sendCode} loading={busy}>{tr('إعادة الإرسال', 'Resend')}</Button>
                  <ErrorAlert error={f.error} className="w-full" />
                </form>
              ))}
            </div>
          ) : (
            <p className="mt-4 text-[15px] text-slate-700">{tr('الرقم أرضي أو موحد، لذلك سيتحقق منه فريقنا باتصال هاتفي أثناء المراجعة.', 'Landline/unified numbers are verified by our team via a call.')}</p>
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
