import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ShieldCheck, Smartphone, KeyRound, Monitor, LogOut, Copy, Download, AlertTriangle } from 'lucide-react';
import { Alert, Badge, Button, ErrorAlert, Modal, PasswordField, PasswordStrength, TextField, useForm } from '../../components/ui.jsx';
import { useI18n } from '../../lib/i18n.jsx';
import { useAuth } from '../../lib/auth.jsx';
import { useToast } from '../../lib/toast.jsx';
import { get, post, del } from '../../lib/api.js';
import { errorMessage } from '../../lib/messages.js';
import { timeAgo } from '../../lib/format.js';
import { usePageTitle } from '../../lib/usePageTitle.js';

function describeAgent(ua = '') {
  const os = /iPhone|iPad/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : '';
  const browser = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : '';
  return [browser, os].filter(Boolean).join(' · ') || ua.slice(0, 40) || '—';
}

function RecoveryCodes({ codes, onClose }) {
  const { tr } = useI18n();
  const toast = useToast();
  const text = codes.join('\n');
  return (
    <Modal
      open
      onClose={onClose}
      title={tr('رموز الاسترداد', 'Recovery codes')}
      footer={<Button onClick={onClose}>{tr('حفظتها في مكان آمن', "I've saved them")}</Button>}
    >
      <Alert tone="warning" title={tr('احفظ هذه الرموز الآن', 'Save these codes now')}>
        {tr('إذا فقدت جوالك يمكنك الدخول بأحد هذه الرموز. كل رمز يعمل مرة واحدة فقط، ولن تظهر مرة أخرى.', "If you lose your phone, use one of these to sign in. Each works once and won't be shown again.")}
      </Alert>
      <ul className="my-4 grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-4 font-mono text-[15px]" dir="ltr">
        {codes.map((c) => <li key={c}>{c}</li>)}
      </ul>
      <div className="flex gap-2">
        <Button
          variant="secondary"
          size="sm"
          onClick={() => {
            navigator.clipboard?.writeText(text);
            toast.success(tr('تم النسخ', 'Copied'));
          }}
        >
          <Copy className="size-4" /> {tr('نسخ', 'Copy')}
        </Button>
        <Button variant="secondary" size="sm" href={`data:text/plain;charset=utf-8,${encodeURIComponent(`Sallah recovery codes\n\n${text}`)}`} download="sallah-recovery-codes.txt">
          <Download className="size-4" /> {tr('تنزيل', 'Download')}
        </Button>
      </div>
    </Modal>
  );
}

