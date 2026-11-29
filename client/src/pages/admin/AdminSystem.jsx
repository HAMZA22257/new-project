import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Mail, MessageSquare, Landmark, CreditCard, ShieldCheck, HardDrive, Send, CheckCircle2, CircleDashed, AlertTriangle, Wallet, QrCode, Smartphone, Unlink, Loader2, LogIn } from 'lucide-react';
import { Alert, Badge, Button, ErrorAlert, PageLoader, SelectField, TextArea, TextField, useForm, Checkbox } from '../../components/ui.jsx';
import { useI18n } from '../../lib/i18n.jsx';
import { useToast } from '../../lib/toast.jsx';
import { get, post, del } from '../../lib/api.js';
import { errorMessage } from '../../lib/messages.js';
import { formatDate } from '../../lib/format.js';
import { usePageTitle } from '../../lib/usePageTitle.js';

function StatusBadge({ ok, warn, label }) {
  if (ok && !warn) return <Badge tone="green" icon={CheckCircle2}>{label}</Badge>;
  if (ok && warn) return <Badge tone="amber" icon={AlertTriangle}>{label}</Badge>;
  return <Badge tone="slate" icon={CircleDashed}>{label}</Badge>;
}

function Card({ icon: IconC, title, status, children, envVars }) {
  const { tr } = useI18n();
  return (
    <section className="card flex flex-col p-5">
      <div className="flex items-start justify-between gap-3">
        <h3 className="flex items-center gap-2 font-bold"><IconC className="size-5 text-brand-600" aria-hidden="true" /> {title}</h3>
        {status}
      </div>
      <div className="mt-3 flex-1 text-[0.9375rem] text-slate-700">{children}</div>
      {envVars && (
        <p className="mt-3 text-xs text-slate-500">
          {tr('يُضبط من متغيرات البيئة على الخادم: ', 'Configured via server environment variables: ')}
          <bdi dir="ltr" className="font-mono">{envVars}</bdi>
        </p>
      )}
    </section>
  );
}

