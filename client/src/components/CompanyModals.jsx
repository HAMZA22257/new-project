import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { ImagePlus, X, Lock } from 'lucide-react';
import { Alert, Button, ErrorAlert, Modal, SelectField, TextArea, TextField, useForm } from './ui.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useAuth } from '../lib/auth.jsx';
import { useCatalog } from '../lib/catalog.js';
import { useSite } from '../lib/site.jsx';
import { useToast } from '../lib/toast.jsx';
import { post, upload } from '../lib/api.js';
import { displayPhone } from '../lib/format.js';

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

export function RequestModal({ open, onClose, company, offerings }) {
  const { tr, L } = useI18n();
  const { user } = useAuth();
  const { serviceById, cities } = useCatalog();
  const toast = useToast();
  const navigate = useNavigate();
  const [photos, setPhotos] = useState([]);

  const serviceIds = useMemo(() => [...new Set(offerings.map((o) => o.serviceId))], [offerings]);
  const previews = useMemo(() => photos.map((p) => URL.createObjectURL(p)), [photos]);
  useEffect(() => () => previews.forEach((u) => URL.revokeObjectURL(u)), [previews]);

  // المدن والأحياء التي تخدمها الشركة فقط
  const served = company.areas || [];
  const areaCities = cities.filter((c) => c.id === company.cityId || served.some((a) => a.cityId === c.id));

  const f = useForm({
    serviceId: String(serviceIds[0] || ''),
    serviceTypeId: '',
    details: '',
    cityId: String(company.cityId || areaCities[0]?.id || ''),
    areaId: '',
    district: '',
    address: '',
    budget: '',
    preferredDate: '',
    preferredTime: 'any',
    contactPhone: user?.phone ? displayPhone(user.phone).replace(/\s/g, '') : '',
  });
  const service = serviceById(f.values.serviceId);
  const city = cities.find((c) => c.id === Number(f.values.cityId));
  const cityRows = served.filter((a) => a.cityId === Number(f.values.cityId));
  const wholeCity = !cityRows.length || cityRows.some((a) => !a.areaId);
  const areaOptions = (city?.areas || []).filter((a) => wholeCity || cityRows.some((r) => r.areaId === a.id));
  const today = new Date().toISOString().slice(0, 10);

  function addPhotos(e) {
    const files = Array.from(e.target.files || []).filter((file) => file.type.startsWith('image/'));
    setPhotos((p) => [...p, ...files].slice(0, 4));
    e.target.value = '';
  }

  async function submit(e) {
    e.preventDefault();
    const res = await f.submit(async (v) => {
      const form = new FormData();
      form.append('companyId', String(company.id));
      for (const [k, val] of Object.entries(v)) form.append(k, val ?? '');
      photos.forEach((p) => form.append('photos', p));
      return upload('/requests', form);
    });
    if (res?.ref) {
      toast.success(tr('تم إرسال طلبك! ستصلك إشعارات عند رد الشركة.', 'Request sent! You will be notified when the company responds.'));
      onClose();
      navigate(`/account/requests/${res.ref}`);
    }
  }

  let body;
  if (!user) body = <LoginPrompt onClose={onClose} reason={tr('سجّل دخولك لإرسال طلب خدمة ومتابعة حالته.', 'Sign in to send a request and track it.')} />;
  else if (user.role !== 'customer')
    body = <Alert tone="info">{tr('طلبات الخدمة متاحة لحسابات العملاء فقط. يمكنك التواصل مع الشركة مباشرة.', 'Service requests are for customer accounts. You can contact the company directly.')}</Alert>;
  else if (!user.emailVerified)
    body = <Alert tone="warning" title={tr('أكّد بريدك أولًا', 'Verify your email first')}>{tr('أرسلنا لك رمز التأكيد على بريدك. بعد التأكيد يمكنك إرسال الطلبات.', 'Check your inbox for the confirmation code.')}</Alert>;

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
            <Button type="submit" form="request-form" loading={f.submitting}>{tr('إرسال الطلب', 'Send request')}</Button>
          </>
        )
      }
    >
      {body || (
        <form id="request-form" onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
          <ErrorAlert error={f.error} className="sm:col-span-2" />
          <SelectField label={tr('الخدمة', 'Service')} required value={f.values.serviceId} onChange={(e) => f.setValues((s) => ({ ...s, serviceId: e.target.value, serviceTypeId: '' }))} error={f.errors.serviceId}>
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
            label={tr('اشرح المشكلة أو ما تحتاجه', 'Describe the problem or what you need')}
            required
            rows={4}
            maxLength={2000}
            placeholder={tr('مثال: مكيف سبليت في غرفة النوم لا يبرد ويصدر صوتًا عاليًا.', 'e.g. The bedroom split AC is not cooling and is noisy.')}
            value={f.values.details}
            onChange={f.set('details')}
            error={f.errors.details}
          />
          <SelectField label={tr('المدينة', 'City')} required value={f.values.cityId} onChange={(e) => f.setValues((s) => ({ ...s, cityId: e.target.value, areaId: '' }))} error={f.errors.cityId}>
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
            <TextField label={tr('الحي', 'District')} value={f.values.district} onChange={f.set('district')} error={f.errors.district} placeholder={tr('مثال: حي الشاطئ', 'e.g. Al Shati')} maxLength={80} />
          )}
          <TextField
            className="sm:col-span-2"
            label={tr('العنوان التفصيلي', 'Detailed address')}
            hint={tr('لا يظهر للشركة إلا بعد قبول طلبك.', 'Only shown to the company after it accepts.')}
            value={f.values.address}
            onChange={f.set('address')}
            error={f.errors.address}
            maxLength={300}
          />
          <TextField type="number" min="0" inputMode="numeric" label={tr('ميزانيتك التقريبية (ريال، اختياري)', 'Approx. budget (SAR, optional)')} value={f.values.budget} onChange={f.set('budget')} error={f.errors.budget} />
          <TextField type="date" label={tr('الموعد المناسب', 'Preferred date')} min={today} value={f.values.preferredDate} onChange={f.set('preferredDate')} error={f.errors.preferredDate} />
          <SelectField label={tr('الوقت المناسب', 'Preferred time')} value={f.values.preferredTime} onChange={f.set('preferredTime')}>
            <option value="any">{tr('أي وقت', 'Any time')}</option>
            <option value="morning">{tr('صباحًا', 'Morning')}</option>
            <option value="afternoon">{tr('بعد الظهر', 'Afternoon')}</option>
            <option value="evening">{tr('مساءً', 'Evening')}</option>
          </SelectField>
          <TextField
            type="tel"
            inputMode="tel"
            label={tr('رقم جوالك للتواصل', 'Your mobile number')}
            required
            placeholder="05XXXXXXXX"
            hint={tr('يظهر للشركة بعد قبول الطلب فقط.', 'Shown to the company only after acceptance.')}
            value={f.values.contactPhone}
            onChange={f.set('contactPhone')}
            error={f.errors.contactPhone}
            maxLength={20}
          />
          <div className="sm:col-span-2">
            <p className="label">{tr('صور المشكلة (اختياري، حتى 4 صور)', 'Photos (optional, up to 4)')}</p>
            <div className="flex flex-wrap gap-3">
              {photos.map((p, i) => (
                <div key={i} className="relative">
                  <img src={previews[i]} alt="" className="size-20 rounded-xl object-cover" />
                  <button type="button" onClick={() => setPhotos((list) => list.filter((_, j) => j !== i))} className="absolute -top-2 -end-2 rounded-full bg-ink-700 p-1 text-white" aria-label={tr('حذف الصورة', 'Remove photo')}>
                    <X className="size-3.5" />
                  </button>
                </div>
              ))}
              {photos.length < 4 && (
                <label className="flex size-20 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 text-slate-500 hover:border-brand-400 hover:text-brand-600">
                  <ImagePlus className="size-6" />
                  <span className="text-xs">{tr('إضافة', 'Add')}</span>
                  <input type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only" onChange={addPhotos} />
                </label>
              )}
            </div>
            <p className="mt-1.5 text-sm text-slate-500">{tr('نزيل بيانات الموقع المخفية من الصور تلقائيًا، ولا يراها إلا أنت والشركة.', 'We strip hidden location data from photos. Only you and the company can see them.')}</p>
          </div>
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
    company: tr('الإبلاغ عن هذه الشركة', 'Report this company'),
    review: tr('الإبلاغ عن تقييم', 'Report a review'),
    photo: tr('الإبلاغ عن صورة', 'Report a photo'),
  }[type];

  async function submit(e) {
    e.preventDefault();
    const ok = await f.submit((v) =>
      post('/reports', { companyId: company.id, targetType: type, reviewId: target?.reviewId, photoId: target?.photoId, reason: v.reason, details: v.details })
    );
    if (ok) {
      toast.success(tr(`وصل بلاغك لفريق ${brandName} وسنراجعه. شكرًا لك.`, 'Your report was sent. Thank you.'));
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
            <Button variant="danger" type="submit" form="report-form" loading={f.submitting} disabled={!f.values.reason}>{tr('إرسال البلاغ', 'Send report')}</Button>
          </>
        )
      }
    >
      {!user ? (
        <LoginPrompt onClose={onClose} reason={tr('سجّل دخولك لإرسال بلاغ. هذا يحمي الشركات من البلاغات الكيدية.', 'Sign in to report. This protects companies from abuse.')} />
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
