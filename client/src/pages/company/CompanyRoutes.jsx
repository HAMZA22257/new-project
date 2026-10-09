import { useState } from 'react';
import { Routes, Route, Navigate, Link, useNavigate, useLocation } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  LayoutDashboard, ClipboardList, Tags, Image, Building2, Clock, BadgeCheck, Star, Eye, PhoneCall, MessageCircle, Heart,
  CheckCircle2, Circle, FileCheck2, Search, Send, Globe, CreditCard, Store,
} from 'lucide-react';
import { BarChart, CompanyStatus, DashboardShell } from '../../components/Dashboard.jsx';
import RequestDetail from '../../components/RequestDetail.jsx';
import { Alert, Button, ErrorAlert, PageLoader, SelectField, StatCard, TextField, useForm, cx } from '../../components/ui.jsx';
import { Offerings, Gallery } from './CompanyContent.jsx';
import { CompanyProfile, HoursAreas, Verification } from './CompanyEdit.jsx';
import { CompanyRequests, CompanyReviews } from './CompanyInbox.jsx';
import CompanyBilling from './CompanyBilling.jsx';
import NotFound from '../NotFound.jsx';
import { useI18n } from '../../lib/i18n.jsx';
import { useAuth } from '../../lib/auth.jsx';
import { useCatalog } from '../../lib/catalog.js';
import { useToast } from '../../lib/toast.jsx';
import { get, post } from '../../lib/api.js';
import { errorMessage } from '../../lib/messages.js';
import { formatNumber } from '../../lib/format.js';
import { usePageTitle } from '../../lib/usePageTitle.js';