function Integrations() {
  const { tr, locale } = useI18n();
  const toast = useToast();
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ['admin-integrations'], queryFn: () => get('/admin/integrations') });
  const [busy, setBusy] = useState(null);
  const [smsPhone, setSmsPhone] = useState('');
  const [cr, setCr] = useState('');

  async function test(kind, fn) {
    setBusy(kind);
    try {
      const res = await fn();
      return res;
    } catch (err) {
      // تفاصيل رفض الخدمة (مثل: القالب غير معتمد) تساعد المالك على الإصلاح
      toast.error(errorMessage(err, locale) + (err.data?.detail ? ` — ${err.data.detail}` : ''));
      return null;
    } finally {
      setBusy(null);
      refetch();
    }
  }

  if (isLoading) return <PageLoader />;
  if (error) return <ErrorAlert error={error} />;
  const i = data.integrations;
  const modeLabel = (m) => ({ smtp: 'SMTP', 'dev-log': tr('وضع التطوير (طباعة في السجل)', 'Development (console log)'), test: 'test', none: tr('غير مُعد', 'Not configured') })[m] || m;

  return (
    <div className="space-y-4">
      <Alert tone="info">{tr('لأسباب أمنية مفاتيح الخدمات وكلمات المرور ما تنحفظ في قاعدة البيانات وما تطلع هنا؛ تنضبط بس في متغيرات البيئة على الخادم. هذي الصفحة تعرض الحالة الفعلية وتختبر الاتصال.', 'For security, keys and passwords are never stored in the database or shown here — they live only in server environment variables. This page shows the real status and tests connections.')}</Alert>
      <div className="grid gap-4 md:grid-cols-2">
        <Card icon={Mail} title={tr('البريد الإلكتروني', 'Email')} status={<StatusBadge ok={i.email.configured} warn={i.email.mode !== 'smtp'} label={modeLabel(i.email.mode)} />} envVars="SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM">
          {i.email.mode === 'smtp' ? <p>{tr('الخادم: ', 'Server: ')}<bdi dir="ltr">{i.email.host}</bdi></p> : <p>{tr('بدون SMTP ما توصل رسائل التأكيد واستعادة كلمة المرور للمستخدمين في الموقع الفعلي.', 'Without SMTP, verification and reset emails cannot reach users in production.')}</p>}
          <Button size="sm" className="mt-3" variant="secondary" loading={busy === 'email'} onClick={() => test('email', async () => { const r = await post('/admin/integrations/email/test', {}); toast.success(tr(`أرسلنا رسالة تجريبية على ${r.to}`, `Test email sent to ${r.to}`)); })}>
            <Send className="size-4" /> {tr('أرسل رسالة تجريبية لإيميلي', 'Send me a test email')}
          </Button>
        </Card>

        <Card
          icon={LogIn}
          title={tr('الدخول بحساب جوجل', 'Sign in with Google')}
          status={<StatusBadge ok={i.google?.configured} label={i.google?.configured ? tr('مفعّل — التسجيل بجوجل فقط', 'Enabled — Google-only sign-up') : tr('مو مجهّز — التسجيل بالإيميل مؤقتًا', 'Not set up — email sign-up for now')} />}
          envVars="GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET"
        >
          {i.google?.configured ? (
            <p>{tr('الحسابات الجديدة تتسجل بحساب جوجل بس (ضغطة وحدة تسوي الحساب وتدخّلك). الحسابات القديمة وحساب الإدارة يدخلون بالإيميل وكلمة المرور مثل العادة.', 'New accounts sign up with Google only (one tap creates the account and signs in). Older accounts and the admin still sign in with email and password.')}</p>
          ) : (
            <p>{tr('التسجيل بجوجل بس جاهز، ناقصه مفتاح من جوجل (مجاني، مرة وحدة): افتح SETUP-SALLAH.bat واختر 4، وامشِ على الخطوات. أول ما تحفظه يتسكّر التسجيل بالإيميل ويصير بجوجل بس. لين تسويها، التسجيل شغّال بالإيميل عشان الموقع ما يوقف.', 'Google-only sign-up is ready — it just needs a free, one-time key from Google: run SETUP-SALLAH.bat, choose 4 and follow the steps. Once saved, email sign-up closes and only Google remains. Until then, sign-up keeps working with email so the site never stops.')}</p>
          )}
          {i.google?.redirectUri && (
            <p className="mt-2 text-sm text-slate-600">
              {tr('رابط الرجوع اللي ينكتب في جوجل: ', 'Redirect URI to add in Google: ')}
              <bdi dir="ltr" className="break-all font-mono text-xs">{i.google.redirectUri}</bdi>
            </p>
          )}
        </Card>

        <Card
          icon={MessageSquare}
          title={tr('واتساب عبر Meta (اختياري)', 'WhatsApp via Meta (optional)')}
          status={<StatusBadge ok={i.whatsapp?.configured} label={i.whatsapp?.configured ? tr(`مربوط — القالب ${i.whatsapp.template}`, `Connected — template ${i.whatsapp.template}`) : tr('غير مطلوب', 'Not needed')} />}
          envVars="WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_TEMPLATE"
        >
          <p>
            {i.whatsapp?.configured
              ? tr('رمز التحقق من جوال الشركات ينرسل على الواتساب من رقم فزعة الرسمي.', 'Company phone verification codes are sent on WhatsApp from the official Fazaa number.')
              : tr('ما تحتاجه: التوثيق التلقائي شغّال من "رقم واتساب فزعة" فوق. هذا بديل رسمي من Meta لو حبيت تستخدمه بعدين.', 'Not needed — automatic verification works through the linked “Fazaa WhatsApp number” above. This is Meta’s official alternative if you want it later.')}
          </p>
          <div className="mt-3 flex flex-wrap items-end gap-2">
            <TextField type="tel" label={tr('رقم واتساب للاختبار (بالصيغة الدولية)', 'Test WhatsApp number (international)')} placeholder="+9665XXXXXXXX" dir="ltr" value={smsPhone} onChange={(e) => setSmsPhone(e.target.value)} className="w-56" />
            <Button
              size="sm"
              variant="secondary"
              loading={busy === 'whatsapp'}
              disabled={!smsPhone || !i.whatsapp?.configured}
              onClick={() => test('whatsapp', async () => { await post('/admin/integrations/whatsapp/test', { phone: smsPhone.replace(/[\s-]/g, '') }); toast.success(tr('أرسلنا رمز تجريبي على الواتساب', 'Test code sent on WhatsApp')); })}
            >
              {tr('اختبار', 'Test')}
            </Button>
          </div>
        </Card>

        <Card icon={Landmark} title={tr('واثق — السجل التجاري', 'Wathq — commercial registration')} status={<StatusBadge ok={i.wathq.configured} label={i.wathq.configured ? tr('مربوط', 'Connected') : tr('تحقق يدوي', 'Manual verification')} />} envVars="WATHQ_API_KEY">
          <p>
            {i.wathq.configured && <span className="mb-1 block font-semibold text-slate-800">{tr(`اليوم: ${i.wathq.usedToday} من ${i.wathq.dailyLimit} استعلام (${i.wathq.usedToday * i.wathq.costSar} ريال)`, `Today: ${i.wathq.usedToday} of ${i.wathq.dailyLimit} lookups (SAR ${i.wathq.usedToday * i.wathq.costSar})`)}</span>}
            {i.wathq.configured
              ? tr('السجل ينفحص تلقائيًا من منصة واثق الرسمية لما تتسجل الشركة، والشركة المطابقة تنزل لحالها بدون مراجعة منكم.', 'CRs are checked automatically via the official Wathq platform; matching companies go live on their own.')
              : tr('بدون مفتاح واثق، التحقق يكون يدوي بمراجعة وثيقة السجل. ما تطلع أي شارة "موثّق" إلا بعد ما تقبلون الوثيقة.', 'Without a Wathq key, verification is manual from the uploaded CR document. No badge appears until you accept the document.')}
          </p>
          <div className="mt-3 flex flex-wrap items-end gap-2">
            <TextField label={tr('رقم سجل للاختبار', 'CR to test')} dir="ltr" maxLength={10} value={cr} onChange={(e) => setCr(e.target.value)} className="w-48" />
            <Button size="sm" variant="secondary" loading={busy === 'wathq'} disabled={cr.length !== 10} onClick={() => test('wathq', async () => {
              const r = await post('/admin/integrations/wathq/test', { crNumber: cr });
              const res = r.result;
              toast.success(res.mode === 'manual' ? tr('واثق مو مربوط — تحقق يدوي', 'Wathq not connected — manual mode') : res.found ? `${res.legalName || ''} — ${res.status || ''}` : tr('ما لقينا السجل', 'CR not found'));
            })}>
              {tr('فحص', 'Check')}
            </Button>
          </div>
        </Card>

        <Card
          icon={CreditCard}
          title={tr('بوابة الدفع (ميسّر)', 'Payment gateway (Moyasar)')}
          status={<StatusBadge ok={i.payments.configured} warn={i.payments.testMode || (i.payments.configured && !i.payments.webhookSecret)} label={i.payments.configured ? (i.payments.testMode ? tr('وضع الاختبار', 'Test mode') : tr('مباشر', 'Live')) : tr('قيد الإعداد', 'Pending configuration')} />}
          envVars="MOYASAR_SECRET_KEY, MOYASAR_WEBHOOK_SECRET"
        >
          <p>{tr('بدون المفتاح يطلع للشركات إن الدفع الإلكتروني قيد الإعداد. تقدر تفعّل التحويل البنكي من «الباقات والمدفوعات»، أو تمنح الاشتراك يدوي.', 'Without a key, companies see that online payment is pending; you can grant subscriptions manually after a bank transfer.')}</p>
          {i.payments.configured && !i.payments.webhookSecret && <p className="mt-2 text-sm text-amber-800">{tr('اضبط MOYASAR_WEBHOOK_SECRET واربط Webhook في لوحة ميسّر على المسار /api/payments/moyasar/webhook', 'Set MOYASAR_WEBHOOK_SECRET and point a Moyasar webhook to /api/payments/moyasar/webhook')}</p>}
          <Button size="sm" className="mt-3" variant="secondary" loading={busy === 'pay'} disabled={!i.payments.configured} onClick={() => test('pay', async () => {
            const r = await post('/admin/integrations/payments/test');
            r.result.ok ? toast.success(tr('الاتصال بميسّر شغّال', 'Moyasar connection works')) : toast.error(errorMessage({ code: r.result.error }, locale));
          })}>
            {tr('اختبر الاتصال', 'Test connection')}
          </Button>
        </Card>

        <Card icon={ShieldCheck} title={tr('فحص الملفات (ClamAV)', 'File scanning (ClamAV)')} status={<StatusBadge ok={i.antivirus.configured} label={i.antivirus.configured ? tr('مفعّل', 'Enabled') : tr('غير مفعّل', 'Not enabled')} />} envVars="CLAMAV_HOST, CLAMAV_PORT">
          <p>{tr('إذا فعّلته تنفحص وثائق السجل التجاري قبل ما تنحفظ. بدونه تنحفظ بحالة "ما انفحص" مع بقاء الحمايات الثانية (فحص النوع الحقيقي، إعادة ترميز الصور، رفض ملفات PDF اللي فيها أكواد).', 'When enabled, CR documents are scanned before storage. Without it they are marked "not scanned" while other protections still apply.')}</p>
        </Card>

        <Card
          icon={Wallet}
          title={tr('تحويل مستحقات فزعة ماركت', 'Fazaa Market payouts')}
          status={<StatusBadge ok={false} warn label={tr('يدوي — التحويل التلقائي مو متصل', 'Manual — automatic payouts pending')} />}
        >
          <p>
            {tr(
              'فزعة تستلم مبلغ المشتري عن طريق ميسّر، وبعد ما يكتمل الطلب الإدارة تحوّل مبلغ البائع بتحويل بنكي للآيبان المعتمد وتسجّل الرقم المرجعي في «إدارة السوق ← المستحقات». التحويل التلقائي يحتاج اتفاقية مدفوعات (Payouts) مع البوابة أو البنك، والاحتفاظ بفلوس الغير ممكن يحتاج ترتيب نظامي — راجع مستشار قانوني.',
              'Fazaa collects buyer payments via Moyasar; after completion the admin pays the seller by bank transfer to the verified IBAN and records the reference under Market → Payouts. Automatic payouts need a payouts agreement with the gateway or bank, and holding third-party funds may need regulatory arrangements — consult legal counsel.'
            )}
          </p>
          <Button size="sm" variant="secondary" className="mt-3" to="/admin/market/payouts">{tr('فتح المستحقات', 'Open payouts')}</Button>
        </Card>

        <Card icon={HardDrive} title={tr('تخزين الملفات', 'File storage')} status={<StatusBadge ok={i.storage.ok} label={i.storage.driver === 's3' ? 'S3' : tr('محلي', 'Local')} />} envVars="STORAGE_DRIVER, S3_BUCKET, S3_ENDPOINT, ...">
          <p>
            {i.storage.ok ? tr('التخزين يعمل.', 'Storage is working.') : tr('ما قدرنا نوصل للتخزين!', 'Storage is not reachable!')}{' '}
            {tr('الوثائق الخاصة ما تطلع للناس أبد، وتنفتح بس بعد التحقق من الصلاحية.', 'Private documents are never public and are only served after an authorization check.')}
          </p>
        </Card>
      </div>
    </div>
  );
}

