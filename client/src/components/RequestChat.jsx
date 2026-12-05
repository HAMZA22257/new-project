import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bot, CalendarClock, Camera, Check, CheckCheck, Reply, EyeOff, Flag, Lock, ShieldCheck, ExternalLink, Loader2, MapPin, MessagesSquare, Mic, Send, Square, Sun, Sunset, Moon, Clock, X } from 'lucide-react';
import { SavedReplyChips } from './SavedReplies.jsx';
import { ChatSafetyTips, ChatTermsGate } from './ChatSafetyTips.jsx';
import { AiWriteButton } from './AiWrite.jsx';
import { Button, ErrorAlert, Modal, TextField, cx } from './ui.jsx';
import { Picker } from './Picker.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useToast } from '../lib/toast.jsx';
import { get, post, upload } from '../lib/api.js';
import { errorMessage } from '../lib/messages.js';
import { formatDate, intl, hijriDate } from '../lib/format.js';
import { UserAvatar } from './ProfileCard.jsx';
import { VoiceNote, VOICE_MAX_SECONDS, canRecordVoice, formatSeconds, useVoiceRecorder } from './VoiceNote.jsx';
import { videoProblem } from '../lib/video.js';

/** المحادثة داخل الطلب: العميل والشركة يتراسلون هنا بدل ما يطلعون برا المنصة */
/** نغمة قصيرة هادية (0.15 ثانية) — المتصفح يمنعها لو المستخدم ما تفاعل مع الصفحة، فنتجاهل الخطأ */
function ding() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.06, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.15);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.16);
    osc.onended = () => ctx.close();
  } catch {
    /* بدون صوت */
  }
}

/** فاصل اليوم: «اليوم» / «أمس» / التاريخ — بس لما يتغير اليوم عن الرسالة اللي قبلها */
function dayLabel(iso, prevIso, tr, locale) {
  const d = new Date(iso);
  if (prevIso && new Date(prevIso).toDateString() === d.toDateString()) return null;
  const today = new Date();
  const yesterday = new Date(Date.now() - 86_400_000);
  if (d.toDateString() === today.toDateString()) return tr('اليوم', 'Today');
  if (d.toDateString() === yesterday.toDateString()) return tr('أمس', 'Yesterday');
  return formatDate(iso, locale);
}
const clock = (iso, locale) => intl('DateTimeFormat', locale === 'ar' ? 'ar-SA-u-nu-latn' : 'en-GB', { hour: 'numeric', minute: '2-digit' }).format(new Date(iso));

