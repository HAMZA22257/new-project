import { Fragment, Suspense, lazy, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowUpLeft, ArrowUpRight, Briefcase, Camera, ChevronDown, ClipboardList, Gift, LifeBuoy, Maximize2, Mic, Minimize2, RotateCcw, Search, SendHorizontal, ShieldCheck, Sparkles, Star, ThumbsDown, ThumbsUp, UserRound, Wallet, X } from 'lucide-react';
import { Avatar, cx } from './ui.jsx';
import { ScoreBadge } from './FazaaScore.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useCatalog } from '../lib/catalog.js';
import { api, post } from '../lib/api.js';
import { errorMessage } from '../lib/messages.js';
import { useVoiceInput } from '../lib/voice.js';

// بطاقات طلبات العميل (إلغاء/تغيير موعد/اطلب تاني) — تنحمّل بس لما الرد فيه طلبات
const AssistantRequests = lazy(() => import('./AssistantRequests.jsx'));
// المساعد يحجز بدال العميل: نموذج الطلب الحقيقي فوق المحادثة
const AssistantBooking = lazy(() => import('./AssistantBooking.jsx'));

const STORE = 'fazaa-assistant';
const load = () => {
  try {
    return JSON.parse(sessionStorage.getItem(STORE)) || null;
  } catch {
    return null;
  }
};
const save = (state) => {
  try {
    sessionStorage.setItem(STORE, JSON.stringify(state));
  } catch {
    /* التخزين مقفول (تصفح خاص) — المحادثة تبقى لين تقفل الصفحة */
  }
};
export const CATEGORY_ICONS = { clipboard: ClipboardList, wallet: Wallet, gift: Gift, search: Search, shield: ShieldCheck, user: UserRound, briefcase: Briefcase };