const LINK_ERRORS = {
  logged_out: ['الرقم انشال من "الأجهزة المرتبطة" في الجوال، فوقف التوثيق التلقائي. اربطه مرة ثانية.', 'The number was removed from Linked devices on the phone, so auto-verification stopped. Link it again.'],
  forbidden: ['الواتساب قيّد هذا الرقم. افتح الواتساب في الجوال وتأكد من حالة الحساب، أو اربط رقم ثاني.', 'WhatsApp restricted this number. Check the account on the phone, or link a different number.'],
  link_timeout: ['انتهت مهلة الربط قبل المسح. جرّب مرة ثانية.', 'Linking timed out before the code was scanned. Try again.'],
  connection_replaced: ['فيه نسخة ثانية من الموقع فتحت نفس الربط، فهذي النسخة وقفت. شغّل نسخة وحدة بس من الموقع.', 'Another copy of the site opened the same link, so this one stopped. Run only one copy of the site.'],
  pairing_failed: ['ما قدرنا نسوي رمز الربط. تأكد من الرقم أو استخدم QR.', 'Could not create a pairing code. Check the number or use the QR code.'],
  start_failed: ['ما قدرنا نتصل بالواتساب. تأكد من النت وجرّب مرة ثانية.', 'Could not reach WhatsApp. Check the internet connection and try again.'],
};

