import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useLocation } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { Alert, Button, ErrorAlert, Modal, SelectField, TextArea, TextField, useForm } from './ui.jsx';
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

function LoginPrompt({ onClose, reason }) {
  const { tr } = useI18n();
  const location = useLocation();
  const next = encodeURIComponent(location.pathname + location.search);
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
  if (!user) return <LoginPrompt onClose={onClose} reason={reason} />;
  if (user.role !== 'customer')
    return <Alert tone="info">{tr('طلبات الخدمة لحسابات العملاء بس. تقدر تكلّم الشركات على طول.', 'Service requests are for customer accounts. You can contact companies directly.')}</Alert>;
  if (!user.emailVerified)
    return <Alert tone="warning" title={tr('أكّد إيميلك أول', 'Verify your email first')}>{tr('أرسلنا لك رمز التأكيد على إيميلك. بعد التأكيد تقدر ترسل طلبات.', 'Check your inbox for the confirmation code.')}</Alert>;
  return null;
}

/** حقول الطلب المشتركة (طلب من شركة واحدة أو عروض أسعار من عدة شركات): العنوان والميزانية والموعد والجوال والصور */
export function RequestContactFields({ f, photos, setPhotos, saveAddress, setSaveAddress }) {
  const { tr } = useI18n();
  const today = new Date().toISOString().slice(0, 10);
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
        <option value="morning">{tr('صباحًا', 'Morning')}</option>
        <option value="afternoon">{tr('بعد الظهر', 'Afternoon')}</option>
        <option value="evening">{tr('مساءً', 'Evening')}</option>
      </SelectField>
      <PhoneField
        label={tr('رقم جوالك للتواصل', 'Your mobile number')}
        required
        hint={tr('يطلع للشركة بس بعد ما تقبل الطلب.', 'Shown to the company only after acceptance.')}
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
  f.setValues((s) => ({ ...s, addressId: a.id, cityId: String(a.cityId), areaId: a.areaId ? String(a.areaId) : '', district: a.district || '', address: a.address || '' }));
}

/** هل يستطيع المستخدم الحالي إرسال طلبات خدمة؟ */
export function useCanRequest() {
  const { user } = useAuth();
  return !!user && user.role === 'customer' && user.emailVerified;
}

export function RequestModal({ open, onClose, company, offerings, initial }) {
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
      photos.forEach((p) => form.append('photos', p));
      return upload('/requests', form);
    });
    if (res?.ref) {
      if (saveAddress && !f.values.addressId) await saveRequestAddress(qc, f.values);
      toast.success(tr('أرسلنا طلبك! بيوصلك إشعار لما ترد الشركة.', 'Request sent! You will be notified when the company responds.'));
      onClose();
      navigate(`/account/requests/${res.ref}`);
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
          {again?.packageLabel && String(again.serviceId) === f.values.serviceId && (
            <p className="flex flex-wrap items-center gap-2 rounded-[20px] bg-brand-50 px-4 py-3 text-[15px] ring-1 ring-brand-100 sm:col-span-2">
              <span className="font-bold text-brand-900">{tr('الباقة:', 'Package:')}</span> {again.packageLabel}
              {again.packagePrice && <span className="rounded-full bg-[var(--surface)] px-2.5 py-0.5 font-bold tabular-nums text-brand-800">{again.packagePrice}</span>}
            </p>
          )}
          <SelectField label={tr('الخدمة', 'Service')} required value={f.values.serviceId} onChange={(e) => { f.setValues((s) => ({ ...s, serviceId: e.target.value, serviceTypeId: '' })); setAnswers({}); }} error={f.errors.serviceId}>
            {serviceIds.map((id) => (
              <option key={id} value={id}>{L(serviceById(id))}</option>
            ))}
          </SelectField>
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
          <SelectField label={tr('المدينة', 'City')} required value={f.values.cityId} onChange={(e) => f.setValues((s) => ({ ...s, cityId: e.target.value, areaId: '', addressId: null }))} error={f.errors.cityId}>
            {areaCities.map((c) => (
              <option key={c.id} value={c.id}>{L(c)}</option>
            ))}
          </SelectField>
          {areaOptions.length > 0 ? (
            <SelectField label={tr('الحي', 'District')} value={f.values.areaId} onChange={f.set('areaId')} error={f.errors.areaId}>
              <option value="">{tr('اختر الحي', 'Choose a district')}</option>
              {areaOptions.map((a) => (
                <option key={a.id} value={a.id}>{L(a)}</option>
              ))}
            </SelectField>
          ) : (
            <TextField label={tr('الحي', 'District')} value={f.values.district} onChange={f.set('district')} error={f.errors.district} placeholder={tr('مثلًا: حي الشاطئ', 'e.g. Al Shati')} maxLength={80} />
          )}
          <RequestContactFields f={f} photos={photos} setPhotos={setPhotos} saveAddress={saveAddress} setSaveAddress={book ? setSaveAddress : null} />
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
