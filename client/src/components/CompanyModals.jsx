import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useLocation } from 'react-router-dom';
import { Lock, Video } from 'lucide-react';
import { Alert, Button, Checkbox, ErrorAlert, Modal, SelectField, TextArea, TextField, useForm } from './ui.jsx';
import PhotoPicker from './PhotoPicker.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useAuth } from '../lib/auth.jsx';
import { useCatalog } from '../lib/catalog.js';
import { useSite } from '../lib/site.jsx';
import { useToast } from '../lib/toast.jsx';
import { get, post, put, upload } from '../lib/api.js';
import PhoneField from './PhoneField.jsx';
import ServiceQuestions, { appendAnswers } from './ServiceQuestions.jsx';
import { AddressChips, SaveAddressOption, saveRequestAddress, useAddresses } from './AddressBook.jsx';
import { trackStep } from '../lib/funnel.js';
import { videoProblem } from '../lib/video.js';

function LoginPrompt({ onClose, reason, resume }) {
  const { tr } = useI18n();
  const location = useLocation();
  // طلب من صفحة شركة: بعد الدخول يرجع للصفحة والنموذج مفتوح، بدل ما يضغط «اطلب» مرة ثانية
  const back = new URLSearchParams(location.search);
  if (resume && location.pathname.startsWith('/companies/')) back.set('resume', '1');
  const query = back.toString();
  const next = encodeURIComponent(location.pathname + (query ? `?${query}` : ''));
  return (
    <div className="text-center">
      <span className="mx-auto mb-4 flex size-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
        <Lock className="size-7" />
      </span>
      <p className="text-slate-700">{reason}</p>
      <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:justify-center">
        <Button to={`/login?next=${next}`} onClick={onClose}>{tr('تسجيل الدخول', 'Sign in')}</Button>
        <Button variant="secondary" to={`/register?next=${next}`} onClick={onClose}>{tr('إنشاء حساب مجاني', 'Create free account')}</Button>
      </div>
    </div>
  );
}

/** طلبات الخدمة لحسابات العملاء المؤكدة فقط: يعيد رسالة توضيحية لغيرهم (أو null إن كان مسموحًا) */
export function CustomerGate({ onClose, reason }) {
  const { tr } = useI18n();
  const { user } = useAuth();
  if (!user) return <LoginPrompt onClose={onClose} reason={reason} resume />;
  if (user.role !== 'customer')
    return <Alert tone="info">{tr('طلبات الخدمة لحسابات العملاء بس. تقدر تكلّم الشركات على طول.', 'Service requests are for customer accounts. You can contact companies directly.')}</Alert>;
  if (!user.emailVerified)
    return <Alert tone="warning" title={tr('أكّد إيميلك أول', 'Verify your email first')}>{tr('أرسلنا لك رمز التأكيد على إيميلك. بعد التأكيد تقدر ترسل طلبات.', 'Check your inbox for the confirmation code.')}</Alert>;
  return null;
}

