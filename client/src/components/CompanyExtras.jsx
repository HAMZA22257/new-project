import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Crown, FileText, MapPinned, Moon, Plus, Siren, Trash2, Video } from 'lucide-react';
import { Button, ErrorAlert, TextArea, TextField, useForm } from './ui.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useToast } from '../lib/toast.jsx';
import { del, get, patch, post, upload } from '../lib/api.js';
import { errorMessage } from '../lib/messages.js';
import { formatNumber, formatPrice } from '../lib/format.js';

/** لوحة الشركة: رسوم الطوارئ والليل، أسئلة شائعة خاصة، وفيديو تعريفي */
export function CompanyExtrasEditor({ company: c, onSaved }) {
  const { tr } = useI18n();
  const toast = useToast();
  const f = useForm({ urgentFee: c.urgentFee ?? '', nightFee: c.nightFee ?? '', faqs: c.faqs?.length ? c.faqs : [] });
  const v = f.values;
  const setFaq = (i, key, value) => f.setValues((s) => ({ ...s, faqs: s.faqs.map((x, k) => (k === i ? { ...x, [key]: value } : x)) }));
  async function save(e) {
    e.preventDefault();
    const res = await f.submit(() =>
      patch('/company', {
        urgentFee: v.urgentFee === '' ? null : Number(v.urgentFee),
        nightFee: v.nightFee === '' ? null : Number(v.nightFee),
        faqs: v.faqs.filter((x) => x.q.trim() && x.a.trim()).map((x) => ({ q: x.q.trim(), a: x.a.trim() })),
      })
    );
    if (res?.company) {
      onSaved?.();
      toast.success(tr('انحفظت', 'Saved'));
    }
  }
  return (
    <div className="space-y-6">
      <form onSubmit={save} className="card space-y-5 p-5 sm:p-6" noValidate>
        <h2 className="text-lg font-bold">{tr('رسوم إضافية وأسئلة عملائك', 'Extra fees & customer questions')}</h2>
        <ErrorAlert error={f.error} />
        <p className="text-sm text-slate-600">{tr('العميل يشوف هالرسوم في صفحتك وقبل ما يطلب، عشان ما يتفاجأ. خلّها فاضية لو ما عندك.', 'Customers see these on your page and before requesting. Leave empty if none.')}</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField type="number" min="0" max="2000" icon={Siren} label={tr('رسوم الطوارئ (ريال)', 'Urgent call-out fee (SAR)')} value={v.urgentFee} onChange={f.set('urgentFee')} />
          <TextField type="number" min="0" max="2000" icon={Moon} label={tr('رسوم الشغل بالليل (ريال)', 'Night work fee (SAR)')} value={v.nightFee} onChange={f.set('nightFee')} />
        </div>
        <div className="space-y-3">
          <p className="font-semibold">{tr('أسئلة شائعة عن شركتك (لين 10)', 'FAQs about your company (up to 10)')}</p>
          {v.faqs.map((x, i) => (
            <div key={i} className="space-y-2 rounded-2xl bg-[var(--mist)] p-3 ring-1 ring-[var(--line)]">
              <div className="flex items-end gap-2">
                <TextField className="flex-1" label={tr('السؤال', 'Question')} maxLength={150} value={x.q} onChange={(e) => setFaq(i, 'q', e.target.value)} placeholder={tr('مثلًا: تشتغلون يوم الجمعة؟', 'e.g. Do you work on Fridays?')} />
                <button type="button" onClick={() => f.setValues((s) => ({ ...s, faqs: s.faqs.filter((_, k) => k !== i) }))} className="mb-1 rounded-full p-2.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600" aria-label={tr('شيل السؤال', 'Remove question')}>
                  <Trash2 className="size-4" />
                </button>
              </div>
              <TextArea rows={2} label={tr('الجواب', 'Answer')} maxLength={600} value={x.a} onChange={(e) => setFaq(i, 'a', e.target.value)} />
            </div>
          ))}
          {v.faqs.length < 10 && (
            <button type="button" onClick={() => f.setValues((s) => ({ ...s, faqs: [...s.faqs, { q: '', a: '' }] }))} className="link inline-flex items-center gap-1 text-sm">
              <Plus className="size-4" /> {tr('سؤال جديد', 'Add question')}
            </button>
          )}
        </div>
        <Button type="submit" loading={f.submitting}>{tr('احفظ', 'Save')}</Button>
      </form>
      {/* موقوف من الخادم لين ينفحص الفيديو قبل النشر — يبقى ظاهر بس لو فيه فيديو قديم عشان ينشال */}
      {(c.introVideoEnabled || c.introVideo) && <IntroVideoEditor company={c} onSaved={onSaved} />}
    </div>
  );
}

