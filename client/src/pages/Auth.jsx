import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { User, Building2, ShieldCheck, BadgeCheck, Lock, MailCheck, MailOpen, Pencil, RefreshCw } from 'lucide-react';
import Logo from '../components/Logo.jsx';
import { Alert, Button, Checkbox, ErrorAlert, PasswordField, PasswordStrength, Spinner, TextField, useForm, cx } from '../components/ui.jsx';
import { safeNext } from '../components/Guards.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useAuth, homeFor } from '../lib/auth.jsx';
import { useSite } from '../lib/site.jsx';
import { post } from '../lib/api.js';
import { errorMessage } from '../lib/messages.js';
import { usePageTitle } from '../lib/usePageTitle.js';

function AuthShell({ title, subtitle, children, footer }) {
  const { tr } = useI18n();
  const points = [
    [BadgeCheck, tr('شركات بسجلات تجارية متحقق منها', 'Companies with verified registrations'), 'bg-emerald-100 text-emerald-700'],
    [ShieldCheck, tr('بياناتك محمية ومشفّرة، ولا نشاركها إلا مع الشركة التي تختارها', 'Your data is encrypted and only shared with the company you choose'), 'bg-sky-100 text-sky-700'],
    [Lock, tr('تحقق بخطوتين اختياري لحماية إضافية', 'Optional two-step verification'), 'bg-violet-100 text-violet-700'],
  ];
  return (
    <div className="grid min-h-dvh bg-white lg:grid-cols-[1fr_1.1fr]">
      <div className="flex flex-col px-4 py-6 sm:px-10">
        <div className="flex items-center justify-between">
          <Logo />
          <Link to="/" className="text-sm font-medium text-slate-600 hover:text-brand-700">{tr('العودة للموقع', 'Back to site')}</Link>
        </div>
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-10">
          <h1 className="text-3xl font-bold">{title}</h1>
          {subtitle && <div className="mt-2 text-slate-600">{subtitle}</div>}
          <div className="mt-8">{children}</div>
          {footer && <div className="mt-8 text-center text-[15px] text-slate-600">{footer}</div>}
        </div>
      </div>
      <div className="hero-bg hidden flex-col justify-center border-s border-stone-200/70 p-12 lg:flex">
        <div className="max-w-md">
          <h2 className="text-3xl font-bold">
            {tr('كل خدماتك', 'All your services')} <span className="mark text-brand-700">{tr('في مكان واحد', 'in one place')}</span>
          </h2>
          <ul className="mt-8 space-y-5">
            {points.map(([IconC, text, cls]) => (
              <li key={text} className="flex items-start gap-3 text-lg text-slate-700">
                <span className={cx('flex size-10 shrink-0 items-center justify-center rounded-xl', cls)}>
                  <IconC className="size-5" />
                </span>
                {text}
              </li>
            ))}
          </ul>
        </div>
      </div>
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
  const [step, setStep] = useState('password');
  const [code, setCode] = useState('');
  const [useRecovery, setUseRecovery] = useState(false);
  const [mfaError, setMfaError] = useState(null);
  const [verifying, setVerifying] = useState(false);
  const codeRef = useRef(null);

  const go = (user) => navigate(!user.emailVerified ? '/verify-email' : safeNext(next, homeFor(user)), { replace: true });

  async function submitPassword(e) {
    e.preventDefault();
    const res = await f.submit((v) => login(v.email.trim(), v.password, v.remember));
    if (!res) return;
    if (res.mfaRequired) {
      setStep('mfa');
      setTimeout(() => codeRef.current?.focus(), 50);
    } else go(res.user);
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
    return (
      <AuthShell
        title={tr('خطوة التحقق الثانية', 'Two-step verification')}
        subtitle={
          useRecovery
            ? tr('أدخل أحد رموز الاسترداد التي حفظتها عند تفعيل التحقق بخطوتين.', 'Enter one of your saved recovery codes.')
            : tr('افتح تطبيق المصادقة (Google Authenticator أو Microsoft Authenticator) وأدخل الرمز المكوّن من 6 أرقام.', 'Open your authenticator app and enter the 6-digit code.')
        }
      >
        <form onSubmit={submitCode} className="space-y-5" noValidate>
          {mfaError && <Alert tone="error">{errorMessage(mfaError, locale)}</Alert>}
          <TextField
            ref={codeRef}
            label={useRecovery ? tr('رمز الاسترداد', 'Recovery code') : tr('رمز التحقق', 'Verification code')}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            inputMode={useRecovery ? 'text' : 'numeric'}
            autoComplete="one-time-code"
            maxLength={useRecovery ? 11 : 6}
            placeholder={useRecovery ? 'XXXXX-XXXXX' : '123456'}
            dir="ltr"
            inputClassName="text-center text-2xl tracking-[0.3em] tabular-nums"
            autoFocus
          />
          <Button type="submit" size="lg" className="w-full" loading={verifying} disabled={code.trim().length < 6}>
            {tr('تأكيد الدخول', 'Verify')}
          </Button>
          <div className="flex justify-between text-sm">
            <button type="button" className="link" onClick={() => { setUseRecovery((r) => !r); setCode(''); setMfaError(null); }}>
              {useRecovery ? tr('استخدام رمز التطبيق', 'Use app code') : tr('فقدت جوالك؟ استخدم رمز استرداد', 'Lost your phone? Use a recovery code')}
            </button>
            <button type="button" className="text-slate-500 hover:text-slate-800" onClick={() => setStep('password')}>{tr('رجوع', 'Back')}</button>
          </div>
        </form>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title={tr('أهلًا بعودتك 👋', 'Welcome back 👋')}
      subtitle={tr('سجّل دخولك لمتابعة طلباتك وشركاتك المحفوظة.', 'Sign in to follow your requests and saved companies.')}
      footer={
        <>
          {tr('ليس لديك حساب؟', "Don't have an account?")}{' '}
          <Link to={`/register${next ? `?next=${encodeURIComponent(next)}` : ''}`} className="link">{tr('أنشئ حسابًا مجانًا', 'Create a free account')}</Link>
        </>
      }
    >
      <form onSubmit={submitPassword} className="space-y-5" noValidate>
        <ErrorAlert error={f.error} />
        <TextField label={tr('البريد الإلكتروني', 'Email')} type="email" autoComplete="email" required value={f.values.email} onChange={f.set('email')} error={f.errors.email} placeholder="name@gmail.com" autoFocus />
        <PasswordField label={tr('كلمة المرور', 'Password')} autoComplete="current-password" required value={f.values.password} onChange={f.set('password')} error={f.errors.password} />
        <div className="flex items-center justify-between gap-3">
          <Checkbox label={tr('تذكرني على هذا الجهاز', 'Remember me')} checked={f.values.remember} onChange={f.set('remember')} />
          <Link to="/forgot-password" className="link text-sm">{tr('نسيت كلمة المرور؟', 'Forgot password?')}</Link>
        </div>
        <Button type="submit" size="lg" className="w-full" loading={f.submitting}>{tr('تسجيل الدخول', 'Sign in')}</Button>
      </form>
    </AuthShell>
  );
}

// ——— إنشاء حساب ———
export function Register() {
  const { tr } = useI18n();
  const { setUser } = useAuth();
  const { registration } = useSite();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  usePageTitle(tr('إنشاء حساب', 'Create account'));

  const f = useForm({
    accountType: params.get('type') === 'company' ? 'company' : 'customer',
    name: '',
    email: '',
    phone: '',
    password: '',
    acceptTerms: false,
  });
  const isCompany = f.values.accountType === 'company';

  async function submit(e) {
    e.preventDefault();
    const res = await f.submit((v) => post('/auth/register', { ...v, email: v.email.trim(), phone: v.phone.trim() || null }));
    if (res?.user) {
      setUser(res.user);
      navigate('/verify-email', { replace: true, state: { next: params.get('next') } });
    }
  }

  const types = [
    registration?.customers !== false && { value: 'customer', icon: User, title: tr('أبحث عن خدمة', 'I need a service'), text: tr('حساب عميل', 'Customer account'), on: 'border-brand-500 bg-brand-50', ic: 'text-brand-600' },
    registration?.companies !== false && { value: 'company', icon: Building2, title: tr('أقدّم خدمات', 'I provide services'), text: tr('حساب شركة', 'Business account'), on: 'border-coral-400 bg-coral-50', ic: 'text-coral-600' },
  ].filter(Boolean);
  const closed = types.length === 0;
  const selectedClosed = !types.some((t) => t.value === f.values.accountType);

  return (
    <AuthShell
      title={tr('أنشئ حسابك', 'Create your account')}
      subtitle={tr('مجاني وبسيط. لا تحتاج حسابًا للبحث، فقط للطلب والحفظ والتقييم.', 'Free and simple. You only need an account to request, save and review.')}
      footer={
        <>
          {tr('لديك حساب؟', 'Already have an account?')} <Link to="/login" className="link">{tr('سجّل الدخول', 'Sign in')}</Link>
        </>
      }
    >
      {closed ? (
        <Alert tone="info">{tr('التسجيل متوقف مؤقتًا. حاول لاحقًا.', 'Registration is temporarily closed. Please try later.')}</Alert>
      ) : (
      <form onSubmit={submit} className="space-y-5" noValidate>
        {selectedClosed && <Alert tone="info">{tr('التسجيل لهذا النوع من الحسابات متوقف حاليًا.', 'Registration for this account type is closed right now.')}</Alert>}
        {registration?.emailReady === false && <Alert tone="warning">{tr('التسجيل غير متاح مؤقتًا لأن خدمة البريد غير مفعلة.', 'Sign-up is temporarily unavailable because email is not configured.')}</Alert>}
        <fieldset>
          <legend className="label">{tr('نوع الحساب', 'Account type')}</legend>
          <div className={cx('grid gap-3', types.length > 1 ? 'grid-cols-2' : 'grid-cols-1')}>
            {types.map((t) => (
              <label
                key={t.value}
                className={cx(
                  'flex cursor-pointer flex-col items-center gap-1 rounded-2xl border-2 p-4 text-center transition',
                  f.values.accountType === t.value ? t.on : 'border-stone-200 hover:border-stone-300'
                )}
              >
                <input type="radio" name="accountType" value={t.value} checked={f.values.accountType === t.value} onChange={f.set('accountType')} className="sr-only" />
                <t.icon className={cx('size-7', f.values.accountType === t.value ? t.ic : 'text-slate-400')} />
                <span className="font-bold text-slate-900">{t.title}</span>
                <span className="text-sm text-slate-500">{t.text}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <ErrorAlert error={f.error} />
        <TextField label={isCompany ? tr('اسمك (صاحب الحساب)', 'Your name (account owner)') : tr('الاسم', 'Full name')} required autoComplete="name" value={f.values.name} onChange={f.set('name')} error={f.errors.name} maxLength={80} />
        <div>
          <TextField
            label={tr('البريد الإلكتروني', 'Email')}
            type="email"
            required
            autoComplete="email"
            value={f.values.email}
            onChange={f.set('email')}
            error={f.errors.email}
            placeholder="name@gmail.com"
            hint={tr('سنرسل رمز تأكيد إلى هذا البريد — اكتب بريدًا حقيقيًا تستخدمه.', "We'll send a confirmation code — use a real email you check.")}
          />
          {f.errors.email === 'email_typo' && f.meta?.suggestion && (
            <button
              type="button"
              className="mt-1.5 text-sm font-semibold text-brand-700 underline underline-offset-4"
              onClick={() => { f.setValues((s) => ({ ...s, email: f.meta.suggestion })); f.setErrors({}); }}
            >
              {tr('هل تقصد', 'Did you mean')} <bdi>{f.meta.suggestion}</bdi>؟
            </button>
          )}
        </div>
        <TextField label={tr('رقم الجوال (اختياري)', 'Mobile (optional)')} type="tel" inputMode="tel" autoComplete="tel" value={f.values.phone} onChange={f.set('phone')} error={f.errors.phone} placeholder="05XXXXXXXX" />
        <div>
          <PasswordField label={tr('كلمة المرور', 'Password')} required autoComplete="new-password" value={f.values.password} onChange={f.set('password')} error={f.errors.password} />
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
          {f.errors.acceptTerms && <p className="mt-1 text-sm text-rose-600">{tr('يجب الموافقة للمتابعة', 'You must accept to continue')}</p>}
        </div>
        <Button type="submit" size="lg" className="w-full" loading={f.submitting} disabled={selectedClosed}>
          {isCompany ? tr('إنشاء الحساب والمتابعة لتسجيل الشركة', 'Create account & register company') : tr('إنشاء الحساب', 'Create account')}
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
  const [done, setDone] = useState(false);

  async function submit(e) {
    e.preventDefault();
    const ok = await f.submit((v) => post('/auth/forgot-password', { email: v.email.trim() }));
    if (ok) setDone(true);
  }

  return (
    <AuthShell
      title={tr('نسيت كلمة المرور؟', 'Forgot your password?')}
      subtitle={tr('أدخل بريدك وسنرسل لك رابطًا لتعيين كلمة مرور جديدة.', "Enter your email and we'll send a reset link.")}
      footer={<Link to="/login" className="link">{tr('العودة لتسجيل الدخول', 'Back to sign in')}</Link>}
    >
      {done ? (
        <Alert tone="success" title={tr('تحقق من بريدك', 'Check your inbox')}>
          {tr('إذا كان البريد مسجلًا لدينا فستصلك رسالة خلال دقائق. الرابط صالح لمدة 30 دقيقة. تحقق من مجلد الرسائل غير المرغوبة (Spam) أيضًا.', 'If the email is registered, a link will arrive shortly (valid 30 minutes). Check spam too.')}
        </Alert>
      ) : (
        <form onSubmit={submit} className="space-y-5" noValidate>
          <ErrorAlert error={f.error} />
          <TextField label={tr('البريد الإلكتروني', 'Email')} type="email" required autoComplete="email" value={f.values.email} onChange={f.set('email')} error={f.errors.email} autoFocus />
          <Button type="submit" size="lg" className="w-full" loading={f.submitting}>{tr('إرسال الرابط', 'Send link')}</Button>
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
  usePageTitle(welcome ? tr('إعداد حساب المالك', 'Owner setup') : tr('كلمة مرور جديدة', 'New password'));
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
      title={welcome ? tr('أهلًا بك في صلّح 👑', 'Welcome to Sallah 👑') : tr('تعيين كلمة مرور جديدة', 'Set a new password')}
      subtitle={
        welcome
          ? tr('هذا حساب مالك المنصة. اختر كلمة مرور قوية لا تستخدمها في أي موقع آخر (12 حرفًا أو أكثر).', 'This is the platform owner account. Choose a strong, unique password (12+ characters).')
          : tr('بعد التعيين سيتم تسجيل خروجك من جميع الأجهزة لحمايتك.', "You'll be signed out of all devices for safety.")
      }
    >
      {done ? (
        <div className="space-y-5">
          <Alert tone="success" title={tr('تم حفظ كلمة المرور', 'Password saved')}>
            {welcome
              ? tr('سجّل الدخول الآن، وسيطلب منك الموقع تفعيل التحقق بخطوتين عبر تطبيق Google Authenticator لحماية حساب الإدارة.', 'Sign in now; you will be asked to enable two-step verification.')
              : tr('يمكنك الآن تسجيل الدخول بكلمة المرور الجديدة.', 'You can now sign in with your new password.')}
          </Alert>
          <Button to="/login" size="lg" className="w-full">{tr('تسجيل الدخول', 'Sign in')}</Button>
        </div>
      ) : !token ? (
        <Alert tone="error">{tr('الرابط غير مكتمل. اطلب رابطًا جديدًا.', 'Incomplete link. Request a new one.')}</Alert>
      ) : (
        <form onSubmit={submit} className="space-y-5" noValidate>
          <ErrorAlert error={f.error} />
          {f.error?.code === 'invalid_token' && <Link to="/forgot-password" className="link block">{tr('اطلب رابطًا جديدًا', 'Request a new link')}</Link>}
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
          {f.errors.confirm === 'passwords_mismatch' && <p className="-mt-3 text-sm text-rose-600">{tr('كلمتا المرور غير متطابقتين', "Passwords don't match")}</p>}
          <Button type="submit" size="lg" className="w-full" loading={f.submitting}>{tr('حفظ كلمة المرور', 'Save password')}</Button>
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
    <AuthShell title={tr('تأكيد البريد الإلكتروني', 'Email verification')}>
      {state.status === 'loading' && (
        <div className="flex items-center gap-3 text-slate-600">
          <Spinner /> {tr('جارِ التأكيد...', 'Verifying...')}
        </div>
      )}
      {state.status === 'done' && (
        <div className="space-y-5">
          <div className="flex items-center gap-3 rounded-2xl bg-emerald-50 p-5 text-emerald-900">
            <MailCheck className="size-8 shrink-0" />
            <p className="text-lg font-semibold">{tr('تم تأكيد بريدك بنجاح!', 'Your email is verified!')}</p>
          </div>
          <Button to={user ? homeFor({ ...user, emailVerified: true }) : '/login'} size="lg" className="w-full">{user ? tr('متابعة', 'Continue') : tr('تسجيل الدخول', 'Sign in')}</Button>
        </div>
      )}
      {state.status === 'error' && (
        <div className="space-y-5">
          <Alert tone="error">{errorMessage(state.error, locale)}</Alert>
          <Button to={user ? '/verify-email' : '/login'} variant="secondary">{user ? tr('التأكيد بالرمز بدلًا من ذلك', 'Use the code instead') : tr('تسجيل الدخول', 'Sign in')}</Button>
        </div>
      )}
    </AuthShell>
  );
}

function VerifyByCode() {
  const { tr, locale } = useI18n();
  const { user, setUser, logout, refresh } = useAuth();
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
      const res = await post('/auth/verify-email-code', { code: code.trim() });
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
      const res = await post('/auth/resend-verification');
      setNotice(devMail ? null : res.emailSent ? 'sent' : 'not_sent');
      setCooldown(60);
      refresh();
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
      title={tr('أكّد بريدك الإلكتروني', 'Confirm your email')}
      subtitle={
        <>
          {devMail ? tr('رمز من 6 أرقام لتأكيد', 'A 6-digit code to confirm') : tr('أرسلنا رمزًا من 6 أرقام إلى', 'We sent a 6-digit code to')}{' '}
          <bdi className="font-semibold text-slate-900">{user.email}</bdi>
          {!devMail && (
            <>
              <br />
              <span className="text-sm">{tr('لم تصلك؟ تحقق من مجلد الرسائل غير المرغوبة (Spam).', "Didn't get it? Check your spam folder.")}</span>
            </>
          )}
        </>
      }
      footer={
        <button type="button" className="text-sm text-slate-500 hover:text-slate-800" onClick={async () => { await logout(); navigate('/'); }}>
          {tr('تسجيل الخروج', 'Sign out')}
        </button>
      }
    >
      <div className="mb-6 flex justify-center">
        <span className="flex size-16 items-center justify-center rounded-2xl bg-coral-50 text-coral-500 ring-1 ring-coral-100">
          <MailOpen className="size-8" />
        </span>
      </div>
      {devMail && (
        <Alert tone="warning" className="mb-4" title={tr('إرسال البريد غير مُفعّل على هذا الجهاز بعد', 'Email sending is not set up on this computer yet')}>
          {tr(
            'الرسالة لم تُرسل إلى Gmail. لتفعيل الإرسال الحقيقي: افتح فولدر المشروع واضغط دبل كليك على SETUP-SALLAH.bat واختر 1 (البريد). مؤقتًا: الرمز مكتوب في النافذة السوداء لصلّح (ابحث عن dev-mail).',
            'The message was not sent to your inbox. To enable real sending, double-click SETUP-SALLAH.bat in the project folder and choose 1 (Email). For now, the code is printed in the black Sallah window (look for dev-mail).'
          )}
        </Alert>
      )}
      {notice === 'sent' && <Alert tone="success" className="mb-4">{tr('تم إرسال رمز جديد إلى بريدك.', 'A new code was sent.')}</Alert>}
      {notice === 'not_sent' && (
        <Alert tone="warning" className="mb-4">
          {tr('تعذر إرسال الرسالة الآن لأن خدمة البريد في المنصة غير مُفعّلة بعد. أعد المحاولة لاحقًا أو تواصل معنا.', 'We could not send the email right now. Please try again later or contact us.')}
        </Alert>
      )}
      {editing ? (
        <form onSubmit={changeEmail} className="space-y-4" noValidate>
          <ErrorAlert error={change.error} />
          <TextField label={tr('البريد الصحيح', 'Correct email')} type="email" autoComplete="email" value={change.values.email} onChange={change.set('email')} error={change.errors.email} placeholder="name@gmail.com" autoFocus />
          {change.errors.email === 'email_typo' && change.meta?.suggestion && (
            <button type="button" className="text-sm font-semibold text-brand-700 underline" onClick={() => change.setValues({ email: change.meta.suggestion })}>
              {tr('هل تقصد', 'Did you mean')} <bdi>{change.meta.suggestion}</bdi>؟
            </button>
          )}
          <div className="flex gap-2">
            <Button type="submit" loading={change.submitting} className="flex-1">{tr('حفظ وإرسال رمز جديد', 'Save & send code')}</Button>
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
            <button type="button" className="inline-flex items-center gap-1.5 text-slate-600 hover:text-slate-900" onClick={() => { setEditing(true); change.setValues({ email: '' }); }}>
              <Pencil className="size-4" /> {tr('البريد غير صحيح؟ عدّله', 'Wrong email? Change it')}
            </button>
          </div>
        </form>
      )}
    </AuthShell>
  );
}

export function VerifyEmail() {
  const { tr } = useI18n();
  const { user, loading } = useAuth();
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  usePageTitle(tr('تأكيد البريد', 'Verify email'));

  if (token) return <VerifyByLink token={token} />;
  if (loading) return null;
  if (!user) return <Navigate to="/login" replace />;
  if (user.emailVerified) return <Navigate to={homeFor(user)} replace />;
  return <VerifyByCode />;
}
