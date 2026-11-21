import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { User, Building2, Wrench, ShieldCheck, BadgeCheck, Lock, Mail, MailCheck, MailOpen, Pencil, RefreshCw, Check } from 'lucide-react';
import Logo from '../components/Logo.jsx';
import RouteMap from '../components/RouteMap.jsx';
import { CountUp } from '../components/Motion.jsx';
import { useCatalog } from '../lib/catalog.js';
import { LangButton, ThemeToggle } from '../components/Header.jsx';
import { Alert, Button, Checkbox, ErrorAlert, PasswordField, PasswordStrength, Spinner, TextField, useForm, cx } from '../components/ui.jsx';
import PhoneField from '../components/PhoneField.jsx';
import { safeNext } from '../components/Guards.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useAuth, homeFor } from '../lib/auth.jsx';
import { useSite } from '../lib/site.jsx';
import { post } from '../lib/api.js';
import { errorMessage } from '../lib/messages.js';
import { usePageTitle } from '../lib/usePageTitle.js';
import { useTurnstile } from '../components/Turnstile.jsx';

/*
  صفحات الدخول والتسجيل: جهة للنموذج (نظيفة وهادئة)، وجهة داكنة بهوية فزعة — خريطة الطرق نفسها اللي في الرئيسية،
  وأرقام حقيقية من القائمة (عدد الخدمات والمدن)، ونقاط الثقة. على الجوال يظهر النموذج وحده.
*/
const DEFAULT_QUICK = ['ac', 'plumbing', 'electricity', 'cleaning', 'towing'];