function IntroVideoEditor({ company: c, onSaved }) {
  const { tr, locale } = useI18n();
  const toast = useToast();
  const fileRef = useRef(null);
  const [busy, setBusy] = useState(false);
  async function pick(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 25 * 1024 * 1024) return toast.error(tr('الفيديو كبير — الحد 25 ميجا (دقيقة تقريبًا)', 'Video too large — 25 MB max'));
    setBusy(true);
    try {
      const form = new FormData();
      form.append('video', file);
      await upload('/company/intro-video', form);
      onSaved?.();
      toast.success(tr('نزل الفيديو في صفحتك 🎬', 'Your video is live'));
    } catch (err) {
      toast.error(errorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    setBusy(true);
    try {
      await del('/company/intro-video');
      onSaved?.();
    } catch (err) {
      toast.error(errorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="card space-y-4 p-5 sm:p-6">
      <h2 className="flex items-center gap-2 text-lg font-bold"><Video className="size-5 text-brand-600" /> {tr('فيديو تعريفي', 'Intro video')}</h2>
      <p className="text-sm text-slate-600">{tr('فيديو قصير (أقل من دقيقة) يعرّف بشركتك وشغلك — يطلع في أول صفحتك.', 'A short video (under a minute) about your company — shown on your page.')}</p>
      {c.introVideo && <video src={c.introVideo} controls preload="metadata" playsInline className="aspect-video w-full max-w-lg rounded-2xl bg-black" />}
      <input ref={fileRef} type="file" accept="video/mp4,video/webm,video/quicktime" aria-label={tr('اختر فيديو', 'Choose a video')} className="sr-only" tabIndex={-1} onChange={pick} />
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" loading={busy} onClick={() => fileRef.current?.click()}><Video className="size-4.5" /> {c.introVideo ? tr('غيّر الفيديو', 'Replace video') : tr('ارفع فيديو', 'Upload video')}</Button>
        {c.introVideo && <Button variant="ghost" disabled={busy} onClick={remove}><Trash2 className="size-4.5" /> {tr('شيله', 'Remove')}</Button>}
      </div>
    </section>
  );
}

/** صفحة الشركة: الفيديو التعريفي */
export function IntroVideo({ src }) {
  const { tr } = useI18n();
  if (!src) return null;
  return (
    <section className="panel overflow-hidden">
      <video src={src} controls preload="none" playsInline className="aspect-video w-full bg-black" aria-label={tr('فيديو تعريفي عن الشركة', 'Company intro video')} />
    </section>
  );
}

/** صفحة الشركة: أسئلة شائعة خاصة فيها */
export function CompanyFaqs({ faqs }) {
  const { tr } = useI18n();
  if (!faqs?.length) return null;
  return (
    <section className="panel p-5 sm:p-6">
      <h2 className="text-lg font-bold">{tr('أسئلة شائعة', 'FAQs')}</h2>
      <div className="mt-3 divide-y divide-[var(--line)]">
        {faqs.map((x, i) => (
          <details key={i} className="group py-3">
            <summary className="cursor-pointer list-none font-semibold text-slate-800 marker:hidden">{x.q}</summary>
            <p className="mt-2 whitespace-pre-line text-[0.9375rem] text-slate-600">{x.a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}

/** رسوم الطوارئ والليل: تطلع في صفحة الشركة وقبل ما يطلب العميل */
export function FeesNote({ urgentFee, nightFee, className = '' }) {
  const { tr, locale } = useI18n();
  if (!urgentFee && !nightFee) return null;
  return (
    <p className={`flex flex-wrap items-center gap-x-4 gap-y-1 rounded-2xl bg-amber-50 px-4 py-2.5 text-sm text-amber-900 ring-1 ring-amber-200 ${className}`}>
      {urgentFee > 0 && <span className="inline-flex items-center gap-1.5"><Siren className="size-4" aria-hidden="true" /> {tr(`رسوم الطوارئ: ${formatPrice(urgentFee, locale)}`, `Urgent call-out: ${formatPrice(urgentFee, locale)}`)}</span>}
      {nightFee > 0 && <span className="inline-flex items-center gap-1.5"><Moon className="size-4" aria-hidden="true" /> {tr(`الشغل بالليل: ${formatPrice(nightFee, locale)} زيادة`, `Night work: +${formatPrice(nightFee, locale)}`)}</span>}
    </p>
  );
}

/** الخريطة ما تتحمّل (مكتبتها وصورها) إلا لما توصلها — أسرع على الجوال */
export function WhenVisible({ children, placeholder }) {
  const ref = useRef(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || shown) return undefined;
    if (!('IntersectionObserver' in window)) return setShown(true);
    const io = new IntersectionObserver((entries) => entries.some((x) => x.isIntersecting) && setShown(true), { rootMargin: '300px' });
    io.observe(el);
    return () => io.disconnect();
  }, [shown]);
  return <div ref={ref}>{shown ? children : placeholder}</div>;
}

/** أداء الشركة (Pro): الأحياء اللي فيها طلب أكثر على خدماتها */
export function DemandAreas() {
  const { tr, L, locale } = useI18n();
  const { data, error, isLoading } = useQuery({ queryKey: ['company-demand'], queryFn: () => get('/company/demand'), retry: false });
  if (isLoading) return null;
  const head = <h2 className="flex items-center gap-2 text-lg font-bold"><MapPinned className="size-5 text-brand-600" /> {tr('وين الطلب في مدينتك؟', 'Where the demand is')}</h2>;
  if (error?.code === 'pro_required') {
    return (
      <section className="panel flex flex-wrap items-center justify-between gap-3 p-5">
        <div>
          {head}
          <p className="mt-1 text-sm text-slate-600">{tr('اعرف الأحياء اللي فيها طلب أكثر على خدماتك — من مزايا فزعة Pro.', 'See which districts want your services most — a Pro feature.')}</p>
        </div>
        <Button to="/company/billing"><Crown className="size-4.5" /> {tr('رقّ لـ Pro', 'Upgrade to Pro')}</Button>
      </section>
    );
  }
  const areas = data?.areas || [];
  const max = Math.max(1, ...areas.map((a) => a.count));
  return (
    <section className="panel space-y-3 p-5">
      {head}
      <p className="text-sm text-slate-600">{tr('آخر 60 يوم: الطلبات على خدماتك في كل حي (مو بس طلباتك).', 'Last 60 days: requests for your services by district (all companies).')}</p>
      {areas.length ? (
        <ul className="space-y-2">
          {areas.map((a) => (
            <li key={a.id} className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)_auto] items-center gap-3 text-sm">
              <span className="truncate font-semibold">{L(a)}</span>
              <span className="h-2.5 rounded-full bg-slate-100"><span className="block h-full rounded-full bg-brand-500" style={{ width: `${(a.count / max) * 100}%` }} /></span>
              <b className="tabular-nums">{formatNumber(a.count, locale)}</b>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-slate-500">{tr('ما فيه طلبات كفاية بالأحياء للحين.', 'Not enough requests by district yet.')}</p>
      )}
    </section>
  );
}

/** عرض السعر: قوالب جاهزة (الشركة بس) — تطبّق بضغطة، أو تحفظ العرض الحالي كقالب */
export function QuoteTemplates({ value, onApply }) {
  const { tr, locale } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const { data, error } = useQuery({ queryKey: ['quote-templates'], queryFn: () => get('/company/quote-templates'), retry: false, staleTime: 60_000 });
  if (error) return null;
  const list = data?.templates || [];
  const items = value.items.filter((it) => it.label.trim() && Number(it.qty) > 0 && it.price !== '');
  async function save() {
    setSaving(true);
    try {
      const res = await post('/company/quote-templates', {
        name: name.trim(),
        items: items.map((it) => ({ label: it.label.trim(), qty: Number(it.qty), price: Number(it.price) })),
        vat: value.vat,
        validDays: value.validDays ? Number(value.validDays) : null,
      });
      qc.setQueryData(['quote-templates'], res);
      setName('');
      toast.success(tr('انحفظ القالب', 'Template saved'));
    } catch (err) {
      toast.error(errorMessage(err, locale));
    } finally {
      setSaving(false);
    }
  }
  async function remove(id) {
    qc.setQueryData(['quote-templates'], await del(`/company/quote-templates/${id}`));
  }
  return (
    <div className="space-y-2 rounded-2xl bg-[var(--mist)] p-3 ring-1 ring-[var(--line)]">
      <p className="flex items-center gap-1.5 text-sm font-semibold"><FileText className="size-4 text-brand-600" /> {tr('قوالب جاهزة', 'Templates')}</p>
      {list.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {list.map((t) => (
            <span key={t.id} className="inline-flex items-center rounded-full bg-[var(--surface)] ring-1 ring-[var(--line)]">
              <button type="button" className="px-3 py-1.5 text-sm font-semibold hover:text-brand-700" onClick={() => onApply({ items: t.items.map((it) => ({ label: it.label, qty: String(it.qty), price: String(it.price) })), vat: t.vat || 'none', validDays: t.validDays ? String(t.validDays) : '' })}>
                {t.name}
              </button>
              <button type="button" className="rounded-full p-1.5 text-slate-400 hover:text-rose-600" onClick={() => remove(t.id)} aria-label={tr(`احذف قالب ${t.name}`, `Delete template ${t.name}`)}>
                <Trash2 className="size-3.5" />
              </button>
            </span>
          ))}
        </div>
      )}
      {items.length > 0 && (
        <div className="flex flex-wrap items-end gap-2">
          <TextField className="min-w-0 flex-1" label={tr('احفظ هالعرض كقالب', 'Save this quote as a template')} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder={tr('مثلًا: تنظيف 3 مكيفات', 'e.g. Clean 3 ACs')} />
          <Button variant="secondary" size="sm" className="mb-0.5" loading={saving} disabled={name.trim().length < 2} onClick={save}>{tr('احفظ', 'Save')}</Button>
        </div>
      )}
    </div>
  );
}
