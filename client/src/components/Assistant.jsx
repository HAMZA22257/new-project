import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpLeft, ArrowUpRight, Camera, RotateCcw, SendHorizontal, ShieldCheck, Sparkles, Star, X } from 'lucide-react';
import { Avatar, cx } from './ui.jsx';
import { ScoreBadge } from './FazaaScore.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useCatalog } from '../lib/catalog.js';
import { api } from '../lib/api.js';
import { errorMessage } from '../lib/messages.js';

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

/** بطاقة شركة صغيرة داخل المحادثة */
function MiniCompany({ c, onNavigate }) {
  const { tr } = useI18n();
  return (
    <Link to={`/companies/${c.slug}`} onClick={onNavigate} className="flex items-center gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-3 transition hover:border-brand-300 hover:shadow-sm">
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
  );
}

/** "مساعد فزعة": محادثة سريعة تفهم المشكلة وتطلّع أفضل الشركات — نافذة على الكمبيوتر، وورقة من تحت على الجوال */
export default function Assistant({ open, onClose, initialMessage }) {
  const { tr, isRtl, locale, L } = useI18n();
  const { cities } = useCatalog();
  const saved = load();
  const [messages, setMessages] = useState(saved?.messages || []);
  const [context, setContext] = useState(saved?.context || {});
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const listRef = useRef(null);
  const inputRef = useRef(null);
  const started = useRef(false);
  const Arrow = isRtl ? ArrowUpLeft : ArrowUpRight;

  useEffect(() => save({ messages: messages.slice(-30), context }), [messages, context]);
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, busy]);
  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus();
    const onKey = (e) => e.key === 'Escape' && onClose();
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

  function reset() {
    setMessages([]);
    setContext({});
    started.current = true;
    send('', true);
  }

  if (!open) return null;
  const last = messages[messages.length - 1];
  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-label={tr('مساعد فزعة', 'Fazaa assistant')}
      className="assistant-pop fixed inset-x-0 bottom-0 z-50 flex h-[85dvh] flex-col overflow-hidden rounded-t-[28px] border border-[var(--line)] bg-[var(--surface)] shadow-2xl sm:inset-x-auto sm:bottom-24 sm:start-6 sm:h-[600px] sm:max-h-[calc(100dvh-8rem)] sm:w-[400px] sm:rounded-[28px]"
    >
      <header className="flex items-center gap-3 border-b border-[var(--line)] bg-brand-50 px-4 py-3">
        <span className="flex size-10 items-center justify-center rounded-full bg-brand-600 text-white" aria-hidden="true">
          <Sparkles className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-bold">{tr('مساعد فزعة', 'Fazaa assistant')}</p>
          <p className="text-xs text-slate-600">{tr('يرد على طول، ويطلّع لك أفضل الشركات', 'Replies instantly with the best companies')}</p>
        </div>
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
            <div key={m.id} className="max-w-[92%] space-y-2">
              <p className={cx('w-fit whitespace-pre-line rounded-2xl rounded-es-md px-3.5 py-2 text-[15px]', m.error ? 'bg-red-50 text-red-800' : 'bg-[var(--mist)] text-slate-800')}>{m.text}</p>
              {m.reply?.companies?.length > 0 && (
                <div className="space-y-2">
                  {m.reply.companies.map((c) => <MiniCompany key={c.id} c={c} onNavigate={() => window.innerWidth < 640 && onClose()} />)}
                </div>
              )}
              {m.reply?.links?.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {m.reply.links.map((l) =>
                    l.href ? (
                      <a key={l.label} href={l.href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-full border border-brand-200 px-3 py-1.5 text-sm font-semibold text-brand-700 hover:bg-brand-50">
                        {l.label} <Arrow className="size-3.5" aria-hidden="true" />
                      </a>
                    ) : (
                      <Link key={l.label} to={l.to} onClick={() => window.innerWidth < 640 && onClose()} className="inline-flex items-center gap-1 rounded-full border border-brand-200 px-3 py-1.5 text-sm font-semibold text-brand-700 hover:bg-brand-50">
                        {l.label} <Arrow className="size-3.5" aria-hidden="true" />
                      </Link>
                    )
                  )}
                </div>
              )}
            </div>
          )
        )}
        {busy && !messages.some((m) => m.live) && (
          <p className="flex w-fit gap-1 rounded-2xl bg-[var(--mist)] px-4 py-3" aria-label={tr('يكتب...', 'Typing...')}>
            {[0, 1, 2].map((i) => <span key={i} className="typing-dot size-2 rounded-full bg-slate-400" style={{ animationDelay: `${i * 0.15}s` }} />)}
          </p>
        )}
        {/* أزرار سريعة: مدن (لما يسأل "أي مدينة؟") أو خدمات شائعة */}
        {!busy && last?.role === 'bot' && (last.reply?.cityPicker || last.reply?.chips?.length > 0) && (
          <div className="flex flex-wrap gap-2 pt-1">
            {(last.reply.cityPicker ? cities.slice(0, 8).map((c) => ({ label: L(c), send: L(c) })) : last.reply.chips).map((chip) => (
              <button key={chip.label} type="button" onClick={() => send(chip.send)} className="rounded-full bg-brand-50 px-3 py-1.5 text-sm font-semibold text-brand-800 ring-1 ring-brand-200 transition hover:bg-brand-100">
                {chip.label}
              </button>
            ))}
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
          placeholder={tr('اكتب وش تحتاج... مثلًا: سباك في جدة', 'What do you need? e.g. plumber in Jeddah')}
          className="input max-h-28 min-h-11 flex-1 resize-none py-2.5"
        />
        <button type="submit" disabled={busy || !text.trim()} className="flex size-11 shrink-0 items-center justify-center rounded-full bg-brand-600 text-white transition hover:bg-brand-700 disabled:opacity-50" aria-label={tr('أرسل', 'Send')}>
          <SendHorizontal className={cx('size-5', isRtl && '-scale-x-100')} />
        </button>
      </form>
    </div>
  );
}