export function useMyCompany() {
  return useQuery({ queryKey: ['my-company'], queryFn: () => get('/company') });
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
  const f = useForm({ crNumber: '', name: '', cityId: '', phone: '' });

  async function checkCr(e) {
    e.preventDefault();
    const res = await f.submit((v) => post('/company/cr-lookup', { crNumber: v.crNumber.trim() }));
    if (!res) return;
    const r = res.result;
    if (r.mode === 'wathq' && !r.found) return f.setErrors({ crNumber: r.reason === 'needs_unified_number' ? 'cr_needs_unified' : 'cr_not_found' });
    if (r.mode === 'wathq' && r.found && !r.active) return f.setErrors({ crNumber: 'cr_inactive' });
    setLookup(r);
    if (r.legalName) f.setValues((s) => ({ ...s, name: r.legalName }));
    setStep(2);
  }

  async function create(e) {
    e.preventDefault();
    const res = await f.submit((v) => post('/company', { ...v, crNumber: v.crNumber.trim(), cityId: Number(v.cityId) }));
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
        <Alert tone="warning" title={tr('أكّد بريدك الإلكتروني أولًا', 'Verify your email first')}>
          {tr('أرسلنا رابط التأكيد إلى بريدك. بعد الضغط عليه ارجع لهذه الصفحة لتسجيل شركتك.', 'Click the link we emailed you, then come back here to register your company.')}
        </Alert>
      </div>
    );
  }

  return (
    <div className="container-page max-w-2xl py-10">
      <h1 className="text-3xl font-bold">{tr('سجّل شركتك في صلّح', 'Register your company')}</h1>
      <p className="mt-2 text-slate-600">{tr('خطوتان فقط، وبعدها تكمل بيانات شركتك وخدماتك وترسلها للمراجعة.', 'Two quick steps, then complete your profile and submit for review.')}</p>
      <ol className="mt-6 flex gap-2">
        {[tr('السجل التجاري', 'Commercial registration'), tr('البيانات الأساسية', 'Basic details')].map((label, i) => (
          <li key={label} className={cx('flex-1 rounded-full py-1.5 text-center text-sm font-semibold', step > i ? 'bg-brand-600 text-white' : 'bg-slate-200 text-slate-600')}>
            {i + 1}. {label}
          </li>
        ))}
      </ol>

      {step === 1 ? (
        <form onSubmit={checkCr} className="card mt-6 space-y-5 p-6" noValidate>
          <div className="flex gap-3">
            <FileCheck2 className="size-8 shrink-0 text-brand-600" />
            <p className="text-slate-700">{tr('أدخل رقم السجل التجاري المكوّن من 10 أرقام. نتحقق منه من بيانات وزارة التجارة عند توفر الربط، أو يراجعه فريقنا يدويًا.', 'Enter your 10-digit CR number. We verify it via Ministry of Commerce data when available, or our team reviews it manually.')}</p>
          </div>
          <ErrorAlert error={f.error} />
          <TextField label={tr('رقم السجل التجاري', 'CR number')} inputMode="numeric" dir="ltr" maxLength={10} placeholder="700XXXXXXX" value={f.values.crNumber} onChange={f.set('crNumber')} error={f.errors.crNumber} autoFocus />
          <Button type="submit" size="lg" loading={f.submitting} className="w-full"><Search className="size-5" /> {tr('تحقق من السجل', 'Check CR')}</Button>
        </form>
      ) : (
        <form onSubmit={create} className="card mt-6 space-y-5 p-6" noValidate>
          {lookup?.mode === 'wathq' && lookup.found ? (
            <Alert tone="success" title={tr('تم العثور على السجل في وزارة التجارة', 'CR found at the Ministry of Commerce')}>
              <p>{lookup.legalName}</p>
              {lookup.status && <p className="text-sm">{tr('الحالة: ', 'Status: ')}{lookup.status}</p>}
              {lookup.activities?.length > 0 && <p className="text-sm">{tr('النشاط: ', 'Activity: ')}{lookup.activities.slice(0, 2).join('، ')}</p>}
            </Alert>
          ) : (
            <Alert tone="info" title={tr('سيتم التحقق يدويًا', 'Manual verification')}>
              {tr('لم نتمكن من التحقق الآلي حاليًا. سيراجع فريق صلّح السجل التجاري قبل منح شارة "سجل تجاري متحقق منه".', 'Automatic verification is unavailable right now. Our team will review your CR before granting the verified badge.')}
            </Alert>
          )}
          <ErrorAlert error={f.error} />
          <TextField label={tr('اسم الشركة كما سيظهر للعملاء', 'Company name (shown to customers)')} required maxLength={100} value={f.values.name} onChange={f.set('name')} error={f.errors.name} />
          <SelectField label={tr('المدينة الرئيسية', 'Main city')} required value={f.values.cityId} onChange={f.set('cityId')} error={f.errors.cityId}>
            <option value="">{tr('اختر المدينة', 'Choose a city')}</option>
            {cities.map((c) => <option key={c.id} value={c.id}>{L(c)}</option>)}
          </SelectField>
          <TextField label={tr('رقم التواصل', 'Contact number')} type="tel" required placeholder="05XXXXXXXX" value={f.values.phone} onChange={f.set('phone')} error={f.errors.phone} hint={tr('جوال سعودي يسمح بالتحقق برسالة SMS. يمكنك أيضًا استخدام رقم أرضي أو 920.', 'A Saudi mobile allows SMS verification. Landlines and 920 numbers also work.')} />
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => setStep(1)}>{tr('رجوع', 'Back')}</Button>
            <Button type="submit" size="lg" loading={f.submitting} className="flex-1">{tr('إنشاء ملف الشركة', 'Create company profile')}</Button>
          </div>
        </form>
      )}
    </div>
  );
}

