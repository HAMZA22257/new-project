import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Clock, MoonStar, Siren, Zap } from 'lucide-react';
import { Alert, Avatar, Button, ErrorAlert, Modal, Stars, TextArea, TextField, useForm } from './ui.jsx';
import { Picker } from './Picker.jsx';
import { CustomerGate, useCanRequest } from './CompanyModals.jsx';
import ServiceQuestions, { appendAnswers } from './ServiceQuestions.jsx';
import PhoneField from './PhoneField.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useAuth } from '../lib/auth.jsx';
import { useCatalog, nearestCity } from '../lib/catalog.js';
import { useToast } from '../lib/toast.jsx';
import { upload } from '../lib/api.js';
import { formatNumber, formatOpensAt } from '../lib/format.js';

/**
 * طلب عاجل (فزعة الآن): يكتب العميل مشكلته مرة وحدة، ويوصل الطلب لأقرب الشركات الفاتحة الحين (لين 5)،
 * وأول عرض يوصله يقدر يقبله من صفحة مقارنة العروض.
 * لو ما فيه ولا شركة فاتحة: نعرض أقرب الشركات ومتى تفتح، والعميل يقدر يرسل لهم ويشوفونه أول ما يفتحون.
 */
export default function UrgentRequest({ service, citySlug, coords, onClose }) {
  const { tr, L, locale } = useI18n();
  const { user } = useAuth();
  const canRequest = useCanRequest();
  const { cities, cityBySlug } = useCatalog();
  const toast = useToast();
  const navigate = useNavigate();
  const guess = cityBySlug(citySlug) || (coords ? nearestCity(cities, coords.lat, coords.lng) : null);
  const f = useForm({ details: '', cityId: String(guess?.id || ''), address: '', contactPhone: user?.phone || '' });
  const [answers, setAnswers] = useState({});
  // ما فيه شركات فاتحة الحين: أقرب الشركات ومتى تفتح
  const [upcoming, setUpcoming] = useState(null);

  async function send(whenOpen = false) {
    const res = await f.submit(async (v) => {
      const form = new FormData();
      form.append('serviceId', String(service.id));
      form.append('preferredTime', 'any');
      for (const [k, val] of Object.entries(v)) form.append(k, val ?? '');
      appendAnswers(form, service, answers);
      if (coords) {
        form.append('lat', String(coords.lat));
        form.append('lng', String(coords.lng));
      }
      if (whenOpen) form.append('whenOpen', '1');
      try {
        return await upload('/requests/urgent', form);
      } catch (err) {
        if (err?.code === 'no_open_companies') {
          setUpcoming(err.data?.upcoming || []);
          return null;
        }
        throw err;
      }
    });
    if (res?.group) {
      const n = res.companies;
      const companies = `${formatNumber(n, locale)} ${n > 2 ? 'شركات' : 'شركة'}`;
      toast.success(
        res.queued
          ? tr(`أرسلنا طلبك لـ ${companies}، وبيشوفونه أول ما يفتحون (${formatOpensAt(res.opensAt, locale)}).`, `Sent to ${n} companies — they’ll see it as soon as they open (${formatOpensAt(res.opensAt, locale)}).`)
          : tr(`أرسلنا طلبك العاجل لـ ${companies} فاتحة الحين. أول ما يردون بتشوف عروضهم هنا.`, `Sent to ${n} open companies. Their replies will appear here.`)
      );
      onClose();
      navigate(`/account/quotes/${res.group}`);
    }
  }

  const sendButton = upcoming?.length ? (
    <Button onClick={() => send(true)} loading={f.submitting} className="w-full">
      <MoonStar className="size-4.5" /> {tr('أرسل لهم ويشوفونه أول ما يفتحون', 'Send — they’ll see it when they open')}
    </Button>
  ) : (
    <Button type="submit" form="urgent-form" loading={f.submitting} className="w-full bg-coral-600! hover:bg-coral-700!">
      <Zap className="size-4.5" /> {tr('أرسل لأقرب الشركات الفاتحة', 'Send to the nearest open companies')}
    </Button>
  );

  return (
    <Modal
      open
      onClose={onClose}
      title={
        <span className="flex items-center gap-2">
          <span className="flex size-8 items-center justify-center rounded-full bg-coral-50 text-coral-600"><Siren className="size-4.5" /></span>
          {tr(`طلب عاجل: ${L(service)}`, `Urgent request: ${L(service)}`)}
        </span>
      }
      footer={canRequest && (upcoming && !upcoming.length ? null : sendButton)}
    >
      {!canRequest ? (
        <CustomerGate onClose={onClose} reason={tr('عشان ترسل طلب عاجل سجّل دخولك بحساب عميل.', 'Sign in with a customer account to send an urgent request.')} />
      ) : upcoming ? (
        <div className="space-y-4">
          <Alert tone="warning" title={tr('ما فيه شركة فاتحة الحين في مدينتك', 'No company is open right now in your city')}>
            {upcoming.length
              ? tr('هذي أقرب الشركات اللي بتفتح. أرسل لهم الحين وطلبك يكون أول شي يشوفونه.', 'These are the next companies to open. Send now and yours is the first thing they see.')
              : tr('وما لقينا شركات لها دوام قريب لهذي الخدمة. جرّب مدينة قريبة أو كلّمنا.', 'We found no company with upcoming hours for this service. Try a nearby city.')}
          </Alert>
          {upcoming.length > 0 && (
            <ul className="space-y-2">
              {upcoming.map((c) => (
                <li key={c.id} className="flex items-center gap-3 rounded-[20px] bg-[var(--mist)] p-3 ring-1 ring-[var(--line)]">
                  <Avatar src={c.logo} name={c.name} size="size-11" className="rounded-2xl" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{c.name}</p>
                    {c.ratingCount > 0 && <span className="flex items-center gap-1 text-sm"><Stars value={c.rating} size="size-3.5" /> {formatNumber(c.rating, locale)}</span>}
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--surface)] px-2.5 py-1 text-xs font-bold text-brand-800 ring-1 ring-brand-100">
                    <Clock className="size-3.5" /> {tr(`تفتح ${formatOpensAt(c.opensAt, locale)}`, `Opens ${formatOpensAt(c.opensAt, locale)}`)}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <ErrorAlert error={f.error} />
          <button type="button" onClick={() => setUpcoming(null)} className="link text-sm">{tr('رجوع لتعديل الطلب', 'Back to edit the request')}</button>
        </div>
      ) : (
        <form
          id="urgent-form"
          onSubmit={(e) => {
            e.preventDefault();
            send(false);
          }}
          className="space-y-4"
          noValidate
        >
          <Alert tone="info">{tr('طلبك يوصل لين 5 شركات فاتحة الحين وقريبة منك، وكل وحدة ترد بسعرها. أنت تختار.', 'Your request reaches up to 5 open companies near you; each replies with a price and you choose.')}</Alert>
          <ErrorAlert error={f.error} />
          <TextArea label={tr('وش صاير؟', 'What happened?')} rows={3} required maxLength={2000} value={f.values.details} onChange={f.set('details')} error={f.errors.details} placeholder={tr('مثلًا: سيارتي وقفت على طريق الملك فهد قرب مخرج 5 وأحتاج سطحة', 'e.g. My car broke down on King Fahd Rd near exit 5, I need a tow truck')} />
          <ServiceQuestions service={service} value={answers} onChange={setAnswers} errors={f.errors} />
          <Picker
            label={tr('المدينة', 'City')}
            value={f.values.cityId}
            onChange={(v) => f.setValues((s) => ({ ...s, cityId: v }))}
            placeholder={tr('اختر مدينتك', 'Choose your city')}
            searchable
            options={cities.map((c) => ({ value: String(c.id), label: L(c) }))}
          />
          {f.errors.cityId && <p className="-mt-2 text-sm text-red-600">{tr('اختر المدينة', 'Choose a city')}</p>}
          <TextField label={tr('وين بالضبط؟ (اختياري)', 'Exact spot (optional)')} hint={tr('ما يطلع للشركة إلا بعد ما تقبل طلبك.', 'Only shown after a company accepts.')} maxLength={300} value={f.values.address} onChange={f.set('address')} error={f.errors.address} />
          <PhoneField label={tr('رقم جوالك', 'Your mobile')} required value={f.values.contactPhone} onChange={f.set('contactPhone')} error={f.errors.contactPhone} />
        </form>
      )}
    </Modal>
  );
}