export function RequestChat({ r, side }) {
  const { tr, locale } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const [text, setText] = useState('');
  const [summary, setSummary] = useState('');
  const [zoom, setZoom] = useState(null);
  const [replyTo, setReplyTo] = useState(null);
  const swipe = useRef(null);
  const inputRef = useRef(null);
  const [translated, setTranslated] = useState({});
  const [sending, setSending] = useState(false);
  // صورة مرفقة (العميل يصوّر المشكلة، والشركة تصوّر الشغل بعد ما تخلص)
  const [photo, setPhoto] = useState(null);
  const [preview, setPreview] = useState(null);
  const fileRef = useRef(null);
  // "أرسل موقعي": الموقع يتجهز كمعاينة، وما يوصل إلا لما تضغط أرسل
  const [location, setLocation] = useState(null);
  const [locating, setLocating] = useState(false);
  // بصمة صوتية: تسجيل ← معاينة ← أرسل
  const voice = useVoiceRecorder({ onError: () => toast.error(tr('ما قدرنا نشغّل المايك — اسمح للمتصفح بالمايكروفون وجرّب مرة ثانية', "Couldn't use the microphone — allow access and try again")) });
  const listRef = useRef(null);
  useEffect(() => {
    if (!photo) return setPreview(null);
    const url = URL.createObjectURL(photo);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);
  const key = ['request-messages', r.ref];
  // لحظيًا: الرسايل و"يكتب…" وتحديثات الطلب توصل على طول (والتحديث كل شوي يبقى احتياط)
  const [live, setLive] = useState(false);
  const [typing, setTyping] = useState(false);
  const lastTypingSent = useRef(0);
  useEffect(() => {
    // الإدارة تتابع بالتحديث الدوري (البث اللحظي لطرفي الطلب بس)
    if (typeof EventSource === 'undefined' || side === 'admin') return undefined;
    const es = new EventSource(`/api/requests/${r.ref}/live`);
    let t;
    es.onopen = () => setLive(true);
    es.onerror = () => setLive(false);
    es.addEventListener('message', () => {
      setTyping(false);
      qc.invalidateQueries({ queryKey: ['request-messages', r.ref] });
    });
    es.addEventListener('typing', () => {
      setTyping(true);
      clearTimeout(t);
      t = setTimeout(() => setTyping(false), 4000);
    });
    es.addEventListener('request', () => qc.invalidateQueries({ queryKey: ['request', r.ref] }));
    return () => {
      clearTimeout(t);
      es.close();
    };
  }, [r.ref, qc, side]);
  const sendTyping = () => {
    if (Date.now() - lastTypingSent.current < 3000) return;
    lastTypingSent.current = Date.now();
    post(`/requests/${r.ref}/typing`).catch(() => {});
  };
  const { data } = useQuery({ queryKey: key, queryFn: () => get(`/requests/${r.ref}/messages`), refetchInterval: live ? 60_000 : 15_000 });
  const messages = data?.messages || [];
  const lastSeen = useRef(null);
  useEffect(() => {
    const last = messages.at(-1);
    if (!last) return;
    if (lastSeen.current != null && last.id !== lastSeen.current && !last.mine) ding();
    lastSeen.current = last.id;
  }, [messages]); // eslint-disable-line react-hooks/exhaustive-deps
  const [newBelow, setNewBelow] = useState(false);
  const nearBottom = () => { const el = listRef.current; return !el || el.scrollHeight - el.scrollTop - el.clientHeight < 120; };
  const toBottom = (smooth) => listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
  const firstLoad = useRef(true);
  useEffect(() => {
    if (firstLoad.current || messages.at(-1)?.mine || nearBottom()) {
      toBottom(!firstLoad.current);
      setNewBelow(false);
    } else setNewBelow(true);
    if (messages.length) firstLoad.current = false;
    // فتح المحادثة يخلي الرسايل مقروءة: نحدّث عدّاد الطلب
    if (r.unreadMessages) qc.invalidateQueries({ queryKey: ['request', r.ref] });
  }, [messages.length]); // eslint-disable-line react-hooks/exhaustive-deps

  function shareLocation() {
    if (!navigator.geolocation) return toast.error(tr('المتصفح ما يدعم تحديد الموقع', 'Location is not supported in this browser'));
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        setLocation({ lat: Number(pos.coords.latitude.toFixed(6)), lng: Number(pos.coords.longitude.toFixed(6)) });
      },
      () => {
        setLocating(false);
        toast.error(tr('ما قدرنا نحدد موقعك — اسمح للمتصفح بالموقع وجرّب مرة ثانية', "Couldn't get your location — allow location access and try again"));
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 60_000 }
    );
    return undefined;
  }

  async function reportOutside() {
    if (!window.confirm(tr('نبلّغ فريق فزعة إن الطرف الثاني طلب التواصل أو الدفع برا المنصة؟', 'Report that the other side asked to talk or pay outside Fazaa?'))) return;
    try {
      await post(`/requests/${r.ref}/report-outside`, {});
      toast.success(tr('وصل بلاغك، شكرًا لك 🙏', 'Report received — thank you 🙏'));
      qc.invalidateQueries({ queryKey: key });
    } catch (err) {
      toast.error(errorMessage(err, locale));
    }
  }

  async function send(e) {
    e.preventDefault();
    const body = text.trim();
    if ((!body && !photo && !location && !voice.clip) || voice.recording) return;
    navigator.vibrate?.(8);
    const replying = replyTo;
    const quick = !photo && !voice.clip && !location;
    const tempId = `tmp-${Date.now()}`;
    if (quick) {
      qc.setQueryData(key, (old) => ({
        ...(old || {}),
        messages: [...(old?.messages || []), { id: tempId, mine: true, side, body, createdAt: new Date().toISOString(), pending: true, reply: replying ? { id: replying.id, side: replying.side, body: replying.body } : null }],
      }));
      setText('');
      setReplyTo(null);
      if (inputRef.current) inputRef.current.style.height = '';
    } else setSending(true);
    try {
      if (photo || voice.clip) {
        const form = new FormData();
        form.append('body', body);
        if (replying) form.append('replyTo', String(replying.id));
        if (photo) form.append(photo.type.startsWith('video/') ? 'video' : 'photo', photo);
        else {
          form.append('voice', voice.clip.file);
          form.append('voiceSeconds', String(voice.clip.seconds));
        }
        if (location) {
          form.append('lat', String(location.lat));
          form.append('lng', String(location.lng));
        }
        await upload(`/requests/${r.ref}/messages`, form);
      } else {
        await post(`/requests/${r.ref}/messages`, { body, ...(location || {}), ...(replying ? { replyTo: replying.id } : {}) });
      }
      setReplyTo(null);
      setText('');
      if (inputRef.current) inputRef.current.style.height = '';
      setPhoto(null);
      setLocation(null);
      voice.clear();
      qc.invalidateQueries({ queryKey: key });
    } catch (err) {
      if (quick) {
        // ما وصلت: نشيلها من المحادثة ونرجع النص للخانة عشان ما يضيع
        qc.setQueryData(key, (old) => ({ ...(old || {}), messages: (old?.messages || []).filter((m) => m.id !== tempId) }));
        setText(body);
        setReplyTo(replying);
      }
      toast.error(errorMessage(err, locale));
    } finally {
      setSending(false);
    }
  }

  const admin = side === 'admin';
  const other = admin ? tr('العميل والشركة', 'the customer and the company') : side === 'company' ? tr('العميل', 'The customer') : r.company?.name;
  return (
    <section className="panel overflow-hidden" aria-label={tr('المحادثة', 'Conversation')}>
      <header className="flex items-center gap-3 border-b border-[var(--line)] px-5 py-4 sm:px-6">
        {/* صورة الطرف الثاني: العميل للشركة، وشعار الشركة للعميل */}
        {(side === 'company' ? r.customer?.avatar : r.company?.logo) ? (
          <UserAvatar user={side === 'company' ? r.customer : { name: r.company?.name, avatar: r.company?.logo }} size="size-10" />
        ) : (
          <span className="service-icon tone-0 size-10!"><MessagesSquare className="size-5" /></span>
        )}
        <div className="min-w-0 flex-1">
          <h3 className="font-bold">{tr('المحادثة', 'Conversation')}</h3>
          <p className="truncate text-sm text-slate-500">
            {admin ? tr('تكتب هنا باسم «فريق فزعة» — الرسالة توصل للطرفين', 'You write as “Fazaa team” — both sides see it') : tr(`رسايلك مع ${other} داخل فزعة`, `Your messages with ${other} on Fazaa`)}
          </p>
        </div>
      </header>
      {/* #8 تذكير ثابت: الحماية تشتغل بس داخل فزعة، وزر بلاغ لو الطرف الثاني طلب يتعامل برا */}
      {!admin && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-[var(--line)] bg-brand-50/60 px-5 py-2 text-[0.8125rem] text-brand-900 sm:px-6">
          <Lock className="size-3.5 shrink-0" />
          <span className="min-w-0 flex-1">{tr('الضمان واسترجاع المبلغ يشتغلون بس لما الاتفاق والدفع داخل فزعة.', 'The guarantee and refunds only work when you agree and pay inside Fazaa.')}</span>
          <button type="button" onClick={reportOutside} className="inline-flex items-center gap-1 font-semibold text-rose-700 hover:underline">
            <Flag className="size-3.5" /> {tr('طلب يتعامل برا؟ بلّغ', 'Asked to deal outside? Report')}
          </button>
        </div>
      )}
      {summary && (
        <div className="border-b border-[var(--line)] bg-[var(--surface)] px-5 py-3 text-sm sm:px-6">
          <div className="mb-1 flex items-center justify-between font-bold">
            <span className="flex items-center gap-1.5"><Bot className="size-4 text-brand-700" /> {tr('ملخص المحادثة', 'Conversation summary')}</span>
            <button type="button" onClick={() => setSummary('')} className="rounded-full p-1 hover:bg-[var(--mist)]" aria-label={tr('سكّر الملخص', 'Close summary')}><X className="size-4" /></button>
          </div>
          <p className="whitespace-pre-line text-slate-700">{summary}</p>
        </div>
      )}
      <div className="relative">
      <ol ref={listRef} onScroll={() => newBelow && nearBottom() && setNewBelow(false)} className="chat-list max-h-[min(62dvh,38rem)] min-h-40 overflow-y-auto overscroll-contain bg-[var(--mist)] px-3 py-4 sm:px-6">
        {messages.length === 0 && <li className="py-6 text-center text-sm text-slate-500">{tr('ما فيه رسايل للحين. اكتب أول رسالة تحت.', 'No messages yet. Write the first one below.')}</li>}
        {messages.map((m, i) => {
          const prev = messages[i - 1];
          const day = dayLabel(m.createdAt, prev?.createdAt, tr, locale);
          const grouped = !day && prev && prev.side === m.side && !prev.fazaa && !m.fazaa && new Date(m.createdAt) - new Date(prev.createdAt) < 3 * 60_000;
          return [
            day && (
              <li key={`d${m.id}`} className="sticky top-0 z-10 flex justify-center py-2" aria-hidden="false">
                <span className="rounded-full bg-[var(--surface)]/90 px-3 py-1 text-xs font-semibold text-slate-600 shadow-sm ring-1 ring-[var(--line)] backdrop-blur">{day}</span>
              </li>
            ),
          m.fazaa && !m.mine ? (
            // رسالة «فريق فزعة» (موظف) أو «مساعد فزعة» (آلي): في النص، بلون مختلف
            <li key={m.id} className="chat-in mt-3 flex justify-center">
              <div className="max-w-[90%] rounded-2xl bg-amber-50 px-3.5 py-2.5 text-[0.875rem] leading-relaxed text-amber-900 ring-1 ring-amber-200">
                <span className="mb-0.5 flex items-center gap-1 text-[0.6875rem] font-bold">
                  {m.fazaa === 'bot' ? <Bot className="size-3.5" /> : <ShieldCheck className="size-3.5" />}
                  {m.fazaa === 'bot' ? tr('مساعد فزعة', 'Fazaa assistant') : tr('فريق فزعة', 'Fazaa team')}
                </span>
                <p className="whitespace-pre-line">{m.body}</p>
                <span className="mt-0.5 block text-[0.6875rem] text-amber-700">{clock(m.createdAt, locale)}</span>
              </div>
            </li>
          ) : (
          <li
            key={m.id}
            id={`msg-${m.id}`}
            className={cx('chat-in group flex items-center gap-1', grouped ? 'mt-1' : 'mt-3', m.mine ? 'justify-end' : 'justify-start')}
            onTouchStart={(e) => { swipe.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; }}
            onTouchEnd={(e) => {
              const st = swipe.current;
              swipe.current = null;
              if (!st || m.pending || m.hidden || !data?.canSend) return;
              const dx = Math.abs(e.changedTouches[0].clientX - st.x);
              const dy = Math.abs(e.changedTouches[0].clientY - st.y);
              if (dx > 60 && dy < 40) { navigator.vibrate?.(6); setReplyTo(m); inputRef.current?.focus(); }
            }}
          >
            <div className={cx('max-w-[82%] rounded-[20px] px-3.5 py-2 text-[0.9375rem] leading-relaxed shadow-sm', m.mine ? 'bg-brand-600 text-white' : 'bg-[var(--surface)] text-slate-800 ring-1 ring-[var(--line)]', !grouped && (m.mine ? 'rounded-ee-md' : 'rounded-es-md'))}>
              {m.reply && (
                <button
                  type="button"
                  onClick={() => document.getElementById(`msg-${m.reply.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
                  className={cx('-mx-1 mb-1.5 block w-[calc(100%+0.5rem)] rounded-xl border-s-4 px-2.5 py-1.5 text-start text-[0.8125rem] leading-snug', m.mine ? 'border-white/70 bg-white/15 text-white/90' : 'border-brand-500 bg-brand-50 text-slate-700')}
                >
                  <span className="block text-[0.6875rem] font-bold opacity-80">{m.reply.side === side ? tr('رد على رسالتك', 'Replying to you') : m.reply.side === m.side ? tr('رد على رسالته', 'Replying to own message') : tr('رد على رسالة', 'Replying')}</span>
                  <span className="line-clamp-2">{m.reply.missing ? tr('رسالة قديمة', 'Earlier message') : m.reply.hidden ? tr('رسالة مخفية', 'Hidden message') : m.reply.body || (m.reply.photo ? tr('📷 صورة', '📷 Photo') : m.reply.voice ? tr('🎤 بصمة', '🎤 Voice note') : '…')}</span>
                </button>
              )}
              {m.auto && (
                <span className={cx('mb-0.5 flex items-center gap-1 text-[0.6875rem] font-bold', m.mine ? 'text-white/80' : 'text-brand-700')}>
                  <Bot className="size-3.5" /> {tr('رد تلقائي', 'Auto-reply')}
                </span>
              )}
              {m.photo && (
                <button type="button" onClick={() => setZoom(m.photo)} className="-mx-1 mb-1 block w-[calc(100%+0.5rem)] overflow-hidden rounded-2xl" aria-label={tr('كبّر الصورة', 'Enlarge photo')}>
                  <img src={`${m.photo}?size=thumb`} alt={tr('صورة في المحادثة', 'Photo in the conversation')} loading="lazy" className="max-h-64 w-full object-cover" />
                </button>
              )}
              {m.location && (
                <a
                  href={`https://www.google.com/maps?q=${m.location.lat},${m.location.lng}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={cx('mb-1 flex items-center gap-2.5 rounded-2xl px-3 py-2.5 font-semibold', m.mine ? 'bg-white/15 text-white' : 'bg-brand-50 text-brand-800')}
                >
                  <MapPin className="size-5 shrink-0" />
                  <span className="min-w-0 flex-1">{m.mine ? tr('أرسلت موقعك', 'You shared your location') : tr('هذا موقعي', 'My location')}</span>
                  <span className="flex items-center gap-1 text-sm">{tr('افتح الخريطة', 'Open map')} <ExternalLink className="size-3.5" /></span>
                </a>
              )}
              {m.voice && <VoiceNote voice={m.voice} mine={m.mine} />}
              {m.video && <video src={m.video} controls playsInline preload="metadata" className="-mx-1 mb-1 max-h-72 w-[calc(100%+0.5rem)] rounded-2xl bg-black" />}
              {m.hidden && (
                <p className={cx('flex items-center gap-1.5 italic', m.mine ? 'text-white/85' : 'text-slate-500')}>
                  <EyeOff className="size-4 shrink-0" /> {tr('انخفت هذي الرسالة لأنها تخالف سياسة التواصل داخل فزعة', 'This message was hidden for breaking the Fazaa contact policy')}
                </p>
              )}
              {m.flagged && <span className="mb-0.5 block text-[0.6875rem] font-bold text-rose-200">{tr('مخفية عن الطرفين (مخالفة)', 'Hidden from both sides (violation)')}</span>}
              {m.body && <p className="whitespace-pre-line">{m.body}</p>}
              {translated[m.id] && translated[m.id] !== '…' && <p className={cx('mt-1 border-t pt-1 whitespace-pre-line text-[0.875rem]', m.mine ? 'border-white/25 text-white/90' : 'border-[var(--line)] text-slate-600')}>{translated[m.id]}</p>}
              {!m.mine && m.body && !translated[m.id] && (
                <button
                  type="button"
                  className="mt-0.5 text-[0.6875rem] font-semibold text-brand-700 hover:underline"
                  onClick={async () => {
                    setTranslated((t) => ({ ...t, [m.id]: '…' }));
                    try {
                      const res = await post(`/requests/${r.ref}/messages/${m.id}/translate`, { lang: locale === 'ur' ? 'ur' : locale === 'en' ? 'en' : /[a-z]/i.test(m.body) && !/[\u0600-\u06ff]/.test(m.body) ? 'ar' : 'en' });
                      setTranslated((t) => ({ ...t, [m.id]: res.text }));
                    } catch (err) {
                      setTranslated((t) => ({ ...t, [m.id]: undefined }));
                      toast.error(errorMessage(err, locale));
                    }
                  }}
                >
                  {translated[m.id] === '…' ? tr('يترجم…', 'Translating…') : tr('ترجم', 'Translate')}
                </button>
              )}
              <span className={cx('mt-0.5 flex items-center justify-end gap-1 text-[0.6875rem] tabular-nums', m.mine ? 'text-white/75' : 'text-slate-500')}>
                {clock(m.createdAt, locale)}
                {m.mine && (m.pending ? <Clock className="size-3.5" aria-label={tr('ترسل…', 'Sending…')} /> : m.read ? <CheckCheck className="size-3.5 text-sky-200" aria-label={tr('انقرت', 'Read')} /> : <Check className="size-3.5" aria-label={tr('وصلت', 'Delivered')} />)}
              </span>
            </div>
            {!m.pending && !m.hidden && data?.canSend && (
              <button type="button" onClick={() => { setReplyTo(m); inputRef.current?.focus(); }} className={cx('rounded-full p-1.5 text-slate-400 opacity-0 transition group-hover:opacity-100 focus:opacity-100', m.mine ? 'order-first' : '')} aria-label={tr('رد على هذي الرسالة', 'Reply to this message')}>
                <Reply className="size-4 rtl:-scale-x-100" />
              </button>
            )}
          </li>
          ),
          ];
        })}
      </ol>
      {newBelow && (
        <button type="button" onClick={() => { toBottom(true); setNewBelow(false); }} className="absolute bottom-3 start-1/2 z-10 -translate-x-1/2 rtl:translate-x-1/2 rounded-full bg-brand-600 px-4 py-2 text-sm font-bold text-white shadow-lg">
          {tr('رسائل جديدة ↓', 'New messages ↓')}
        </button>
      )}
      </div>
      {zoom && (
        <div role="dialog" aria-modal="true" aria-label={tr('الصورة', 'Photo')} className="fixed inset-0 z-[60] flex items-center justify-center bg-black/90 p-3" onClick={() => setZoom(null)}>
          <img src={zoom} alt={tr('صورة في المحادثة', 'Photo in the conversation')} className="max-h-full max-w-full rounded-xl object-contain" />
          <button type="button" className="absolute end-4 top-4 rounded-full bg-white/15 p-2 text-white" aria-label={tr('سكّر', 'Close')}><X className="size-6" /></button>
        </div>
      )}
      {data?.canSend ? (
        <ChatTermsGate key={r.ref} chat="request" id={r.ref}>
        <form onSubmit={send} className="space-y-2 border-t border-[var(--line)] p-3 sm:px-5">
          <ChatSafetyTips />
          {typing && <p className="animate-pulse text-xs font-semibold text-brand-700" aria-live="polite">{tr(`${other} يكتب…`, `${other} is typing…`)}</p>}
          {side === 'company' && !r.staff && <SavedReplyChips onPick={(t) => setText(t.slice(0, 1000))} />}
          {side === 'company' && !r.staff && messages.length >= 6 && <AiWriteButton kind="summary" requestRef={r.ref} label={tr('لخّص المحادثة', 'Summarize the chat')} onResult={(res) => setSummary(res.text)} />}
          {side === 'company' && !r.staff && <AiWriteButton kind="reply" requestRef={r.ref} hint={text.trim() || undefined} label={text.trim() ? tr('رتّب ردي', 'Polish my reply') : tr('اقترح رد', 'Suggest a reply')} onResult={(res) => setText(res.text.slice(0, 1000))} />}
          {replyTo && (
            <div className="flex items-center gap-2 rounded-2xl border-s-4 border-brand-500 bg-[var(--mist)] px-3 py-2 text-sm">
              <Reply className="size-4 shrink-0 text-brand-700 rtl:-scale-x-100" />
              <span className="min-w-0 flex-1">
                <span className="block text-xs font-bold text-brand-800">{tr('ترد على', 'Replying to')}</span>
                <span className="line-clamp-1 text-slate-700">{replyTo.body || (replyTo.photo ? tr('📷 صورة', '📷 Photo') : tr('رسالة', 'Message'))}</span>
              </span>
              <button type="button" onClick={() => setReplyTo(null)} className="rounded-full p-1 hover:bg-[var(--line)]" aria-label={tr('إلغاء الرد', 'Cancel reply')}><X className="size-4" /></button>
            </div>
          )}
          {location && (
            <div className="flex items-center gap-2 rounded-2xl bg-brand-50 px-3 py-2 text-sm font-semibold text-brand-800 ring-1 ring-brand-100">
              <MapPin className="size-4.5" />
              <span className="flex-1">{tr('موقعك الحالي جاهز — اضغط أرسل', 'Your current location is ready — tap Send')}</span>
              <button type="button" onClick={() => setLocation(null)} className="rounded-full p-1 hover:bg-brand-100" aria-label={tr('لا ترسل الموقع', "Don't send the location")}>
                <X className="size-4" />
              </button>
            </div>
          )}
          {voice.recording && (
            <div className="flex items-center gap-3 rounded-2xl bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-700 ring-1 ring-rose-100" aria-live="polite">
              <span className="size-2.5 shrink-0 animate-pulse rounded-full bg-rose-600" aria-hidden="true" />
              <span className="flex-1">
                {tr('قاعد يسجّل…', 'Recording…')} <span dir="ltr" className="tabular-nums">{formatSeconds(voice.seconds)} / {formatSeconds(VOICE_MAX_SECONDS)}</span>
              </span>
              <button type="button" onClick={voice.cancel} className="rounded-full px-2.5 py-1 hover:bg-rose-100">{tr('إلغاء', 'Cancel')}</button>
              <button type="button" onClick={voice.stop} className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-3 py-1 text-white hover:bg-rose-700">
                <Square className="size-3.5 fill-current" /> {tr('خلّصت', 'Done')}
              </button>
            </div>
          )}
          {voice.clip && (
            <div className="flex items-center gap-2 rounded-2xl bg-brand-50 px-3 py-2 ring-1 ring-brand-100">
              <audio src={voice.clip.url} controls className="h-10 min-w-0 flex-1" aria-label={tr('البصمة اللي بترسلها', 'Voice note to send')} />
              <button type="button" onClick={voice.clear} className="rounded-full p-1 text-brand-800 hover:bg-brand-100" aria-label={tr('شيل البصمة', 'Remove voice note')}>
                <X className="size-4" />
              </button>
            </div>
          )}
          {preview && (
            <div className="relative inline-block">
              {photo?.type?.startsWith('video/') ? (
                <video src={preview} muted playsInline className="h-24 rounded-2xl bg-black object-cover ring-1 ring-[var(--line)]" />
              ) : (
                <img src={preview} alt={tr('الصورة اللي بترسلها', 'Photo to send')} className="h-24 rounded-2xl object-cover ring-1 ring-[var(--line)]" />
              )}
              <button type="button" onClick={() => setPhoto(null)} className="absolute -end-2 -top-2 flex size-7 items-center justify-center rounded-full bg-slate-900/80 text-white" aria-label={tr('شيل الصورة', 'Remove photo')}>
                <X className="size-4" />
              </button>
            </div>
          )}
          <div className="flex items-end gap-2">
            <input
              ref={fileRef}
              type="file"
              accept="image/*,video/mp4,video/webm,video/quicktime"
              aria-label={tr('أرفق صورة أو فيديو', 'Attach a photo or video')}
              className="sr-only"
              tabIndex={-1}
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                if (file.type.startsWith('video/')) {
                  const problem = await videoProblem(file, tr);
                  if (problem) return toast.error(problem);
                } else if (file.size > 8 * 1024 * 1024) return toast.error(tr('الصورة كبيرة — الحد 8 ميجا', 'Photo too large — max 8 MB'));
                setPhoto(file);
              }}
            />
            {!admin && (
            <button type="button" onClick={() => fileRef.current?.click()} disabled={!!voice.clip || voice.recording} className="flex size-11 shrink-0 items-center justify-center rounded-full bg-[var(--mist)] text-slate-600 ring-1 ring-[var(--line)] transition hover:text-brand-700 hover:ring-brand-300" aria-label={tr('أرفق صورة أو فيديو', 'Attach a photo or video')}>
              <Camera className="size-5" />
            </button>
            )}
            {!admin && (
            <button type="button" onClick={shareLocation} disabled={locating} className="flex size-11 shrink-0 items-center justify-center rounded-full bg-[var(--mist)] text-slate-600 ring-1 ring-[var(--line)] transition hover:text-brand-700 hover:ring-brand-300 disabled:opacity-60" aria-label={tr('أرسل موقعي', 'Send my location')}>
              {locating ? <Loader2 className="size-5 animate-spin" /> : <MapPin className="size-5" />}
            </button>
            )}
            {!admin && canRecordVoice() && !photo && !voice.clip && (
              <button
                type="button"
                onClick={voice.recording ? voice.stop : voice.start}
                className={cx('flex size-11 shrink-0 items-center justify-center rounded-full ring-1 transition', voice.recording ? 'bg-rose-600 text-white ring-rose-600' : 'bg-[var(--mist)] text-slate-600 ring-[var(--line)] hover:text-brand-700 hover:ring-brand-300')}
                aria-label={voice.recording ? tr('وقّف التسجيل', 'Stop recording') : tr('سجّل بصمة صوتية', 'Record a voice note')}
              >
                <Mic className="size-5" />
              </button>
            )}
            <label className="min-w-0 flex-1">
              <span className="sr-only">{tr('اكتب رسالتك', 'Write a message')}</span>
              <textarea
                rows={1}
                maxLength={1000}
                value={text}
                ref={inputRef}
                onChange={(e) => {
                  setText(e.target.value);
                  e.target.style.height = 'auto';
                  e.target.style.height = `${Math.min(e.target.scrollHeight, 140)}px`;
                  if (e.target.value) sendTyping();
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) send(e);
                }}
                placeholder={tr('اكتب رسالتك…', 'Write a message…')}
                className="input max-h-36 min-h-11 resize-none rounded-[22px]! py-2.5"
              />
            </label>
            <Button type="submit" loading={sending} disabled={(!text.trim() && !photo && !location && !voice.clip) || voice.recording} className="size-11 rounded-full! p-0!" aria-label={tr('أرسل', 'Send')}>
              {!sending && <Send className="size-4.5 rtl:-scale-x-100" />}
            </Button>
          </div>
        </form>
        </ChatTermsGate>
      ) : (
        <p className="border-t border-[var(--line)] px-5 py-3 text-sm text-slate-500">{tr('المحادثة مقفلة لأن الطلب انتهى أو انلغى.', 'The conversation is closed because the request ended.')}</p>
      )}
    </section>
  );
}

