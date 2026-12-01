import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Check } from 'lucide-react';
import { Avatar, Button, ErrorAlert, Modal, SelectField, Spinner, Stars, TextArea, TextField, useForm, cx } from './ui.jsx';
import { CustomerGate, RequestContactFields, useCanRequest, pickAddress } from './CompanyModals.jsx';
import ServiceQuestions, { appendAnswers } from './ServiceQuestions.jsx';
import { AddressChips, saveRequestAddress, useAddresses } from './AddressBook.jsx';
import { useQueryClient } from '@tanstack/react-query';
import { useI18n } from '../lib/i18n.jsx';
import { useAuth } from '../lib/auth.jsx';
import { useCatalog } from '../lib/catalog.js';
import { useToast } from '../lib/toast.jsx';
import { get, toQuery, upload } from '../lib/api.js';
import { formatNumber } from '../lib/format.js';

const MAX_COMPANIES = 3;

/** طلب عروض أسعار: يكتب العميل طلبه مرة واحدة ويختار حتى 3 شركات، وكل شركة ترد بسعرها */
export default function QuoteRequest({ service, city: initialCity, onClose }) {
  const { tr, L, locale } = useI18n();
  const { user } = useAuth();
  const canRequest = useCanRequest();
  const { cities } = useCatalog();
  const toast = useToast();
  const navigate = useNavigate();
  const [photos, setPhotos] = useState([]);
  const [picked, setPicked] = useState([]);
  const [answers, setAnswers] = useState({});
  const [saveAddress, setSaveAddress] = useState(false);
  const { data: book } = useAddresses();
  const qc = useQueryClient();
  const f = useForm({
    serviceTypeId: '',
    details: '',
    cityId: String(initialCity?.id || ''),
    areaId: '',
    district: '',
    address: '',
    budget: '',
    preferredDate: '',
    preferredTime: 'any',
    contactPhone: user?.phone || '',
    addressId: null,
  });
  const city = cities.find((c) => c.id === Number(f.values.cityId));
  const { data, isFetching } = useQuery({
    queryKey: ['quote-companies', service.slug, city?.slug],
    queryFn: () => get(`/search${toQuery({ service: service.slug, city: city.slug, accepting: 1 })}`),
    enabled: !!city && canRequest,
  });
  const companies = data?.results || [];

  const toggle = (id) => setPicked((list) => (list.includes(id) ? list.filter((x) => x !== id) : list.length < MAX_COMPANIES ? [...list, id] : list));

  async function submit(e) {
    e.preventDefault();
    const res = await f.submit(async (v) => {
      const form = new FormData();
      form.append('serviceId', String(service.id));
      for (const [k, val] of Object.entries(v)) if (k !== 'addressId') form.append(k, val ?? '');
      appendAnswers(form, service, answers);
      picked.forEach((id) => form.append('companyIds', String(id)));
      photos.forEach((p) => form.append('photos', p));
      return upload('/requests/quotes', form);
    });
    if (res?.group) {
      if (saveAddress && !f.values.addressId) await saveRequestAddress(qc, f.values);
      toast.success(tr('أرسلنا طلبك للشركات. بتوصلك عروض الأسعار هنا وعلى إيميلك.', 'Sent! Quotes will arrive here and by email.'));
      onClose();
      navigate(`/account/quotes/${res.group}`);
    }
  }

  const gate = canRequest ? null : <CustomerGate onClose={onClose} reason={tr('سجّل دخولك عشان تطلب عروض أسعار وتقارن بينها.', 'Sign in to request and compare quotes.')} />;

  return (
    <Modal
      open
      onClose={onClose}
      size="max-w-3xl"
      title={tr(`اطلب عروض أسعار: ${L(service)}`, `Request quotes: ${L(service)}`)}
      footer={
        !gate && (
          <>
            <span className="me-auto text-sm text-slate-500">{tr(`اخترت ${picked.length} من ${MAX_COMPANIES}`, `${picked.length} of ${MAX_COMPANIES} selected`)}</span>
            <Button variant="secondary" onClick={onClose}>{tr('إلغاء', 'Cancel')}</Button>
            <Button type="submit" form="quote-form" loading={f.submitting} disabled={!picked.length}>{tr('أرسل للشركات', 'Send to companies')}</Button>
          </>
        )
      }
    >
      {gate || (
        <form id="quote-form" onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
          <p className="text-slate-600 sm:col-span-2">{tr('اكتب طلبك مرة وحدة، واختر لين 3 شركات. كل شركة ترسل سعرها، وأنت تختار الأنسب.', 'Describe the job once and pick up to 3 companies. Each sends a price, and you choose.')}</p>
          <ErrorAlert error={f.error} className="sm:col-span-2" />
          <AddressChips selectedId={f.values.addressId} onPick={(a) => { if (String(a.cityId) !== f.values.cityId) setPicked([]); pickAddress(f, a); }} />
          <SelectField searchable label={tr('المدينة', 'City')} required value={f.values.cityId} onChange={(e) => { f.setValues((s) => ({ ...s, cityId: e.target.value, areaId: '', addressId: null })); setPicked([]); }} error={f.errors.cityId}>
            <option value="">{tr('اختر المدينة', 'Choose a city')}</option>
            {cities.map((c) => <option key={c.id} value={c.id}>{L(c)}</option>)}
          </SelectField>
          {city?.areas?.length > 0 ? (
            <SelectField searchable label={tr('الحي', 'District')} value={f.values.areaId} onChange={f.set('areaId')} error={f.errors.areaId}>
              <option value="">{tr('اختر الحي', 'Choose a district')}</option>
              {city.areas.map((a) => <option key={a.id} value={a.id}>{L(a)}</option>)}
            </SelectField>
          ) : (
            <TextField label={tr('الحي', 'District')} value={f.values.district} onChange={f.set('district')} error={f.errors.district} maxLength={80} />
          )}

          <fieldset className="sm:col-span-2">
            <legend className="label">{tr('اختر الشركات (حتى 3)', 'Choose companies (up to 3)')}</legend>
            {!city ? (
              <p className="rounded-2xl bg-slate-50 p-4 text-sm text-slate-600">{tr('اختر المدينة أول عشان تطلع الشركات.', 'Choose a city to see companies.')}</p>
            ) : isFetching && !data ? (
              <Spinner />
            ) : companies.length ? (
              <div className="grid gap-2 sm:grid-cols-2">
                {companies.map((c) => {
                  const on = picked.includes(c.id);
                  const full = !on && picked.length >= MAX_COMPANIES;
                  return (
                    <label key={c.id} className={cx('flex cursor-pointer items-center gap-3 rounded-2xl border p-3 transition', on ? 'border-brand-500 bg-brand-50' : 'border-slate-200 hover:border-slate-300', full && 'cursor-not-allowed opacity-50')}>
                      <input type="checkbox" className="sr-only" checked={on} disabled={full} onChange={() => toggle(c.id)} />
                      <Avatar src={c.logo} name={c.name} size="size-11" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold text-slate-900">{c.name}</span>
                        {c.ratingCount > 0 ? (
                          <span className="flex items-center gap-1 text-sm"><Stars value={c.rating} size="size-3.5" /> {formatNumber(c.rating, locale)}</span>
                        ) : (
                          <span className="text-sm text-slate-500">{tr('ما فيه تقييمات للحين', 'No reviews yet')}</span>
                        )}
                      </span>
                      <span className={cx('flex size-6 shrink-0 items-center justify-center rounded-full border-2', on ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-300')}>
                        {on && <Check className="size-4" />}
                      </span>
                    </label>
                  );
                })}
              </div>
            ) : (
              <p className="rounded-2xl bg-slate-50 p-4 text-sm text-slate-600">{tr('ما فيه شركات تستقبل طلبات لهذي الخدمة في هذي المدينة للحين.', 'No company takes requests for this service in this city yet.')}</p>
            )}
            {f.errors.companyIds && <p className="mt-1.5 text-sm text-red-600">{tr('اختر شركة وحدة على الأقل', 'Choose at least one company')}</p>}
          </fieldset>

          <SelectField label={tr('نوع الخدمة', 'Type')} value={f.values.serviceTypeId} onChange={f.set('serviceTypeId')} error={f.errors.serviceTypeId}>
            <option value="">{tr('غير محدد', 'Not specified')}</option>
            {service.types.map((t) => <option key={t.id} value={t.id}>{L(t)}</option>)}
          </SelectField>
          <TextArea
            className="sm:col-span-2"
            label={tr('اشرح وش تحتاج', 'Describe what you need')}
            required
            rows={4}
            maxLength={2000}
            placeholder={tr('كل ما كانت التفاصيل أوضح، تجيك أسعار أدق.', 'The clearer the details, the more accurate the prices.')}
            value={f.values.details}
            onChange={f.set('details')}
            error={f.errors.details}
          />
          <ServiceQuestions service={service} value={answers} onChange={setAnswers} errors={f.errors} />
          <RequestContactFields f={f} photos={photos} setPhotos={setPhotos} saveAddress={saveAddress} setSaveAddress={book ? setSaveAddress : null} />
        </form>
      )}
    </Modal>
  );
}
