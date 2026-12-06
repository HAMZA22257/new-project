import { Fragment, Suspense, lazy, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowUpLeft, ArrowUpRight, Briefcase, Camera, ChevronDown, ClipboardList, Gift, LifeBuoy, Maximize2, Mic, Minimize2, RotateCcw, Search, SendHorizontal, ShieldCheck, MessageCircle, Star, ThumbsDown, ThumbsUp, Trash2, UserRound, Volume2, Wallet, X } from 'lucide-react';
import { Avatar, cx } from './ui.jsx';
import { ScoreBadge } from './FazaaScore.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useCatalog } from '../lib/catalog.js';
import { api, get, post } from '../lib/api.js';
import { errorMessage } from '../lib/messages.js';
import { useVoiceInput } from '../lib/voice.js';
import { VoiceNote, canRecordVoice, formatSeconds, useVoiceRecorder } from './VoiceNote.jsx';
import { ConfirmAction, IncomingCard, JobCard, QuoteCard, ReviewReplyCard, SaveCompany, useApplyAct } from './AssistantActions.jsx';
import { useAuth } from '../lib/auth.jsx';

// بطاقات طلبات العميل (إلغاء/تغيير موعد/اطلب تاني) — تنحمّل بس لما الرد فيه طلبات
const AssistantRequests = lazy(() => import('./AssistantRequests.jsx'));
// المساعد يحجز بدال العميل: نموذج الطلب الحقيقي فوق المحادثة
const AssistantBooking = lazy(() => import('./AssistantBooking.jsx'));
const QuoteRequest = lazy(() => import('./QuoteRequest.jsx'));

const STORE = 'fazaa-assistant';
// المحادثة مربوطة بالحساب: بعد الخروج أو دخول حساب ثاني في نفس التبويب ما تطلع محادثة (وطلبات) الحساب اللي قبله
const load = (uid) => {
  try {
    const s = JSON.parse(sessionStorage.getItem(STORE));
    return s && (s.uid ?? 0) === (uid ?? 0) ? s : null;
  } catch {
    return null;
  }
};
const save = (state) => {
  try {
    // رابط البصمة ما يعيش بعد تحديث الصفحة — يبقى النص اللي انفهم منها
    sessionStorage.setItem(STORE, JSON.stringify({ ...state, messages: state.messages.map(({ voice, ...m }) => m) }));
  } catch {
    /* التخزين مقفول (تصفح خاص) — المحادثة تبقى لين تقفل الصفحة */
  }
};
export const CATEGORY_ICONS = { clipboard: ClipboardList, wallet: Wallet, gift: Gift, search: Search, shield: ShieldCheck, user: UserRound, briefcase: Briefcase };

