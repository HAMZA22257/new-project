import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Mail, MessageSquare, Landmark, CreditCard, ShieldCheck, HardDrive, Send, CheckCircle2, CircleDashed, AlertTriangle, Wallet } from 'lucide-react';
import { Alert, Badge, Button, ErrorAlert, PageLoader, SelectField, TextArea, TextField, useForm } from '../../components/ui.jsx';
import { useI18n } from '../../lib/i18n.jsx';
import { useToast } from '../../lib/toast.jsx';
import { get, post } from '../../lib/api.js';
import { errorMessage } from '../../lib/messages.js';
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
      <div className="mt-3 flex-1 text-[15px] text-slate-700">{children}</div>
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
      toast.error(errorMessage(err, locale));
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
      <Alert tone="info">{tr('لأسباب أمنية لا تُحفظ مفاتيح الخدمات وكلمات المرور في قاعدة البيانات ولا تُعرض هنا؛ تُضبط فقط في متغيرات البيئة على الخادم. هذه الصفحة تعرض الحالة الفعلية وتختبر الاتصال.', 'For security, keys and passwords are never stored in the database or shown here — they live only in server environment variables. This page shows the real status and tests connections.')}</Alert>
      <div className="grid gap-4 md:grid-cols-2">
        <Card icon={Mail} title={tr('البريد الإلكتروني', 'Email')} status={<StatusBadge ok={i.email.configured} warn={i.email.mode !== 'smtp'} label={modeLabel(i.email.mode)} />} envVars="SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM">
          {i.email.mode === 'smtp' ? <p>{tr('الخادم: ', 'Server: ')}<bdi dir="ltr">{i.email.host}</bdi></p> : <p>{tr('بدون SMTP لا تصل رسائل التأكيد واستعادة كلمة المرور للمستخدمين في الإنتاج.', 'Without SMTP, verification and reset emails cannot reach users in production.')}</p>}
          <Button size="sm" className="mt-3" variant="secondary" loading={busy === 'email'} onClick={() => test('email', async () => { const r = await post('/admin/integrations/email/test', {}); toast.success(tr(`أُرسلت رسالة تجريبية إلى ${r.to}`, `Test email sent to ${r.to}`)); })}>
            <Send className="size-4" /> {tr('إرسال رسالة تجريبية لبريدي', 'Send me a test email')}
          </Button>
        </Card>

        <Card icon={MessageSquare} title={tr('الرسائل النصية (SMS)', 'SMS')} status={<StatusBadge ok={i.sms.configured} warn={!['taqnyat', 'unifonic', 'twilio'].includes(i.sms.mode)} label={modeLabel(i.sms.mode)} />} envVars="SMS_PROVIDER, SMS_TOKEN, SMS_SENDER">
          <p>{tr('تُستخدم للتحقق من جوال الشركات (شارة "تواصل موثّق"). بدونها يوثّق فريقكم الأرقام باتصال.', 'Used to verify company mobiles ("Contact verified" badge). Without it, your team verifies numbers by calling.')}</p>
          <div className="mt-3 flex flex-wrap items-end gap-2">
            <TextField type="tel" label={tr('رقم جوال للاختبار', 'Test mobile')} placeholder="05XXXXXXXX" value={smsPhone} onChange={(e) => setSmsPhone(e.target.value)} className="w-48" />
            <Button size="sm" variant="secondary" loading={busy === 'sms'} disabled={!smsPhone} onClick={() => test('sms', async () => { await post('/admin/integrations/sms/test', { phone: smsPhone }); toast.success(tr('أُرسلت الرسالة', 'SMS sent')); })}>
              {tr('اختبار', 'Test')}
            </Button>
          </div>
        </Card>

        <Card icon={Landmark} title={tr('واثق — السجل التجاري', 'Wathq — commercial registration')} status={<StatusBadge ok={i.wathq.configured} label={i.wathq.configured ? tr('مربوط', 'Connected') : tr('تحقق يدوي', 'Manual verification')} />} envVars="WATHQ_API_KEY">
          <p>
            {i.wathq.configured
              ? tr('يُفحص السجل آليًا من منصة واثق الرسمية عند تسجيل الشركة، ويبقى قرار الموافقة لكم.', 'CRs are checked automatically via the official Wathq platform; approval stays with you.')
              : tr('بدون مفتاح واثق، يتم التحقق يدويًا بمراجعة وثيقة السجل. لا تظهر أي شارة "موثّق" إلا بعد قبولكم للوثيقة.', 'Without a Wathq key, verification is manual from the uploaded CR document. No badge appears until you accept the document.')}
          </p>
          <div className="mt-3 flex flex-wrap items-end gap-2">
            <TextField label={tr('رقم سجل للاختبار', 'CR to test')} dir="ltr" maxLength={10} value={cr} onChange={(e) => setCr(e.target.value)} className="w-48" />
            <Button size="sm" variant="secondary" loading={busy === 'wathq'} disabled={cr.length !== 10} onClick={() => test('wathq', async () => {
              const r = await post('/admin/integrations/wathq/test', { crNumber: cr });
              const res = r.result;
              toast.success(res.mode === 'manual' ? tr('واثق غير مربوط — تحقق يدوي', 'Wathq not connected — manual mode') : res.found ? `${res.legalName || ''} — ${res.status || ''}` : tr('لم يُعثر على السجل', 'CR not found'));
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
          <p>{tr('بدون المفتاح يظهر للشركات أن الدفع الإلكتروني قيد الإعداد، ويمكن منح الاشتراك يدويًا بعد التحويل البنكي.', 'Without a key, companies see that online payment is pending; you can grant subscriptions manually after a bank transfer.')}</p>
          {i.payments.configured && !i.payments.webhookSecret && <p className="mt-2 text-sm text-amber-800">{tr('اضبط MOYASAR_WEBHOOK_SECRET واربط Webhook في لوحة ميسّر بالمسار /api/payments/moyasar/webhook', 'Set MOYASAR_WEBHOOK_SECRET and point a Moyasar webhook to /api/payments/moyasar/webhook')}</p>}
          <Button size="sm" className="mt-3" variant="secondary" loading={busy === 'pay'} disabled={!i.payments.configured} onClick={() => test('pay', async () => {
            const r = await post('/admin/integrations/payments/test');
            r.result.ok ? toast.success(tr('الاتصال بميسّر يعمل', 'Moyasar connection works')) : toast.error(errorMessage({ code: r.result.error }, locale));
          })}>
            {tr('اختبار الاتصال', 'Test connection')}
          </Button>
        </Card>

        <Card icon={ShieldCheck} title={tr('فحص الملفات (ClamAV)', 'File scanning (ClamAV)')} status={<StatusBadge ok={i.antivirus.configured} label={i.antivirus.configured ? tr('مفعّل', 'Enabled') : tr('غير مفعّل', 'Not enabled')} />} envVars="CLAMAV_HOST, CLAMAV_PORT">
          <p>{tr('عند تفعيله تُفحص وثائق السجل التجاري قبل حفظها. بدونه تُحفظ بحالة "لم يُفحص" مع بقاء الحمايات الأخرى (فحص النوع الحقيقي، إعادة ترميز الصور، رفض ملفات PDF التي تحتوي أكوادًا).', 'When enabled, CR documents are scanned before storage. Without it they are marked "not scanned" while other protections still apply.')}</p>
        </Card>

        <Card
          icon={Wallet}
          title={tr('تحويل مستحقات صلّح Market', 'Sallah Market payouts')}
          status={<StatusBadge ok={false} warn label={tr('يدوي — التحويل الآلي غير متصل', 'Manual — automatic payouts pending')} />}
        >
          <p>
            {tr(
              'يحصّل صلّح مبلغ المشتري عبر ميسّر، وبعد اكتمال الطلب تحوّل الإدارة مبلغ البائع بتحويل بنكي إلى الآيبان المعتمد وتسجل الرقم المرجعي في «إدارة السوق ← المستحقات». التحويل الآلي يحتاج اتفاقية مدفوعات (Payouts) مع البوابة أو البنك، وقد يتطلب الاحتفاظ بأموال الغير ترتيبًا نظاميًا — راجع مستشارًا قانونيًا.',
              'Sallah collects buyer payments via Moyasar; after completion the admin pays the seller by bank transfer to the verified IBAN and records the reference under Market → Payouts. Automatic payouts need a payouts agreement with the gateway or bank, and holding third-party funds may need regulatory arrangements — consult legal counsel.'
            )}
          </p>
          <Button size="sm" variant="secondary" className="mt-3" to="/admin/market/payouts">{tr('فتح المستحقات', 'Open payouts')}</Button>
        </Card>

        <Card icon={HardDrive} title={tr('تخزين الملفات', 'File storage')} status={<StatusBadge ok={i.storage.ok} label={i.storage.driver === 's3' ? 'S3' : tr('محلي', 'Local')} />} envVars="STORAGE_DRIVER, S3_BUCKET, S3_ENDPOINT, ...">
          <p>
            {i.storage.ok ? tr('التخزين يعمل.', 'Storage is working.') : tr('تعذر الوصول للتخزين!', 'Storage is not reachable!')}{' '}
            {tr('الوثائق الخاصة لا تُعرض للعامة أبدًا وتُخدم فقط بعد التحقق من الصلاحية.', 'Private documents are never public and are only served after an authorization check.')}
          </p>
        </Card>
      </div>
    </div>
  );
}

function Broadcast() {
  const { tr } = useI18n();
  const toast = useToast();
  const f = useForm({ audience: 'all', titleAr: '', titleEn: '', bodyAr: '', bodyEn: '', link: '' });
  async function submit(e) {
    e.preventDefault();
    const res = await f.submit((v) => post('/admin/notifications/broadcast', v));
    if (res?.ok) {
      toast.success(tr(`أُرسل الإشعار إلى ${res.recipients} مستخدم`, `Sent to ${res.recipients} users`));
      f.setValues({ audience: 'all', titleAr: '', titleEn: '', bodyAr: '', bodyEn: '', link: '' });
    }
  }
  return (
    <section className="card p-5 sm:p-6">
      <h2 className="font-sans text-lg font-bold">{tr('إرسال إشعار للمستخدمين', 'Send a notification to users')}</h2>
      <p className="mt-1 text-sm text-slate-500">{tr('يظهر في صفحة الإشعارات داخل الموقع (بدون بريد جماعي).', 'Appears in the in-app notifications page (no mass email).')}</p>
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
      <Integrations />
      <Broadcast />
    </div>
  );
}
