import { Suspense, useState } from 'react';
import { Routes, Route, Navigate, Link, useNavigate, useLocation } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  LayoutDashboard, Package, ShieldCheck, ClipboardList, Tags, Image, Building2, Clock, BadgeCheck, Star, Eye, PhoneCall, MessageCircle, Heart, FileCheck2, Search, Send, Globe, CreditCard, Store, Check, ArrowLeft, ArrowRight, CalendarDays, Gauge, HardHat, Contact, Megaphone, MessageCircleQuestion,
} from 'lucide-react';
import { BarChart, CompanyStatus, DashboardShell, ProgressRing, Sparkline } from '../../components/Dashboard.jsx';
import { CountUp } from '../../components/Motion.jsx';
import RequestDetail from '../../components/RequestDetail.jsx';
import CompanyCard from '../../components/CompanyCard.jsx';
import { Alert, Button, ErrorAlert, PageLoader, Segmented, SelectField, StatCard, TextField, useForm, cx } from '../../components/ui.jsx';
import PhoneField from '../../components/PhoneField.jsx';
import { CompanyRequests, CompanyReviews } from './CompanyInbox.jsx';
import { storedReferral } from '../../lib/referral.js';
import LiveCelebration from '../../components/LiveCelebration.jsx';
import NotFound from '../NotFound.jsx';
import { useI18n } from '../../lib/i18n.jsx';
import { useAuth } from '../../lib/auth.jsx';
import { useCatalog } from '../../lib/catalog.js';
import { useToast } from '../../lib/toast.jsx';
import { get, post, upload } from '../../lib/api.js';
import { errorMessage } from '../../lib/messages.js';
import { arPlural, formatDate, formatNumber, formatPrice } from '../../lib/format.js';
import { usePageTitle } from '../../lib/usePageTitle.js';
import { ScoreBreakdown, ScoreTips } from '../../components/FazaaScore.jsx';
import { page, usePreload } from '../../lib/lazyPage.jsx';

// صفحات لوحة الشركة تتحمّل وقت فتحها بس (أول فتح للوحة أسرع على الجوال)
// صفحات اللوحة: تتحمّل بالدور في الخلفية أول ما تفتح اللوحة، والتنقل بينها فوري (lib/lazyPage.jsx)
const loadContent = () => import('./CompanyContent.jsx');
const loadEdit = () => import('./CompanyEdit.jsx');
const loadCalendar = () => import('./CompanyCalendar.jsx');
const loadPerformance = () => import('./CompanyPerformance.jsx');
const loadTeam = () => import('./CompanyTeam.jsx');
const loadParts = () => import('./CompanyParts.jsx');
const loadCustomers = () => import('./CompanyCustomers.jsx');
const loadGrow = () => import('./CompanyGrow.jsx');
const loadBilling = () => import('./CompanyBilling.jsx');
const PANEL_PAGES = [loadContent, loadEdit, loadCalendar, loadPerformance, loadCustomers, loadTeam, loadGrow, loadBilling];
const Offerings = page(loadContent, 'Offerings');
const loadJobs = () => import('./CompanyJobs.jsx');
const JobsBoard = page(loadJobs, 'JobsBoard');
const CompanyJobPage = page(loadJobs, 'CompanyJobPage');
const Gallery = page(loadContent, 'Gallery');
const CompanyProfile = page(loadEdit, 'CompanyProfile');
const HoursAreas = page(loadEdit, 'HoursAreas');
const Verification = page(loadEdit, 'Verification');
const CompanyCalendar = page(loadCalendar);
const CompanyPerformance = page(loadPerformance);
const CompanyTeam = page(loadTeam);
const CompanyParts = page(loadParts);
const CompanyCustomers = page(loadCustomers);
const CompanyGrow = page(loadGrow);
const CompanyBilling = page(loadBilling);

export function useMyCompany() {
  return useQuery({ queryKey: ['my-company'], queryFn: () => get('/company') });
}