/** حقول الطلب المشتركة (طلب من شركة واحدة أو عروض أسعار من عدة شركات): العنوان والميزانية والموعد والجوال والصور */
export function RequestContactFields({ f, photos, setPhotos, saveAddress, setSaveAddress, companySlug }) {
  const { tr } = useI18n();
  const today = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);
  const date = f.values.preferredDate;
  const { data: busy } = useQuery({ queryKey: ['company-busy', companySlug, date], queryFn: () => get(`/companies/${companySlug}/busy?date=${date}`), enabled: !!companySlug && !!date, staleTime: 60_000 });
  const slotName = { morning: tr('الصبح', 'Morning'), afternoon: tr('العصر', 'Afternoon'), evening: tr('المسا', 'Evening') };
  return (
    <>
      <TextField
        className="sm:col-span-2"
        label={tr('العنوان التفصيلي', 'Detailed address')}
        hint={tr('ما يطلع للشركة إلا بعد ما تقبل طلبك.', 'Only shown to the company after it accepts.')}
        value={f.values.address}
        onChange={(e) => f.setValues((s) => ({ ...s, address: e.target.value, addressId: null }))}
        error={f.errors.address}
        maxLength={300}
      />
      {setSaveAddress && !f.values.addressId && <SaveAddressOption checked={saveAddress} onChange={setSaveAddress} className="-mt-1" />}
      <TextField type="number" min="0" inputMode="numeric" label={tr('ميزانيتك التقريبية (ريال، اختياري)', 'Approx. budget (SAR, optional)')} value={f.values.budget} onChange={f.set('budget')} error={f.errors.budget} />
      <TextField type="date" label={tr('الموعد المناسب', 'Preferred date')} min={today} value={f.values.preferredDate} onChange={f.set('preferredDate')} error={f.errors.preferredDate} />
      <SelectField label={tr('الوقت المناسب', 'Preferred time')} value={f.values.preferredTime} onChange={f.set('preferredTime')}>
        <option value="any">{tr('أي وقت', 'Any time')}</option>
        <option value="morning">{tr('الصبح', 'Morning')}</option>
        <option value="afternoon">{tr('العصر', 'Afternoon')}</option>
        <option value="evening">{tr('المسا', 'Evening')}</option>
      </SelectField>
      {busy?.best && f.values.preferredTime !== busy.best && (
        <button type="button" onClick={() => f.setValues((s) => ({ ...s, preferredTime: busy.best }))} className="-mt-1 text-start text-sm font-semibold text-brand-700 hover:underline sm:col-span-2">
          💡 {tr(`أنسب وقت عندهم في هاليوم: ${slotName[busy.best]} (أقل زحمة) — اختره`, `Best time with them that day: ${slotName[busy.best]} (least busy) — pick it`)}
        </button>
      )}
      <PhoneField
        label={tr('رقم جوالك للتواصل', 'Your mobile number')}
        required
        hint={tr('يطلع للشركة بعد ما تدفع داخل فزعة أو يبدأ الشغل.', 'Shown to the company after you pay in Fazaa or work starts.')}
        value={f.values.contactPhone}
        onChange={f.set('contactPhone')}
        error={f.errors.contactPhone}
      />
      <div className="sm:col-span-2">
        <PhotoPicker
          photos={photos}
          onChange={setPhotos}
          label={tr('صور المشكلة (اختياري، حتى 4 صور)', 'Photos (optional, up to 4)')}
          hint={tr('نشيل بيانات الموقع المخفية من الصور تلقائيًا، وما يشوفها إلا أنت والشركات.', 'We strip hidden location data from photos. Only you and the companies can see them.')}
        />
      </div>
    </>
  );
}

/** اختيار عنوان محفوظ يعبّي المدينة والحي والعنوان */
export function pickAddress(f, a) {
  f.setValues((s) => ({ ...s, addressId: a.id, cityId: String(a.cityId), areaId: a.areaId ? String(a.areaId) : '', district: a.district || '', address: [a.address, a.shortAddress && `العنوان الوطني: ${a.shortAddress}`].filter(Boolean).join(' — ').slice(0, 300) }));
}

/** هل يستطيع المستخدم الحالي إرسال طلبات خدمة؟ */
export function useCanRequest() {
  const { user } = useAuth();
  return !!user && user.role === 'customer' && user.emailVerified;
}