export const TIME_SLOTS = (tr) => [
  { value: 'morning', label: tr('الصبح', 'Morning'), icon: Sun },
  { value: 'afternoon', label: tr('العصر', 'Afternoon'), icon: Sunset },
  { value: 'evening', label: tr('المسا', 'Evening'), icon: Moon },
  { value: 'any', label: tr('أي وقت', 'Any time'), icon: Clock },
];

/** موعد الزيارة كنص قصير: "الأحد 21 أكتوبر — العصر" */
export { hijriDate };

export function appointmentText(a, tr, locale) {
  if (!a?.date) return '';
  const slot = TIME_SLOTS(tr).find((s) => s.value === a.time);
  const day = intl('DateTimeFormat', locale === 'ar' ? 'ar-SA-u-ca-gregory-nu-latn' : 'en-GB', { weekday: 'long' }).format(new Date(`${String(a.date).slice(0, 10)}T12:00:00`));
  const hijri = locale === 'ar' ? ` (${hijriDate(String(a.date).slice(0, 10))})` : '';
  return `${day} ${formatDate(String(a.date).slice(0, 10), locale, { year: undefined })}${hijri}${slot && a.time !== 'any' ? ` — ${slot.label}` : ''}`;
}

/** نموذج الموعد (للشركة): عند قبول الطلب أو تغيير الموعد لاحقًا */
export function AppointmentFields({ value, onChange }) {
  const { tr } = useI18n();
  const today = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <TextField type="date" label={tr('يوم الزيارة', 'Visit day')} min={today} value={value.date} onChange={(e) => onChange({ ...value, date: e.target.value })} />
      <div>
        <p className="label">{tr('الوقت', 'Time')}</p>
        <Picker label={tr('الوقت', 'Time')} icon={CalendarClock} value={value.time} onChange={(t) => onChange({ ...value, time: t })} options={TIME_SLOTS(tr)} />
      </div>
    </div>
  );
}

/** تغيير موعد الزيارة (بعد القبول) */
export function AppointmentModal({ r, onClose, onSaved }) {
  const { tr, locale } = useI18n();
  const [v, setV] = useState({ date: r.appointment?.date?.slice(0, 10) || r.preferredDate?.slice(0, 10) || '', time: r.appointment?.time || r.preferredTime || 'any' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  async function save() {
    setBusy(true);
    setError(null);
    try {
      onSaved(await post(`/requests/${r.ref}/appointment`, v));
      onClose();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      open
      onClose={onClose}
      title={tr('موعد الزيارة', 'Visit appointment')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{tr('رجوع', 'Back')}</Button>
          <Button onClick={save} loading={busy} disabled={!v.date}>{tr('احفظ ونبّه العميل', 'Save & notify the customer')}</Button>
        </>
      }
    >
      <div className="space-y-4">
        <ErrorAlert error={error} />
        <AppointmentFields value={v} onChange={setV} />
        <p className="text-sm text-slate-500">{tr('يوصل العميل إشعار وإيميل بالموعد، ويطلع في تقويم مواعيدك.', 'The customer gets a notification and email, and it shows in your calendar.')} {locale === 'ar' ? '' : ''}</p>
      </div>
    </Modal>
  );
}