/** نص الجواب: كل سطر فقرة، و**كذا** يصير عريض */
// لغة الرد (الخادم يرجع رمزها لو العميل كتب بلغة ثانية) ← صوت المتصفح
const VOICES = { en: 'en-US', ur: 'ur-PK', hi: 'hi-IN', bn: 'bn-BD', ml: 'ml-IN', ta: 'ta-IN', te: 'te-IN', si: 'si-LK', am: 'am-ET', fil: 'fil-PH', id: 'id-ID', tr: 'tr-TR', fr: 'fr-FR' };
/** يقرا الرد بصوت المتصفح بلغة الرد — الضغطة الثانية توقفه */
function speak(text, locale) {
  const synth = window.speechSynthesis;
  if (synth.speaking) return synth.cancel();
  const u = new SpeechSynthesisUtterance(String(text || '').replace(/[*_#>]/g, ''));
  u.lang = VOICES[locale] || 'ar-SA';
  synth.speak(u);
}

function RichText({ text }) {
  return String(text || '')
    .split('\n')
    .filter((line) => line.trim())
    .map((line, i) => (
      <span key={i} className={cx('block', i > 0 && 'mt-1.5')}>
        {line.split(/(\*\*[^*]+\*\*)/g).map((part, j) => (part.startsWith('**') && part.endsWith('**') ? <b key={j}>{part.slice(2, -2)}</b> : <Fragment key={j}>{part}</Fragment>))}
      </span>
    ));
}

/** بطاقة شركة صغيرة داخل المحادثة */
function MiniCompany({ c, onBook, canSave, onNavigate }) {
  const { tr } = useI18n();
  return (
    <div className="flex items-center gap-2 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-3 transition hover:border-brand-300 hover:shadow-sm">
      <Link to={`/companies/${c.slug}`} onClick={onNavigate} className="flex min-w-0 flex-1 items-center gap-3">
        <Avatar src={c.logo} name={c.name} size="size-11" className="rounded-xl" />
        <div className="min-w-0 flex-1">
          <p className="truncate font-bold">{c.name}</p>
          <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-600">
            <ScoreBadge score={c.fazaaScore} />
            {c.ratingCount > 0 && (
              <span className="inline-flex items-center gap-0.5 font-semibold">
                <Star className="size-3.5 fill-accent-400 text-accent-400" aria-hidden="true" /> {Number(c.rating).toFixed(1)}
              </span>
            )}
            {c.instant && <span className="font-bold text-ink-700">⚡ {tr('حجز فوري', 'Instant')}</span>}
            {c.warrantyDays > 0 && (
              <span className="inline-flex items-center gap-0.5 font-semibold text-brand-700">
                <ShieldCheck className="size-3.5" aria-hidden="true" /> {tr(`ضمان ${c.warrantyDays} يوم`, `${c.warrantyDays}-day guarantee`)}
              </span>
            )}
          </p>
        </div>
      </Link>
      {/* "احجز": نموذج الطلب حق الشركة يفتح هنا معبّى بالخدمة والمدينة والمشكلة اللي كتبها العميل */}
      {canSave && <SaveCompany company={c} />}
      {onBook && (
        <button type="button" onClick={() => onBook(c)} className="shrink-0 rounded-full bg-brand-600 px-3.5 py-1.5 text-sm font-bold text-white transition hover:bg-brand-700">
          {tr('احجز', 'Book')}
        </button>
      )}
    </div>
  );
}

/** "اسألني عن": أقسام المنصة، كل قسم يفتح أسئلته */
function TopicMenu({ menu, onAsk }) {
  const { tr } = useI18n();
  const [open, setOpen] = useState(null);
  return (
    <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-2">
      <p className="px-2 pb-1.5 pt-1 text-xs font-bold text-slate-500">{tr('اسألني عن:', 'Ask me about:')}</p>
      <ul className="space-y-1">
        {menu.map((c) => {
          const IconC = CATEGORY_ICONS[c.icon] || MessageCircle;
          const isOpen = open === c.id;
          return (
            <li key={c.id}>
              <button type="button" onClick={() => setOpen(isOpen ? null : c.id)} aria-expanded={isOpen} className={cx('flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-start text-sm font-semibold transition', isOpen ? 'bg-brand-50 text-brand-800' : 'hover:bg-[var(--mist)]')}>
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700"><IconC className="size-4" aria-hidden="true" /></span>
                <span className="flex-1">{c.label}</span>
                <ChevronDown className={cx('size-4 text-slate-400 transition', isOpen && 'rotate-180')} aria-hidden="true" />
              </button>
              {isOpen && (
                <div className="flex flex-wrap gap-1.5 px-2 pb-2 pt-1">
                  {c.questions.map((q) => (
                    <button key={q} type="button" onClick={() => onAsk(q)} className="rounded-full bg-[var(--mist)] px-3 py-1.5 text-start text-[0.8125rem] font-semibold text-slate-700 ring-1 ring-[var(--line)] transition hover:bg-brand-50 hover:text-brand-800 hover:ring-brand-200">
                      {q}
                    </button>
                  ))}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** "أفادك؟" تحت الجواب */
function Feedback({ topic }) {
  const { tr } = useI18n();
  const [sent, setSent] = useState(null);
  async function vote(helpful) {
    setSent(helpful);
    post('/assistant/feedback', { topic, helpful }).catch(() => {});
  }
  if (sent !== null) return <p className="text-xs text-slate-500">{sent ? tr('شكرًا 🌿', 'Thanks 🌿') : tr('شكرًا — بنحسّن الجواب. تقدر تكتب سؤالك بكلمات ثانية أو تكلّم الدعم.', 'Thanks — we’ll improve it. Try rephrasing or contact support.')}</p>;
  return (
    <p className="flex items-center gap-1 text-xs text-slate-500">
      {tr('أفادك؟', 'Helpful?')}
      <button type="button" onClick={() => vote(true)} className="rounded-full p-1.5 hover:bg-emerald-50 hover:text-emerald-700" aria-label={tr('أفادني', 'Helpful')}><ThumbsUp className="size-3.5" /></button>
      <button type="button" onClick={() => vote(false)} className="rounded-full p-1.5 hover:bg-rose-50 hover:text-rose-700" aria-label={tr('ما أفادني', 'Not helpful')}><ThumbsDown className="size-3.5" /></button>
    </p>
  );
}

/** "مساعد فزعة": يجاوب أي سؤال عن المنصة، ويفهم المشكلة ويطلّع أفضل الشركات — نافذة على الكمبيوتر (تتكبّر)، وورقة من تحت على الجوال */
export default function Assistant({ open, onClose, initialMessage }) {
  const { tr, isRtl, locale, L } = useI18n();
  const { cities, serviceBySlug, cityBySlug } = useCatalog();
  const { user } = useAuth();
  const saved = load(user?.id);
  const [messages, setMessages] = useState(saved?.messages || []);
  const [context, setContext] = useState(saved?.context || {});
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [wide, setWide] = useState(false);
  // الحجز المفتوح من المحادثة: { slug, name, order }
  const [booking, setBooking] = useState(null);
  // «اطلب عروض أسعار من كذا شركة»: نموذج العروض يفتح في المحادثة { service, city }
  const [quoting, setQuoting] = useState(null);
  const navigate = useNavigate();
  // "كبّر الخط" / "الوضع الليلي" / "حوّل للإنجليزي": المساعد يسويها على طول
  const applyAct = useApplyAct();
  const listRef = useRef(null);
  const inputRef = useRef(null);
  const started = useRef(false);
  const Arrow = isRtl ? ArrowUpLeft : ArrowUpRight;
  const voice = useVoiceInput({
    lang: locale === 'en' ? 'en-US' : 'ar-SA',
    onText: (t) => setText(t),
    onEnd: (said) => said && send(said),
  });
  // وش يقدر المساعد يسوي على السيرفر: يفهم الصور / البصمات (لو المفاتيح مضافة)
  const [abilities, setAbilities] = useState({ photo: false, voice: false });
  // الشركة والفني: «مساعد الأعمال» (تعليمات ومحادثات خاصة بشغلهم في الخادم)
  const title = user?.role === 'company' || user?.role === 'staff' ? tr('مساعد الأعمال', 'Business assistant') : tr('مساعد فزعة', 'Fazaa assistant');
  const botSays = (msg) => setMessages((list) => [...list, { id: Date.now(), role: 'bot', text: msg, error: true }]);
  // البصمة (مثل الواتساب): تسجّل براحتك ← أرسل ← المساعد يفهمها ويرد. بدونها: المتصفح يكتب كلامك (كروم/سفاري)
  const recorder = useVoiceRecorder({ onError: () => botSays(tr('ما قدرت أفتح المايك 🎤 اسمح للموقع يستخدم المايك من إعدادات المتصفح وجرّب مرة ثانية.', 'I couldn’t open the mic 🎤 Allow microphone access in your browser settings and try again.')) });
  const voiceNotes = abilities.voice && canRecordVoice();

  useEffect(() => save({ uid: user?.id ?? 0, messages: messages.slice(-30), context }), [messages, context, user?.id]);
  useEffect(() => {
    if (!open) {
      recorder.cancel();
      return;
    }
    get('/assistant/abilities').then(setAbilities).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  useEffect(() => {
    if (!recorder.clip) return;
    sendVoice(recorder.clip);
    recorder.clear();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recorder.clip]);
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, busy]);
  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus();
    // Escape يقفل النافذة اللي فوق (الحجز/التقييم) بس، مو المحادثة كلها
    const onKey = (e) => e.key === 'Escape' && !document.querySelector('[aria-modal="true"]') && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  // آخر المحادثة تروح مع كل رسالة/صورة/بصمة — عشان يفهمها في سياق الكلام
  const recent = () => messages.slice(-16).filter((m) => m.text).map((m) => ({ role: m.role === 'user' ? 'user' : 'assistant', text: String(m.text).slice(0, 1000) }));
  const formFor = (fields) => {
    const form = new FormData();
    for (const [k, v] of Object.entries(fields)) if (v != null && v !== '') form.append(k, v instanceof Blob || typeof v === 'string' ? v : JSON.stringify(v));
    return form;
  };

  // رد المساعد في المحادثة (+ يفتح الحجز أو الصفحة لو طلبها)
  function show(reply, id) {
    setContext(reply.context || {});
    setMessages((list) => [...list.filter((m) => m.id !== id), { id, role: 'bot', text: reply.text, reply }]);
    if (reply.act) applyAct(reply.act);
    // طلب خدمة ("أبي فني تكييف" / "احجز لي"): نفتح الطلب عند الأفضل على طول (يراجعه ويرسل)
    if (reply.autoBook && reply.order) setBooking({ ...reply.autoBook, order: reply.order });
    else if (reply.quoteFor) setQuoting(reply.quoteFor);
    // "افتح محفظتي" / "ودّيني للدعم": نفتح الصفحة بنفسنا (على الكمبيوتر المحادثة تبقى مفتوحة جنبها)
    else if (reply.go?.to) {
      navigate(reply.go.to, reply.go.state ? { state: reply.go.state } : undefined);
      if (window.innerWidth < 640) onClose();
    }
  }

  // صورة (عطل، جهاز، لمبة تحذير، فاتورة، لقطة شاشة…): المساعد يفهمها ويجاوب سؤالك عنها ويطلّع الشركات المناسبة
  const photoRef = useRef(null);
  async function sendPhoto(file) {
    if (busy || !file) return;
    if (!/^image\//.test(file.type)) return botSays(tr('أرسل صورة (JPG أو PNG)', 'Send an image (JPG or PNG)'));
    if (file.size > 8 * 1024 * 1024) return botSays(tr('الصورة كبيرة — الحد 8 ميجا', 'Photo too large — max 8 MB'));
    const note = text.trim().slice(0, 300);
    setText('');
    const history = recent();
    setMessages((list) => [...list, { id: Date.now(), role: 'user', text: note || tr('📷 صورة', '📷 Photo'), photo: URL.createObjectURL(file) }]);
    setBusy(true);
    const id = Date.now() + 1;
    try {
      const { reply } = await api('/assistant/photo', { method: 'POST', form: formFor({ photo: file, lang: locale, message: note, city: context.city, history }) });
      show(reply, id);
    } catch (err) {
      setMessages((list) => [...list, { id, role: 'bot', text: errorMessage(err, locale), error: true }]);
    } finally {
      setBusy(false);
    }
  }

  // بصمة: تطلع في المحادثة مع زر تشغيل، وتحتها الكلام اللي فهمه المساعد
  async function sendVoice(clip) {
    if (busy) return;
    const mine = Date.now();
    const id = mine + 1;
    const history = recent();
    setMessages((list) => [...list, { id: mine, role: 'user', text: '', voice: { url: URL.createObjectURL(clip.file), seconds: clip.seconds }, pending: true }]);
    setBusy(true);
    try {
      const { said, reply } = await api('/assistant/voice', { method: 'POST', form: formFor({ voice: clip.file, lang: locale, context, history }) });
      setMessages((list) => list.map((m) => (m.id === mine ? { ...m, text: said, pending: false } : m)));
      show(reply, id);
    } catch (err) {
      setMessages((list) => [...list.map((m) => (m.id === mine ? { ...m, pending: false } : m)), { id, role: 'bot', text: errorMessage(err, locale), error: true }]);
    } finally {
      setBusy(false);
    }
  }

  async function send(raw, greet = false) {
    const message = String(raw ?? text).trim().slice(0, 500);
    if (busy || (!message && !greet)) return;
    setText('');
    if (inputRef.current) inputRef.current.style.height = '';
    if (message) navigator.vibrate?.(8);
    const history = greet ? [] : recent();
    if (message) setMessages((list) => [...list, { id: Date.now(), role: 'user', text: message }]);
    setBusy(true);
    // رد الذكاء الاصطناعي يطلع حرف حرف في فقاعة وحدة، وبعدين تتبدل بالرد الكامل (مع الشركات والروابط)
    const id = Date.now() + 1;
    const live = (text) =>
      setMessages((list) => (list.some((m) => m.id === id) ? list.map((m) => (m.id === id ? { ...m, text } : m)) : [...list, { id, role: 'bot', text, live: true }]));
    try {
      const { reply } = await api('/assistant', { method: 'POST', body: { message, context: { ...context, lang: locale, page: window.location.pathname }, history }, onStream: ({ text: t }) => live(t) });
      show(reply, id);
    } catch (err) {
      setMessages((list) => [...list.filter((m) => m.id !== id), { id, role: 'bot', text: errorMessage(err, locale), error: true }]);
    } finally {
      setBusy(false);
      inputRef.current?.focus();
    }
  }

  // أول فتح: ترحيب (أو الرسالة اللي جت من زر "اسأل المساعد")
  useEffect(() => {
    if (!open || started.current) return;
    started.current = true;
    if (initialMessage) send(initialMessage);
    else if (!messages.length) send('', true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // بعد ما ينرسل الطلب: نأكد له في المحادثة ونعرض بطاقة الطلب (يتابعه أو يغيّر موعده أو يلغيه من هنا)
  async function bookingSent(ref) {
    const name = booking?.name;
    setBooking(null);
    let requests = [];
    try {
      requests = (await post('/assistant', { message: `وين طلبي ${ref}` })).reply?.requests || [];
    } catch {
      // البطاقة إضافة — رسالة التأكيد تكفي
    }
    setMessages((list) => [
      ...list,
      {
        id: Date.now(),
        role: 'bot',
        text: tr(`تم ✅ أرسلت طلبك${name ? ` لـ ${name}` : ''} (${ref}). بيوصلك إشعار أول ما يردون — وتقدر تتابعه أو تغيّر موعده أو تلغيه من هنا.`, `Done ✅ Your request${name ? ` to ${name}` : ''} was sent (${ref}). You’ll be notified when they reply — track, reschedule or cancel it right here.`),
        reply: { requests },
      },
    ]);
  }

  function reset() {
    setMessages([]);
    setContext({});
    started.current = true;
    send('', true);
  }

  if (!open) return null;
  const last = messages[messages.length - 1];
  const closeOnMobile = () => window.innerWidth < 640 && onClose();
  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-label={title}
      // سحب صورة وإفلاتها على المحادثة
      onDragOver={(e) => abilities.photo && e.dataTransfer.types.includes('Files') && e.preventDefault()}
      onDrop={(e) => {
        const file = abilities.photo && [...e.dataTransfer.files].find((f) => f.type.startsWith('image/'));
        if (!file) return;
        e.preventDefault();
        sendPhoto(file);
      }}
      className={cx(
        'assistant-pop fixed inset-x-0 bottom-0 z-50 flex h-[88dvh] flex-col overflow-hidden rounded-t-[28px] border border-[var(--line)] bg-[var(--surface)] shadow-2xl sm:inset-x-auto sm:bottom-24 sm:start-6 sm:max-h-[calc(100dvh-8rem)] sm:rounded-[28px]',
        wide ? 'sm:h-[calc(100dvh-8rem)] sm:w-[min(760px,calc(100vw-3rem))]' : 'sm:h-[620px] sm:w-[420px]'
      )}
    >
      <header className="flex items-center gap-3 border-b border-[var(--line)] bg-[linear-gradient(135deg,var(--color-brand-50),var(--surface))] px-4 py-3">
        <span className="relative flex size-10 items-center justify-center rounded-full bg-brand-600 text-white" aria-hidden="true">
          <MessageCircle className="size-5" />
          <span className="absolute -bottom-0.5 -end-0.5 size-3 rounded-full bg-emerald-400 ring-2 ring-white" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-bold">{title}</p>
          <p className="truncate text-xs text-slate-600">{tr('اسألني عن أي شي في المنصة — أرد على طول', 'Ask me anything about Fazaa — instant answers')}</p>
        </div>
        <Link to="/help" onClick={closeOnMobile} className="hidden rounded-full p-2 text-slate-500 hover:bg-white hover:text-slate-800 sm:block" aria-label={tr('مركز المساعدة', 'Help center')} title={tr('مركز المساعدة', 'Help center')}>
          <LifeBuoy className="size-4.5" />
        </Link>
        <button type="button" onClick={() => setWide((w) => !w)} className="hidden rounded-full p-2 text-slate-500 hover:bg-white hover:text-slate-800 sm:block" aria-label={wide ? tr('صغّر', 'Smaller') : tr('كبّر', 'Bigger')} title={wide ? tr('صغّر', 'Smaller') : tr('كبّر', 'Bigger')}>
          {wide ? <Minimize2 className="size-4.5" /> : <Maximize2 className="size-4.5" />}
        </button>
        <button type="button" onClick={reset} className="rounded-full p-2 text-slate-500 hover:bg-white hover:text-slate-800" aria-label={tr('محادثة جديدة', 'New chat')} title={tr('محادثة جديدة', 'New chat')}>
          <RotateCcw className="size-4.5" />
        </button>
        <button type="button" onClick={onClose} className="rounded-full p-2 text-slate-500 hover:bg-white hover:text-slate-800" aria-label={tr('اقفل', 'Close')}>
          <X className="size-5" />
        </button>
      </header>

      <div ref={listRef} className="chat-list flex-1 space-y-3 overflow-y-auto overscroll-contain px-4 py-4" aria-live="polite">
        {messages.map((m) =>
          m.role === 'user' ? (
            <div key={m.id} className="chat-in ms-auto w-fit max-w-[85%] whitespace-pre-line rounded-2xl rounded-ee-md bg-brand-600 px-3.5 py-2 text-[0.9375rem] text-white shadow-sm">
              {m.photo && <img src={m.photo} alt="" className="-mx-1 mb-1.5 max-h-48 rounded-xl object-cover" onError={(e) => e.currentTarget.remove()} />}
              {m.voice && <VoiceNote voice={m.voice} mine />}
              {m.pending ? <span className="text-sm text-white/80">{tr('أسمع البصمة…', 'Listening…')}</span> : m.voice ? m.text && <span className="block text-sm text-white/90">«{m.text}»</span> : m.text}
            </div>
          ) : (
            <div key={m.id} className={cx('chat-in relative space-y-2 ps-9', wide ? 'max-w-[84%]' : 'max-w-[96%]')}>
              {/* صورة المساعد جنب رده (مثل تطبيقات الشات) */}
              <img src="/brand/icon-192.png" alt="" width="28" height="28" className="absolute start-0 top-0.5 size-7 rounded-full shadow-sm ring-1 ring-[var(--line)]" />
              <p className={cx('w-fit rounded-2xl rounded-ss-md px-3.5 py-2.5 text-[0.9375rem] leading-7', m.error ? 'bg-red-50 text-red-800' : 'bg-[var(--mist)] text-slate-800')}>
                <RichText text={m.text} />
                {!m.error && typeof window !== 'undefined' && 'speechSynthesis' in window && (
                  <button type="button" onClick={() => speak(m.text, m.reply?.lang || locale)} className="ms-1.5 inline-flex align-middle text-slate-500 hover:text-brand-700" aria-label={tr('اسمع الرد', 'Listen to the reply')}>
                    <Volume2 className="size-4" />
                  </button>
                )}
              </p>
              {m.reply?.companies?.length > 0 && (
                <div className={cx('gap-2', wide ? 'grid sm:grid-cols-2' : 'space-y-2')}>
                  {m.reply.companies.map((c) => <MiniCompany key={c.id} c={c} onBook={m.reply.order ? (co) => setBooking({ slug: co.slug, name: co.name, order: m.reply.order }) : null} canSave={user?.role === 'customer'} onNavigate={closeOnMobile} />)}
                </div>
              )}
              {m.reply?.reviews?.length > 0 && (
                <div className="space-y-2">
                  {m.reply.reviews.map((rv) => <ReviewReplyCard key={rv.id} review={rv} />)}
                </div>
              )}
              {m.reply?.quoteFor && (
                <button type="button" onClick={() => setQuoting(m.reply.quoteFor)} className="inline-flex items-center gap-1.5 rounded-full bg-brand-600 px-3.5 py-1.5 text-sm font-bold text-white transition hover:bg-brand-700">
                  <ClipboardList className="size-4" /> {tr('اطلب عروض أسعار', 'Request quotes')}
                </button>
              )}
              {m.reply?.incoming?.length > 0 && (
                <div className="space-y-2">
                  {m.reply.incoming.map((card) => <IncomingCard key={card.ref} card={card} onNavigate={closeOnMobile} />)}
                </div>
              )}
              {m.reply?.jobs?.length > 0 && (
                <div className="space-y-2">
                  {m.reply.jobs.map((card) => <JobCard key={card.ref} card={card} onNavigate={closeOnMobile} />)}
                </div>
              )}
              {m.reply?.quotes?.length > 0 && (
                <div className="space-y-2">
                  {m.reply.quotes.map((card) => <QuoteCard key={card.ref} card={card} onNavigate={closeOnMobile} />)}
                </div>
              )}
              {m.reply?.requests?.length > 0 && (
                <Suspense fallback={null}>
                  <AssistantRequests requests={m.reply.requests} onNavigate={closeOnMobile} />
                </Suspense>
              )}
              {m.reply?.links?.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {m.reply.links.map((l) =>
                    l.href ? (
                      <a key={l.label} href={l.href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-full border border-brand-200 bg-[var(--surface)] px-3 py-1.5 text-sm font-semibold text-brand-700 hover:bg-brand-50">
                        {l.label} <Arrow className="size-3.5" aria-hidden="true" />
                      </a>
                    ) : (
                      <Link key={l.label} to={l.to} onClick={closeOnMobile} className="inline-flex items-center gap-1 rounded-full border border-brand-200 bg-[var(--surface)] px-3 py-1.5 text-sm font-semibold text-brand-700 hover:bg-brand-50">
                        {l.label} <Arrow className="size-3.5" aria-hidden="true" />
                      </Link>
                    )
                  )}
                </div>
              )}
              {m.reply?.menu?.length > 0 && m.id === last?.id && <TopicMenu menu={m.reply.menu} onAsk={(q) => send(q)} />}
              {/* "أيوه سوّها": إجازة الشركة / رجوعها / تنبيه شركة جديدة — ينفذ بضغطة (التنبيه للعميل المسجّل بس) */}
              {m.reply?.confirm && (m.reply.confirm.kind !== 'alert' || user?.role === 'customer') && <ConfirmAction confirm={m.reply.confirm} />}
              {m.reply?.topic && !m.error && <Feedback topic={m.reply.topic} />}
            </div>
          )
        )}
        {busy && !messages.some((m) => m.live) && (
          <p className="flex w-fit gap-1 rounded-2xl bg-[var(--mist)] px-4 py-3" aria-label={tr('يكتب…', 'Typing…')}>
            {[0, 1, 2].map((i) => <span key={i} className="typing-dot size-2 rounded-full bg-slate-400" style={{ animationDelay: `${i * 0.15}s` }} />)}
          </p>
        )}
        {/* أزرار سريعة: مدن (لما يسأل "أي مدينة؟")، أو "تقصد…؟"، أو أسئلة قريبة، أو خدمات شائعة */}
        {!busy && last?.role === 'bot' && (last.reply?.cityPicker || last.reply?.chips?.length > 0) && (
          <div className="pt-1">
            {last.reply.related && <p className="mb-1.5 text-xs font-bold text-slate-500">{tr('أسئلة قريبة:', 'Related questions:')}</p>}
            <div className="flex flex-wrap gap-2">
              {(last.reply.cityPicker ? cities.slice(0, 8).map((c) => ({ label: L(c), send: L(c) })) : last.reply.chips).map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  onClick={() => send(chip.send)}
                  className={cx(
                    'rounded-full px-3 py-1.5 text-start text-sm font-semibold ring-1 transition',
                    last.reply.suggest ? 'bg-amber-50 text-amber-900 ring-amber-200 hover:bg-amber-100' : 'bg-brand-50 text-brand-800 ring-brand-200 hover:bg-brand-100'
                  )}
                >
                  {chip.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      <form
        className="flex items-end gap-2 border-t border-[var(--line)] p-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) send();
        }}
      >
        {/* بدون capture: الجوال يخيّرك بين الكاميرا والمعرض */}
        <input
          ref={photoRef}
          type="file"
          accept="image/*"
          aria-label={tr('أرفق صورة', 'Attach a photo')}
          className="sr-only"
          tabIndex={-1}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            sendPhoto(file);
          }}
        />
        {recorder.recording ? (
          <>
            <button type="button" onClick={recorder.cancel} className="flex size-11 shrink-0 items-center justify-center rounded-full bg-[var(--mist)] text-slate-600 ring-1 ring-[var(--line)] transition hover:text-red-700" aria-label={tr('امسح البصمة', 'Discard voice note')}>
              <Trash2 className="size-5" />
            </button>
            <p role="status" className="flex min-h-11 flex-1 items-center gap-2.5 rounded-full bg-coral-50 px-4 text-sm font-semibold text-slate-700">
              <span className="size-2.5 shrink-0 animate-pulse rounded-full bg-coral-600" aria-hidden="true" />
              <span className="tabular-nums" dir="ltr">{formatSeconds(recorder.seconds)}</span>
              <span className="truncate">{tr('أسجّل… تكلّم براحتك', 'Recording… take your time')}</span>
            </p>
            <button type="button" onClick={recorder.stop} className="flex size-11 shrink-0 items-center justify-center rounded-full bg-brand-600 text-white transition hover:bg-brand-700" aria-label={tr('أرسل البصمة', 'Send voice note')}>
              <SendHorizontal className={cx('size-5', isRtl && '-scale-x-100')} />
            </button>
          </>
        ) : (
          <>
            {abilities.photo && (
              <button type="button" onClick={() => photoRef.current?.click()} disabled={busy} className="flex size-11 shrink-0 items-center justify-center rounded-full bg-[var(--mist)] text-slate-600 ring-1 ring-[var(--line)] transition hover:text-brand-700 disabled:opacity-50" aria-label={tr('أرسل صورة', 'Send a photo')} title={tr('صوّر أو اختر صورة', 'Take or pick a photo')}>
                <Camera className="size-5" />
              </button>
            )}
            <label htmlFor="assistant-input" className="sr-only">{tr('اكتب رسالتك', 'Type your message')}</label>
            <textarea
              id="assistant-input"
              ref={inputRef}
              rows={1}
              maxLength={500}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                e.target.style.height = 'auto';
                e.target.style.height = `${Math.min(e.target.scrollHeight, 130)}px`;
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  if (text.trim()) send();
                }
              }}
              // لصق صورة (Ctrl+V) يرسلها للمساعد
              onPaste={(e) => {
                const file = abilities.photo && [...e.clipboardData.files].find((f) => f.type.startsWith('image/'));
                if (!file) return;
                e.preventDefault();
                sendPhoto(file);
              }}
              placeholder={voice.listening ? tr('تكلّم الحين…', 'Speak now…') : tr('اسأل أي شي عن فزعة…', 'Ask anything about Fazaa…')}
              className="input max-h-28 min-h-11 flex-1 resize-none py-2.5"
            />
            {(voiceNotes || voice.supported) && !text.trim() ? (
              <button
                type="button"
                onClick={voiceNotes ? recorder.start : voice.listening ? voice.stop : voice.start}
                disabled={busy}
                aria-pressed={voice.listening}
                className={cx('flex size-11 shrink-0 items-center justify-center rounded-full transition disabled:opacity-50', voice.listening ? 'mic-live bg-coral-600 text-white' : 'bg-brand-600 text-white hover:bg-brand-700')}
                aria-label={voiceNotes ? tr('سجّل بصمة', 'Record a voice note') : voice.listening ? tr('وقّف التسجيل', 'Stop listening') : tr('اسأل بصوتك', 'Ask by voice')}
              >
                <Mic className="size-5" />
              </button>
            ) : (
              <button type="submit" disabled={busy || !text.trim()} className="flex size-11 shrink-0 items-center justify-center rounded-full bg-brand-600 text-white transition hover:bg-brand-700 disabled:opacity-50" aria-label={tr('أرسل', 'Send')}>
                <SendHorizontal className={cx('size-5', isRtl && '-scale-x-100')} />
              </button>
            )}
          </>
        )}
      </form>
      {quoting && serviceBySlug(quoting.service) && (
        <Suspense fallback={null}>
          <QuoteRequest service={serviceBySlug(quoting.service)} city={cityBySlug(quoting.city)} onClose={() => setQuoting(null)} />
        </Suspense>
      )}
      {booking && (
        <Suspense fallback={null}>
          <AssistantBooking slug={booking.slug} order={booking.order} onClose={() => setBooking(null)} onSent={bookingSent} onNavigate={closeOnMobile} />
        </Suspense>
      )}
    </div>
  );
}