/** "سلة خدمات": خدمات ثانية من نفس الشركة في نفس الزيارة */
function ExtraServices({ options, value, onChange, className }) {
  const { tr, L } = useI18n();
  const { serviceById } = useCatalog();
  const set = (i, patch) => onChange(value.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  return (
    <div className={className}>
      {value.map((x, i) => (
        <div key={i} className="mb-2 flex flex-wrap items-end gap-2 rounded-2xl bg-[var(--mist)] p-3">
          <SelectField className="min-w-40 flex-1" label={tr(`خدمة إضافية ${i + 1}`, `Extra service ${i + 1}`)} value={x.serviceId} onChange={(e) => set(i, { serviceId: e.target.value })}>
            {options.map((id) => <option key={id} value={id}>{L(serviceById(id))}</option>)}
          </SelectField>
          <TextField className="min-w-40 flex-[2]" label={tr('وش تحتاج فيها؟ (اختياري)', 'What do you need? (optional)')} value={x.note} maxLength={200} onChange={(e) => set(i, { note: e.target.value })} />
          <button type="button" onClick={() => onChange(value.filter((_, j) => j !== i))} className="mb-2 text-sm font-semibold text-red-600 hover:underline">{tr('شيلها', 'Remove')}</button>
        </div>
      ))}
      {value.length < 4 && (
        <button type="button" onClick={() => onChange([...value, { serviceId: String(options[0]), note: '' }])} className="text-sm font-semibold text-brand-700 hover:underline">
          + {tr('أضف خدمة ثانية بنفس الزيارة (من نفس الشركة)', 'Add another service in the same visit')}
        </button>
      )}
    </div>
  );
}

/** فيديو قصير للمشكلة (اختياري، لحد 30 ثانية): الشركة تشوف المشكلة وتسعّر أدق بدون زيارة */
function VideoPick({ video, onChange }) {
  const { tr } = useI18n();
  const toast = useToast();
  const ref = useRef(null);
  return (
    <div className="sm:col-span-2">
      <input
        ref={ref}
        type="file"
        accept="video/mp4,video/webm,video/quicktime"
        aria-label={tr('سجّل فيديو', 'Record a video')}
        capture="environment"
        className="sr-only"
        tabIndex={-1}
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          const problem = await videoProblem(file, tr);
          if (problem) return toast.error(problem);
          onChange(file);
        }}
      />
      {video ? (
        <p className="flex flex-wrap items-center gap-2 rounded-2xl bg-brand-50 px-3.5 py-2.5 text-sm font-semibold text-brand-800 ring-1 ring-brand-100">
          <Video className="size-4.5" /> {tr('الفيديو جاهز — ينرسل مع الطلب', 'Video ready — sent with the request')}
          <button type="button" onClick={() => onChange(null)} className="ms-auto text-red-600 hover:underline">{tr('شيله', 'Remove')}</button>
        </p>
      ) : (
        <button type="button" onClick={() => ref.current?.click()} className="flex w-full items-center gap-2 rounded-2xl border-2 border-dashed border-[var(--line)] px-3.5 py-3 text-sm font-semibold text-slate-600 transition hover:border-brand-300 hover:text-brand-700">
          <Video className="size-5" /> {tr('صوّر المشكلة فيديو (لحد 30 ثانية) — السعر يطلع أدق', 'Film the problem (up to 30s) — get a more accurate price')}
        </button>
      )}
    </div>
  );
}