function TwoFactor() {
  const { tr, locale } = useI18n();
  const { user, refresh } = useAuth();
  const toast = useToast();
  const [setup, setSetup] = useState(null);
  const [codes, setCodes] = useState(null);
  const [loading, setLoading] = useState(false);
  const [disableOpen, setDisableOpen] = useState(false);
  const enable = useForm({ code: '' });
  const disable = useForm({ password: '', code: '' });
  const regen = useForm({ code: '' });
  const [regenOpen, setRegenOpen] = useState(false);

  async function start() {
    setLoading(true);
    try {
      setSetup(await post('/auth/2fa/setup'));
    } catch (err) {
      toast.error(errorMessage(err, locale));
    } finally {
      setLoading(false);
    }
  }

  async function confirmEnable(e) {
    e.preventDefault();
    const res = await enable.submit((v) => post('/auth/2fa/enable', { code: v.code.trim() }));
    if (res?.recoveryCodes) {
      setSetup(null);
      setCodes(res.recoveryCodes);
      refresh();
    }
  }

  async function confirmDisable(e) {
    e.preventDefault();
    const res = await disable.submit((v) => post('/auth/2fa/disable', v));
    if (res) {
      setDisableOpen(false);
      refresh();
      toast.success(tr('تم إيقاف التحقق بخطوتين', 'Two-step verification turned off'));
    }
  }

  async function confirmRegen(e) {
    e.preventDefault();
    const res = await regen.submit((v) => post('/auth/2fa/recovery-codes', { code: v.code.trim() }));
    if (res?.recoveryCodes) {
      setRegenOpen(false);
      setCodes(res.recoveryCodes);
    }
  }

  return (
    <section className="card p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600"><Smartphone className="size-5.5" /></span>
          <div>
            <h2 className="text-lg font-bold">{tr('التحقق بخطوتين', 'Two-step verification')}</h2>
            <p className="text-slate-600">{tr('حماية إضافية: عند الدخول نطلب رمزًا من تطبيق على جوالك بجانب كلمة المرور.', 'Extra protection: sign-in also needs a code from your phone.')}</p>
          </div>
        </div>
        {user.totpEnabled ? <Badge tone="green" icon={ShieldCheck}>{tr('مفعّل', 'On')}</Badge> : <Badge tone="amber">{tr('غير مفعّل', 'Off')}</Badge>}
      </div>

      {user.mfaSetupRequired && (
        <Alert tone="warning" className="mt-4" title={tr('مطلوب لحساب الإدارة', 'Required for admins')}>
          {tr('لا يمكن فتح لوحة الإدارة قبل تفعيل التحقق بخطوتين.', 'You must enable this before using the admin panel.')}
        </Alert>
      )}

      {!user.totpEnabled && !setup && (
        <Button className="mt-5" onClick={start} loading={loading}>{tr('تفعيل التحقق بخطوتين', 'Turn on')}</Button>
      )}

      {setup && (
        <div className="mt-5 grid gap-6 rounded-2xl border border-slate-200 p-5 md:grid-cols-[220px_1fr]">
          <img src={setup.qr} alt={tr('رمز QR لتطبيق المصادقة', 'Authenticator QR code')} className="mx-auto size-52 rounded-xl border border-slate-200 bg-white p-2" />
          <form onSubmit={confirmEnable} className="space-y-4" noValidate>
            <ol className="list-decimal space-y-1.5 ps-5 text-[15px] text-slate-700">
              <li>{tr('حمّل تطبيق Google Authenticator أو Microsoft Authenticator على جوالك.', 'Install Google Authenticator or Microsoft Authenticator.')}</li>
              <li>{tr('اضغط (+) ثم امسح رمز QR الظاهر.', 'Tap (+) and scan the QR code.')}</li>
              <li>{tr('أدخل الرمز المكوّن من 6 أرقام الذي يظهر في التطبيق.', 'Enter the 6-digit code shown in the app.')}</li>
            </ol>
            <details className="text-sm text-slate-600">
              <summary className="cursor-pointer">{tr('لا تستطيع المسح؟ أدخل المفتاح يدويًا', "Can't scan? Enter the key manually")}</summary>
              <code className="mt-2 block break-all rounded-lg bg-slate-100 p-2 font-mono" dir="ltr">{setup.secret}</code>
            </details>
            <ErrorAlert error={enable.error} />
            <TextField label={tr('الرمز من التطبيق', 'Code from the app')} inputMode="numeric" autoComplete="one-time-code" maxLength={6} dir="ltr" placeholder="123456" inputClassName="text-center text-xl tracking-[0.3em]" value={enable.values.code} onChange={enable.set('code')} error={enable.errors.code} />
            <div className="flex gap-2">
              <Button type="submit" loading={enable.submitting} disabled={enable.values.code.trim().length !== 6}>{tr('تأكيد التفعيل', 'Confirm')}</Button>
              <Button variant="ghost" onClick={() => setSetup(null)}>{tr('إلغاء', 'Cancel')}</Button>
            </div>
          </form>
        </div>
      )}

      {user.totpEnabled && (
        <div className="mt-5 flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => setRegenOpen(true)}><KeyRound className="size-4.5" /> {tr('رموز استرداد جديدة', 'New recovery codes')}</Button>
          {user.role !== 'admin' && <Button variant="danger-soft" onClick={() => setDisableOpen(true)}>{tr('إيقاف التحقق بخطوتين', 'Turn off')}</Button>}
        </div>
      )}

      {codes && <RecoveryCodes codes={codes} onClose={() => setCodes(null)} />}

      <Modal
        open={disableOpen}
        onClose={() => setDisableOpen(false)}
        title={tr('إيقاف التحقق بخطوتين', 'Turn off two-step verification')}
        footer={
          <>
            <Button variant="secondary" onClick={() => setDisableOpen(false)}>{tr('إلغاء', 'Cancel')}</Button>
            <Button variant="danger" type="submit" form="disable-2fa" loading={disable.submitting}>{tr('إيقاف', 'Turn off')}</Button>
          </>
        }
      >
        <form id="disable-2fa" onSubmit={confirmDisable} className="space-y-4">
          <Alert tone="warning">{tr('سيصبح حسابك أقل أمانًا.', 'Your account will be less secure.')}</Alert>
          <ErrorAlert error={disable.error} />
          <PasswordField label={tr('كلمة المرور', 'Password')} autoComplete="current-password" value={disable.values.password} onChange={disable.set('password')} error={disable.errors.password} />
          <TextField label={tr('رمز التطبيق أو رمز استرداد', 'App code or recovery code')} dir="ltr" value={disable.values.code} onChange={disable.set('code')} error={disable.errors.code} />
        </form>
      </Modal>

      <Modal
        open={regenOpen}
        onClose={() => setRegenOpen(false)}
        title={tr('إنشاء رموز استرداد جديدة', 'New recovery codes')}
        footer={
          <>
            <Button variant="secondary" onClick={() => setRegenOpen(false)}>{tr('إلغاء', 'Cancel')}</Button>
            <Button type="submit" form="regen-2fa" loading={regen.submitting}>{tr('إنشاء', 'Generate')}</Button>
          </>
        }
      >
        <form id="regen-2fa" onSubmit={confirmRegen} className="space-y-4">
          <p className="text-slate-600">{tr('الرموز القديمة ستتوقف عن العمل.', 'Old codes will stop working.')}</p>
          <ErrorAlert error={regen.error} />
          <TextField label={tr('الرمز من التطبيق', 'Code from the app')} inputMode="numeric" maxLength={6} dir="ltr" value={regen.values.code} onChange={regen.set('code')} error={regen.errors.code} />
        </form>
      </Modal>
    </section>
  );
}

