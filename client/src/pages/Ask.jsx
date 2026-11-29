import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { BadgeCheck, Eye, MessageCircleQuestion, MessagesSquare, Search, Send, Star, ThumbsUp, Trash2 } from 'lucide-react';
import PageHero from '../components/PageHero.jsx';
import { Avatar, Button, EmptyState, ErrorAlert, Modal, PageLoader, Pagination, TextArea, TextField, cx, useForm } from '../components/ui.jsx';
import { Picker } from '../components/Picker.jsx';
import NotFound from './NotFound.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useAuth } from '../lib/auth.jsx';
import { useCatalog } from '../lib/catalog.js';
import { useToast } from '../lib/toast.jsx';
import { del, get, post, toQuery } from '../lib/api.js';
import { errorMessage } from '../lib/messages.js';
import { formatNumber, timeAgo } from '../lib/format.js';
import { usePageTitle } from '../lib/usePageTitle.js';

/** "اسأل فني": أسئلة عامة يجاوب عليها فنيين الشركات الموثّقة */
function QuestionRow({ q }) {
  const { tr, L, locale } = useI18n();
  const { serviceById } = useCatalog();
  const s = serviceById(q.serviceId);
  return (
    <Link to={`/ask/${q.id}`} className="panel flex items-start gap-4 p-4 transition hover:-translate-y-0.5 hover:border-brand-300">
      <span className={cx('flex size-12 shrink-0 flex-col items-center justify-center rounded-2xl text-sm font-bold tabular-nums', q.answers ? 'bg-brand-50 text-brand-700' : 'bg-slate-100 text-slate-500')}>
        {formatNumber(q.answers, locale)}
        <span className="text-[0.625rem] font-semibold">{tr('جواب', 'ans.')}</span>
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-bold text-ink-700">{q.title}</span>
        <span className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500">
          {s && <span className="rounded-full bg-[var(--mist)] px-2 py-0.5 font-semibold">{L(s)}</span>}
          <span>{timeAgo(q.createdAt, locale)}</span>
          <span className="inline-flex items-center gap-1"><Eye className="size-3.5" /> {formatNumber(q.views, locale)}</span>
        </span>
      </span>
    </Link>
  );
}

function AskModal({ onClose, defaultService }) {
  const { tr, L } = useI18n();
  const { services } = useCatalog();
  const navigate = useNavigate();
  const f = useForm({ serviceId: defaultService || '', title: '', body: '' });
  async function submit(e) {
    e.preventDefault();
    const v = f.values;
    const res = await f.submit(() => post('/questions', { serviceId: v.serviceId ? Number(v.serviceId) : undefined, title: v.title, body: v.body || undefined }));
    if (res?.question) navigate(`/ask/${res.question.id}`);
  }
  return (
    <Modal open onClose={onClose} title={tr('اسأل فني', 'Ask a pro')} size="max-w-xl">
      <form onSubmit={submit} className="space-y-4" noValidate>
        <ErrorAlert error={f.error} />
        <Picker label={tr('عن أي خدمة؟', 'Which service?')} value={f.values.serviceId} onChange={f.set('serviceId')} allLabel={tr('عام', 'General')} options={services.map((s) => ({ value: String(s.id), label: L(s) }))} searchable />
        <TextField label={tr('سؤالك', 'Your question')} value={f.values.title} onChange={f.set('title')} maxLength={140} error={f.errors.title && tr('اكتب سؤالك (10 حروف أو أكثر) — بدون أرقام أو روابط', 'Write your question (10+ characters) — no numbers or links')} placeholder={tr('مثلًا: ليش المكيف يقطّر ماي من الداخل؟', 'e.g. Why is my AC dripping water inside?')} required />
        <TextArea label={tr('تفاصيل (اختياري)', 'Details (optional)')} rows={4} maxLength={1000} value={f.values.body} onChange={f.set('body')} error={f.errors.body && tr('بدون أرقام أو روابط', 'No numbers or links')} />
        <p className="text-xs text-slate-500">{tr('السؤال يطلع للعامة بدون اسمك. لا تكتب جوالك أو عنوانك.', 'Your question is public without your name. Don’t include your phone or address.')}</p>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>{tr('إلغاء', 'Cancel')}</Button>
          <Button type="submit" loading={f.submitting} disabled={f.values.title.trim().length < 10}><Send className="size-4.5 rtl:-scale-x-100" /> {tr('انشر سؤالك', 'Post question')}</Button>
        </div>
      </form>
    </Modal>
  );
}