/** نص الجواب: كل سطر فقرة، و**كذا** يصير عريض */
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
function MiniCompany({ c, onBook, onNavigate }) {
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
          const IconC = CATEGORY_ICONS[c.icon] || Sparkles;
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
                    <button key={q} type="button" onClick={() => onAsk(q)} className="rounded-full bg-[var(--mist)] px-3 py-1.5 text-start text-[13px] font-semibold text-slate-700 ring-1 ring-[var(--line)] transition hover:bg-brand-50 hover:text-brand-800 hover:ring-brand-200">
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
  const { cities } = useCatalog();
  const saved = load();
  const [messages, setMessages] = useState(saved?.messages || []);
  const [context, setContext] = useState(saved?.context || {});
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [wide, setWide] = useState(false);
  // الحجز المفتوح من المحادثة: { slug, name, order }
  const [booking, setBooking] = useState(null);
  const navigate = useNavigate();
  const listRef = useRef(null);
  const inputRef = useRef(null);
  const started = useRef(false);
  const Arrow = isRtl ? ArrowUpLeft : ArrowUpRight;
  const voice = useVoiceInput({
    lang: locale === 'en' ? 'en-US' : 'ar-SA',
    onText: (t) => setText(t),
    onEnd: (said) => said && send(said),
  });

  useEffect(() => save({ messages: messages.slice(-30), context }), [messages, context]);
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

  // صورة العطل: المساعد يقول وش المشكلة غالبًا ويطلّع الشركات المناسبة
  const photoRef = useRef(null);
  async function sendPhoto(file) {
    if (busy || !file) return;
    if (file.size > 8 * 1024 * 1024) return setMessages((list) => [...list, { id: Date.now(), role: 'bot', text: tr('الصورة كبيرة — الحد 8 ميجا', 'Photo too large — max 8 MB'), error: true }]);
    const note = text.trim().slice(0, 300);
    setText('');
    setMessages((list) => [...list, { id: Date.now(), role: 'user', text: note || tr('📷 صورة المشكلة', '📷 Photo of the problem'), photo: URL.createObjectURL(file) }]);
    setBusy(true);
    const id = Date.now() + 1;
    try {
      const form = new FormData();
      form.append('photo', file);
      form.append('lang', locale);
      if (note) form.append('message', note);
      if (context.city) form.append('city', context.city);
      const { reply } = await api('/assistant/photo', { method: 'POST', form });
      setContext(reply.context || {});
      setMessages((list) => [...list, { id, role: 'bot', text: reply.text, reply }]);
    } catch (err) {
      setMessages((list) => [...list, { id, role: 'bot', text: errorMessage(err, locale), error: true }]);
    } finally {
      setBusy(false);
    }
  }

  async function send(raw, greet = false) {
    const message = String(raw ?? text).trim().slice(0, 500);
    if (busy || (!message && !greet)) return;
    setText('');
    const history = greet ? [] : messages.slice(-8).map((m) => ({ role: m.role === 'user' ? 'user' : 'assistant', text: m.text }));
    if (message) setMessages((list) => [...list, { id: Date.now(), role: 'user', text: message }]);
    setBusy(true);
    // رد الذكاء الاصطناعي يطلع حرف حرف في فقاعة وحدة، وبعدين تتبدل بالرد الكامل (مع الشركات والروابط)
    const id = Date.now() + 1;
    const live = (text) =>
      setMessages((list) => (list.some((m) => m.id === id) ? list.map((m) => (m.id === id ? { ...m, text } : m)) : [...list, { id, role: 'bot', text, live: true }]));
    try {
      const { reply } = await api('/assistant', { method: 'POST', body: { message, context, history }, onStream: ({ text: t }) => live(t) });
      setContext(reply.context || {});
      setMessages((list) => [...list.filter((m) => m.id !== id), { id, role: 'bot', text: reply.text, reply }]);
      // طلب خدمة ("أبي فني تكييف" / "احجز لي"): نفتح الطلب عند الأفضل على طول (يراجعه ويرسل)
      if (reply.autoBook && reply.order) setBooking({ ...reply.autoBook, order: reply.order });
      // "افتح محفظتي" / "ودّيني للدعم": نفتح الصفحة بنفسنا (على الكمبيوتر المحادثة تبقى مفتوحة جنبها)
      else if (reply.go?.to) {
        navigate(reply.go.to, reply.go.state ? { state: reply.go.state } : undefined);
        if (window.innerWidth < 640) onClose();
      }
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
      aria-label={tr('مساعد فزعة', 'Fazaa assistant')}
      className={cx(
        'assistant-pop fixed inset-x-0 bottom-0 z-50 flex h-[88dvh] flex-col overflow-hidden rounded-t-[28px] border border-[var(--line)] bg-[var(--surface)] shadow-2xl sm:inset-x-auto sm:bottom-24 sm:start-6 sm:max-h-[calc(100dvh-8rem)] sm:rounded-[28px]',
        wide ? 'sm:h-[calc(100dvh-8rem)] sm:w-[min(760px,calc(100vw-3rem))]' : 'sm:h-[620px] sm:w-[420px]'
      )}
    >
      <header className="flex items-center gap-3 border-b border-[var(--line)] bg-[linear-gradient(135deg,var(--color-brand-50),var(--surface))] px-4 py-3">
        <span className="relative flex size-10 items-center justify-center rounded-full bg-brand-600 text-white" aria-hidden="true">
          <Sparkles className="size-5" />
          <span className="absolute -bottom-0.5 -end-0.5 size-3 rounded-full bg-emerald-400 ring-2 ring-white" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-bold">{tr('مساعد فزعة', 'Fazaa assistant')}</p>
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

      <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto overscroll-contain px-4 py-4" aria-live="polite">
        {messages.map((m) =>
          m.role === 'user' ? (
            <p key={m.id} className="ms-auto w-fit max-w-[85%] whitespace-pre-line rounded-2xl rounded-ee-md bg-brand-600 px-3.5 py-2 text-[15px] text-white">
              {m.photo && <img src={m.photo} alt="" className="-mx-1 mb-1.5 max-h-48 rounded-xl object-cover" onError={(e) => e.currentTarget.remove()} />}
              {m.text}
            </p>
          ) : (
            <div key={m.id} className={cx('space-y-2', wide ? 'max-w-[80%]' : 'max-w-[94%]')}>
              <p className={cx('w-fit rounded-2xl rounded-es-md px-3.5 py-2.5 text-[15px] leading-7', m.error ? 'bg-red-50 text-red-800' : 'bg-[var(--mist)] text-slate-800')}>
                <RichText text={m.text} />
              </p>
              {m.reply?.companies?.length > 0 && (
                <div className={cx('gap-2', wide ? 'grid sm:grid-cols-2' : 'space-y-2')}>
                  {m.reply.companies.map((c) => <MiniCompany key={c.id} c={c} onBook={m.reply.order ? (co) => setBooking({ slug: co.slug, name: co.name, order: m.reply.order }) : null} onNavigate={closeOnMobile} />)}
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
              {m.reply?.topic && !m.error && <Feedback topic={m.reply.topic} />}
            </div>
          )
        )}
        {busy && !messages.some((m) => m.live) && (
          <p className="flex w-fit gap-1 rounded-2xl bg-[var(--mist)] px-4 py-3" aria-label={tr('يكتب...', 'Typing...')}>
            {[0, 1, 2].map((i) => <span key={i} className="typing-dot size-2 rounded-full bg-slate-400" style={{ animationDelay: `${i * 0.15}s` }} />)}
          </p>
        )}
        {/* أزرار سريعة: مدن (لما يسأل "أي مدينة؟")، أو "تقصد...؟"، أو أسئلة قريبة، أو خدمات شائعة */}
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
        <input
          ref={photoRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="sr-only"
          tabIndex={-1}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            sendPhoto(file);
          }}
        />
        <button type="button" onClick={() => photoRef.current?.click()} disabled={busy} className="flex size-11 shrink-0 items-center justify-center rounded-full bg-[var(--mist)] text-slate-600 ring-1 ring-[var(--line)] transition hover:text-brand-700 disabled:opacity-50" aria-label={tr('صوّر المشكلة', 'Send a photo of the problem')}>
          <Camera className="size-5" />
        </button>
        <label htmlFor="assistant-input" className="sr-only">{tr('اكتب رسالتك', 'Type your message')}</label>
        <textarea
          id="assistant-input"
          ref={inputRef}
          rows={1}
          maxLength={500}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              if (text.trim()) send();
            }
          }}
          placeholder={voice.listening ? tr('تكلّم الحين...', 'Speak now...') : tr('اسأل أي شي عن فزعة...', 'Ask anything about Fazaa...')}
          className="input max-h-28 min-h-11 flex-1 resize-none py-2.5"
        />
        {voice.supported && !text.trim() ? (
          <button type="button" onClick={voice.listening ? voice.stop : voice.start} disabled={busy} aria-pressed={voice.listening} className={cx('flex size-11 shrink-0 items-center justify-center rounded-full transition disabled:opacity-50', voice.listening ? 'mic-live bg-coral-600 text-white' : 'bg-brand-600 text-white hover:bg-brand-700')} aria-label={voice.listening ? tr('وقّف التسجيل', 'Stop listening') : tr('اسأل بصوتك', 'Ask by voice')}>
            <Mic className="size-5" />
          </button>
        ) : (
          <button type="submit" disabled={busy || !text.trim()} className="flex size-11 shrink-0 items-center justify-center rounded-full bg-brand-600 text-white transition hover:bg-brand-700 disabled:opacity-50" aria-label={tr('أرسل', 'Send')}>
            <SendHorizontal className={cx('size-5', isRtl && '-scale-x-100')} />
          </button>
        )}
      </form>
      {booking && (
        <Suspense fallback={null}>
          <AssistantBooking slug={booking.slug} order={booking.order} onClose={() => setBooking(null)} onSent={bookingSent} onNavigate={closeOnMobile} />
        </Suspense>
      )}
    </div>
  );
}
