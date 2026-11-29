import { useEffect, useRef, useState } from 'react';
import { ShieldCheck, Mail } from 'lucide-react';
import { Button, ErrorAlert, Modal, TextField } from './ui.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { post, setStepUpHandler } from '../lib/api.js';
import { errorMessage } from '../lib/messages.js';
import { useAuth } from '../lib/auth.jsx';

/**
 * تأكيد الهوية للعمليات الحساسة (Step-up): لما الخادم يرد reauth_required تظهر هذه النافذة،
 * وبعد إدخال رمز تطبيق المصادقة (أو رمز يصل للبريد) يُعاد نفس الطلب تلقائيًا (lib/api.js).
 * التأكيد صالح 15 دقيقة في نفس الجلسة.
 */
export default function StepUpDialog() {
  const { tr, locale } = useI18n();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(null);
  const [emailNote, setEmailNote] = useState('');
  const appOnly = useAuth().user?.role === 'admin';
  const pending = useRef(null);

  useEffect(() => {
    setStepUpHandler(
      () =>
        new Promise((resolve) => {
          // طلبان حساسان في نفس اللحظة: نفس النافذة تخدمهما
          if (pending.current) {
            const prev = pending.current;
            pending.current = (ok) => {
              prev(ok);
              resolve(ok);
            };
          } else pending.current = resolve;
          setCode('');
          setError(null);
          setEmailNote('');
          setOpen(true);
        })
    );
    return () => setStepUpHandler(null);
  }, []);

  function finish(ok) {
    setOpen(false);
    const done = pending.current;
    pending.current = null;
    done?.(ok);
  }

  async function confirm(e) {
    e.preventDefault();
    setBusy('confirm');
    setError(null);
    try {
      await post('/auth/step-up', { code: code.replace(/\s/g, '') });
      finish(true);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(null);
    }
  }

  async function sendEmail() {
    setBusy('email');
    setError(null);
    try {
      const res = await post('/auth/step-up/email');
      setEmailNote(tr(`أرسلنا لك رمز على ${res.email}`, `We emailed a code to ${res.email}`));
    } catch (err) {
      setEmailNote(errorMessage(err, locale));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Modal open={open} onClose={() => finish(false)} title={tr('تأكيد الهوية', 'Confirm it’s you')}>
      <form onSubmit={confirm} className="space-y-4" noValidate>
        <div className="flex gap-3">
          <ShieldCheck className="size-8 shrink-0 text-brand-600" aria-hidden="true" />
          <p className="text-[0.9375rem] text-slate-700">
            {tr(
              'هذي العملية حساسة (فلوس أو حذف أو ربط واتساب)، فنبي نتأكد إنك أنت. اكتب الرمز من تطبيق المصادقة، أو اطلب رمز على الإيميل. التأكيد يبقى صالح 15 دقيقة.',
              'This is a sensitive action (money, deletion or WhatsApp linking), so we need to confirm it’s you. Enter the code from your authenticator app, or get one by email. It stays valid for 15 minutes.'
            )}
          </p>
        </div>
        <ErrorAlert error={error} />
        <TextField
          label={tr('الرمز (6 أرقام)', '6-digit code')}
          inputMode="numeric"
          autoComplete="one-time-code"
          dir="ltr"
          maxLength={8}
          value={code}
          onChange={(e) => setCode(e.target.value)}
          error={error?.fields?.code}
        />
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" loading={busy === 'confirm'} disabled={code.replace(/\D/g, '').length !== 6}>
            {tr('تأكيد', 'Confirm')}
          </Button>
          {!appOnly && (
            <Button variant="ghost" onClick={sendEmail} loading={busy === 'email'}>
              <Mail className="size-4.5" /> {tr('أرسل لي رمز على الإيميل', 'Email me a code')}
            </Button>
          )}
        </div>
        {emailNote && <p className="text-sm text-slate-600">{emailNote}</p>}
      </form>
    </Modal>
  );
}