export default function AskPage() {
  const { tr, L } = useI18n();
  usePageTitle(tr('اسأل فني', 'Ask a pro'));
  const { user } = useAuth();
  const navigate = useNavigate();
  const { services } = useCatalog();
  const [params, setParams] = useSearchParams();
  const [asking, setAsking] = useState(false);
  const [text, setText] = useState(params.get('q') || '');
  const service = params.get('service') || '';
  const unanswered = params.get('unanswered') === '1';
  const page = Number(params.get('page')) || 1;
  const { data, isLoading } = useQuery({
    queryKey: ['questions', service, params.get('q') || '', unanswered, page],
    queryFn: () => get(`/questions${toQuery({ service: service || undefined, q: params.get('q') || undefined, unanswered: unanswered ? '1' : undefined, page })}`),
    placeholderData: keepPreviousData,
  });
  const setParam = (k, v) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v);
    else next.delete(k);
    next.delete('page');
    setParams(next, { replace: true });
  };
  const ask = () => (user ? setAsking(true) : navigate(`/login?next=${encodeURIComponent('/ask')}`));
  return (
    <>
      <PageHero
        title={tr('اسأل فني', 'Ask a pro')}
        subtitle={tr('عندك سؤال عن مكيفك أو سيارتك أو بيتك؟ اسأل، ويجاوبك فنيين من شركات موثّقة — ببلاش.', 'Got a question about your AC, car or home? Ask and verified pros answer — free.')}
        aside={<Button onClick={ask}><MessageCircleQuestion className="size-4.5" /> {tr('اسأل سؤالك', 'Ask your question')}</Button>}
      />
      <div className="container-page space-y-4 py-8">
        <div className="flex flex-wrap items-end gap-3">
          <form className="min-w-[220px] flex-1" onSubmit={(e) => { e.preventDefault(); setParam('q', text.trim()); }}>
            <TextField label={tr('دوّر في الأسئلة', 'Search questions')} value={text} onChange={(e) => setText(e.target.value)} maxLength={80} icon={Search} />
          </form>
          <div className="w-full sm:w-64">
            <Picker label={tr('الخدمة', 'Service')} value={service} onChange={(v) => setParam('service', v)} allLabel={tr('كل الخدمات', 'All services')} options={services.map((s) => ({ value: String(s.id), label: L(s) }))} searchable />
          </div>
          {user?.role === 'company' && (
            <Button variant={unanswered ? 'primary' : 'outline'} onClick={() => setParam('unanswered', unanswered ? '' : '1')}>{tr('بدون جواب', 'Unanswered')}</Button>
          )}
        </div>
        {isLoading || !data ? <PageLoader /> : data.results.length ? (
          <>
            <div className="grid gap-3">{data.results.map((q) => <QuestionRow key={q.id} q={q} />)}</div>
            <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onChange={(p) => { const n = new URLSearchParams(params); n.set('page', String(p)); setParams(n); }} />
          </>
        ) : (
          <EmptyState icon={MessagesSquare} title={tr('ما في أسئلة هنا لسه', 'No questions here yet')} description={tr('كن أول واحد يسأل.', 'Be the first to ask.')} action={<Button onClick={ask}>{tr('اسأل سؤالك', 'Ask your question')}</Button>} />
        )}
      </div>
      {asking && <AskModal onClose={() => setAsking(false)} defaultService={service} />}
    </>
  );
}

