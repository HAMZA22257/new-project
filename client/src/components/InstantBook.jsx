import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CalendarCheck2 } from 'lucide-react';
import { Alert, Button, ErrorAlert, Modal, PageLoader, SelectField, TextField, useForm, cx } from './ui.jsx';
import PhoneField from './PhoneField.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useAuth } from '../lib/auth.jsx';
import { useCatalog } from '../lib/catalog.js';
import { useToast } from '../lib/toast.jsx';
import { get, post } from '../lib/api.js';
import { formatPrice, intl, hijriDate } from '../lib/format.js';

const SLOT = { morning: ['الصبح', 'Morning', '9–12'], afternoon: ['العصر', 'Afternoon', '1–5'], evening: ['المسا', 'Evening', '5–9'] };

/** اسم اليوم: "اليوم" / "بكرة" / "الأحد 26" */
function dayLabel(date, i, tr, locale) {
  if (i === 0) return tr('اليوم', 'Today');
  if (i === 1) return tr('بكرة', 'Tomorrow');
  const d = new Date(`${date}T12:00:00+03:00`);
  return intl('DateTimeFormat', locale === 'ar' ? 'ar-SA-u-ca-gregory-nu-latn' : 'en-GB', { weekday: 'short', day: 'numeric', timeZone: 'Asia/Riyadh' }).format(d);
}

/**
 * الحجز الفوري: سعر ثابت + يوم وفترة فاضية ← الحجز يتأكد على طول (بدون انتظار رد الشركة).
 * company من صفحة الشركة، offering + price = البند اللي اختاره العميل.
 */