export function RequestModal({ open, onClose, company, offerings, initial, onSent }) {
  useEffect(() => trackStep('request_form'), []);
  const { tr, L } = useI18n();
  const { user } = useAuth();
  const canRequest = useCanRequest();
  const { serviceById, cities } = useCatalog();
  const toast = useToast();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [photos, setPhotos] = useState([]);
  const [answers, setAnswers] = useState({});
  const [saveAddress, setSaveAddress] = useState(false);
  const [autoForward, setAutoForward] = useState(true);
  const [video, setVideo] = useState(null);
  const [extras, setExtras] = useState([]);
  const [onSite, setOnSite] = useState(null);
  const { data: book } = useAddresses();

  const serviceIds = useMemo(() => [...new Set(offerings.map((o) => o.serviceId))], [offerings]);

  // المدن والأحياء التي تخدمها الشركة فقط
  const served = company.areas || [];
  const areaCities = cities.filter((c) => c.id === company.cityId || served.some((a) => a.cityId === c.id));

  // initial = بيانات طلب سابق ("اطلبها تاني") — نعبيها بس إذا الشركة لسه تقدم نفس الخدمة
  const again = initial && serviceIds.includes(initial.serviceId) ? initial : null;
  const f = useForm({
    serviceId: String(again?.serviceId || serviceIds[0] || ''),
    serviceTypeId: again?.serviceTypeId ? String(again.serviceTypeId) : '',
    details: again?.details || (again?.planId ? `أبي أشترك في باقة الصيانة: ${again.packageLabel}` : again?.packageLabel ? `أبي باقة: ${again.packageLabel}` : ''),
    cityId: String(again?.cityId || company.cityId || areaCities[0]?.id || ''),
    areaId: again?.areaId ? String(again.areaId) : '',
    district: again?.district || '',
    address: '',
    budget: again?.budget ? String(Math.round(Number(again.budget))) : '',
    preferredDate: '',
    preferredTime: 'any',
    contactPhone: user?.phone || '',
    addressId: null,
  });
  // مسودة: اللي كتبه العميل ينحفظ أول بأول (بدون الجوال والعنوان) ويرجع لو سكّر وفتح، ونذكّره لو ما أرسل
  const draftOn = !!user && user.role === 'customer' && canRequest && !again;
  const { data: draftData } = useQuery({ queryKey: ['request-draft', company.id], queryFn: () => get(`/requests/drafts/${company.id}`), enabled: draftOn, staleTime: 0 });
  const [restored, setRestored] = useState(false);
  useEffect(() => {
    // الجوال من آخر طلب لو الخانة فاضية
    const last = draftData?.lastPhone;
    if (last) f.setValues((s) => (s.contactPhone ? s : { ...s, contactPhone: last }));
  }, [draftData?.lastPhone]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const d = draftData?.draft;
    if (!d || restored) return;
    setRestored(true);
    const keep = (v) => (v == null ? undefined : String(v));
    f.setValues((s) => {
      if (s.details.trim()) return s;
      const next = { ...s };
      for (const k of ['serviceId', 'serviceTypeId', 'details', 'cityId', 'areaId', 'district', 'preferredDate', 'preferredTime', 'budget']) if (keep(d[k]) !== undefined) next[k] = keep(d[k]);
      if (!serviceIds.includes(Number(next.serviceId))) next.serviceId = s.serviceId;
      return next;
    });
  }, [draftData]); // eslint-disable-line react-hooks/exhaustive-deps
  const v = f.values;
  useEffect(() => {
    if (!draftOn || v.details.trim().length < 5) return undefined;
    const id = setTimeout(() => {
      put(`/requests/drafts/${company.id}`, {
        serviceId: v.serviceId || undefined, serviceTypeId: v.serviceTypeId || undefined, details: v.details, cityId: v.cityId || undefined, areaId: v.areaId || undefined,
        district: v.district || undefined, preferredDate: v.preferredDate || undefined, preferredTime: v.preferredTime || undefined, budget: v.budget || undefined,
      }).catch(() => {});
    }, 1500);
    return () => clearTimeout(id);
  }, [draftOn, company.id, v.serviceId, v.serviceTypeId, v.details, v.cityId, v.areaId, v.district, v.preferredDate, v.preferredTime, v.budget]);

  const service = serviceById(f.values.serviceId);
  const city = cities.find((c) => c.id === Number(f.values.cityId));
  const cityRows = served.filter((a) => a.cityId === Number(f.values.cityId));
  const wholeCity = !cityRows.length || cityRows.some((a) => !a.areaId);
  const areaOptions = (city?.areas || []).filter((a) => wholeCity || cityRows.some((r) => r.areaId === a.id));

  async function submit(e) {
    e.preventDefault();
    const res = await f.submit(async (v) => {
      const form = new FormData();
      form.append('companyId', String(company.id));
      for (const [k, val] of Object.entries(v)) if (k !== 'addressId') form.append(k, val ?? '');
      appendAnswers(form, service, answers);
      if (again?.priceId && String(again.serviceId) === v.serviceId) form.append('priceId', String(again.priceId));
      if (again?.planId && String(again.serviceId) === v.serviceId) form.append('planId', String(again.planId));
      if (again?.offerId && String(again.serviceId) === v.serviceId) form.append('offerId', String(again.offerId));
      if (again?.sameTechFrom) form.append('sameTechFrom', again.sameTechFrom);
      if (!again?.sameTechFrom) form.append('autoForward', autoForward ? 'true' : 'false');
      const extraList = extras.filter((x) => x.serviceId && x.serviceId !== v.serviceId).map((x) => ({ serviceId: Number(x.serviceId), note: x.note.trim() || undefined }));
      if (extraList.length) form.append('extraServices', JSON.stringify(extraList));
      if (onSite?.name.trim() && onSite?.phone) {
        form.append('onSiteName', onSite.name.trim());
        form.append('onSitePhone', onSite.phone);
      }
      photos.forEach((p) => form.append('photos', p));
      return upload('/requests', form);
    });
    if (res?.ref) {
      if (saveAddress && !f.values.addressId) await saveRequestAddress(qc, f.values);
      if (video) {
        const vf = new FormData();
        vf.append('video', video);
        await upload(`/requests/${res.ref}/messages`, vf).catch(() => toast.error(tr('الطلب انرسل، بس الفيديو ما ارتفع — ارفعه من محادثة الطلب', 'Request sent, but the video failed — add it from the request chat')));
      }
      toast.success(tr('أرسلنا طلبك! بيوصلك إشعار لما ترد الشركة.', 'Request sent! You will be notified when the company responds.'));
      if (res.duplicateOf) toast.error(tr(`تنبيه: عندك طلب مفتوح بنفس الوصف لنفس الشركة (${res.duplicateOf}) — لو أرسلته بالغلط ألغِ واحد منهم من «طلباتي».`, `Note: you already have an open request with the same description for this company (${res.duplicateOf}) — cancel one from My requests if it was a mistake.`));
      onClose();
      // من المساعد: يكمل في المحادثة (بطاقة الطلب) بدل ما ينقله لصفحة الطلب
      if (onSent) onSent(res.ref);
      else navigate(`/account/requests/${res.ref}`);
    }
  }

  const body = canRequest ? null : <CustomerGate onClose={onClose} reason={tr('سجّل دخولك عشان ترسل طلب خدمة وتتابعه.', 'Sign in to send a request and track it.')} />;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={tr(`طلب خدمة من ${company.name}`, `Request a service from ${company.name}`)}
      size="max-w-2xl"
      footer={
        !body && (
          <>
            <Button variant="secondary" onClick={onClose}>{tr('إلغاء', 'Cancel')}</Button>
            <Button type="submit" form="request-form" loading={f.submitting}>{tr('أرسل الطلب', 'Send request')}</Button>
          </>
        )
      }
    >
      {body || (
        <form id="request-form" onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
          <ErrorAlert error={f.error} className="sm:col-span-2" />
          {restored && <p className="rounded-2xl bg-brand-50 px-4 py-2.5 text-sm font-semibold text-brand-800 ring-1 ring-brand-100 sm:col-span-2">{tr('رجّعنا لك اللي كتبته المرة اللي فاتت 👍', 'We restored what you wrote last time 👍')}</p>}
          {again?.techName && <p className="rounded-2xl bg-brand-50 px-4 py-2.5 text-sm font-semibold text-brand-800 ring-1 ring-brand-100 sm:col-span-2">{tr(`بنطلب نفس الفني: ${again.techName} 👷`, `We’ll request the same technician: ${again.techName} 👷`)}</p>}
          {again?.packageLabel && String(again.serviceId) === f.values.serviceId && (
            <p className="flex flex-wrap items-center gap-2 rounded-[20px] bg-brand-50 px-4 py-3 text-[0.9375rem] ring-1 ring-brand-100 sm:col-span-2">
              <span className="font-bold text-brand-900">{tr('الباقة:', 'Package:')}</span> {again.packageLabel}
              {again.packagePrice && <span className="rounded-full bg-[var(--surface)] px-2.5 py-0.5 font-bold tabular-nums text-brand-800">{again.packagePrice}</span>}
            </p>
          )}
          <SelectField label={tr('الخدمة', 'Service')} required value={f.values.serviceId} onChange={(e) => { f.setValues((s) => ({ ...s, serviceId: e.target.value, serviceTypeId: '' })); setAnswers({}); }} error={f.errors.serviceId}>
            {serviceIds.map((id) => (
              <option key={id} value={id}>{L(serviceById(id))}</option>
            ))}
          </SelectField>
          {serviceIds.length > 1 && (
            <ExtraServices className="sm:col-span-2" options={serviceIds.filter((id) => String(id) !== f.values.serviceId)} value={extras} onChange={setExtras} />
          )}
          <SelectField label={tr('نوع الخدمة', 'Type')} value={f.values.serviceTypeId} onChange={f.set('serviceTypeId')} error={f.errors.serviceTypeId}>
            <option value="">{tr('غير محدد', 'Not specified')}</option>
            {service?.types.map((t) => (
              <option key={t.id} value={t.id}>{L(t)}</option>
            ))}
          </SelectField>
          <TextArea
            className="sm:col-span-2"
            label={tr('اشرح المشكلة أو وش تحتاج', 'Describe the problem or what you need')}
            required
            rows={4}
            maxLength={2000}
            placeholder={tr('مثلًا: مكيف سبليت في غرفة النوم ما يبرد وصوته عالي.', 'e.g. The bedroom split AC is not cooling and is noisy.')}
            value={f.values.details}
            onChange={f.set('details')}
            error={f.errors.details}
          />
          <ServiceQuestions service={service} value={answers} onChange={setAnswers} errors={f.errors} />
          <AddressChips selectedId={f.values.addressId} allowedCityIds={areaCities.map((c) => c.id)} onPick={(a) => pickAddress(f, a)} />
          <SelectField searchable label={tr('المدينة', 'City')} required value={f.values.cityId} onChange={(e) => f.setValues((s) => ({ ...s, cityId: e.target.value, areaId: '', addressId: null }))} error={f.errors.cityId}>
            {areaCities.map((c) => (
              <option key={c.id} value={c.id}>{L(c)}</option>
            ))}
          </SelectField>
          {areaOptions.length > 0 ? (
            <SelectField searchable label={tr('الحي', 'District')} value={f.values.areaId} onChange={f.set('areaId')} error={f.errors.areaId}>
              <option value="">{tr('اختر الحي', 'Choose a district')}</option>
              {areaOptions.map((a) => (
                <option key={a.id} value={a.id}>{L(a)}</option>
              ))}
            </SelectField>
          ) : (
            <TextField label={tr('الحي', 'District')} value={f.values.district} onChange={f.set('district')} error={f.errors.district} placeholder={tr('مثلًا: حي الشاطئ', 'e.g. Al Shati')} maxLength={80} />
          )}
          <RequestContactFields f={f} photos={photos} setPhotos={setPhotos} saveAddress={saveAddress} setSaveAddress={book ? setSaveAddress : null} companySlug={company.slug} />
          <div className="sm:col-span-2">
            <Checkbox checked={!!onSite} onChange={(e) => setOnSite(e.target.checked ? { name: '', phone: '' } : null)} label={tr('الطلب لشخص ثاني (أهلي مثلًا) في عنوان ثاني', 'This is for someone else (e.g. my parents) at another address')} />
            {onSite && (
              <div className="mt-3 grid gap-3 rounded-2xl bg-[var(--mist)] p-3 sm:grid-cols-2">
                <TextField label={tr('اسم اللي في الموقع', 'Name of the person on site')} value={onSite.name} maxLength={60} onChange={(e) => setOnSite((s) => ({ ...s, name: e.target.value }))} />
                <PhoneField label={tr('جواله', 'Their mobile')} value={onSite.phone} onChange={(e) => setOnSite((s) => ({ ...s, phone: e.target.value }))} />
                <p className="text-xs text-slate-500 sm:col-span-2">{tr('الشركة تتواصل معه وقت الزيارة، والطلب يبقى في حسابك وتتابعه أنت.', 'The company contacts them for the visit; you keep following the request.')}</p>
              </div>
            )}
          </div>
          <VideoPick video={video} onChange={setVideo} />
          {!again?.sameTechFrom && <Checkbox className="sm:col-span-2" checked={autoForward} onChange={(e) => setAutoForward(e.target.checked)} label={tr('لا تنتظر: لو الشركة ما ردت خلال 3 ساعات، أرسل طلبي لأحسن شركتين ثانيتين', 'Don’t wait: if they don’t reply in 3 hours, send my request to the 2 best other companies')} />}
        </form>
      )}
    </Modal>
  );
}