// ——— الصفحة الرئيسية للوحة الشركة ———
function StatusPanel({ company, completeness }) {
  const { tr, locale } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const [sending, setSending] = useState(false);
  const labels = {
    name: tr('اسم الشركة', 'Company name'),
    crDocument: tr('وثيقة السجل التجاري (PDF أو صورة)', 'CR document (PDF or image)'),
    logo: tr('شعار الشركة', 'Company logo'),
    city: tr('المدينة', 'City'),
    phone: tr('رقم التواصل', 'Contact number'),
    description: tr('وصف الشركة (30 حرفًا على الأقل)', 'Description (30+ characters)'),
    offerings: tr('خدمة واحدة على الأقل مع السعر', 'At least one service with price'),
    hours: tr('ساعات العمل', 'Working hours'),
    areas: tr('مناطق الخدمة', 'Service areas'),
  };
  const links = {
    crDocument: '/company/verification',
    description: '/company/profile',
    offerings: '/company/offerings',
    hours: '/company/hours',
    areas: '/company/hours',
    logo: '/company/profile',
    phone: '/company/profile',
    city: '/company/profile',
  };

  async function submit() {
    setSending(true);
    try {
      await post('/company/submit');
      qc.invalidateQueries({ queryKey: ['my-company'] });
      toast.success(tr('تم إرسال ملفك للمراجعة. سنُعلمك فور الموافقة.', "Submitted for review. We'll notify you."));
    } catch (err) {
      toast.error(errorMessage(err, locale));
    } finally {
      setSending(false);
    }
  }

  if (company.status === 'verified') {
    return (
      <Alert tone="success" title={tr('شركتك موثّقة وظاهرة للعملاء', 'Your company is verified and live')} action={<Button variant="secondary" size="sm" to={`/companies/${company.slug}`}><Globe className="size-4" /> {tr('عرض صفحتي العامة', 'View public page')}</Button>}>
        {tr('حافظ على تحديث أسعارك وساعات عملك، ورد على الطلبات بسرعة لتحصل على تقييمات أفضل.', 'Keep prices and hours updated and respond quickly to get better reviews.')}
      </Alert>
    );
  }
  if (company.status === 'submitted' || company.status === 'under_review') {
    return (
      <Alert tone="info" title={company.status === 'submitted' ? tr('أُرسل ملفك للمراجعة', 'Submitted for review') : tr('ملفك قيد المراجعة الآن', 'Under review now')}>
        {tr('نراجع وثيقة السجل التجاري وبيانات الشركة. ستصلك رسالة وإشعار فور القرار، ويمكنك الاستمرار في تحسين ملفك.', "We're checking your CR document and company details. You'll be notified of the decision; you can keep improving your profile meanwhile.")}
      </Alert>
    );
  }
  if (company.status === 'suspended') {
    return <Alert tone="error" title={tr('صفحة شركتك معلّقة', 'Company suspended')}>{company.statusReason || tr('تواصل معنا لمعرفة التفاصيل.', 'Contact us for details.')}</Alert>;
  }

  return (
    <div className="card p-5 sm:p-6">
      {company.status === 'rejected' && (
        <Alert tone="warning" className="mb-5" title={tr('ملفك يحتاج تعديلات', 'Changes needed')}>
          {company.statusReason}
        </Alert>
      )}
      <h2 className="text-lg font-bold">{tr('أكمل ملف شركتك ثم أرسله للمراجعة', 'Complete your profile, then submit for review')}</h2>
      <ul className="mt-4 grid gap-2 sm:grid-cols-2">
        {Object.entries(completeness.checks).map(([k, ok]) => (
          <li key={k}>
            <Link to={links[k] || '/company/profile'} className={cx('flex items-center gap-2 rounded-xl px-3 py-2 text-[15px]', ok ? 'text-slate-500' : 'bg-amber-50 font-medium text-amber-900 hover:bg-amber-100')}>
              {ok ? <CheckCircle2 className="size-5 text-emerald-600" /> : <Circle className="size-5 text-amber-500" />}
              {labels[k]}
            </Link>
          </li>
        ))}
      </ul>
      <div className="mt-5 flex flex-wrap gap-2">
        <Button onClick={submit} loading={sending} disabled={!completeness.ready}><Send className="size-4.5" /> {tr('إرسال للمراجعة', 'Submit for review')}</Button>
        <Button variant="secondary" to={`/companies/${company.slug}`}><Eye className="size-4.5" /> {tr('معاينة الصفحة', 'Preview page')}</Button>
      </div>
    </div>
  );
}