/** «هذا السجل لي»: السجل مسجّل باسم شركة ثانية — صاحبه يرفع مستند السجل والإدارة تقرر */
function CrDispute({ crNumber, onSent }) {
  const { tr, locale } = useI18n();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  async function send(e) {
    e.preventDefault();
    if (!file) return toast.error(tr('ارفع صورة أو PDF للسجل التجاري', 'Upload a photo or PDF of the CR'));
    setBusy(true);
    try {
      const form = new FormData();
      form.append('crNumber', crNumber.trim());
      if (note.trim()) form.append('note', note.trim());
      form.append('file', file);
      await upload('/company/cr-dispute', form);
      onSent(crNumber.trim());
    } catch (err) {
      toast.error(errorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="rounded-2xl bg-amber-50 p-4 ring-1 ring-amber-200">
      <p className="text-[0.9375rem] text-amber-900">{tr('السجل هذا مسجّل باسم حساب ثاني. إذا هو سجل منشأتك فعلًا، أثبت ملكيتك وترجع لك.', 'This CR is registered to another account. If it really is your business, prove it and it comes back to you.')}</p>
      {!open ? (
        <Button size="sm" variant="secondary" className="mt-3" onClick={() => setOpen(true)}>{tr('هذا السجل لي', 'This CR is mine')}</Button>
      ) : (
        <div className="mt-3 space-y-3">
          <label className="block text-sm font-semibold text-slate-700">
            {tr('صورة السجل التجاري أو ملف PDF منه', 'Photo or PDF of the CR')}
            <input type="file" accept="application/pdf,image/*" className="mt-1 block w-full text-sm" onChange={(e) => setFile(e.target.files?.[0] || null)} />
          </label>
          <TextField label={tr('ملاحظة للإدارة (اختياري)', 'Note for the team (optional)')} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
          <Button size="sm" loading={busy} onClick={send}>{tr('أرسل للمراجعة', 'Send for review')}</Button>
        </div>
      )}
    </div>
  );
}

// ——— تسجيل الشركة لأول مرة ———
function Onboarding() {
  const { tr, L } = useI18n();
  const { user, refresh } = useAuth();
  const { cities } = useCatalog();
  const qc = useQueryClient();
  const navigate = useNavigate();
  usePageTitle(tr('تسجيل الشركة', 'Register company'));
  const [step, setStep] = useState(1);
  const [lookup, setLookup] = useState(null);
  const [claimed, setClaimed] = useState('');
  // منشأة بسجل تجاري، أو فني مستقل (بدون سجل — يتوثق برقم جواله)
  const [kind, setKind] = useState(user.businessKind === 'individual' ? 'individual' : 'business');
  const individual = kind === 'individual';
  const f = useForm({ crNumber: '', legalName: '', name: '', cityId: '', phone: '', freelanceDoc: '' });
  const claimDone = !!claimed && claimed === f.values.crNumber.trim();
  // الاسم المسجّل في وزارة التجارة (يرجع مع خطأ عدم التطابق) — نعرضه ليختاره المستخدم بضغطة

  // الخطوة 1: رقم السجل + اسم المنشأة كما في السجل — الخادم يطابقهما مع بيانات وزارة التجارة
  async function checkCr(e) {
    e.preventDefault();
    const res = await f.submit((v) => post('/company/cr-lookup', { crNumber: v.crNumber.trim(), legalName: v.legalName.trim() }));
    if (!res) return;
    setLookup(res.result);
    f.setValues((s) => ({ ...s, name: s.name || res.result.legalName || s.legalName }));
    setStep(2);
  }

  async function create(e) {
    e.preventDefault();
    const res = await f.submit((v) =>
      post(
        '/company',
        individual
          ? { kind: 'individual', name: v.name, cityId: Number(v.cityId), phone: v.phone, freelanceDoc: v.freelanceDoc.trim() || null, referralCode: storedReferral() || undefined }
          : { ...v, kind: 'business', freelanceDoc: undefined, crNumber: v.crNumber.trim(), legalName: v.legalName.trim(), cityId: Number(v.cityId), referralCode: storedReferral() || undefined }
      )
    );
    if (res?.company) {
      qc.setQueryData(['my-company'], { company: res.company, completeness: res.completeness, integrations: {} });
      qc.invalidateQueries({ queryKey: ['my-company'] });
      refresh();
      navigate('/company', { replace: true });
    }
  }

  if (!user.emailVerified) {
    return (
      <div className="container-page max-w-2xl py-10">
        <Alert tone="warning" title={tr('أكّد إيميلك أول', 'Verify your email first')}>
          {tr('أرسلنا رابط التأكيد على إيميلك. بعد ما تضغطه ارجع لهذي الصفحة وسجّل شركتك.', 'Confirm your email first (we sent you a code and a link), then come back here to register your company.')}
        </Alert>
      </div>
    );
  }

  // معاينة حية: بطاقة شركتك مثل ما بيشوفها العملاء في قسم الشركات — تتعبى وأنت تكتب
  const preview = {
    id: 0,
    slug: 'preview',
    name: f.values.name || f.values.legalName || (individual ? tr('اسمك أو اسم شغلك', 'Your name') : tr('اسم شركتك', 'Your company')),
    kind,
    crNumber: individual ? null : f.values.crNumber || '700XXXXXXX',
    crVerified: !!lookup?.verified,
    cityId: Number(f.values.cityId) || null,
    description: tr('هنا يطلع وصف شركتك وخدماتها — تكتبه بعد التسجيل من بيانات الشركة.', 'Your company description appears here — you’ll add it after signing up.'),
    rating: 0,
    ratingCount: 0,
    services: [],
    phone: f.values.phone || null,
  };

  return (
    <div className="container-page grid max-w-5xl gap-8 py-10 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start">
      <div className="min-w-0">
      <h1 className="text-3xl font-bold">{individual ? tr('سجّل كفني مستقل في فزعة', 'Join Fazaa as an independent technician') : tr('سجّل شركتك في فزعة', 'Register your company')}</h1>
      <p className="mt-2 text-slate-600">
        {individual
          ? tr('شغّال لحالك؟ ما تحتاج سجل تجاري: اكتب بياناتك، ووثّق رقم جوالك برسالة واتساب وحدة، وأول ما يكتمل ملفك تطلع للعملاء على طول.', 'Working on your own? No CR needed: add your details, verify your mobile with one WhatsApp message, and you go live as soon as your profile is complete.')
          : tr('خطوتين بس: نطابق سجلك التجاري مع وزارة التجارة تلقائيًا، وأول ما يكتمل ملفك تطلع شركتك للعملاء على طول.', 'Two quick steps: we match your CR with the Ministry of Commerce automatically, and your company goes live as soon as your profile is complete.')}
      </p>
      <div className="mt-4">
        <Segmented
          value={kind}
          onChange={(v) => {
            setKind(v);
            setStep(1);
            f.setErrors({});
          }}
          options={[
            { value: 'business', label: tr('منشأة بسجل تجاري', 'Business with a CR') },
            { value: 'individual', label: tr('فني مستقل (بدون سجل)', 'Independent technician (no CR)') },
          ]}
        />
      </div>
      <ol className="mt-6 flex items-center gap-3" aria-label={tr('خطوات التسجيل', 'Sign-up steps')}>
        {(individual
          ? [tr('بياناتك', 'Your details'), tr('توثيق جوالك', 'Verify your mobile'), tr('ملفك وخدماتك', 'Profile & services')]
          : [tr('السجل التجاري', 'Commercial registration'), tr('البيانات الأساسية', 'Basic details'), tr('ملفك وخدماتك', 'Profile & services')]
        ).map((label, i) => {
          const done = step > i + 1;
          const current = step === i + 1;
          return (
            <li key={label} className="flex min-w-0 flex-1 items-center gap-2">
              <span className={cx('flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-bold transition', done ? 'bg-brand-500 text-white' : current ? 'bg-brand-600 text-white ring-4 ring-brand-100' : 'bg-slate-100 text-slate-500')} aria-current={current ? 'step' : undefined}>
                {done ? <Check className="size-4" strokeWidth={3} /> : i + 1}
              </span>
              <span className={cx('truncate text-sm font-semibold', current ? 'text-brand-800' : done ? 'text-slate-700' : 'text-slate-500')}>{label}</span>
              {i < 2 && <span className={cx('hidden h-0.5 flex-1 rounded-full sm:block', done ? 'bg-brand-400' : 'bg-slate-200')} aria-hidden="true" />}
            </li>
          );
        })}
      </ol>

      {individual ? (
        <form onSubmit={create} className="panel mt-6 space-y-5 p-6 sm:p-7" noValidate>
          <Alert tone="info" title={tr('توثيقك برقم جوالك', 'You’re verified by your mobile')}>
            {tr('بعد ما تسوي ملفك، وثّق رقم جوالك برسالة واتساب وحدة من صفحة "التوثيق". العملاء يشوفون عندك شارة "فني مستقل · جوال موثّق".', 'After creating your profile, verify your mobile with one WhatsApp message from the Verification page. Customers will see an “Independent technician · verified mobile” badge.')}
          </Alert>
          <ErrorAlert error={f.error} />
          <TextField label={tr('اسمك أو اسم شغلك مثل ما بيطلع للعملاء', 'Your name or trade name (shown to customers)')} required maxLength={100} value={f.values.name} onChange={f.set('name')} error={f.errors.name} hint={tr('مثال: أبو فهد للسباكة، أو محمد — فني تكييف.', 'e.g. Abu Fahd Plumbing, or Mohammed — AC technician.')} autoFocus />
          <SelectField searchable label={tr('مدينتك', 'Your city')} required value={f.values.cityId} onChange={f.set('cityId')} error={f.errors.cityId}>
            <option value="">{tr('اختر المدينة', 'Choose a city')}</option>
            {cities.map((c) => <option key={c.id} value={c.id}>{L(c)}</option>)}
          </SelectField>
          <PhoneField label={tr('رقم جوالك', 'Your mobile')} required value={f.values.phone} onChange={f.set('phone')} error={f.errors.phone} hint={tr('لازم يكون جوال عليه واتساب — هو اللي يوثّقك.', 'Must be a mobile with WhatsApp — it is how you get verified.')} />
          <TextField
            label={tr('رقم وثيقة العمل الحر (اختياري)', 'Freelance document number (optional)')}
            dir="ltr"
            maxLength={30}
            value={f.values.freelanceDoc}
            onChange={f.set('freelanceDoc')}
            error={f.errors.freelanceDoc}
            hint={tr('لو عندك وثيقة من منصة العمل الحر، اكتب رقمها — تطلع في صفحتك وتزيد ثقة العملاء.', 'If you have a document from the Freelance platform, add its number — it shows on your page.')}
          />
          <Button type="submit" size="lg" loading={f.submitting} className="w-full">{tr('سوّ ملفي', 'Create my profile')}</Button>
        </form>
      ) : step === 1 ? (
        <form onSubmit={checkCr} className="panel mt-6 space-y-5 p-6 sm:p-7" noValidate>
          <div className="flex gap-3">
            <FileCheck2 className="size-8 shrink-0 text-brand-600" />
            <p className="text-slate-700">{tr('اكتب رقم السجل التجاري واسم المنشأة مثل ما هو مكتوب في السجل. نطابقهم مع بيانات وزارة التجارة على طول، وإذا تطابقوا انتهى التوثيق.', 'Enter your CR number and the business name exactly as registered. We match them with Ministry of Commerce data instantly — if they match, you’re verified.')}</p>
          </div>
          <ErrorAlert error={claimDone ? null : f.error} />
          <TextField label={tr('رقم السجل التجاري', 'CR number')} inputMode="numeric" dir="ltr" maxLength={10} placeholder="700XXXXXXX" value={f.values.crNumber} onChange={f.set('crNumber')} error={claimDone ? undefined : f.errors.crNumber} autoFocus />
          <TextField
            label={tr('اسم المنشأة كما في السجل التجاري', 'Business name as registered')}
            maxLength={150}
            value={f.values.legalName}
            onChange={f.set('legalName')}
            error={f.errors.legalName}
            hint={tr('مثال: مؤسسة البرودة المثالية للمقاولات', 'e.g. Al-Buroda Contracting Est.')}
          />
          {claimDone ? (
            <Alert tone="success">{tr('وصلنا مستندك ✅ الإدارة بتراجعه، ولو ثبت إن السجل لك يوصلك إشعار وإيميل وتكمّل تسجيلك فيه.', 'We received your document ✅ The team will review it. If the CR is yours you will get a notification and email to continue.')}</Alert>
          ) : (
            (f.errors.crNumber === 'cr_taken' || f.error?.code === 'cr_taken') && <CrDispute crNumber={f.values.crNumber} onSent={setClaimed} />
          )}
          <Button type="submit" size="lg" loading={f.submitting} className="w-full"><Search className="size-5" /> {tr('طابق مع وزارة التجارة', 'Match with the Ministry')}</Button>
        </form>
      ) : (
        <form onSubmit={create} className="panel mt-6 space-y-5 p-6 sm:p-7" noValidate>
          {lookup?.verified ? (
            <Alert tone="success" title={tr('تطابق سجلك مع وزارة التجارة — شركتك موثّقة', 'Your CR matches the Ministry of Commerce — you’re verified')}>
              <p>{lookup.legalName}</p>
              {lookup.status && <p className="text-sm">{tr('الحالة: ', 'Status: ')}{lookup.status}</p>}
              {lookup.activities?.length > 0 && <p className="text-sm">{tr('النشاط: ', 'Activity: ')}{lookup.activities.slice(0, 2).join(tr('، ', ', '))}</p>}
            </Alert>
          ) : (
            <Alert tone="info" title={tr('بنطابق سجلك تلقائيًا', 'We’ll match your CR automatically')}>
              {tr('الربط مع وزارة التجارة مو متاح هالحين. كمّل ملفك عادي، وأول ما يتوفر الربط نطابق السجل والاسم وننشر شركتك تلقائيًا — ما تحتاج تسوي شي.', 'The Ministry of Commerce link isn’t available right now. Finish your profile; as soon as it’s back we match your CR and publish your company automatically.')}
            </Alert>
          )}
          <ErrorAlert error={f.error} />
          <TextField label={tr('اسم الشركة مثل ما بيطلع للعملاء', 'Company name (shown to customers)')} required maxLength={100} value={f.values.name} onChange={f.set('name')} error={f.errors.name} hint={tr('ممكن يكون اسمك التجاري المعروف عند العملاء.', 'Can be the brand name your customers know.')} />
          <SelectField searchable label={tr('المدينة الرئيسية', 'Main city')} required value={f.values.cityId} onChange={f.set('cityId')} error={f.errors.cityId}>
            <option value="">{tr('اختر المدينة', 'Choose a city')}</option>
            {cities.map((c) => <option key={c.id} value={c.id}>{L(c)}</option>)}
          </SelectField>
          <PhoneField
            label={tr('رقم التواصل', 'Contact number')}
            required
            value={f.values.phone}
            onChange={f.set('phone')}
            error={f.errors.phone}
            hint={tr('السعودية (+966) افتراضيًا — غيّر كود الدولة لو رقمك من دولة ثانية. رقم الجوال يتوثّق برسالة واتساب وحدة، وتقدر بعد تستخدم رقم أرضي أو 920.', 'Saudi Arabia (+966) by default — change the country code if your number is from another country. A mobile number is verified with one WhatsApp message; landlines and 920 numbers work too.')}
          />
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => setStep(1)}>{tr('رجوع', 'Back')}</Button>
            <Button type="submit" size="lg" loading={f.submitting} className="flex-1">{tr('سوّ ملف الشركة', 'Create company profile')}</Button>
          </div>
        </form>
      )}
      </div>

      <aside className="lg:sticky lg:top-28" aria-label={tr('معاينة بطاقة شركتك', 'Your card preview')}>
        <p className="mb-2 flex items-center gap-2 text-sm font-bold text-slate-500"><Eye className="size-4" /> {tr('كذا بتطلع شركتك للعملاء', 'How customers will see you')}</p>
        <div className="pointer-events-none select-none" aria-hidden="true">
          <CompanyCard company={preview} />
        </div>
        <p className="mt-3 text-xs leading-relaxed text-slate-500">{tr('الصور والتفاصيل الكاملة تطلع في صفحة شركتك لما يضغط العميل على البطاقة.', 'Photos and full details appear on your page when a customer opens the card.')}</p>
      </aside>
    </div>
  );
}

// ——— الصفحة الرئيسية للوحة الشركة ———
const STEP_LABELS = (tr, individual = false) => ({
  name: individual ? tr('اسمك أو اسم شغلك', 'Your name or trade name') : tr('اسم الشركة', 'Company name'),
  crDocument: tr('ارفع وثيقة السجل التجاري (PDF أو صورة)', 'Upload your CR document (PDF or image)'),
  phoneVerified: tr('وثّق رقم جوالك (رسالة واتساب وحدة)', 'Verify your mobile (one WhatsApp message)'),
  logo: individual ? tr('أضف صورتك أو شعارك', 'Add your photo or logo') : tr('أضف شعار الشركة', 'Add your logo'),
  city: tr('اختر المدينة', 'Choose your city'),
  phone: tr('رقم التواصل', 'Contact number'),
  description: individual ? tr('اكتب نبذة عنك وعن شغلك (30 حرف على الأقل)', 'Write about you and your work (30+ characters)') : tr('اكتب وصف الشركة (30 حرف على الأقل)', 'Write a description (30+ characters)'),
  offerings: tr('أضف خدمة وحدة على الأقل مع سعرها', 'Add at least one service with a price'),
  hours: tr('حدد أوقات الدوام', 'Set your working hours'),
  areas: tr('حدد مناطق الخدمة', 'Choose your service areas'),
});
const STEP_LINKS = {
  crDocument: '/company/verification',
  phoneVerified: '/company/verification',
  description: '/company/profile',
  offerings: '/company/offerings',
  hours: '/company/hours',
  areas: '/company/hours',
  logo: '/company/profile',
  phone: '/company/profile',
  city: '/company/profile',
};

function StatusPanel({ company, completeness }) {
  const { tr, locale, isRtl } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const [sending, setSending] = useState(false);
  const individual = company.kind === 'individual';
  const labels = STEP_LABELS(tr, individual);
  const Arrow = isRtl ? ArrowLeft : ArrowRight;

  async function submit() {
    setSending(true);
    try {
      const res = await post('/company/submit');
      qc.invalidateQueries({ queryKey: ['my-company'] });
      toast.success(
        res?.published
          ? individual
            ? tr('صرت ظاهر للعملاء.', 'You are now live.')
            : tr('شركتك صارت ظاهرة للعملاء.', 'Your company is now live.')
          : individual
            ? tr('استلمنا ملفك. أول ما يتوثّق جوالك تطلع للعملاء تلقائيًا.', 'Received. You go live automatically once your mobile is verified.')
            : tr('استلمنا ملفك. أول ما يتطابق سجلك مع وزارة التجارة تطلع شركتك تلقائيًا.', 'Received. Your company goes live automatically once your CR is matched.')
      );
    } catch (err) {
      toast.error(errorMessage(err, locale));
    } finally {
      setSending(false);
    }
  }

  if (company.status === 'verified') {
    return (
      <div className="flex flex-wrap items-center gap-4 rounded-[22px] bg-emerald-50 p-4 ring-1 ring-emerald-200 sm:p-5">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white"><BadgeCheck className="size-5.5" /></span>
        <div className="min-w-[14rem] flex-1">
          <p className="font-bold text-emerald-900">{individual ? tr('حسابك موثّق وتطلع للعملاء', 'You are verified and live') : tr('شركتك موثّقة وتطلع للعملاء', 'Your company is verified and live')}</p>
          <p className="text-sm text-emerald-800/80">{tr('خلّ أسعارك وأوقات دوامك محدّثة، ورد على الطلبات بسرعة عشان تجيك تقييمات أحسن.', 'Keep your prices and hours up to date and reply quickly — it leads to better reviews.')}</p>
        </div>
        <Button variant="secondary" size="sm" to={`/companies/${company.slug}`}><Globe className="size-4" /> {tr('شوف صفحتي العامة', 'View public page')}</Button>
      </div>
    );
  }
  if (company.status === 'submitted' || company.status === 'under_review') {
    return (
      <Alert tone="info" title={tr('بنطابق سجلك التجاري تلقائيًا', 'Matching your CR automatically')}>
        {individual
          ? tr('أول ما يتوثّق رقم جوالك تطلع للعملاء، ويوصلك إشعار. وثّقه من صفحة التوثيق برسالة واتساب وحدة.', 'As soon as your mobile is verified you go live and get a notification. Verify it from the Verification page with one WhatsApp message.')
          : tr('أول ما يتطابق رقم السجل واسم المنشأة مع بيانات وزارة التجارة تطلع شركتك للعملاء، ويوصلك إشعار. ما تحتاج تسوي شي، وتقدر تكمّل تحسين ملفك.', 'As soon as your CR number and business name match Ministry of Commerce data, your company goes live and you get a notification. Nothing else to do.')}
      </Alert>
    );
  }
  if (company.status === 'suspended') {
    return <Alert tone="error" title={tr('صفحة شركتك معلّقة', 'Company suspended')}>{company.statusReason || tr('كلّمنا عشان تعرف التفاصيل.', 'Contact us for details.')}</Alert>;
  }

  const entries = Object.entries(completeness.checks);
  const done = entries.filter(([, ok]) => ok).length;
  const nextKey = entries.find(([, ok]) => !ok)?.[0];
  return (
    <section className="panel p-5 sm:p-7">
      {company.status === 'rejected' && (
        <Alert tone="warning" className="mb-5" title={tr('ملفك يحتاج تعديلات', 'Changes needed')}>
          {company.statusReason}
        </Alert>
      )}
      <div className="flex flex-wrap items-center gap-5">
        <ProgressRing value={(done / entries.length) * 100} label={tr(`اكتمل ${done} من ${entries.length}`, `${done} of ${entries.length} done`)} />
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-bold">{individual ? tr('كمّل ملفك وانشره', 'Complete your profile and go live') : tr('كمّل ملف شركتك وانشره', 'Complete your profile and go live')}</h2>
          <p className="mt-1 text-[0.9375rem] text-slate-600">
            {completeness.ready
              ? tr('ملفك جاهز! انشره وتطلع شركتك للعملاء على طول.', 'Your profile is ready — publish it and go live right away.')
              : tr(`باقي ${entries.length - done} ${entries.length - done === 1 ? 'خطوة' : 'خطوات'} — كل خطوة تاخذ دقيقة.`, `${entries.length - done} steps left — each takes about a minute.`)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button onClick={submit} loading={sending} disabled={!completeness.ready}><Send className="size-4.5" /> {individual ? tr('انشر ملفي', 'Publish') : tr('انشر شركتك', 'Publish')}</Button>
          <Button variant="secondary" to={`/companies/${company.slug}`}><Eye className="size-4.5" /> {tr('عاين الصفحة', 'Preview page')}</Button>
        </div>
      </div>
      <ol className="mt-6 grid gap-2 sm:grid-cols-2">
        {entries.map(([k, ok], i) => (
          <li key={k}>
            <Link
              to={STEP_LINKS[k] || '/company/profile'}
              className={cx(
                'group flex items-center gap-3 rounded-2xl px-3.5 py-3 text-[0.9375rem] transition',
                ok ? 'text-slate-500' : k === nextKey ? 'bg-brand-50 font-semibold text-brand-900 ring-1 ring-brand-200' : 'bg-slate-50 text-slate-800 hover:bg-slate-100'
              )}
            >
              <span className={cx('flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-bold tabular-nums', ok ? 'bg-emerald-100 text-emerald-700' : k === nextKey ? 'bg-brand-600 text-white' : 'bg-white text-slate-500 ring-1 ring-slate-200')}>
                {ok ? <Check className="size-4" strokeWidth={3} /> : i + 1}
              </span>
              <span className={cx('flex-1', ok && 'line-through decoration-slate-300')}>{labels[k]}</span>
              {!ok && <Arrow className="size-4 opacity-0 transition group-hover:opacity-100" />}
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** بطاقة رقم مع خط اتجاه آخر 30 يوم */
function KpiCard({ icon: IconC, label, value, series, hint }) {
  const { locale } = useI18n();
  return (
    <div className="panel spot relative isolate flex flex-col overflow-hidden p-4 sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium text-slate-600">{label}</span>
        <span className="flex size-9 items-center justify-center rounded-xl bg-brand-50 text-brand-700"><IconC className="size-4.5" /></span>
      </div>
      <p className="mt-2 text-[1.75rem] font-extrabold leading-none tabular-nums text-ink-700">
        {typeof value === 'number' ? <CountUp value={value} locale={locale} /> : value}
      </p>
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
      {series && <Sparkline values={series} className="-mx-1 mt-3 h-10 w-[calc(100%+0.5rem)]" />}
    </div>
  );
}

/** تنبيه لطيف لأصحاب الشركات: حسابهم فيه بيانات عملاء وفلوس، فالتحقق بخطوتين يستاهل دقيقة */
function TwoStepNudge() {
  const { tr } = useI18n();
  const { user } = useAuth();
  const [hidden, setHidden] = useState(() => {
    try {
      return localStorage.getItem('fazaa_2fa_nudge') === 'off';
    } catch {
      return false;
    }
  });
  if (user?.totpEnabled || hidden) return null;
  const later = () => {
    setHidden(true);
    try {
      localStorage.setItem('fazaa_2fa_nudge', 'off');
    } catch {
      // التخزين مقفول: يظهر التنبيه مرة ثانية بس
    }
  };
  return (
    <div className="panel flex flex-wrap items-center gap-4 p-4 sm:p-5">
      <span className="service-icon tone-1 shrink-0"><ShieldCheck className="size-5" aria-hidden="true" /></span>
      <div className="min-w-[14rem] flex-1">
        <p className="font-bold">{tr('احمِ حساب شركتك', 'Protect your company account')}</p>
        <p className="text-sm text-slate-600">{tr('فعّل التحقق بخطوتين: حتى لو أحد عرف كلمة مرورك أو دخل إيميلك، ما يقدر يفتح حسابك بدون الرمز من جوالك. تاخذ دقيقة.', 'Turn on two-step verification: even with your password or email, nobody can open your account without the code on your phone. It takes a minute.')}</p>
      </div>
      <div className="flex gap-2">
        <Button size="sm" to="/account/security">{tr('فعّلها الحين', 'Turn it on')}</Button>
        <Button size="sm" variant="ghost" onClick={later}>{tr('لاحقًا', 'Later')}</Button>
      </div>
    </div>
  );
}

function CompanyHome({ data }) {
  const { tr, locale } = useI18n();
  usePageTitle(data.company?.kind === 'individual' ? tr('لوحتي', 'My dashboard') : tr('لوحة الشركة', 'Company dashboard'));
  const { data: stats } = useQuery({ queryKey: ['company-stats'], queryFn: () => get('/company/stats?days=30') });
  const { data: billing } = useQuery({ queryKey: ['company-billing'], queryFn: () => get('/company/billing') });
  const c = data.company;
  const reqs = stats?.requests || {};
  const totalReq = Object.values(reqs).reduce((a, b) => a + b, 0);
  const series = stats?.series || [];
  const isPro = billing?.billing?.plan === 'pro';
  const monthly = billing?.plans?.find((p) => p.tier === 'pro' && p.billingPeriod === 'monthly');
  const actions = [
    [Tags, tr('أضف خدمة وسعرها', 'Add a service'), '/company/offerings'],
    [Image, tr('ارفع صور شغلك', 'Upload work photos'), '/company/gallery'],
    [Clock, tr('عدّل أوقات الدوام', 'Edit working hours'), '/company/hours'],
    [Globe, tr('شوف صفحتي العامة', 'View my public page'), `/companies/${c.slug}`],
  ];

  return (
    <div className="space-y-6">
      <StatusPanel company={c} completeness={data.completeness} />
      <TwoStepNudge />
      <LiveCelebration company={c} />
      {/* درجة فزعة + نصايح ترفعها (تطلع بعد أول حساب للدرجة) */}
      <ScoreBreakdown score={c.fazaaScore} parts={c.fazaaScoreParts}>
        <h3 className="mb-2 mt-5 font-bold">{tr('كيف ترفع درجتك؟', 'How to raise your score')}</h3>
        <ScoreTips parts={c.fazaaScoreParts} />
      </ScoreBreakdown>

      <div>
        <div className="mb-3 flex items-baseline justify-between">
          <h2 className="font-bold text-slate-800">{tr('آخر 30 يوم', 'Last 30 days')}</h2>
          {reqs.new > 0 && <Link to="/company/requests" className="link text-sm">{tr(`عندك ${arPlural(reqs.new, { one: 'طلب جديد', two: 'طلبين جداد', few: 'طلبات جديدة', many: 'طلب جديد' }, locale)}`, `${reqs.new} new requests`)}</Link>}
        </div>
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          <KpiCard icon={Eye} label={tr('زيارات الصفحة', 'Page views')} value={stats?.totals.view ?? 0} series={series.map((d) => d.view)} />
          <KpiCard icon={PhoneCall} label={tr('ضغطات الاتصال', 'Call clicks')} value={stats?.totals.call ?? 0} series={series.map((d) => d.call)} />
          <KpiCard icon={MessageCircle} label={tr('ضغطات واتساب', 'WhatsApp clicks')} value={stats?.totals.whatsapp ?? 0} series={series.map((d) => d.whatsapp)} />
          <KpiCard icon={ClipboardList} label={tr('الطلبات', 'Requests')} value={totalReq} hint={reqs.new ? tr(`${reqs.new} جديد`, `${reqs.new} new`) : undefined} />
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <StatCard label={tr('مرات الحفظ', 'Saves')} value={formatNumber(stats?.favorites ?? 0, locale)} icon={Heart} />
          <StatCard label={tr('متوسط التقييم', 'Avg. rating')} value={c.ratingCount ? `${formatNumber(c.rating, locale)} / 5` : '—'} icon={Star} hint={tr(arPlural(c.ratingCount, { one: 'تقييم واحد', two: 'تقييمين', few: 'تقييمات', many: 'تقييم' }, locale), `${c.ratingCount} reviews`)} />
        </div>
      </div>

      {stats && (
        <div className="panel grid gap-6 p-5 sm:p-6 md:grid-cols-2">
          <BarChart data={series} valueKey="view" label={tr('الزيارات اليومية', 'Daily views')} />
          <BarChart data={series.map((d) => ({ ...d, contact: d.call + d.whatsapp }))} valueKey="contact" label={tr('ضغطات التواصل اليومية', 'Daily contact clicks')} />
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[1.3fr_1fr]">
        <section className="panel p-5 sm:p-6">
          <h2 className="mb-3 font-bold text-slate-800">{tr('اختصارات', 'Shortcuts')}</h2>
          <ul className="grid gap-2 sm:grid-cols-2">
            {actions.map(([IconC, label, to]) => (
              <li key={to}>
                <Link to={to} className="spot relative isolate flex items-center gap-3 rounded-2xl border border-[var(--line)] p-3.5 font-semibold text-slate-800 transition hover:-translate-y-0.5 hover:border-brand-300">
                  <span className="service-icon size-10!"><IconC className="size-[18px]" /></span>
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </section>
        {billing && (
          isPro ? (
            <section className="plan-pro flex flex-col rounded-[28px] p-5 sm:p-6">
              <p className="flex items-center gap-2 font-bold text-slate-900"><MessageCircle className="size-5 text-accent-500" /> {tr('أنت مشترك في Pro', 'You’re on Pro')}</p>
              {billing.billing.expiresAt && <p className="mt-1 text-sm text-slate-600">{tr(`فعّال لين ${formatDate(billing.billing.expiresAt, locale)}`, `Active until ${formatDate(billing.billing.expiresAt, locale)}`)}</p>}
              <Button variant="secondary" size="sm" to="/company/billing" className="mt-auto self-start">{tr('إدارة الاشتراك', 'Manage subscription')}</Button>
            </section>
          ) : (
            <section className="deep relative flex flex-col overflow-hidden rounded-[28px] p-5 sm:p-6">
              <div className="deep-lines" aria-hidden="true" />
              <p className="relative flex items-center gap-2 font-bold"><MessageCircle className="size-5 text-[var(--sun)]" /> {tr('طلّع شركتك قدام أكثر', 'Get seen by more customers')}</p>
              <p className="relative mt-1.5 text-sm text-white/75">{tr('مع Pro: ظهور في الشركات المميزة، صور وخدمات بلا حدود، وروابط موقعك.', 'With Pro: a Featured spot, unlimited photos & services, and your website links.')}</p>
              {monthly && <p className="relative mt-3 text-2xl font-extrabold tabular-nums">{formatPrice(monthly.price, locale)} <span className="text-sm font-medium text-white/60">{tr('/ شهر', '/ month')}</span></p>}
              <Button variant="white" size="sm" to="/company/billing" className="relative mt-4 self-start">{tr('شوف الباقات', 'See plans')}</Button>
            </section>
          )
        )}
      </div>
      <p className="text-sm text-slate-500">{tr('نحسب الزائر مرة وحدة في اليوم لكل نوع تفاعل، وزياراتك أنت لصفحتك ما تنحسب.', 'Each visitor is counted once per day per action, and your own visits are excluded.')}</p>
    </div>
  );
}


export default function CompanyRoutes() {
  usePreload(PANEL_PAGES, 'company');
  const { tr } = useI18n();
  const { data, isLoading, error } = useMyCompany();
  const location = useLocation();
  const onboarding = location.pathname.startsWith('/company/onboarding');

  if (isLoading) return <PageLoader />;
  if (error) return <div className="container-page py-10"><ErrorAlert error={error} /></div>;
  if (!data.company) {
    if (!onboarding) return <Navigate to="/company/onboarding" replace />;
    return <Onboarding />;
  }
  if (onboarding) return <Navigate to="/company" replace />;

  const c = data.company;
  const individual = c.kind === 'individual';
  const nav = [
    { to: '/company', end: true, label: tr('لوحة التحكم', 'Dashboard'), icon: LayoutDashboard },
    { to: '/company/requests', label: tr('الطلبات', 'Requests'), icon: ClipboardList },
    { to: '/company/jobs', label: tr('سوق الطلبات', 'Job board'), icon: Megaphone },
    { to: '/ask?unanswered=1', label: tr('أسئلة العملاء', 'Customer questions'), icon: MessageCircleQuestion },
    { to: '/company/calendar', label: tr('تقويم المواعيد', 'Calendar'), icon: CalendarDays },
    { to: '/company/performance', label: individual ? tr('أدائي', 'Performance') : tr('أداء شركتك', 'Performance'), icon: Gauge },
    { to: '/company/customers', label: tr('العملاء', 'Customers'), icon: Contact },
    { to: '/company/team', label: tr('الفريق', 'Team'), icon: HardHat },
    { to: '/company/parts', label: tr('مخزون القطع', 'Parts stock'), icon: Package },
    { to: '/company/grow', label: individual ? tr('انشر صفحتي', 'Grow') : tr('انشر شركتك', 'Grow'), icon: Send },
    { to: '/company/offerings', label: tr('الخدمات والأسعار', 'Services & prices'), icon: Tags },
    { to: '/company/gallery', label: tr('معرض الأعمال', 'Gallery'), icon: Image },
    { to: '/company/profile', label: individual ? tr('بياناتي', 'My info') : tr('بيانات الشركة', 'Company info'), icon: Building2 },
    { to: '/company/hours', label: tr('ساعات العمل والمناطق', 'Hours & areas'), icon: Clock },
    { to: '/company/verification', label: tr('التوثيق والوثائق', 'Verification'), icon: BadgeCheck },
    { to: '/company/reviews', label: tr('التقييمات', 'Reviews'), icon: Star },
    { to: '/company/billing', label: tr('الاشتراك', 'Subscription'), icon: CreditCard },
    { to: '/market/seller', label: tr('فزعة ماركت (البيع)', 'Fazaa Market (sell)'), icon: Store },
  ];

  return (
    <DashboardShell
      title={c.name}
      subtitle={<span className="flex items-center gap-2">{tr('حالة الحساب:', 'Status:')} <CompanyStatus status={c.status} /></span>}
      nav={nav}
    >
      <Suspense fallback={<PageLoader />}>
      <Routes>
        <Route index element={<CompanyHome data={data} />} />
        <Route path="requests" element={<CompanyRequests />} />
        <Route path="requests/:ref" element={<RequestDetail side="company" />} />
        <Route path="calendar" element={<CompanyCalendar />} />
        <Route path="performance" element={<CompanyPerformance />} />
        <Route path="customers" element={<CompanyCustomers />} />
        <Route path="team" element={<CompanyTeam />} />
        <Route path="parts" element={<CompanyParts />} />
        <Route path="grow" element={<CompanyGrow />} />
        <Route path="offerings" element={<Offerings />} />
        <Route path="jobs" element={<JobsBoard />} />
        <Route path="jobs/:id" element={<CompanyJobPage />} />
        <Route path="gallery" element={<Gallery />} />
        <Route path="profile" element={<CompanyProfile company={c} />} />
        <Route path="hours" element={<HoursAreas company={c} />} />
        <Route path="verification" element={<Verification data={data} />} />
        <Route path="reviews" element={<CompanyReviews />} />
        <Route path="billing" element={<CompanyBilling data={data} />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
      </Suspense>
    </DashboardShell>
  );
}
