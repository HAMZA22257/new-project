import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Search, ExternalLink, BadgeCheck, PhoneCall, RefreshCw, Pencil, ArrowRight, ArrowLeft, FileText, ShieldAlert, CreditCard, CheckCircle2, XCircle } from 'lucide-react';
import { CompanyStatus } from '../../components/Dashboard.jsx';
import { Alert, Avatar, Badge, Button, ErrorAlert, Modal, PageLoader, Pagination, Segmented, SelectField, TextArea, TextField, useForm, cx } from '../../components/ui.jsx';
import { useI18n } from '../../lib/i18n.jsx';
import { useCatalog, describeAreas } from '../../lib/catalog.js';
import { useToast } from '../../lib/toast.jsx';
import { useAuth } from '../../lib/auth.jsx';
import { downloadFile, get, patch, post, toQuery } from '../../lib/api.js';
import { errorMessage } from '../../lib/messages.js';
import { displayPhone, formatDate, formatDateTime, formatPrice, priceLabel } from '../../lib/format.js';
import { usePageTitle } from '../../lib/usePageTitle.js';
import { safeHref } from '../../lib/safeHref.js';
import { BulkBar, ExportButton, SelectBox, useSelection } from './AdminOps.jsx';

export function AdminCompanies() {
  const { tr, L, locale } = useI18n();
  const { cityById } = useCatalog();
  const [params, setParams] = useSearchParams();
  const status = params.get('status') || 'all';
  const kind = params.get('kind') || '';
  const view = params.get('view') || '';
  const page = Number(params.get('page') || 1);
  const [q, setQ] = useState(params.get('q') || '');
  usePageTitle(tr('الشركات', 'Companies'));
  const { data, isLoading, error } = useQuery({
    queryKey: ['admin-companies', status, kind, view, params.get('q'), page],
    queryFn: () => get(`/admin/companies${toQuery({ status, kind, view, q: params.get('q'), page })}`),
  });
  const set = (patchObj) => {
    const n = new URLSearchParams(params);
    Object.entries(patchObj).forEach(([k, v]) => (v ? n.set(k, v) : n.delete(k)));
    setParams(n);
  };
  const qc = useQueryClient();
  const toast = useToast();
  const selection = useSelection();
  const [bulk, setBulk] = useState(null);
  const [reason, setReason] = useState('');
  async function runBulk(action) {
    try {
      const res = await post('/admin/companies/bulk', { ids: selection.ids, action, reason: reason.trim() || null });
      toast.success(tr(`تم على ${res.done} شركة${res.failed.length ? ` — ${res.failed.length} ما تنفع بحالتها الحالية` : ''}`, `Done for ${res.done}${res.failed.length ? `, ${res.failed.length} skipped` : ''}`));
      selection.clear();
      setBulk(null);
      setReason('');
      qc.invalidateQueries({ queryKey: ['admin-companies'] });
    } catch (err) {
      toast.error(errorMessage(err, locale));
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-end"><ExportButton kind="companies" /></div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented
          value={status}
          onChange={(v) => set({ status: v === 'all' ? '' : v, page: '' })}
          options={[
            { value: 'all', label: tr('الكل', 'All') },
            { value: 'pending', label: tr('تنتظر المراجعة', 'Awaiting review') },
            { value: 'verified', label: tr('موثّقة', 'Verified') },
            { value: 'draft', label: tr('مسودة', 'Draft') },
            { value: 'rejected', label: tr('مرفوضة', 'Rejected') },
            { value: 'suspended', label: tr('معلّقة', 'Suspended') },
          ]}
        />
        <Segmented
          value={kind}
          onChange={(v) => set({ kind: v, page: '' })}
          options={[
            { value: '', label: tr('كل الأنواع', 'All types') },
            { value: 'business', label: tr('شركات', 'Companies') },
            { value: 'individual', label: tr('فنيين مستقلين', 'Technicians') },
          ]}
        />
        <Segmented
          value={view}
          onChange={(v) => set({ view: v, page: '' })}
          options={[
            { value: '', label: tr('كل الدرجات', 'All scores') },
            { value: 'low_score', label: tr('الأقل درجة', 'Lowest score') },
            { value: 'dropping', label: tr('درجتها نازلة', 'Dropping') },
          ]}
        />
        <form onSubmit={(e) => { e.preventDefault(); set({ q, page: '' }); }} className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4.5 -translate-y-1/2 text-slate-400" />
          <input className="input ps-10" placeholder={tr('اسم، سجل تجاري، بريد…', 'Name, CR, email…')} value={q} onChange={(e) => setQ(e.target.value)} aria-label={tr('بحث', 'Search')} />
        </form>
      </div>
      <ErrorAlert error={error} />
      {isLoading ? (
        <PageLoader />
      ) : (
        <>
          <div className="card overflow-x-auto" tabIndex={0}>
            <table className="w-full min-w-[760px] text-[0.9375rem]">
              <thead className="bg-slate-50 text-sm text-slate-600">
                <tr>
                  <th className="w-10 px-4 py-3"><span className="sr-only">{tr('اختيار', 'Select')}</span></th>
                  <th className="px-4 py-3 text-start font-semibold">{tr('الشركة', 'Company')}</th>
                  <th className="px-4 py-3 text-start font-semibold">{tr('النوع / السجل', 'Type / CR')}</th>
                  <th className="px-4 py-3 text-start font-semibold">{tr('المدينة', 'City')}</th>
                  <th className="px-4 py-3 text-start font-semibold">{tr('التحقق', 'Verification')}</th>
                  <th className="px-4 py-3 text-start font-semibold">{tr('الدرجة', 'Score')}</th>
                  <th className="px-4 py-3 text-start font-semibold">{tr('الحالة', 'Status')}</th>
                  <th className="px-4 py-3 text-start font-semibold">{tr('التاريخ', 'Date')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.companies.map((c) => (
                  <tr key={c.id} className={cx('hover:bg-slate-50', selection.has(c.id) && 'bg-brand-50/60')}>
                    <td className="px-4 py-3"><SelectBox selection={selection} id={c.id} label={tr(`اختر ${c.name}`, `Select ${c.name}`)} /></td>
                    <td className="px-4 py-3">
                      <Link to={`/admin/companies/${c.id}`} className="font-semibold text-brand-700 hover:underline">{c.name}</Link>
                      {c.plan === 'pro' && <Badge tone="amber" className="ms-2">Pro</Badge>}
                      <p className="ltr text-sm text-slate-500">{c.ownerEmail}</p>
                    </td>
                    <td className="px-4 py-3 tabular-nums">{c.kind === 'individual' ? <Badge tone="amber">{tr('فني مستقل', 'Technician')}</Badge> : <bdi>{c.crNumber}</bdi>}</td>
                    <td className="px-4 py-3">{L(cityById(c.cityId))}</td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        {c.crVerified ? <Badge tone="green" icon={BadgeCheck}>{tr('السجل موثّق', 'CR verified')}</Badge> : <Badge tone="amber">{tr('السجل مو موثّق', 'CR unverified')}</Badge>}
                        {c.contactVerified && <Badge tone="brand" icon={PhoneCall}>{tr('التواصل موثّق', 'Contact verified')}</Badge>}
                        {c.docsPending > 0 && <Badge tone="purple">{tr(`${c.docsPending} وثيقة للمراجعة`, `${c.docsPending} docs to review`)}</Badge>}
                        {c.openReports > 0 && <Badge tone="red">{tr(`${c.openReports} بلاغ`, `${c.openReports} reports`)}</Badge>}
                      </div>
                    </td>
                    <td className="px-4 py-3 tabular-nums">
                      {c.fazaaScore ?? '—'}
                      {c.scoreDrop >= 5 && <span className="ms-1.5 text-sm font-semibold text-red-700">↓{c.scoreDrop}</span>}
                    </td>
                    <td className="px-4 py-3"><CompanyStatus status={c.status} /></td>
                    <td className="px-4 py-3 text-sm text-slate-500">{formatDate(c.submittedAt || c.createdAt, locale)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!data.companies.length && <p className="p-6 text-center text-slate-500">{tr('ما فيه نتائج', 'No results')}</p>}
          </div>
          <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onChange={(p) => set({ page: String(p) })} />
          {data.companies.length > 0 && (
            <BulkBar selection={selection} allIds={data.companies.map((c) => c.id)}>
              <Button size="sm" variant="secondary" disabled={!selection.count} onClick={() => runBulk('approve')}>{tr('وافق وانشر', 'Approve')}</Button>
              <Button size="sm" variant="secondary" disabled={!selection.count} onClick={() => runBulk('reinstate')}>{tr('رجّع التفعيل', 'Reinstate')}</Button>
              <Button size="sm" variant="danger-soft" disabled={!selection.count} onClick={() => setBulk('suspend')}>{tr('علّق', 'Suspend')}</Button>
            </BulkBar>
          )}
        </>
      )}
      <Modal
        open={!!bulk}
        onClose={() => setBulk(null)}
        title={tr(`تعليق ${selection.count} شركة`, `Suspend ${selection.count} companies`)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setBulk(null)}>{tr('إلغاء', 'Cancel')}</Button>
            <Button variant="danger" disabled={reason.trim().length < 3} onClick={() => runBulk(bulk)}>{tr('علّقها', 'Suspend')}</Button>
          </>
        }
      >
        <TextArea label={tr('السبب (يوصل لكل شركة)', 'Reason (sent to each company)')} rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
      </Modal>
    </div>
  );
}

// [عربي, English, نوع الزر, يحتاج سببًا]
const ACTIONS = {
  start_review: ['بدء المراجعة', 'Start review', 'secondary', false],
  approve: ['موافقة ونشر', 'Approve & publish', 'primary', false],
  reject: ['طلب تعديلات (رفض)', 'Request changes', 'danger-soft', true],
  suspend: ['تعليق', 'Suspend', 'danger', true],
  reinstate: ['إعادة تفعيل', 'Reinstate', 'primary', false],
};

const VERIFICATION_LABEL = {
  created: ['إنشاء الملف', 'Created'],
  submit: ['أرسل للمراجعة', 'Submitted'],
  start_review: ['بدء المراجعة', 'Review started'],
  approve: ['موافقة', 'Approved'],
  reject: ['رفض', 'Rejected'],
  suspend: ['تعليق', 'Suspended'],
  reinstate: ['إعادة تفعيل', 'Reinstated'],
  document_uploaded: ['رفع وثيقة', 'Document uploaded'],
  document_accepted: ['قبول وثيقة', 'Document accepted'],
  document_rejected: ['رفض وثيقة', 'Document rejected'],
  cr_verified: ['توثيق السجل', 'CR verified'],
  cr_unverified: ['ألغِ توثيق السجل', 'CR unverified'],
  cr_check_failed: ['فحص واثق ما نجح', 'Wathq check failed'],
  cr_changed: ['غيّر رقم السجل', 'CR changed'],
  contact_verified: ['توثيق التواصل', 'Contact verified'],
  contact_unverified: ['ألغِ توثيق التواصل', 'Contact unverified'],
};

function DocumentReview({ company, doc, onDone }) {
  const { tr, locale } = useI18n();
  const toast = useToast();
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const statusTone = { pending: 'amber', accepted: 'green', rejected: 'red' }[doc.status];

  async function decide(action) {
    setBusy(true);
    try {
      await post(`/admin/companies/${company.id}/documents/${doc.id}`, { action, note: note.trim() || null });
      toast.success(action === 'accept' ? tr('انقبلت الوثيقة وتوثّق السجل', 'Document accepted; CR verified') : tr('انرفضت الوثيقة وبلّغنا الشركة', 'Document rejected; company notified'));
      setRejecting(false);
      onDone();
    } catch (err) {
      toast.error(errorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="rounded-xl border border-slate-200 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <FileText className="size-5 text-slate-500" aria-hidden="true" />
        <button type="button" className="link" onClick={() => downloadFile(`/admin/companies/${company.id}/documents/${doc.id}`).catch((err) => toast.error(errorMessage(err, locale)))}>
          {doc.mime === 'application/pdf' ? tr('تنزيل PDF', 'Download PDF') : tr('تنزيل الصورة', 'Download image')}
        </button>
        <Badge tone={statusTone}>{doc.status}</Badge>
        {doc.scanStatus === 'clean' ? (
          <Badge tone="green">{tr('فُحص: سليم', 'Scanned: clean')}</Badge>
        ) : (
          <Badge tone="slate" title={tr('مضاد الفيروسات مو مجهّز', 'Antivirus not configured')}>{tr('ما انفحص بمضاد فيروسات', 'Not AV-scanned')}</Badge>
        )}
        <span className="ms-auto text-xs text-slate-500">{formatDateTime(doc.createdAt, locale)}</span>
      </div>
      {doc.originalName && <p className="mt-1 text-xs text-slate-500">{tr('اسم الملف الأصلي: ', 'Original name: ')}<bdi>{doc.originalName}</bdi></p>}
      <p className="mt-1 font-mono text-[0.6875rem] text-slate-500" dir="ltr">sha256 {doc.sha256?.slice(0, 24)}…</p>
      {doc.note && <p className="mt-1 text-sm text-red-700">{doc.note}</p>}
      {doc.reviewer && <p className="mt-1 text-xs text-slate-500">{tr('راجعها: ', 'Reviewed by: ')}{doc.reviewer} — {formatDateTime(doc.reviewedAt, locale)}</p>}
      {doc.status === 'pending' && (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" loading={busy} onClick={() => decide('accept')}><CheckCircle2 className="size-4" /> {tr('اقبل ووثّق السجل', 'Accept & verify CR')}</Button>
          <Button size="sm" variant="danger-soft" onClick={() => setRejecting((r) => !r)}><XCircle className="size-4" /> {tr('رفض', 'Reject')}</Button>
        </div>
      )}
      {rejecting && (
        <div className="mt-3 space-y-2">
          <TextArea label={tr('سبب الرفض (يطلع للشركة)', 'Reason (shown to the company)')} rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
          <Button size="sm" variant="danger" loading={busy} disabled={note.trim().length < 3} onClick={() => decide('reject')}>{tr('تأكيد الرفض', 'Confirm rejection')}</Button>
        </div>
      )}
    </li>
  );
}

/** تأكيد رسالة "التوثيق عبر واتساب": المالك يتأكد من رقم المرسل في واتساب فزعة ويُدخل الرمز الذي في الرسالة */
function WhatsappConfirm({ company: c, onDone }) {
  const { tr, locale } = useI18n();
  const toast = useToast();
  const f = useForm({ code: '' });
  async function confirm(e) {
    e.preventDefault();
    const ok = await f.submit((v) => post(`/admin/companies/${c.id}/contact-whatsapp`, { code: v.code.trim() }));
    if (ok) {
      toast.success(tr('توثّق الرقم', 'Number verified'));
      onDone();
    }
  }
  return (
    <form onSubmit={confirm} className="mt-3 space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3" noValidate>
      <p className="text-sm font-semibold text-slate-900">
        {tr(`طلب توثيق عن طريق الواتساب — ${formatDateTime(c.contactRequest.requestedAt, locale)}`, `WhatsApp verification request — ${formatDateTime(c.contactRequest.requestedAt, locale)}`)}
      </p>
      <p className="text-sm text-slate-600">
        {tr('افتح واتساب فزعة، وتأكد إن الرسالة وصلت من الرقم', 'Open the Fazaa WhatsApp and make sure the message came from')} <bdi dir="ltr" className="font-semibold">{displayPhone(c.phone)}</bdi>
        {tr('، وبعدين اكتب الرمز اللي فيها.', ', then enter the code it contains.')}
      </p>
      <div className="flex flex-wrap items-end gap-2">
        <TextField label={tr('الرمز في الرسالة', 'Code in the message')} inputMode="numeric" maxLength={6} dir="ltr" className="w-40" value={f.values.code} onChange={f.set('code')} error={f.errors.code} />
        <Button type="submit" size="sm" variant="whatsapp" loading={f.submitting}>{tr('تأكيد التوثيق', 'Confirm')}</Button>
      </div>
      <ErrorAlert error={f.error} />
    </form>
  );
}

export function AdminCompany() {
  const { id } = useParams();
  const { user } = useAuth();
  // منح الاشتراك وإلغاؤه يسجّلان فلوسًا، فالخادم يطلب صلاحية المالية (أو المالك)
  const canFinance = !user?.adminScopes || user.adminScopes.includes('finance');
  const { tr, L, locale, isRtl } = useI18n();
  const { cityById } = useCatalog();
  const qc = useQueryClient();
  const toast = useToast();
  const { data, isLoading, error } = useQuery({ queryKey: ['admin-company', id], queryFn: () => get(`/admin/companies/${id}`) });
  const { data: plansData } = useQuery({ queryKey: ['admin-plans'], queryFn: () => get('/admin/plans') });
  const [action, setAction] = useState(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [newName, setNewName] = useState('');
  const [grantOpen, setGrantOpen] = useState(false);
  const [grant, setGrant] = useState({ planCode: 'pro_monthly', amount: '', note: '' });
  const Back = isRtl ? ArrowRight : ArrowLeft;
  usePageTitle(data?.company.name);

  const reload = () => {
    qc.invalidateQueries({ queryKey: ['admin-company', id] });
    qc.invalidateQueries({ queryKey: ['admin-companies'] });
    qc.invalidateQueries({ queryKey: ['admin-stats'] });
  };

  async function run(fn, success) {
    setBusy(true);
    try {
      const res = await fn();
      reload();
      if (success) toast.success(success);
      return res;
    } catch (err) {
      toast.error(errorMessage(err, locale));
      return null;
    } finally {
      setBusy(false);
    }
  }

  if (isLoading) return <PageLoader />;
  if (error) return <ErrorAlert error={error} />;
  const { company: c, owner, offerings, gallery, reports, verifications, documents, approvalChecks, allowedActions, payments } = data;
  const areaLines = describeAreas(c.serviceAreas, cityById, L, tr);
  const proPlans = (plansData?.plans || []).filter((p) => p.tier === 'pro');

  return (
    <div className="space-y-5">
      <Link to="/admin/companies" className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-brand-700"><Back className="size-4" /> {tr('كل الشركات', 'All companies')}</Link>

      <section className="card p-5 sm:p-6">
        <div className="flex flex-wrap items-start gap-4">
          <Avatar src={c.logo} name={c.name} size="size-16" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-sans text-xl font-bold">{c.name}</h2>
              <CompanyStatus status={c.status} />
              {c.plan === 'pro' && <Badge tone="amber">Pro</Badge>}
            </div>
            {c.statusReason && <p className="mt-1 text-sm text-slate-600">{tr('السبب: ', 'Reason: ')}{c.statusReason}</p>}
            <p className="text-sm text-slate-500">{L(cityById(c.cityId))} — {tr('أُنشئت', 'Created')} {formatDate(c.createdAt, locale)}{c.submittedAt && ` — ${tr('أُرسلت', 'Submitted')} ${formatDate(c.submittedAt, locale)}`}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" to={`/companies/${c.slug}`} target="_blank"><ExternalLink className="size-4" /> {tr('معاينة', 'Preview')}</Button>
            <Button variant="ghost" size="sm" onClick={() => { setNewName(c.name); setRenaming(true); }}><Pencil className="size-4" /> {tr('تعديل الاسم', 'Rename')}</Button>
          </div>
        </div>

        {['submitted', 'under_review'].includes(c.status) && (
          <div className="mt-5 grid gap-2 rounded-xl bg-slate-50 p-4 text-[0.9375rem] sm:grid-cols-3">
            {[
              [approvalChecks.crVerified, tr('السجل التجاري موثّق', 'CR verified')],
              [approvalChecks.profileComplete, tr('الملف مكتمل', 'Profile complete')],
              [approvalChecks.contactVerified, tr('التواصل موثّق (اختياري)', 'Contact verified (optional)')],
            ].map(([ok, label]) => (
              <p key={label} className={cx('flex items-center gap-2', ok ? 'text-emerald-700' : 'text-slate-500')}>
                {ok ? <CheckCircle2 className="size-4.5" /> : <XCircle className="size-4.5" />} {label}
              </p>
            ))}
            {approvalChecks.missingProfile?.length > 0 && (
              <p className="text-sm text-slate-500 sm:col-span-3">{tr('ينقص الملف: ', 'Missing: ')}{approvalChecks.missingProfile.join(tr('، ', ', '))}</p>
            )}
          </div>
        )}

        {allowedActions.length > 0 && (
          <div className="mt-5 flex flex-wrap gap-2 border-t border-slate-100 pt-5">
            {allowedActions.map((a) => (
              <Button key={a} variant={ACTIONS[a][2]} onClick={() => { setAction(a); setReason(''); }}>{tr(ACTIONS[a][0], ACTIONS[a][1])}</Button>
            ))}
          </div>
        )}
        {c.status === 'draft' && <Alert tone="info" className="mt-5">{tr('الشركة ما أرسلت ملفها للمراجعة للحين.', 'Not submitted for review yet.')}</Alert>}
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="card p-5">
          <h3 className="mb-3 font-bold">{tr('السجل التجاري والوثائق', 'Commercial registration & documents')}</h3>
          <div className="rounded-xl border border-slate-200 p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="flex items-center gap-2 font-semibold"><BadgeCheck className="size-5" /> <bdi className="font-mono">{c.crNumber}</bdi></p>
              {c.crVerified ? <Badge tone="green" icon={BadgeCheck}>{c.crVerifyMethod === 'wathq' ? tr('موثّق عن طريق واثق', 'Verified via Wathq') : tr('موثّق بمراجعة يدوية', 'Verified manually')}</Badge> : <Badge tone="amber">{tr('غير موثّق', 'Unverified')}</Badge>}
            </div>
            <dl className="mt-2 space-y-1 text-sm text-slate-600">
              {c.crLegalName && <div>{tr('الاسم الرسمي: ', 'Legal name: ')}{c.crLegalName}</div>}
              {c.crStatus && <div>{tr('الحالة في واثق: ', 'Wathq status: ')}{c.crStatus}</div>}
              {c.crExpiry && <div>{tr('الانتهاء: ', 'Expiry: ')}{c.crExpiry}</div>}
              {c.crActivities.length > 0 && <div>{tr('الأنشطة: ', 'Activities: ')}{c.crActivities.join(tr('، ', ', '))}</div>}
              {c.crCheckedAt && <div>{tr('آخر فحص عن طريق واثق: ', 'Last Wathq check: ')}{formatDateTime(c.crCheckedAt, locale)}</div>}
            </dl>
            <p className="mt-2 text-sm text-slate-500">
              {tr('للتحقق اليدوي: افتح الوثيقة وطابق رقم السجل والاسم والنشاط وتاريخ الانتهاء، وتقدر تقارنها ببوابة وزارة التجارة الرسمية.', 'Manual check: open the document and match the CR number, name, activity and expiry; compare with the official Ministry of Commerce portal if needed.')}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {c.crVerified && (
                <Button size="sm" variant="danger-soft" loading={busy} onClick={() => run(() => post(`/admin/companies/${c.id}/verification`, { field: 'cr', verified: false }), tr('انلغى توثيق السجل', 'CR verification removed'))}>
                  {tr('إلغاء التوثيق', 'Remove verification')}
                </Button>
              )}
              <Button size="sm" variant="secondary" loading={busy} onClick={() => run(async () => {
                const res = await post(`/admin/companies/${c.id}/recheck-cr`);
                if (res.result.mode === 'manual') toast.error(tr('الربط مع واثق مو مفعّل (WATHQ_API_KEY)', 'Wathq integration not configured (WATHQ_API_KEY)'));
                return res;
              })}>
                <RefreshCw className="size-4" /> {tr('افحص عن طريق واثق', 'Check via Wathq')}
              </Button>
            </div>
          </div>
          <h4 className="mb-2 mt-4 font-semibold">{tr(`الوثائق (${documents.length})`, `Documents (${documents.length})`)}</h4>
          {documents.length === 0 ? (
            <p className="text-sm text-slate-500">{tr('الشركة ما رفعت أي وثيقة.', 'No documents uploaded.')}</p>
          ) : (
            <ul className="space-y-2">{documents.map((d) => <DocumentReview key={d.id} company={c} doc={d} onDone={reload} />)}</ul>
          )}
        </section>

        <section className="card p-5">
          <h3 className="mb-3 font-bold">{tr('التواصل والمالك', 'Contact & owner')}</h3>
          <div className="rounded-xl border border-slate-200 p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="flex items-center gap-2 font-semibold"><PhoneCall className="size-5" /> <bdi dir="ltr">{displayPhone(c.phone)}</bdi></p>
              {c.contactVerified ? <Badge tone="green">{tr('موثّق', 'Verified')}</Badge> : <Badge tone="amber">{tr('غير موثّق', 'Unverified')}</Badge>}
            </div>
            {!c.contactVerified && c.contactRequest && <WhatsappConfirm company={c} onDone={reload} />}
            <Button size="sm" className="mt-3" variant={c.contactVerified ? 'danger-soft' : 'secondary'} loading={busy} onClick={() => run(() => post(`/admin/companies/${c.id}/verification`, { field: 'contact', verified: !c.contactVerified }), tr('تم التحديث', 'Updated'))}>
              {c.contactVerified ? tr('إلغاء التوثيق', 'Remove verification') : tr('توثيق بعد الاتصال بالشركة', 'Verify after calling the company')}
            </Button>
          </div>
          <dl className="mt-4 space-y-2 text-[0.9375rem]">
            <div><dt className="text-sm text-slate-500">{tr('صاحب الحساب', 'Owner')}</dt><dd><Link to={`/admin/users/${owner.id}`} className="link">{owner.name}</Link> — <bdi className="text-slate-600">{owner.email}</bdi> {owner.emailVerified && <Badge tone="green">{tr('البريد مؤكد', 'Email verified')}</Badge>}</dd></div>
            {c.whatsapp && <div><dt className="text-sm text-slate-500">{tr('واتساب', 'WhatsApp')}</dt><dd dir="ltr" className="text-start">{displayPhone(c.whatsapp)}</dd></div>}
            {c.email && <div><dt className="text-sm text-slate-500">{tr('بريد الشركة', 'Company email')}</dt><dd><bdi>{c.email}</bdi></dd></div>}
            {c.website && <div><dt className="text-sm text-slate-500">{tr('الموقع', 'Website')}</dt><dd><a href={safeHref(c.website)} target="_blank" rel="noopener noreferrer nofollow" className="link ltr">{c.website}</a></dd></div>}
            <div><dt className="text-sm text-slate-500">{tr('مناطق الخدمة', 'Service areas')}</dt><dd>{areaLines.join(' — ') || '—'}</dd></div>
          </dl>
          <h3 className="mb-2 mt-5 font-bold">{tr('الوصف', 'Description')}</h3>
          <p className="whitespace-pre-line text-[0.9375rem] text-slate-700">{c.description || '—'}</p>
        </section>
      </div>

      <section className="card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="flex items-center gap-2 font-bold"><CreditCard className="size-5" /> {tr('الاشتراك', 'Subscription')}</h3>
          {canFinance && <div className="flex gap-2">
            <Button size="sm" variant="secondary" onClick={() => setGrantOpen(true)}>{tr('امنح اشتراك يدوي', 'Grant manually')}</Button>
            {c.plan === 'pro' && <Button size="sm" variant="danger-soft" loading={busy} onClick={() => run(() => post(`/admin/companies/${c.id}/plan`, { action: 'revoke' }), tr('انلغى الاشتراك', 'Subscription revoked'))}>{tr('إلغاء فوري', 'Revoke now')}</Button>}
          </div>}
        </div>
        <p className="mt-2 text-[0.9375rem] text-slate-600">
          {c.plan === 'pro'
            ? tr(`Pro لين ${formatDate(c.planExpiresAt, locale)}${c.subscription?.cancelAtPeriodEnd ? ' (ما بيتجدد)' : ''}`, `Pro until ${formatDate(c.planExpiresAt, locale)}${c.subscription?.cancelAtPeriodEnd ? ' (not renewing)' : ''}`)
            : tr('الباقة المجانية', 'Free plan')}
        </p>
        {payments.length > 0 && (
          <ul className="mt-3 divide-y divide-slate-100 text-sm">
            {payments.map((p) => (
              <li key={p.ref} className="flex flex-wrap justify-between gap-2 py-2">
                <span><bdi className="font-mono">{p.ref}</bdi> — {L({ nameAr: p.planNameAr, nameEn: p.planNameEn })} — {p.provider === 'manual' ? tr('يدوي', 'Manual') : 'Moyasar'}{p.testMode ? ` (${tr('اختبار', 'test')})` : ''}</span>
                <span className="tabular-nums">{formatPrice(p.amount, locale)} — <Badge>{p.status}</Badge></span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card p-5">
        <h3 className="mb-3 font-bold">{tr(`الخدمات (${offerings.length})`, `Services (${offerings.length})`)}</h3>
        <ul className="divide-y divide-slate-100 text-[0.9375rem]">
          {offerings.map((o) => (
            <li key={o.id} className="flex flex-wrap justify-between gap-3 py-2">
              <span>{o.title} <span className="text-slate-500">— {o.service}</span></span>
              <span className="font-semibold">{o.prices.map((p) => `${p.label ? `${p.label}: ` : ''}${priceLabel(p, locale)}`).join(' | ')}</span>
            </li>
          ))}
        </ul>
        {gallery.length > 0 && (
          <>
            <h3 className="mb-3 mt-5 font-bold">{tr(`معرض الأعمال (${gallery.length})`, `Portfolio (${gallery.length})`)}</h3>
            <div className="flex flex-wrap gap-2">
              {gallery.map((g) => <a key={g.id} href={g.url} target="_blank" rel="noopener noreferrer"><img src={g.url} alt="" className="size-20 rounded-lg object-cover" loading="lazy" /></a>)}
            </div>
          </>
        )}
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="card p-5">
          <h3 className="mb-3 flex items-center gap-2 font-bold"><ShieldAlert className="size-5" /> {tr('البلاغات', 'Reports')}</h3>
          {reports.length ? (
            <ul className="space-y-2 text-[0.9375rem]">
              {reports.map((r) => (
                <li key={r.id} className="rounded-xl bg-slate-50 p-3">
                  <div className="flex justify-between gap-2"><Badge tone={['open', 'in_review'].includes(r.status) ? 'red' : 'slate'}>{r.reason}</Badge><span className="text-sm text-slate-500">{formatDate(r.createdAt, locale)}</span></div>
                  {r.details && <p className="mt-1">{r.details}</p>}
                  <p className="text-sm text-slate-500">{r.reporter}</p>
                </li>
              ))}
            </ul>
          ) : <p className="text-slate-500">{tr('ما فيه بلاغات', 'No reports')}</p>}
        </section>
        <section className="card p-5">
          <h3 className="mb-3 font-bold">{tr('مسار التحقق', 'Verification trail')}</h3>
          <ol className="space-y-2 border-s-2 border-ink-100 ps-4 text-sm">
            {verifications.map((v, i) => (
              <li key={i} className="relative">
                <span className="absolute -start-[1.4rem] top-1.5 size-2.5 rounded-full bg-brand-600" aria-hidden="true" />
                <p className="font-medium">{tr(...(VERIFICATION_LABEL[v.action] || [v.action, v.action]))}{v.method && <span className="text-slate-500"> ({v.method})</span>}</p>
                {v.note && <p className="text-slate-600">{v.note}</p>}
                <p className="text-xs text-slate-500">{v.actor || tr('النظام', 'System')} — {formatDateTime(v.createdAt, locale)}</p>
              </li>
            ))}
          </ol>
        </section>
      </div>

      <Modal
        open={!!action}
        onClose={() => setAction(null)}
        title={action ? tr(ACTIONS[action][0], ACTIONS[action][1]) : ''}
        footer={
          <>
            <Button variant="secondary" onClick={() => setAction(null)}>{tr('إلغاء', 'Cancel')}</Button>
            <Button
              variant={action ? ACTIONS[action][2] : 'primary'}
              loading={busy}
              disabled={action && ACTIONS[action][3] && reason.trim().length < 3}
              onClick={async () => {
                const ok = await run(() => post(`/admin/companies/${c.id}/status`, { action, reason: reason.trim() || null }), tr('تم الإجراء وبلّغنا الشركة', 'Done — the company was notified'));
                if (ok) setAction(null);
              }}
            >
              {tr('تأكيد', 'Confirm')}
            </Button>
          </>
        }
      >
        {action === 'approve' && !approvalChecks.ready && (
          <Alert tone="warning" className="mb-4">{tr('ما ينفع توافق قبل توثيق السجل التجاري (بقبول الوثيقة أو عن طريق واثق) واكتمال الملف.', 'Approval requires a verified CR (accepted document or Wathq) and a complete profile.')}</Alert>
        )}
        <TextArea
          label={action && ACTIONS[action][3] ? tr('السبب (يطلع للشركة)', 'Reason (shown to the company)') : tr('ملاحظة (اختياري)', 'Note (optional)')}
          rows={3}
          maxLength={500}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </Modal>

      <Modal
        open={renaming}
        onClose={() => setRenaming(false)}
        title={tr('عدّل اسم الشركة', 'Rename company')}
        footer={
          <>
            <Button variant="secondary" onClick={() => setRenaming(false)}>{tr('إلغاء', 'Cancel')}</Button>
            <Button loading={busy} onClick={async () => { const ok = await run(() => patch(`/admin/companies/${c.id}`, { name: newName }), tr('تعدّل الاسم', 'Renamed')); if (ok) setRenaming(false); }}>{tr('حفظ', 'Save')}</Button>
          </>
        }
      >
        <TextField label={tr('الاسم الجديد', 'New name')} value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={100} />
      </Modal>

      <Modal
        open={grantOpen}
        onClose={() => setGrantOpen(false)}
        title={tr('امنح اشتراك يدوي', 'Grant subscription manually')}
        footer={
          <>
            <Button variant="secondary" onClick={() => setGrantOpen(false)}>{tr('إلغاء', 'Cancel')}</Button>
            <Button
              loading={busy}
              onClick={async () => {
                const ok = await run(
                  () => post(`/admin/companies/${c.id}/plan`, { action: 'grant', planCode: grant.planCode, amount: grant.amount === '' ? 0 : Number(grant.amount), note: grant.note || null }),
                  tr('تفعّل الاشتراك', 'Subscription activated')
                );
                if (ok) setGrantOpen(false);
              }}
            >
              {tr('تفعيل', 'Activate')}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <p className="text-slate-600">{tr('للحالات اللي يكون فيها الدفع برا البوابة (مثل التحويل البنكي). سجّل المبلغ اللي استلمته فعلًا عشان يطلع في الإيرادات.', 'For payments made outside the gateway (e.g. bank transfer). Record the amount actually received.')}</p>
          <SelectField label={tr('الباقة', 'Plan')} value={grant.planCode} onChange={(e) => setGrant((g) => ({ ...g, planCode: e.target.value }))}>
            {proPlans.map((p) => <option key={p.code} value={p.code}>{L(p)} — {formatPrice(p.price, locale)}</option>)}
          </SelectField>
          <TextField type="number" min="0" label={tr('المبلغ المستلم (ريال)', 'Amount received (SAR)')} value={grant.amount} onChange={(e) => setGrant((g) => ({ ...g, amount: e.target.value }))} hint={tr('خلّه 0 إذا كان منح مجاني.', 'Leave 0 for a complimentary grant.')} />
          <TextField label={tr('ملاحظة', 'Note')} maxLength={300} value={grant.note} onChange={(e) => setGrant((g) => ({ ...g, note: e.target.value }))} placeholder={tr('مثلًا: تحويل بنكي رقم ...', 'e.g. bank transfer ref ...')} />
        </div>
      </Modal>
    </div>
  );
}