function ChangePassword() {
  const { tr } = useI18n();
  const toast = useToast();
  const f = useForm({ currentPassword: '', newPassword: '' });
  async function submit(e) {
    e.preventDefault();
    const ok = await f.submit((v) => post('/auth/change-password', v));
    if (ok) {
      f.setValues({ currentPassword: '', newPassword: '' });
      toast.success(tr('تم تغيير كلمة المرور وتسجيل الخروج من الأجهزة الأخرى', 'Password changed; other devices signed out'));
    }
  }
  return (
    <form onSubmit={submit} className="card space-y-4 p-5 sm:p-6" noValidate>
      <div className="flex gap-3">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600"><KeyRound className="size-5.5" /></span>
        <div>
          <h2 className="text-lg font-bold">{tr('تغيير كلمة المرور', 'Change password')}</h2>
          <p className="text-slate-600">{tr('بعد التغيير يتم تسجيل خروجك من جميع الأجهزة الأخرى.', "You'll be signed out on other devices.")}</p>
        </div>
      </div>
      <ErrorAlert error={f.error} />
      <PasswordField label={tr('كلمة المرور الحالية', 'Current password')} autoComplete="current-password" value={f.values.currentPassword} onChange={f.set('currentPassword')} error={f.errors.currentPassword} />
      <div>
        <PasswordField label={tr('كلمة المرور الجديدة', 'New password')} autoComplete="new-password" value={f.values.newPassword} onChange={f.set('newPassword')} error={f.errors.newPassword} />
        {!f.errors.newPassword && <PasswordStrength value={f.values.newPassword} />}
      </div>
      <Button type="submit" loading={f.submitting}>{tr('تغيير كلمة المرور', 'Change password')}</Button>
    </form>
  );
}

function Sessions() {
  const { tr, locale } = useI18n();
  const { logout } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ['sessions'], queryFn: () => get('/auth/sessions') });

  async function revoke(id) {
    await del(`/auth/sessions/${id}`);
    qc.invalidateQueries({ queryKey: ['sessions'] });
  }
  async function logoutAll() {
    await post('/auth/logout-all');
    await logout().catch(() => {});
    navigate('/login');
  }

  return (
    <section className="card p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600"><Monitor className="size-5.5" /></span>
          <div>
            <h2 className="text-lg font-bold">{tr('الأجهزة المتصلة', 'Signed-in devices')}</h2>
            <p className="text-slate-600">{tr('إذا رأيت جهازًا لا تعرفه، أزله وغيّر كلمة المرور.', "If you see a device you don't recognize, remove it and change your password.")}</p>
          </div>
        </div>
        <Button variant="danger-soft" size="sm" onClick={logoutAll}><LogOut className="size-4" /> {tr('الخروج من كل الأجهزة', 'Sign out everywhere')}</Button>
      </div>
      <ul className="mt-5 divide-y divide-slate-100">
        {data?.sessions.map((s) => (
          <li key={s.id} className="flex items-center gap-3 py-3">
            <div className="min-w-0 flex-1">
              <p className="font-medium">
                {describeAgent(s.userAgent)} {s.current && <Badge tone="green" className="ms-1">{tr('هذا الجهاز', 'This device')}</Badge>}
              </p>
              <p className="text-sm text-slate-500"><bdi dir="ltr">{s.ip}</bdi> · {tr('آخر نشاط', 'Last active')} {timeAgo(s.lastSeenAt, locale)}</p>
            </div>
            {!s.current && <Button variant="ghost" size="sm" onClick={() => revoke(s.id)}>{tr('إزالة', 'Remove')}</Button>}
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function Security() {
  const { tr } = useI18n();
  usePageTitle(tr('الأمان', 'Security'));
  return (
    <div className="space-y-6">
      <TwoFactor />
      <ChangePassword />
      <Sessions />
      <p className="flex items-start gap-2 text-sm text-slate-500">
        <AlertTriangle className="mt-0.5 size-4 shrink-0" />
        {tr('فريق صلّح لن يطلب منك كلمة المرور أو رمز التحقق أبدًا عبر الهاتف أو الرسائل.', 'Sallah staff will never ask for your password or verification code.')}
      </p>
    </div>
  );
}