export const REPORT_REASONS = [
  ['wrong_info', 'معلومات غير صحيحة', 'False information'],
  ['fake', 'شركة وهمية', 'Fake company'],
  ['misleading_price', 'سعر مضلل', 'Misleading price'],
  ['abuse', 'إساءة', 'Abuse'],
  ['inappropriate', 'محتوى مخالف أو غير لائق', 'Illegal or inappropriate content'],
  ['service_issue', 'مشكلة في الخدمة', 'Service problem'],
  ['other', 'أخرى', 'Other'],
];

export function ReportModal({ open, onClose, company, target }) {
  const { tr } = useI18n();
  const { user } = useAuth();
  const { brandName } = useSite();
  const toast = useToast();
  const f = useForm({ reason: '', details: '' });
  const type = target?.targetType || 'company';
  const title = {
    company: tr('بلّغ عن هذي الشركة', 'Report this company'),
    review: tr('بلّغ عن تقييم', 'Report a review'),
    photo: tr('بلّغ عن صورة', 'Report a photo'),
  }[type];

  async function submit(e) {
    e.preventDefault();
    const ok = await f.submit((v) =>
      post('/reports', { companyId: company.id, targetType: type, reviewId: target?.reviewId, photoId: target?.photoId, reason: v.reason, details: v.details })
    );
    if (ok) {
      toast.success(tr(`وصل بلاغك لفريق ${brandName} وبنراجعه. شكرًا لك.`, 'Your report was sent. Thank you.'));
      f.setValues({ reason: '', details: '' });
      onClose();
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      footer={
        user && (
          <>
            <Button variant="secondary" onClick={onClose}>{tr('إلغاء', 'Cancel')}</Button>
            <Button variant="danger" type="submit" form="report-form" loading={f.submitting} disabled={!f.values.reason}>{tr('أرسل البلاغ', 'Send report')}</Button>
          </>
        )
      }
    >
      {!user ? (
        <LoginPrompt onClose={onClose} reason={tr('سجّل دخولك عشان ترسل بلاغ. هذا يحمي الشركات من البلاغات الكيدية.', 'Sign in to report. This protects companies from abuse.')} />
      ) : (
        <form id="report-form" onSubmit={submit} className="space-y-4">
          <ErrorAlert error={f.error} />
          <fieldset>
            <legend className="label">{tr('سبب البلاغ', 'Reason')}</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {REPORT_REASONS.map(([value, ar, en]) => (
                <label key={value} className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 px-3 py-2.5 has-checked:border-brand-500 has-checked:bg-brand-50">
                  <input type="radio" name="reason" value={value} checked={f.values.reason === value} onChange={f.set('reason')} className="accent-brand-600" />
                  {tr(ar, en)}
                </label>
              ))}
            </div>
          </fieldset>
          <TextArea label={tr('تفاصيل (اختياري)', 'Details (optional)')} rows={3} maxLength={1500} value={f.values.details} onChange={f.set('details')} error={f.errors.details} />
        </form>
      )}
    </Modal>
  );
}