function CompanyHome({ data }) {
  const { tr, locale } = useI18n();
  usePageTitle(tr('لوحة الشركة', 'Company dashboard'));
  const { data: stats } = useQuery({ queryKey: ['company-stats'], queryFn: () => get('/company/stats?days=30') });
  const c = data.company;
  const reqs = stats?.requests || {};
  const totalReq = Object.values(reqs).reduce((a, b) => a + b, 0);
  return (
    <div className="space-y-6">
      <StatusPanel company={c} completeness={data.completeness} />
      <div>
        <h2 className="mb-3 font-bold text-slate-700">{tr('آخر 30 يومًا', 'Last 30 days')}</h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          <StatCard label={tr('زيارات الصفحة', 'Page views')} value={formatNumber(stats?.totals.view ?? 0, locale)} icon={Eye} />
          <StatCard label={tr('ضغطات الاتصال', 'Call clicks')} value={formatNumber(stats?.totals.call ?? 0, locale)} icon={PhoneCall} tone="green" />
          <StatCard label={tr('ضغطات واتساب', 'WhatsApp clicks')} value={formatNumber(stats?.totals.whatsapp ?? 0, locale)} icon={MessageCircle} tone="green" />
          <StatCard label={tr('الطلبات', 'Requests')} value={formatNumber(totalReq, locale)} icon={ClipboardList} tone="amber" hint={reqs.new ? tr(`${reqs.new} جديد`, `${reqs.new} new`) : undefined} />
          <StatCard label={tr('مرات الحفظ', 'Saves')} value={formatNumber(stats?.favorites ?? 0, locale)} icon={Heart} tone="red" />
          <StatCard label={tr('متوسط التقييم', 'Avg. rating')} value={c.ratingCount ? `${formatNumber(c.rating, locale)} / 5` : '—'} icon={Star} tone="amber" hint={tr(`${c.ratingCount} تقييم`, `${c.ratingCount} reviews`)} />
        </div>
      </div>
      {stats && (
        <div className="card grid gap-6 p-5 md:grid-cols-2">
          <BarChart data={stats.series} valueKey="view" label={tr('الزيارات اليومية', 'Daily views')} />
          <BarChart data={stats.series.map((d) => ({ ...d, contact: d.call + d.whatsapp }))} valueKey="contact" label={tr('ضغطات التواصل اليومية', 'Daily contact clicks')} />
        </div>
      )}
      <p className="text-sm text-slate-500">{tr('نحسب الزائر مرة واحدة يوميًا لكل نوع تفاعل، ولا تُحتسب زياراتك لصفحتك.', 'Each visitor counts once per day per action; your own visits are excluded.')}</p>
    </div>
  );
}

export default function CompanyRoutes() {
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
  const nav = [
    { to: '/company', end: true, label: tr('لوحة التحكم', 'Dashboard'), icon: LayoutDashboard },
    { to: '/company/requests', label: tr('الطلبات', 'Requests'), icon: ClipboardList },
    { to: '/company/offerings', label: tr('الخدمات والأسعار', 'Services & prices'), icon: Tags },
    { to: '/company/gallery', label: tr('معرض الأعمال', 'Gallery'), icon: Image },
    { to: '/company/profile', label: tr('بيانات الشركة', 'Company info'), icon: Building2 },
    { to: '/company/hours', label: tr('ساعات العمل والمناطق', 'Hours & areas'), icon: Clock },
    { to: '/company/verification', label: tr('التوثيق والوثائق', 'Verification'), icon: BadgeCheck },
    { to: '/company/reviews', label: tr('التقييمات', 'Reviews'), icon: Star },
    { to: '/company/billing', label: tr('الاشتراك', 'Subscription'), icon: CreditCard },
    { to: '/market/seller', label: tr('صلّح Market (البيع)', 'Sallah Market (sell)'), icon: Store },
  ];

  return (
    <DashboardShell
      title={c.name}
      subtitle={<span className="flex items-center gap-2">{tr('حالة الحساب:', 'Status:')} <CompanyStatus status={c.status} /></span>}
      nav={nav}
    >
      <Routes>
        <Route index element={<CompanyHome data={data} />} />
        <Route path="requests" element={<CompanyRequests />} />
        <Route path="requests/:ref" element={<RequestDetail side="company" />} />
        <Route path="offerings" element={<Offerings />} />
        <Route path="gallery" element={<Gallery />} />
        <Route path="profile" element={<CompanyProfile company={c} />} />
        <Route path="hours" element={<HoursAreas company={c} />} />
        <Route path="verification" element={<Verification data={data} />} />
        <Route path="reviews" element={<CompanyReviews />} />
        <Route path="billing" element={<CompanyBilling data={data} />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </DashboardShell>
  );
}