export function QuestionPage() {
  const { id } = useParams();
  const { tr, L, locale } = useI18n();
  const { user } = useAuth();
  const { serviceById } = useCatalog();
  const toast = useToast();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { data, isLoading, error } = useQuery({ queryKey: ['question', id], queryFn: () => get(`/questions/${id}`) });
  const f = useForm({ body: '' });
  usePageTitle(data?.question.title || tr('اسأل فني', 'Ask a pro'));
  if (isLoading) return <PageLoader />;
  if (error || !data) return <NotFound />;
  const { question: q, answers } = data;
  const s = serviceById(q.serviceId);
  const refresh = () => qc.invalidateQueries({ queryKey: ['question', id] });
  async function answer(e) {
    e.preventDefault();
    const res = await f.submit(() => post(`/questions/${q.id}/answers`, { body: f.values.body }));
    if (res?.ok) {
      f.setValues({ body: '' });
      toast.success(tr('انشر جوابك — شكرًا إنك تفيد الناس 🙏', 'Your answer is live — thanks for helping 🙏'));
      refresh();
    }
  }
  async function helpful(a) {
    if (!user) return navigate(`/login?next=${encodeURIComponent(`/ask/${q.id}`)}`);
    try {
      await post(`/questions/answers/${a.id}/helpful`);
      refresh();
    } catch (err) {
      toast.error(errorMessage(err, locale));
    }
  }
  async function removeQuestion() {
    try {
      await del(`/questions/${q.id}`);
      navigate('/ask');
    } catch (err) {
      toast.error(errorMessage(err, locale));
    }
  }
  return (
    <div className="container-page grid gap-6 py-8 lg:grid-cols-[1fr_300px]">
      <div className="space-y-5">
        <Link to="/ask" className="text-sm font-semibold text-brand-700 hover:underline">← {tr('كل الأسئلة', 'All questions')}</Link>
        <article className="panel p-5 sm:p-6">
          {s && <Link to={`/services/${s.slug}`} className="rounded-full bg-[var(--mist)] px-2.5 py-1 text-xs font-bold text-slate-600">{L(s)}</Link>}
          <h1 className="mt-3 text-2xl font-extrabold text-ink-700">{q.title}</h1>
          {q.body && <p className="mt-3 whitespace-pre-line leading-8 text-slate-700">{q.body}</p>}
          <p className="mt-3 flex flex-wrap items-center gap-3 text-xs text-slate-500">
            <span>{timeAgo(q.createdAt, locale)}</span>
            <span className="inline-flex items-center gap-1"><Eye className="size-3.5" /> {formatNumber(q.views, locale)}</span>
            {(q.mine || user?.role === 'admin') && <button type="button" onClick={removeQuestion} className="inline-flex items-center gap-1 text-red-600 hover:underline"><Trash2 className="size-3.5" /> {tr('احذف', 'Delete')}</button>}
          </p>
        </article>
        <h2 className="text-lg font-bold">{answers.length ? tr(`${formatNumber(answers.length, locale)} جواب من فنيين موثّقين`, `${answers.length} answers from verified pros`) : tr('لسه ما في أجوبة — بلّغنا الشركات المختصة', 'No answers yet — we’ve notified the relevant pros')}</h2>
        {answers.map((a) => (
          <div key={a.id} className="panel p-5">
            <Link to={`/companies/${a.company.slug}`} className="flex items-center gap-3">
              <Avatar src={a.company.logo} name={a.company.name} size="size-10" />
              <span>
                <span className="flex items-center gap-1 font-bold text-ink-700">{a.company.name} <BadgeCheck className="size-4 text-brand-600" /></span>
                <span className="flex items-center gap-2 text-xs text-slate-500">
                  {a.company.ratingCount > 0 && <span className="inline-flex items-center gap-0.5"><Star className="size-3.5 fill-amber-400 text-amber-400" /> {formatNumber(a.company.rating, locale)}</span>}
                  <span>{timeAgo(a.createdAt, locale)}</span>
                </span>
              </span>
            </Link>
            <p className="mt-3 whitespace-pre-line leading-8 text-slate-700">{a.body}</p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => helpful(a)} className={cx('inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm font-semibold transition', a.voted ? 'border-brand-300 bg-brand-50 text-brand-700' : 'border-[var(--line)] text-slate-600 hover:border-brand-300')}>
                <ThumbsUp className="size-4" /> {tr('مفيد', 'Helpful')} {a.helpful > 0 && <span className="tabular-nums">({formatNumber(a.helpful, locale)})</span>}
              </button>
              <Button size="sm" variant="ghost" to={`/companies/${a.company.slug}`}>{tr('اطلب من هالشركة', 'Request from this company')}</Button>
            </div>
          </div>
        ))}
        {data.canAnswer && (
          <form onSubmit={answer} className="panel space-y-3 p-5" noValidate>
            <ErrorAlert error={f.error} />
            <TextArea label={tr('جاوب كشركة موثّقة', 'Answer as a verified company')} rows={5} maxLength={2000} value={f.values.body} onChange={f.set('body')} error={f.errors.body && tr('20 حرف أو أكثر — بدون أرقام أو روابط (اسم شركتك يطلع مع الجواب)', '20+ characters — no numbers or links (your company name shows)')} placeholder={tr('اشرح السبب والحل ببساطة — الجواب الزين يجيب لك عملاء', 'Explain the cause and fix simply — good answers bring customers')} />
            <div className="flex justify-end"><Button type="submit" loading={f.submitting} disabled={f.values.body.trim().length < 20}><Send className="size-4.5 rtl:-scale-x-100" /> {tr('انشر جوابك', 'Post answer')}</Button></div>
          </form>
        )}
      </div>
      <aside className="space-y-4">
        <div className="panel p-5">
          <p className="font-bold">{tr('تبي أحد يجي يصلحها؟', 'Need someone to fix it?')}</p>
          <p className="mt-1 text-sm text-slate-500">{tr('انشر شغلك ويوصلك أسعار من الشركات.', 'Post your job and get prices from companies.')}</p>
          <Button className="mt-3 w-full" to="/account/jobs?new=1">{tr('انشر شغلك', 'Post your job')}</Button>
        </div>
        {data.similar.length > 0 && (
          <div className="panel p-5">
            <p className="font-bold">{tr('أسئلة مشابهة', 'Similar questions')}</p>
            <ul className="mt-2 space-y-2 text-sm">
              {data.similar.map((x) => <li key={x.id}><Link to={`/ask/${x.id}`} className="text-brand-700 hover:underline">{x.title}</Link></li>)}
            </ul>
          </div>
        )}
      </aside>
    </div>
  );
}