export default function InstantBook({ company, offering, price, onClose, onSent, initialDetails = '' }) {
  const { tr, L, locale } = useI18n();
  const { user } = useAuth();
  const { cities } = useCatalog();
  const toast = useToast();
  const navigate = useNavigate();
  const { data, isLoading } = useQuery({ queryKey: ['instant-slots', company.slug], queryFn: () => get(`/companies/${company.slug}/instant-slots`) });
  const days = data?.days || [];
  const [date, setDate] = useState(null);
  const [time, setTime] = useState(null);
  const served = company.areas || [];
  const areaCities = cities.filter((c) => c.id === company.cityId || served.some((a) => a.cityId === c.id));
  const f = useForm({ cityId: String(company.cityId || areaCities[0]?.id || ''), district: '', address: '', contactPhone: user?.phone || '', details: initialDetails || '' });
  const day = days.find((d) => d.date === date) || null;
  const label = [offering.title, price.label].filter(Boolean).join(' — ');

  async function book() {
    const res = await f.submit((v) =>
      post('/requests/instant', {
        companyId: company.id,
        serviceId: offering.serviceId,
        priceId: price.id,
        date,
        time,
        cityId: Number(v.cityId),
        district: v.district.trim() || null,
        address: v.address.trim() || null,
        contactPhone: v.contactPhone,
        details: v.details.trim() || null,
      })
    );
    if (res?.ref) {
      toast.success(company.instantDepositPercent ? tr('حجزنا موعدك ⚡ ادفع العربون خلال ساعة عشان يتأكد', 'Slot held ⚡ pay the deposit within an hour to confirm') : tr('تم الحجز ⚡ موعدك متأكد', 'Booked ⚡ your visit is confirmed'));
      // من المساعد: يكمل في المحادثة (بطاقة الطلب) بدل صفحة الطلب
      if (onSent) {
        onClose();
        onSent(res.ref);
      } else navigate(`/account/requests/${res.ref}`);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      size="max-w-xl"
      title={tr('⚡ حجز فوري', '⚡ Instant booking')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{tr('إلغاء', 'Cancel')}</Button>
          <Button onClick={book} loading={f.submitting} disabled={!date || !time}>
            <CalendarCheck2 className="size-4.5" /> {tr(`احجز بـ ${formatPrice(price.min, locale)}`, `Book for ${formatPrice(price.min, locale)}`)}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <div className="rounded-2xl bg-brand-50 px-4 py-3">
          <p className="font-bold">{label}</p>
          <p className="text-sm text-slate-600">{company.name} · {formatPrice(price.min, locale)}</p>
        </div>
        <ErrorAlert error={f.error} />
        {isLoading ? (
          <PageLoader />
        ) : !days.length ? (
          <Alert tone="info">{tr('ما فيه مواعيد فاضية للحجز الفوري هالأيام — اطلب الخدمة بالطريقة العادية والشركة ترد عليك.', 'No free instant slots these days — send a normal request instead.')}</Alert>
        ) : (
          <>
            <div>
              <p className="label">{tr('اختر اليوم', 'Pick a day')}</p>
              <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
                {days.map((d, i) => {
                  const free = d.slots.some((s) => s.available);
                  return (
                    <button
                      key={d.date}
                      type="button"
                      disabled={!free}
                      onClick={() => { setDate(d.date); setTime(null); }}
                      className={cx('shrink-0 rounded-2xl px-4 py-2.5 text-sm font-semibold ring-1 transition disabled:opacity-40', date === d.date ? 'bg-brand-600 text-white ring-brand-600' : 'bg-[var(--surface)] ring-[var(--line)] hover:ring-brand-300')}
                    >
                      {dayLabel(d.date, i, tr, locale)}
                      {locale === 'ar' && <span className="block text-[0.6875rem] font-normal opacity-75">{hijriDate(d.date)}</span>}
                    </button>
                  );
                })}
              </div>
            </div>
            {day && (
              <div>
                <p className="label">{tr('اختر الفترة', 'Pick a time')}</p>
                <div className="grid grid-cols-3 gap-2">
                  {day.slots.map((s) => (
                    <button
                      key={s.time}
                      type="button"
                      disabled={!s.available}
                      onClick={() => setTime(s.time)}
                      className={cx('rounded-2xl px-3 py-3 text-center ring-1 transition disabled:cursor-not-allowed disabled:opacity-40', time === s.time ? 'bg-brand-600 text-white ring-brand-600' : 'bg-[var(--surface)] ring-[var(--line)] hover:ring-brand-300')}
                    >
                      <span className="block font-bold">{tr(SLOT[s.time][0], SLOT[s.time][1])}</span>
                      <span className="block text-xs opacity-80" dir="ltr">{s.available ? SLOT[s.time][2] : tr('محجوز', 'Booked')}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
            {date && time && (
              <div className="grid gap-4 sm:grid-cols-2">
                <SelectField searchable label={tr('المدينة', 'City')} value={f.values.cityId} onChange={f.set('cityId')} error={f.errors.cityId}>
                  {areaCities.map((c) => <option key={c.id} value={c.id}>{L(c)}</option>)}
                </SelectField>
                <TextField label={tr('الحي', 'District')} value={f.values.district} onChange={f.set('district')} error={f.errors.district} maxLength={80} />
                <TextField className="sm:col-span-2" label={tr('العنوان التفصيلي', 'Detailed address')} value={f.values.address} onChange={f.set('address')} error={f.errors.address} maxLength={300} />
                <PhoneField className="sm:col-span-2" label={tr('رقم جوالك', 'Your mobile')} required value={f.values.contactPhone} onChange={f.set('contactPhone')} error={f.errors.contactPhone} />
                <p className="rounded-2xl bg-slate-50 px-4 py-3 text-sm text-slate-600 sm:col-span-2">
                  {tr('الإلغاء مجاني لين قبل الموعد بـ 24 ساعة. بعدها يعتبر إلغاء متأخر، و3 إلغاءات متأخرة توقف الحجز الفوري عن حسابك 30 يوم.', 'Free cancellation until 24 hours before the visit. Later cancellations count as late — 3 of them pause instant booking on your account for 30 days.')}
                </p>
                <TextField className="sm:col-span-2" label={tr('ملاحظة للفني (اختياري)', 'Note for the technician (optional)')} value={f.values.details} onChange={f.set('details')} error={f.errors.details} maxLength={500} />
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