const ATTEMPT_RESULTS = {
  verified: ['✅ توثّقت', '✅ Verified'],
  wrong_code: ['رمز غلط أو منتهي', 'Wrong or expired code'],
  no_request: ['ما فيه طلب مفتوح لهذا الرقم', 'No open request for this number'],
  hidden_number: ['الرقم مخفي', 'Number hidden'],
  self_chat: ['من نفس الرقم المربوط', 'From the linked number itself'],
};

/** ربط رقم واتساب المالك بالموقع (زي واتساب ويب) — الموقع يستقبل رسائل توثيق الشركات ويوثّقها لوحده */
function WhatsappLink() {
  const { tr, locale } = useI18n();
  const toast = useToast();
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['admin-whatsapp-link'],
    queryFn: () => get('/admin/integrations/whatsapp-link'),
    // أثناء الربط: رمز QR يتجدد كل ~20 ثانية، فنتابع كل ثانيتين
    // وهو مربوط: تحديث كل 15 ثانية لعرض آخر رسائل التوثيق
    refetchInterval: (query) => {
      const s = query.state.data?.link?.status;
      return ['linking', 'connecting'].includes(s) ? 2000 : s === 'connected' ? 15_000 : false;
    },
  });
  const [busy, setBusy] = useState(null);
  const [phone, setPhone] = useState('');
  const [usePhone, setUsePhone] = useState(false);
  const [confirmUnlink, setConfirmUnlink] = useState(false);

  async function run(kind, fn) {
    setBusy(kind);
    try {
      await fn();
    } catch (err) {
      toast.error(errorMessage(err, locale));
    } finally {
      setBusy(null);
      setConfirmUnlink(false);
      refetch();
    }
  }

  if (isLoading) return <PageLoader />;
  if (error) return <ErrorAlert error={error} />;
  const link = data.link;
  const s = link.status;
  const badge = {
    connected: <StatusBadge ok label={tr('مربوط ويعمل', 'Linked & working')} />,
    linking: <StatusBadge ok warn label={tr('بانتظار المسح', 'Waiting for scan')} />,
    connecting: <StatusBadge ok warn label={tr('قاعد نتصل...', 'Connecting...')} />,
    off: <StatusBadge label={tr('موقّف على هذا الخادم', 'Off on this server')} />,
  }[s] || <StatusBadge label={tr('غير مربوط', 'Not linked')} />;
  const errorText = link.error && LINK_ERRORS[link.error];

  return (
    <section className="card p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-sans text-lg font-bold">
            <Smartphone className="size-5 text-brand-600" aria-hidden="true" /> {tr('رقم واتساب فزعة — توثيق أرقام الشركات تلقائيًا', 'Fazaa WhatsApp number — automatic company verification')}
          </h2>
          <p className="mt-1 text-[0.9375rem] text-slate-600">
            {tr(
              'اربط رقم واتساب بزنس حقك بالموقع مرة وحدة. الشركة ترسل رسالة التوثيق من رقمها، والموقع يتأكد إنها جاية من نفس الرقم المسجّل ويوثّقها ويرد عليها في ثواني — بدون ما تفتح أي شي.',
              'Link your WhatsApp Business number once. A company sends its verification message from its own number; the site checks it came from the registered number, verifies it and replies within seconds — with no action from you.'
            )}
          </p>
        </div>
        {badge}
      </div>

      {errorText && <Alert tone="warning" className="mt-4">{tr(...errorText)}</Alert>}

      {s === 'connected' && (
        <div className="mt-4 space-y-3">
          <p className="text-[0.9375rem] text-slate-700">
            {tr('الرقم المربوط:', 'Linked number:')} <bdi dir="ltr" className="font-semibold">{link.number}</bdi>
            {link.name && <> · {link.name}</>}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" loading={busy === 'test'} onClick={() => run('test', async () => {
              await post('/admin/integrations/whatsapp-link/test');
              toast.success(tr('أرسلنا رسالة تجريبية في محادثة "أنت" على الواتساب', 'A test message was sent to your own chat on WhatsApp'));
            })}>
              <Send className="size-4" /> {tr('رسالة تجريبية لنفسي', 'Send myself a test')}
            </Button>
            {!confirmUnlink ? (
              <Button size="sm" variant="ghost" className="text-red-600" onClick={() => setConfirmUnlink(true)}>
                <Unlink className="size-4" /> {tr('إلغاء الربط', 'Unlink')}
              </Button>
            ) : (
              <>
                <Button size="sm" variant="danger" loading={busy === 'unlink'} onClick={() => run('unlink', () => del('/admin/integrations/whatsapp-link'))}>
                  {tr('إيه، ألغِ الربط', 'Yes, unlink')}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setConfirmUnlink(false)}>{tr('تراجع', 'Cancel')}</Button>
              </>
            )}
          </div>
          <p className="text-xs text-slate-500">
            {tr('خلّ الجوال يفتح الواتساب مرة كل أسبوعين على الأقل، عشان الواتساب ما يفصل الأجهزة المرتبطة.', 'Open WhatsApp on the phone at least once every two weeks so WhatsApp keeps linked devices connected.')}
          </p>
          <p className="text-xs text-slate-500">
            {tr(
              'للتجربة: سجّل شركة برقم جوال ثاني (غير الرقم المربوط)، واختر كود دولته، وأرسل رسالة التوثيق من هذا الجوال.',
              'To test: register a company with a different mobile number (not the linked one), pick its country code, and send the verification message from that phone.'
            )}
          </p>
          {link.recent?.length > 0 && (
            <div className="rounded-xl border border-slate-200 p-3">
              <p className="text-sm font-semibold text-slate-800">{tr('آخر رسائل التوثيق', 'Recent verification messages')}</p>
              <ul className="mt-2 divide-y divide-slate-100 text-sm">
                {link.recent.map((r, idx) => (
                  <li key={idx} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 py-1.5">
                    <bdi dir="ltr" className="font-mono text-slate-700">
                      {r.from === 'self' ? tr('رقمك نفسه', 'Your own number') : r.from === 'hidden' ? tr('رقم مخفي', 'Hidden number') : r.from}
                    </bdi>
                    <span className={r.result === 'verified' ? 'font-semibold text-emerald-700' : 'text-amber-700'}>{tr(...(ATTEMPT_RESULTS[r.result] || [r.result, r.result]))}</span>
                    <span className="text-xs text-slate-500">{formatDate(r.at, locale, { hour: '2-digit', minute: '2-digit' })}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {s === 'connecting' && (
        <p className="mt-4 flex items-center gap-2 text-[0.9375rem] text-slate-700">
          <Loader2 className="size-4.5 animate-spin" aria-hidden="true" /> {tr('نعيد الاتصال بالواتساب...', 'Reconnecting to WhatsApp...')}
        </p>
      )}

      {s === 'linking' && (
        <div className="mt-4 grid items-start gap-5 md:grid-cols-[auto_1fr]">
          <div className="flex size-[232px] items-center justify-center rounded-2xl border border-slate-200 bg-white p-3">
            {link.qr ? (
              <img src={link.qr} alt={tr('رمز QR لربط واتساب', 'WhatsApp link QR code')} className="size-full" />
            ) : link.pairingCode ? (
              <span dir="ltr" className="font-mono text-3xl font-bold tracking-[0.2em] text-slate-900">{link.pairingCode.replace(/^(.{4})/, '$1-')}</span>
            ) : (
              <Loader2 className="size-8 animate-spin text-slate-400" aria-label={tr('لحظات', 'Loading')} />
            )}
          </div>
          <div className="space-y-2 text-[0.9375rem] text-slate-700">
            <p className="font-semibold text-slate-900">{tr('على الجوال اللي عليه رقم واتساب بزنس:', 'On the phone with your WhatsApp Business number:')}</p>
            <ol className="list-decimal space-y-1 ps-5">
              <li>{tr('افتح الواتساب ← ⋮ (أو الإعدادات في الآيفون) ← الأجهزة المرتبطة.', 'Open WhatsApp → ⋮ (or Settings on iPhone) → Linked devices.')}</li>
              <li>{tr('اضغط "ربط جهاز".', 'Tap “Link a device”.')}</li>
              <li>
                {link.pairingCode
                  ? tr('اختر "الربط برقم الهاتف بدلًا من ذلك" واكتب الرمز اللي يطلع هنا.', 'Choose “Link with phone number instead” and enter the code shown here.')
                  : tr('وجّه الكاميرا على هذا الكود.', 'Point the camera at this code.')}
              </li>
            </ol>
            <p className="text-sm text-slate-500">{tr('الكود يتجدد لحاله. المهلة 3 دقايق.', 'The code refreshes on its own. You have 3 minutes.')}</p>
            <Button size="sm" variant="ghost" loading={busy === 'cancel'} onClick={() => run('cancel', () => del('/admin/integrations/whatsapp-link'))}>
              {tr('إلغاء', 'Cancel')}
            </Button>
          </div>
        </div>
      )}

      {(s === 'unlinked' || s === 'off') && (
        <div className="mt-4 space-y-3">
          <Alert tone="warning" title={tr('قبل ما تربط', 'Before you link')}>
            {tr(
              'هذي طريقة مو رسمية من الواتساب، والواتساب ممكن يقيّد الرقم. عشان كذا الموقع ما يبدأ محادثات مع أحد، يرد بس على رسائل التوثيق اللي توصله. الأفضل تستخدم رقم مخصص للموقع مو رقمك الشخصي.',
              'This is not an official WhatsApp method, and WhatsApp may restrict the number. So the site never starts chats — it only replies to verification messages it receives. Ideally use a number dedicated to the site, not your personal one.'
            )}
          </Alert>
          {s === 'off' ? (
            <p className="text-[0.9375rem] text-slate-700">{tr('الربط موقّف على هذا الخادم (WHATSAPP_LINK=false).', 'Linking is turned off on this server (WHATSAPP_LINK=false).')}</p>
          ) : (
            <div className="flex flex-wrap items-end gap-2">
              {usePhone && (
                <TextField type="tel" label={tr('رقم الواتساب اللي بتربطه', 'WhatsApp number to link')} placeholder="05XXXXXXXX / 01XXXXXXXXX" dir="ltr" value={phone} onChange={(e) => setPhone(e.target.value)} className="w-60" />
              )}
              <Button loading={busy === 'link'} disabled={usePhone && !phone.trim()} onClick={() => run('link', () => post('/admin/integrations/whatsapp-link', usePhone ? { phone: phone.trim() } : {}))}>
                {usePhone ? <Smartphone className="size-4.5" /> : <QrCode className="size-4.5" />} {usePhone ? tr('اطلب رمز الربط', 'Get pairing code') : tr('اربط بمسح QR', 'Link with QR code')}
              </Button>
              <Button variant="ghost" onClick={() => setUsePhone((v) => !v)}>
                {usePhone ? tr('استخدم QR بدالها', 'Use a QR code instead') : tr('فاتح الموقع من نفس الجوال؟ اربط برمز', 'On the same phone? Link with a code')}
              </Button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function Broadcast() {
  const { tr } = useI18n();
  const toast = useToast();
  const f = useForm({ email: false,  audience: 'all', titleAr: '', titleEn: '', bodyAr: '', bodyEn: '', link: '' });
  async function submit(e) {
    e.preventDefault();
    const res = await f.submit((v) => post('/admin/notifications/broadcast', v));
    if (res?.ok) {
      toast.success(tr(`انرسل الإشعار لـ ${res.recipients} مستخدم`, `Sent to ${res.recipients} users`));
      f.setValues({ audience: 'all', titleAr: '', titleEn: '', bodyAr: '', bodyEn: '', link: '' });
    }
  }
  return (
    <section className="card p-5 sm:p-6">
      <h2 className="font-sans text-lg font-bold">{tr('أرسل إشعار للمستخدمين', 'Send a notification to users')}</h2>
      <p className="mt-1 text-sm text-slate-500">{tr('يطلع في صفحة الإشعارات داخل الموقع (بدون إيميل جماعي).', 'Appears in the in-app notifications page (no mass email).')}</p>
      <form onSubmit={submit} className="mt-5 grid gap-4 sm:grid-cols-2" noValidate>
        <ErrorAlert error={f.error} className="sm:col-span-2" />
        <SelectField label={tr('المستلمون', 'Audience')} value={f.values.audience} onChange={f.set('audience')}>
          <option value="all">{tr('كل المستخدمين', 'All users')}</option>
          <option value="customers">{tr('العملاء', 'Customers')}</option>
          <option value="companies">{tr('الشركات', 'Companies')}</option>
        </SelectField>
        <TextField label={tr('رابط داخلي (اختياري)', 'Internal link (optional)')} dir="ltr" placeholder="/services" value={f.values.link} onChange={f.set('link')} error={f.errors.link} />
        <TextField label={tr('العنوان (عربي)', 'Title (Arabic)')} required maxLength={120} value={f.values.titleAr} onChange={f.set('titleAr')} error={f.errors.titleAr} />
        <TextField label={tr('العنوان (إنجليزي)', 'Title (English)')} dir="ltr" required maxLength={120} value={f.values.titleEn} onChange={f.set('titleEn')} error={f.errors.titleEn} />
        <TextArea label={tr('النص (عربي)', 'Body (Arabic)')} rows={3} maxLength={600} value={f.values.bodyAr} onChange={f.set('bodyAr')} error={f.errors.bodyAr} />
        <TextArea label={tr('النص (إنجليزي)', 'Body (English)')} dir="ltr" rows={3} maxLength={600} value={f.values.bodyEn} onChange={f.set('bodyEn')} error={f.errors.bodyEn} />
        <div className="sm:col-span-2">
          <Checkbox label={tr('أرسلها بالإيميل كمان', 'Also send by email')} checked={f.values.email} onChange={(e) => f.setValues((x) => ({ ...x, email: e.target.checked }))} />
          <Button type="submit" loading={f.submitting}><Send className="size-4.5" /> {tr('إرسال', 'Send')}</Button>
        </div>
      </form>
    </section>
  );
}

export default function AdminSystem() {
  const { tr } = useI18n();
  usePageTitle(tr('التكاملات والإشعارات', 'Integrations & notices'));
  return (
    <div className="space-y-8">
      <WhatsappLink />
      <Integrations />
      <Broadcast />
    </div>
  );
}