function AuthAside() {
  const { tr, locale } = useI18n();
  const { home } = useSite();
  const { services, cities, serviceBySlug } = useCatalog();
  const quick = (home?.quickServices?.length ? home.quickServices : DEFAULT_QUICK).map((s) => serviceBySlug(s)).filter(Boolean);
  const city = cities.find((c) => c.slug === 'riyadh') || cities[0];
  const points = [
    [BadgeCheck, tr('شركات بسجلات تجارية متحقق منها', 'Verified, registered companies')],
    [ShieldCheck, tr('بياناتك مشفّرة، وما نشاركها إلا مع الشركة اللي تختارها', 'Encrypted data, shared only with the company you choose')],
    [Lock, tr('تحقق بخطوتين لحماية زيادة', 'Two-step verification for extra safety')],
  ];
  return (
    <aside className="deep relative hidden overflow-hidden lg:flex lg:flex-col lg:justify-between lg:gap-10 lg:p-12 xl:p-14">
      <div className="deep-lines" aria-hidden="true" />
      <div className="relative">
        <h2 className="animate-rise h-section max-w-md">{tr('كل خدماتك في مكان واحد', 'Every service you need, in one place')}</h2>
        {services.length > 0 && (
          <dl className="animate-rise mt-6 flex gap-8" style={{ '--delay': '80ms' }}>
            {[
              [services.length, tr('خدمة', 'services')],
              [cities.length, tr('مدينة', 'cities')],
            ].map(([n, label]) => (
              <div key={label}>
                <dt className="sr-only">{label}</dt>
                <dd className="text-3xl font-extrabold tabular-nums text-white"><CountUp value={n} locale={locale} /></dd>
                <dd className="text-sm text-white/60">{label}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
      <div className="animate-rise relative mx-auto w-full max-w-[460px]" style={{ '--delay': '140ms' }}>
        <RouteMap services={quick} city={city} />
      </div>
      <ul className="relative grid gap-3 xl:grid-cols-3">
        {points.map(([IconC, text], i) => (
          <li key={text} className="animate-rise flex items-start gap-3 rounded-2xl bg-white/[0.06] p-3.5 text-sm leading-relaxed text-white/80 ring-1 ring-white/10" style={{ '--delay': `${220 + i * 70}ms` }}>
            <IconC className="mt-0.5 size-[18px] shrink-0 text-[var(--sun)]" aria-hidden="true" />
            {text}
          </li>
        ))}
      </ul>
    </aside>
  );
}

function AuthShell({ title, subtitle, children, footer }) {
  const { tr } = useI18n();
  const year = new Date().getFullYear();
  return (
    <div className="grid min-h-dvh bg-[var(--surface)] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      <div className="relative flex flex-col px-5 py-5 sm:px-10">
        <div className="street-grid pointer-events-none absolute inset-x-0 top-0 h-72 opacity-70 lg:hidden" aria-hidden="true" />
        <div className="relative flex items-center justify-between gap-3">
          <Logo />
          <div className="flex items-center gap-1">
            <LangButton />
            <ThemeToggle />
            <Link to="/" className="ms-1 rounded-full px-3 py-1.5 text-sm font-semibold text-slate-600 transition hover:bg-slate-100 hover:text-slate-900">{tr('ارجع للموقع', 'Back to site')}</Link>
          </div>
        </div>
        <div className="relative mx-auto flex w-full max-w-[420px] flex-1 flex-col justify-center py-12">
          <div className="animate-rise">
            <h1 className="h-section">{title}</h1>
            {subtitle && <div className="mt-2 text-[15px] leading-relaxed text-slate-600">{subtitle}</div>}
          </div>
          <div className="animate-rise mt-8" style={{ '--delay': '90ms' }}>{children}</div>
          {footer && <div className="animate-rise mt-8 border-t border-[var(--line)] pt-6 text-center text-[15px] text-slate-600" style={{ '--delay': '160ms' }}>{footer}</div>}
        </div>
        <p className="relative text-center text-xs text-slate-500">
          © {year} · <Link to="/terms" className="hover:text-slate-600">{tr('الشروط', 'Terms')}</Link> · <Link to="/privacy" className="hover:text-slate-600">{tr('الخصوصية', 'Privacy')}</Link>
        </p>
      </div>
      <AuthAside />
    </div>
  );
}

// ——— تسجيل الدخول ———
export function Login() {
  const { tr, locale } = useI18n();
  const { login, verifyMfa } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = params.get('next');
  usePageTitle(tr('تسجيل الدخول', 'Sign in'));

  const f = useForm({ email: '', password: '', remember: true });
  const human = useTurnstile();
  // بعد الدخول بجوجل: الخادم يرجّع أصحاب التحقق بخطوتين هنا لكتابة الرمز
  const [step, setStep] = useState(params.get('mfa') === '1' ? 'mfa' : 'password');
  const [code, setCode] = useState('');
  // طريقة الرمز: code (رمز تطبيق المصادقة أو الرمز المرسل للبريد — نفس الخانة) أو recovery (رمز استرداد)
  const [mode, setMode] = useState('code');
  const [mail, setMail] = useState({ sent: params.get('sent') === '1', hint: '' });
  const [cooldown, setCooldown] = useState(0);
  const [resending, setResending] = useState(false);
  const [mfaError, setMfaError] = useState(null);
  const [verifying, setVerifying] = useState(false);
  const codeRef = useRef(null);

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const go = (user) => navigate(!user.emailVerified ? '/verify-email' : safeNext(next, homeFor(user)), { replace: true });

  function switchMode(m) {
    setMode(m);
    setCode('');
    setMfaError(null);
    setTimeout(() => codeRef.current?.focus(), 50);
  }

  async function submitPassword(e) {
    e.preventDefault();
    const res = await f.submit((v) => login(v.email.trim(), v.password, v.remember, human.token()));
    human.reset();
    if (!res) return;
    if (res.mfaRequired) {
      setMail({ sent: res.emailSent, allowed: res.emailAllowed, hint: res.emailHint || '', unavailable: false });
      setMode('code');
      setCooldown(res.emailSent ? 60 : 0);
      setCode('');
      setMfaError(null);
      setStep('mfa');
      setTimeout(() => codeRef.current?.focus(), 50);
    } else go(res.user);
  }

  async function resendEmail() {
    setResending(true);
    setMfaError(null);
    try {
      const res = await post('/auth/login/mfa/email');
      setMail({ sent: true, hint: res.emailHint || mail.hint, unavailable: false });
      setMode('code');
      setCooldown(60);
      setCode('');
      setTimeout(() => codeRef.current?.focus(), 50);
    } catch (err) {
      if (err.code === 'email_cooldown') setCooldown(err.data?.retryAfter || 60);
      else if (err.code === 'email_unavailable') setMail((m) => ({ ...m, unavailable: true }));
      else setMfaError(err);
      if (err.code === 'mfa_expired') setStep('password');
    } finally {
      setResending(false);
    }
  }

  async function submitCode(e) {
    e.preventDefault();
    setVerifying(true);
    setMfaError(null);
    try {
      const user = await verifyMfa(code.trim());
      go(user);
    } catch (err) {
      setMfaError(err);
      if (err.code === 'mfa_expired') {
        setStep('password');
        f.setError(err);
      }
    } finally {
      setVerifying(false);
    }
  }

  if (step === 'mfa') {
    const recovery = mode === 'recovery';
    const subtitle = recovery
      ? tr('أدخل واحد من رموز الاسترداد اللي حفظتها لما فعّلت التحقق بخطوتين.', 'Enter one of your saved recovery codes.')
      : tr('افتح تطبيق المصادقة (Google Authenticator أو Microsoft Authenticator) واكتب الرمز اللي يطلع فيه.', 'Open your authenticator app and enter the code it shows.');
    return (
      <AuthShell title={tr('خطوة التحقق الثانية', 'Two-step verification')} subtitle={subtitle}>
        <form onSubmit={submitCode} className="space-y-5" noValidate>
          {mfaError && <Alert tone="error">{errorMessage(mfaError, locale)}</Alert>}
          <TextField
            ref={codeRef}
            label={recovery ? tr('رمز الاسترداد', 'Recovery code') : tr('رمز التحقق', 'Verification code')}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            inputMode={recovery ? 'text' : 'numeric'}
            autoComplete="one-time-code"
            maxLength={recovery ? 11 : 6}
            placeholder={recovery ? 'XXXXX-XXXXX' : '123456'}
            dir="ltr"
            inputClassName="text-center text-2xl tracking-[0.3em] tabular-nums"
            autoFocus
          />
          {!recovery && (
            <div className="flex gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm leading-6 text-slate-600">
              <Mail className="mt-0.5 size-4 shrink-0 text-slate-400" aria-hidden />
              <p>
                {mail.allowed === false ? (
                  tr('حساب الإدارة يدخل برمز تطبيق المصادقة أو رمز الاسترداد بس.', 'Admin accounts sign in with the authenticator app or a recovery code only.')
                ) : mail.sent ? (
                  <>
                    {mail.hint
                      ? tr(`أو اكتب الرمز اللي أرسلناه على إيميلك ${mail.hint} (صالح 10 دقايق، وشيّك على Spam).`, `Or enter the code we emailed to ${mail.hint} (valid 10 minutes; check Spam).`)
                      : tr('أو اكتب الرمز اللي أرسلناه على إيميلك (صالح 10 دقايق، وشيّك على Spam).', 'Or enter the code we emailed you (valid 10 minutes; check Spam).')}{' '}
                    <button type="button" className="link disabled:text-slate-400 disabled:no-underline" disabled={cooldown > 0 || resending} onClick={resendEmail}>
                      {cooldown > 0 ? tr(`أعد الإرسال بعد ${cooldown} ثانية`, `resend in ${cooldown}s`) : tr('أعد الإرسال', 'Resend')}
                    </button>
                  </>
                ) : mail.unavailable ? (
                  tr('إرسال الرمز بالإيميل مو مفعّل على هذا الخادم للحين، استخدم رمز التطبيق.', 'Email codes are not set up on this server yet. Use your app code.')
                ) : (
                  <>
                    {tr('التطبيق مو معك؟', 'No app with you?')}{' '}
                    <button type="button" className="link" disabled={resending} onClick={resendEmail}>{tr('أرسل الرمز على إيميلي', 'Email me a code')}</button>
                  </>
                )}
              </p>
            </div>
          )}
          <Button type="submit" size="lg" className="w-full" loading={verifying} disabled={code.trim().length < 6}>
            {tr('تأكيد الدخول', 'Verify')}
          </Button>
          <div className="space-y-2 border-t border-slate-100 pt-4 text-sm">
            {recovery ? (
              <button type="button" className="link block" onClick={() => switchMode('code')}>{tr('استخدم رمز التطبيق أو الإيميل', 'Use an app or email code')}</button>
            ) : (
              <button type="button" className="link block" onClick={() => switchMode('recovery')}>{tr('ما أقدر أوصل للتطبيق ولا للإيميل: استخدم رمز استرداد', "Can't reach the app or email? Use a recovery code")}</button>
            )}
            <button type="button" className="block text-slate-500 hover:text-slate-800" onClick={() => setStep('password')}>{tr('رجوع', 'Back')}</button>
          </div>
        </form>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title={tr('هلا والله، نورت من جديد', 'Welcome back')}
      subtitle={tr('سجّل دخولك عشان تتابع طلباتك وشركاتك المحفوظة.', 'Sign in to track your requests and saved companies.')}
      footer={
        <>
          {tr('ما عندك حساب؟', "Don't have an account?")}{' '}
          <Link to={`/register${next ? `?next=${encodeURIComponent(next)}` : ''}`} className="link">{tr('سوّ حساب مجانًا', 'Create a free account')}</Link>
        </>
      }
    >
      <div className="mb-5 space-y-4">
        <GoogleError />
        <GoogleSignIn next={next} />
      </div>
      <form onSubmit={submitPassword} className="space-y-5" noValidate>
        <ErrorAlert error={f.error} />
        <TextField label={tr('الإيميل', 'Email')} icon={Mail} type="email" autoComplete="email" required value={f.values.email} onChange={f.set('email')} error={f.errors.email} placeholder="name@gmail.com" autoFocus />
        <PasswordField label={tr('كلمة المرور', 'Password')} icon={Lock} autoComplete="current-password" required value={f.values.password} onChange={f.set('password')} error={f.errors.password} />
        <div className="flex items-center justify-between gap-3">
          <Checkbox label={tr('تذكرني على هذا الجهاز', 'Remember me')} checked={f.values.remember} onChange={f.set('remember')} />
          <Link to="/forgot-password" className="link text-sm">{tr('نسيت كلمة المرور؟', 'Forgot password?')}</Link>
        </div>
        {human.widget}
        <Button type="submit" size="lg" className="w-full" loading={f.submitting}>{tr('تسجيل الدخول', 'Sign in')}</Button>
      </form>
    </AuthShell>
  );
}

// ——— الدخول بحساب جوجل (يظهر فقط إذا ضبطه المالك) ———
const GOOGLE_ERRORS = {
  unavailable: ['الدخول بحساب جوجل مو مفعّل حاليًا.', 'Google sign-in isn’t available right now.'],
  expired: ['انتهت مهلة الدخول بجوجل. جرّب مرة ثانية.', 'The Google sign-in timed out. Please try again.'],
  cancelled: ['انلغى الدخول بجوجل.', 'Google sign-in was cancelled.'],
  failed: ['ما قدرنا ندخلك بجوجل. جرّب مرة ثانية أو ادخل بالإيميل وكلمة المرور.', 'We couldn’t sign you in with Google. Try again, or use your email and password.'],
  email_unverified: ['إيميلك في حساب جوجل مو مؤكد.', 'The email on your Google account isn’t verified.'],
  admin: ['حساب الإدارة يدخل بالإيميل وكلمة المرور ورمز التحقق بس.', 'Admin accounts sign in with email, password and a verification code only.'],
  suspended: ['هذا الحساب موقوف. كلّم فريق فزعة.', 'This account is suspended. Please contact the Fazaa team.'],
  registration_closed: ['التسجيل موقّف حاليًا.', 'Registration is closed right now.'],
};

function GoogleIcon() {
  return (
    <svg viewBox="0 0 48 48" className="size-5" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

const GOOGLE_BUTTON = 'flex h-13 w-full items-center justify-center gap-3 rounded-full border border-[var(--line)] bg-white text-[15px] font-semibold text-slate-800 shadow-[var(--shadow-card)] transition';

/**
 * زر جوجل: رابط عادي (وليس طلب API) — المتصفح ينتقل لصفحة جوجل ثم يعود للموقع.
 * يظهر دائمًا؛ وقبل إعداد مفاتيح جوجل على الخادم يظهر باهتًا مع توضيح بدل أن يختفي.
 */
function GoogleButton({ type, next, label }) {
  const { tr } = useI18n();
  const { auth, loaded } = useSite();
  const text = label || tr('كمّل بحساب جوجل', 'Continue with Google');
  if (loaded && !auth?.google) {
    return (
      <div className="space-y-2">
        <button type="button" disabled className={cx(GOOGLE_BUTTON, 'cursor-not-allowed opacity-55')}>
          <GoogleIcon /> {text}
        </button>
        <p className="text-center text-xs leading-6 text-slate-500">
          {tr('الدخول بحساب جوجل مو متاح حاليًا.', 'Google sign-in isn’t available yet.')}
          {/* على جهاز المالك فقط (بيئة التطوير): كيف يفعّله */}
          {import.meta.env.DEV && ` ${tr('للمالك: شغّل SETUP-SALLAH.bat واختر 4 لتفعيله.', 'Owner: run SETUP-SALLAH.bat and choose 4 to turn it on.')}`}
        </p>
      </div>
    );
  }
  const qs = new URLSearchParams({ ...(type ? { type } : {}), ...(next ? { next } : {}) }).toString();
  return (
    <a href={`/api/auth/google/start${qs ? `?${qs}` : ''}`} className={cx(GOOGLE_BUTTON, 'hover:border-slate-400 hover:bg-slate-50 hover:shadow-md active:scale-[0.98]')}>
      <GoogleIcon /> {text}
    </a>
  );
}

function OrWithEmail() {
  const { tr } = useI18n();
  return (
    <div className="flex items-center gap-3 text-sm text-slate-500">
      <span className="h-px flex-1 bg-slate-200" />
      {tr('أو بالإيميل', 'or with email')}
      <span className="h-px flex-1 bg-slate-200" />
    </div>
  );
}

function GoogleTerms() {
  const { tr } = useI18n();
  return (
    <p className="text-center text-xs leading-6 text-slate-500">
      {tr('إذا كمّلت بجوجل فأنت موافق على', 'By continuing with Google you agree to the')} <Link to="/terms" className="link">{tr('الشروط والأحكام', 'Terms')}</Link> {tr('و', 'and')}{' '}
      <Link to="/privacy" className="link">{tr('سياسة الخصوصية', 'Privacy policy')}</Link>.
    </p>
  );
}

/** في صفحة الدخول: زر جوجل ثم فاصل "أو بالبريد" (الإدارة والحسابات القديمة تدخل بالبريد وكلمة المرور) */
function GoogleSignIn({ type, next }) {
  return (
    <div className="space-y-4">
      <GoogleButton type={type} next={next} />
      <OrWithEmail />
    </div>
  );
}

function GoogleError() {
  const { tr } = useI18n();
  const [params] = useSearchParams();
  const msg = GOOGLE_ERRORS[params.get('google')];
  return msg ? <Alert tone="warning">{tr(...msg)}</Alert> : null;
}

// ——— إنشاء حساب ———
export function Register() {
  const { tr } = useI18n();
  const { registration, auth } = useSite();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  usePageTitle(tr('إنشاء حساب', 'Create account'));
  // التسجيل بجوجل فقط متى كان مُعدًّا (الخادم يرفض التسجيل بالبريد حينها)؛ وإلا يبقى نموذج البريد حتى لا يتوقف التسجيل
  const googleOnly = !!auth?.google;

  const f = useForm({
    accountType: ['company', 'technician'].includes(params.get('type')) ? params.get('type') : 'customer',
    name: '',
    email: '',
    phone: '',
    password: '',
    acceptTerms: false,
  });
  const human = useTurnstile();
  // الفني المستقل حسابه مثل الشركة (يقدّم خدمات) بس بدون سجل تجاري
  const isCompany = f.values.accountType === 'company' || f.values.accountType === 'technician';

  async function submit(e) {
    e.preventDefault();
    const res = await f.submit((v) => post('/auth/register', { ...v, email: v.email.trim(), phone: v.phone.trim() || null, turnstileToken: human.token() }));
    human.reset();
    if (res?.pending) navigate('/verify-email', { replace: true, state: { next: params.get('next'), email: res.email } });
  }

  const types = [
    registration?.customers !== false && { value: 'customer', icon: User, title: tr('أدوّر على خدمة', 'I need a service'), text: tr('حساب عميل', 'Customer account'), on: 'border-brand-500 bg-brand-50', ic: 'text-brand-600' },
    registration?.companies !== false && { value: 'company', icon: Building2, title: tr('عندي شركة', 'I have a business'), text: tr('منشأة بسجل تجاري', 'Business with a CR'), on: 'border-coral-400 bg-coral-50', ic: 'text-coral-600' },
    registration?.companies !== false && { value: 'technician', icon: Wrench, title: tr('فني مستقل', 'Independent technician'), text: tr('شغّال لحالي بدون سجل', 'I work on my own, no CR'), on: 'border-accent-400 bg-accent-50', ic: 'text-accent-600' },
  ].filter(Boolean);
  const closed = types.length === 0;
  const selectedClosed = !types.some((t) => t.value === f.values.accountType);

  const typePicker = (
    <fieldset>
      <legend className="label">{tr('نوع الحساب', 'Account type')}</legend>
      <div className={cx('grid gap-3', types.length > 2 ? 'grid-cols-1 sm:grid-cols-3' : types.length > 1 ? 'grid-cols-2' : 'grid-cols-1')}>
        {types.map((t) => {
          const on = f.values.accountType === t.value;
          return (
            <label
              key={t.value}
              className={cx(
                'relative flex cursor-pointer flex-col gap-3 rounded-2xl border p-4 transition duration-300 has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-brand-100',
                on ? cx(t.on, 'shadow-[var(--shadow-card)]') : 'border-[var(--line)] hover:border-slate-300'
              )}
            >
              <input type="radio" name="accountType" value={t.value} checked={on} onChange={f.set('accountType')} className="sr-only" />
              <span className={cx('flex size-10 items-center justify-center rounded-xl transition', on ? 'bg-white text-current shadow-sm' : 'bg-slate-100 text-slate-500')}>
                <t.icon className={cx('size-5', on && t.ic)} />
              </span>
              <span>
                <span className="block font-bold text-slate-900">{t.title}</span>
                <span className="block text-sm text-slate-500">{t.text}</span>
              </span>
              <span className={cx('absolute end-3 top-3 flex size-5 items-center justify-center rounded-full border transition', on ? 'border-transparent bg-brand-600 text-white' : 'border-slate-300 text-transparent')} aria-hidden="true">
                <Check className="size-3.5" strokeWidth={3} />
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );

  return (
    <AuthShell
      title={tr('أنشئ حسابك', 'Create your account')}
      subtitle={
        googleOnly
          ? tr('مجاني وبضغطة وحدة بحساب جوجل — بدون كلمة مرور ولا رمز تأكيد.', 'Free, in one tap with your Google account — no password, no confirmation code.')
          : tr('مجاني وبسيط. ما تحتاج حساب عشان تدوّر، بس للطلب والحفظ والتقييم.', 'Free and quick — you only need an account to send requests and save companies.')
      }
      footer={
        <>
          {tr('عندك حساب؟', 'Already have an account?')} <Link to="/login" className="link">{tr('سجّل الدخول', 'Sign in')}</Link>
        </>
      }
    >
      {closed ? (
        <Alert tone="info">{tr('التسجيل موقّف مؤقتًا. جرّب بعدين.', 'Registration is temporarily closed. Please try later.')}</Alert>
      ) : googleOnly ? (
        <div className="space-y-6">
          {selectedClosed && <Alert tone="info">{tr('التسجيل لهذا النوع من الحسابات موقّف حاليًا.', 'Registration for this account type is closed right now.')}</Alert>}
          {typePicker}
          {!selectedClosed && (
            <div className="space-y-3">
              <GoogleButton
                type={f.values.accountType}
                next={params.get('next')}
                label={f.values.accountType === 'technician' ? tr('سجّل كفني بحساب جوجل', 'Sign up as a technician with Google') : isCompany ? tr('سجّل شركتك بحساب جوجل', 'Sign up your business with Google') : tr('سجّل بحساب جوجل', 'Sign up with Google')}
              />
              <GoogleTerms />
            </div>
          )}
          {isCompany && (
            <p className="rounded-xl bg-slate-50 p-3 text-sm leading-6 text-slate-600">
              {tr(
                'حساب الشركة للشركة بس. لو تبي تطلب خدمات كعميل، سوّ حساب عميل بحساب جوجل ثاني.',
                'A business account is for the business only. To request services as a customer, create a customer account with another Google account.'
              )}
            </p>
          )}
        </div>
      ) : (
      <form onSubmit={submit} className="space-y-5" noValidate>
        {selectedClosed && <Alert tone="info">{tr('التسجيل لهذا النوع من الحسابات موقّف حاليًا.', 'Registration for this account type is closed right now.')}</Alert>}
        {registration?.emailReady === false && <Alert tone="warning">{tr('التسجيل مو متاح مؤقتًا لأن خدمة الإيميل مو مفعّلة.', 'Sign-up is temporarily unavailable because email is not configured.')}</Alert>}
        {typePicker}
        {!selectedClosed && <GoogleSignIn type={f.values.accountType} next={params.get('next')} />}
        <ErrorAlert error={f.error} />
        <TextField label={isCompany ? tr('اسمك (صاحب الحساب)', 'Your name (account owner)') : tr('الاسم', 'Full name')} icon={User} required autoComplete="name" value={f.values.name} onChange={f.set('name')} error={f.errors.name} maxLength={80} />
        <div>
          <TextField
            label={tr('الإيميل', 'Email')}
            icon={Mail}
            type="email"
            required
            autoComplete="email"
            value={f.values.email}
            onChange={f.set('email')}
            error={f.errors.email}
            placeholder="name@gmail.com"
            hint={tr('بنرسل رمز تأكيد على هذا الإيميل — اكتب إيميل حقيقي تستخدمه.', 'We’ll email you a confirmation code, so use an address you check.')}
          />
          {f.errors.email === 'email_typo' && f.meta?.suggestion && (
            <button
              type="button"
              className="mt-1.5 text-sm font-semibold text-brand-700 underline underline-offset-4"
              onClick={() => { f.setValues((s) => ({ ...s, email: f.meta.suggestion })); f.setErrors({}); }}
            >
              {tr('قصدك', 'Did you mean')} <bdi>{f.meta.suggestion}</bdi>؟
            </button>
          )}
        </div>
        <PhoneField label={tr('رقم الجوال (اختياري)', 'Mobile (optional)')} value={f.values.phone} onChange={f.set('phone')} error={f.errors.phone} />
        <div>
          <PasswordField label={tr('كلمة المرور', 'Password')} icon={Lock} required autoComplete="new-password" value={f.values.password} onChange={f.set('password')} error={f.errors.password} />
          {!f.errors.password && <PasswordStrength value={f.values.password} />}
        </div>
        <div>
          <Checkbox
            checked={f.values.acceptTerms}
            onChange={f.set('acceptTerms')}
            label={
              <>
                {tr('أوافق على', 'I agree to the')} <Link to="/terms" target="_blank" className="link">{tr('الشروط والأحكام', 'Terms')}</Link> {tr('و', 'and')}{' '}
                <Link to="/privacy" target="_blank" className="link">{tr('سياسة الخصوصية', 'Privacy policy')}</Link>
              </>
            }
          />
          {f.errors.acceptTerms && <p className="mt-1 text-sm text-rose-600">{tr('لازم توافق عشان تكمّل', 'You must accept to continue')}</p>}
        </div>
        {human.widget}
        <Button type="submit" size="lg" className="w-full" loading={f.submitting} disabled={selectedClosed}>
          {f.values.accountType === 'technician' ? tr('سوّ الحساب وكمّل ملفك كفني', 'Create account & set up your profile') : isCompany ? tr('سوّ الحساب وكمّل تسجيل الشركة', 'Create account & add your company') : tr('إنشاء الحساب', 'Create account')}
        </Button>
      </form>
      )}
    </AuthShell>
  );
}

// ——— نسيت كلمة المرور ———
export function ForgotPassword() {
  const { tr } = useI18n();
  usePageTitle(tr('نسيت كلمة المرور', 'Forgot password'));
  const f = useForm({ email: '' });
  const human = useTurnstile();
  const [done, setDone] = useState(false);

  async function submit(e) {
    e.preventDefault();
    const ok = await f.submit((v) => post('/auth/forgot-password', { email: v.email.trim(), turnstileToken: human.token() }));
    human.reset();
    if (ok) setDone(true);
  }

  return (
    <AuthShell
      title={tr('نسيت كلمة المرور؟', 'Forgot your password?')}
      subtitle={tr('أدخل إيميلك ونرسل لك رابط تعيّن فيه كلمة مرور جديدة.', 'Enter your email and we’ll send you a reset link.')}
      footer={<Link to="/login" className="link">{tr('ارجع لتسجيل الدخول', 'Back to sign in')}</Link>}
    >
      {done ? (
        <Alert tone="success" title={tr('شيّك على إيميلك', 'Check your inbox')}>
          {tr('إذا الإيميل مسجّل عندنا بتوصلك رسالة خلال دقايق. الرابط صالح 30 دقيقة. شيّك على مجلد الرسائل غير المرغوبة (Spam) بعد.', 'If that email has an account, a reset link is on its way (valid for 30 minutes). Don’t forget to check your spam folder.')}
        </Alert>
      ) : (
        <form onSubmit={submit} className="space-y-5" noValidate>
          <ErrorAlert error={f.error} />
          <TextField label={tr('الإيميل', 'Email')} icon={Mail} type="email" required autoComplete="email" value={f.values.email} onChange={f.set('email')} error={f.errors.email} placeholder="name@gmail.com" autoFocus />
          {human.widget}
          <Button type="submit" size="lg" className="w-full" loading={f.submitting}>{tr('أرسل الرابط', 'Send link')}</Button>
        </form>
      )}
    </AuthShell>
  );
}

// ——— تعيين كلمة مرور جديدة (وأيضًا إعداد حساب المالك لأول مرة) ———
export function ResetPassword() {
  const { tr } = useI18n();
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const welcome = params.get('welcome') === '1';
  // رابط دعوة الفني من صاحب الشركة: ترحيب بدل «كلمة مرور جديدة» (حسابه جديد، ما عنده أجهزة نطلّعه منها)
  const invite = params.get('invite') === '1';
  usePageTitle(welcome ? tr('إعداد حساب المالك', 'Owner setup') : invite ? tr('فعّل حسابك', 'Activate your account') : tr('كلمة مرور جديدة', 'New password'));
  const f = useForm({ password: '', confirm: '' });
  const [done, setDone] = useState(false);

  async function submit(e) {
    e.preventDefault();
    if (f.values.password !== f.values.confirm) {
      f.setErrors({ confirm: 'passwords_mismatch' });
      return;
    }
    const ok = await f.submit((v) => post('/auth/reset-password', { token, password: v.password }));
    if (ok) setDone(true);
  }

  return (
    <AuthShell
      title={welcome ? tr('هلا بك في فزعة', 'Welcome to Fazaa') : invite ? tr('هلا بك في الفريق', 'Welcome to the team') : tr('تعيين كلمة مرور جديدة', 'Set a new password')}
      subtitle={
        welcome
          ? tr('هذا حساب مالك المنصة. اختر كلمة مرور قوية ما تستخدمها في أي موقع ثاني (12 حرف أو أكثر).', 'This is the platform owner account. Choose a strong, unique password (12+ characters).')
          : invite
            ? tr('صاحب الشركة أضافك كفني في فزعة. اختر كلمة مرور لحسابك، وبعدها تدخل وتشوف المهام اللي تتوزع عليك.', 'Your company added you as a technician. Choose a password, then sign in to see the jobs assigned to you.')
            : tr('بعد التعيين بنطلّعك من كل الأجهزة عشان نحميك.', "You'll be signed out of all devices for safety.")
      }
    >
      {done ? (
        <div className="space-y-5">
          <Alert tone="success" title={tr('انحفظت كلمة المرور', 'Password saved')}>
            {welcome
              ? tr('سجّل الدخول الحين، وبيطلب منك الموقع تفعّل التحقق بخطوتين عن طريق تطبيق Google Authenticator عشان يحمي حساب الإدارة.', 'Sign in now; you will be asked to enable two-step verification.')
              : invite
                ? tr('حسابك جاهز. سجّل دخولك بإيميلك وكلمة المرور اللي اخترتها وتلقى مهامك.', 'Your account is ready. Sign in with your email and new password to see your jobs.')
                : tr('تقدر الحين تسجّل دخولك بكلمة المرور الجديدة.', 'You can now sign in with your new password.')}
          </Alert>
          <Button to={invite ? '/login?next=%2Fteam' : '/login'} size="lg" className="w-full">{tr('تسجيل الدخول', 'Sign in')}</Button>
        </div>
      ) : !token ? (
        <Alert tone="error">{tr('الرابط ناقص. اطلب رابط جديد.', 'Incomplete link. Request a new one.')}</Alert>
      ) : (
        <form onSubmit={submit} className="space-y-5" noValidate>
          <ErrorAlert error={f.error} />
          {f.error?.code === 'invalid_token' &&
            (invite ? (
              <p className="text-sm text-slate-600">{tr('رابط الدعوة انتهى أو استخدمته قبل. اطلب من صاحب الشركة يرسل لك الدعوة مرة ثانية، أو جرّب تسجّل دخولك.', 'This invite expired or was already used. Ask the owner to resend it, or try signing in.')}</p>
            ) : (
              <Link to="/forgot-password" className="link block">{tr('اطلب رابط جديد', 'Request a new link')}</Link>
            ))}
          <div>
            <PasswordField label={tr('كلمة المرور الجديدة', 'New password')} autoComplete="new-password" value={f.values.password} onChange={f.set('password')} error={f.errors.password} />
            {!f.errors.password && <PasswordStrength value={f.values.password} />}
          </div>
          <PasswordField
            label={tr('تأكيد كلمة المرور', 'Confirm password')}
            autoComplete="new-password"
            value={f.values.confirm}
            onChange={f.set('confirm')}
            error={f.errors.confirm === 'passwords_mismatch' ? undefined : f.errors.confirm}
          />
          {f.errors.confirm === 'passwords_mismatch' && <p className="-mt-3 text-sm text-rose-600">{tr('كلمتين المرور مو متطابقة', "Passwords don't match")}</p>}
          <Button type="submit" size="lg" className="w-full" loading={f.submitting}>{tr('احفظ كلمة المرور', 'Save password')}</Button>
        </form>
      )}
    </AuthShell>
  );
}

// ——— تأكيد البريد: بالرابط القادم في الرسالة، أو بالرمز المكوّن من 6 أرقام ———
function VerifyByLink({ token }) {
  const { tr, locale } = useI18n();
  const { user, refresh } = useAuth();
  const [state, setState] = useState({ status: 'loading' });
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    post('/auth/verify-email', { token })
      .then(() => {
        setState({ status: 'done' });
        refresh();
      })
      .catch((error) => setState({ status: 'error', error }));
  }, [token, refresh]);

  return (
    <AuthShell title={tr('تأكيد الإيميل', 'Email verification')}>
      {state.status === 'loading' && (
        <div className="flex items-center gap-3 text-slate-600">
          <Spinner /> {tr('لحظات، نأكّد...', 'Verifying...')}
        </div>
      )}
      {state.status === 'done' && (
        <div className="space-y-5">
          <div className="flex items-center gap-3 rounded-2xl bg-emerald-50 p-5 text-emerald-900">
            <MailCheck className="size-8 shrink-0" />
            <p className="text-lg font-semibold">{tr('تم تأكيد إيميلك!', 'Your email is verified!')}</p>
          </div>
          <Button to={user ? homeFor({ ...user, emailVerified: true }) : '/login'} size="lg" className="w-full">{user ? tr('كمّل', 'Continue') : tr('تسجيل الدخول', 'Sign in')}</Button>
        </div>
      )}
      {state.status === 'error' && (
        <div className="space-y-5">
          <Alert tone="error">{errorMessage(state.error, locale)}</Alert>
          <Button to={user ? '/verify-email' : '/login'} variant="secondary">{user ? tr('أكّد بالرمز بدالها', 'Use the code instead') : tr('تسجيل الدخول', 'Sign in')}</Button>
        </div>
      )}
    </AuthShell>
  );
}

// pendingEmail: بعد التسجيل مباشرة (ما فيه دخول للحين) — الرمز يأكد البريد ويدخّل الحساب
function VerifyByCode({ pendingEmail }) {
  const { tr, locale } = useI18n();
  const { user: signedIn, setUser, logout, refresh } = useAuth();
  const user = signedIn || { email: pendingEmail };
  const navigate = useNavigate();
  const location = useLocation();
  const [code, setCode] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const v = user.verification || {};
  const devMail = v.emailMode === 'dev-log';
  const [notice, setNotice] = useState(v.sentAt && !v.delivered && !devMail ? 'not_sent' : null);
  const [cooldown, setCooldown] = useState(v.resendIn || 0);
  const [editing, setEditing] = useState(false);
  const change = useForm({ email: '' });
  const next = location.state?.next;

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  async function verify(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await post('/auth/verify-email-code', { code: code.trim(), ...(signedIn ? {} : { email: pendingEmail }) });
      if (!res.user) return navigate('/login', { replace: true });
      setUser(res.user);
      navigate(safeNext(next, homeFor(res.user)), { replace: true });
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    setError(null);
    try {
      const res = await post('/auth/resend-verification', signedIn ? undefined : { email: pendingEmail });
      setNotice(devMail ? null : res.emailSent ? 'sent' : 'not_sent');
      setCooldown(60);
      if (signedIn) refresh();
    } catch (err) {
      if (err.data?.retryAfter) setCooldown(err.data.retryAfter);
      setError(err);
    }
  }

  async function changeEmail(e) {
    e.preventDefault();
    const res = await change.submit((v) => post('/auth/change-email', { email: v.email.trim() }));
    if (res?.user) {
      setUser(res.user);
      setEditing(false);
      setNotice(res.emailSent ? 'sent' : 'not_sent');
      setCooldown(60);
      setCode('');
    }
  }

  const fieldErr = error?.fields?.code;

  return (
    <AuthShell
      title={tr('أكّد إيميلك', 'Confirm your email')}
      subtitle={
        <>
          {devMail ? tr('رمز من 6 أرقام لتأكيد', 'A 6-digit code to confirm') : tr('أرسلنا رمز من 6 أرقام على', 'We sent a 6-digit code to')}{' '}
          <bdi className="font-semibold text-slate-900">{user.email}</bdi>
          {!devMail && (
            <>
              <br />
              <span className="text-sm">{tr('ما وصلتك؟ شيّك على مجلد الرسائل غير المرغوبة (Spam).', "Didn't get it? Check your spam folder.")}</span>
            </>
          )}
        </>
      }
      footer={
        signedIn ? (
          <button type="button" className="text-sm text-slate-500 hover:text-slate-800" onClick={() => { navigate('/'); logout(); }}>
            {tr('تسجيل الخروج', 'Sign out')}
          </button>
        ) : (
          <Link to="/login" className="text-sm text-slate-500 hover:text-slate-800">{tr('تسجيل الدخول', 'Sign in')}</Link>
        )
      }
    >
      <div className="mb-6 flex justify-center">
        <span className="flex size-16 items-center justify-center rounded-2xl bg-coral-50 text-coral-500 ring-1 ring-coral-100">
          <MailOpen className="size-8" />
        </span>
      </div>
      {devMail && (
        <Alert tone="warning" className="mb-4" title={tr('إرسال الإيميل مو مفعّل على هذا الجهاز للحين', 'Email sending is not set up on this computer yet')}>
          {tr(
            'الرسالة ما انرسلت على Gmail. عشان تفعّل الإرسال الحقيقي: افتح مجلد المشروع واضغط دبل كليك على SETUP-SALLAH.bat واختر 1 (البريد). مؤقتًا: الرمز مكتوب في النافذة السوداء حقت فزعة (دوّر على dev-mail).',
            'The message was not sent to your inbox. To enable real sending, double-click SETUP-SALLAH.bat in the project folder and choose 1 (Email). For now, the code is printed in the black Fazaa window (look for dev-mail).'
          )}
        </Alert>
      )}
      {notice === 'sent' && <Alert tone="success" className="mb-4">{tr('أرسلنا رمز جديد على إيميلك.', 'A new code was sent.')}</Alert>}
      {notice === 'not_sent' && (
        <Alert tone="warning" className="mb-4">
          {tr('ما قدرنا نرسل الرسالة الحين لأن خدمة الإيميل في المنصة مو مفعّلة للحين. جرّب بعدين أو كلّمنا.', 'We could not send the email right now. Please try again later or contact us.')}
        </Alert>
      )}
      {editing ? (
        <form onSubmit={changeEmail} className="space-y-4" noValidate>
          <ErrorAlert error={change.error} />
          <TextField label={tr('الإيميل الصحيح', 'Correct email')} type="email" autoComplete="email" value={change.values.email} onChange={change.set('email')} error={change.errors.email} placeholder="name@gmail.com" autoFocus />
          {change.errors.email === 'email_typo' && change.meta?.suggestion && (
            <button type="button" className="text-sm font-semibold text-brand-700 underline" onClick={() => change.setValues({ email: change.meta.suggestion })}>
              {tr('قصدك', 'Did you mean')} <bdi>{change.meta.suggestion}</bdi>؟
            </button>
          )}
          <div className="flex gap-2">
            <Button type="submit" loading={change.submitting} className="flex-1">{tr('احفظ وأرسل رمز جديد', 'Save & send code')}</Button>
            <Button variant="ghost" onClick={() => setEditing(false)}>{tr('إلغاء', 'Cancel')}</Button>
          </div>
        </form>
      ) : (
        <form onSubmit={verify} className="space-y-5" noValidate>
          {error && !fieldErr && <Alert tone="error">{errorMessage(error, locale)}</Alert>}
          <TextField
            label={tr('رمز التأكيد', 'Confirmation code')}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            inputMode="numeric"
            autoComplete="one-time-code"
            placeholder="••••••"
            dir="ltr"
            inputClassName="text-center text-3xl tracking-[0.4em] tabular-nums"
            error={fieldErr}
            autoFocus
          />
          <Button type="submit" size="lg" className="w-full" loading={busy} disabled={code.length !== 6}>{tr('تأكيد', 'Confirm')}</Button>
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <button type="button" className="link inline-flex items-center gap-1.5 disabled:text-slate-400 disabled:no-underline" onClick={resend} disabled={cooldown > 0}>
              <RefreshCw className="size-4" /> {cooldown > 0 ? tr(`إعادة الإرسال بعد ${cooldown} ث`, `Resend in ${cooldown}s`) : tr('إعادة إرسال الرمز', 'Resend code')}
            </button>
            {signedIn ? (
              <button type="button" className="inline-flex items-center gap-1.5 text-slate-600 hover:text-slate-900" onClick={() => { setEditing(true); change.setValues({ email: '' }); }}>
                <Pencil className="size-4" /> {tr('الإيميل غلط؟ عدّله', 'Wrong email? Change it')}
              </button>
            ) : (
              <Link to="/register" className="inline-flex items-center gap-1.5 text-slate-600 hover:text-slate-900">
                <Pencil className="size-4" /> {tr('الإيميل غلط؟ سجّل من جديد', 'Wrong email? Sign up again')}
              </Link>
            )}
          </div>
        </form>
      )}
    </AuthShell>
  );
}

export function VerifyEmail() {
  const { tr } = useI18n();
  const { user, loading } = useAuth();
  const location = useLocation();
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  usePageTitle(tr('أكّد الإيميل', 'Verify email'));

  if (token) return <VerifyByLink token={token} />;
  if (loading) return null;
  if (!user && location.state?.email) return <VerifyByCode pendingEmail={location.state.email} />;
  if (!user) return <Navigate to="/login" replace />;
  if (user.emailVerified) return <Navigate to={homeFor(user)} replace />;
  return <VerifyByCode />;
}
