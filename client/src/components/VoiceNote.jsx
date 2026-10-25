import { useEffect, useRef, useState } from 'react';
import { Loader2, Pause, Play } from 'lucide-react';
import { cx } from './ui.jsx';
import { useI18n } from '../lib/i18n.jsx';

/*
  البصمات (رسايل صوتية) في محادثة الطلب:
  useVoiceRecorder: تسجيل لين دقيقتين ← معاينة ← أرسل (المايك يتقفل أول ما يخلص التسجيل)
  VoiceNote: تشغيل البصمة — الملف ينجاب بالصلاحية أول مرة تضغط تشغيل، وبعدين يشتغل من الذاكرة
*/
export const VOICE_MAX_SECONDS = 120;
export const formatSeconds = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
export const canRecordVoice = () => typeof window !== 'undefined' && 'MediaRecorder' in window && !!navigator.mediaDevices?.getUserMedia;
// كروم وأندرويد: webm، آيفون: mp4، فايرفوكس: ogg
const pickType = () => ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/webm'].find((t) => MediaRecorder.isTypeSupported?.(t)) || '';

export function useVoiceRecorder({ onError } = {}) {
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [clip, setClip] = useState(null);
  const rec = useRef(null);
  const timer = useRef(null);
  const started = useRef(0);
  const cancelled = useRef(false);

  const release = () => {
    clearInterval(timer.current);
    rec.current?.stream.getTracks().forEach((t) => t.stop());
    rec.current = null;
  };
  useEffect(() => () => release(), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => clip && URL.revokeObjectURL(clip.url), [clip]);

  async function start() {
    if (rec.current) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      const type = pickType();
      const mr = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 32_000 });
      const chunks = [];
      mr.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      mr.onstop = () => {
        const secs = Math.min(VOICE_MAX_SECONDS, Math.round((Date.now() - started.current) / 1000));
        release();
        setRecording(false);
        if (cancelled.current || secs < 1) return;
        const mime = (mr.mimeType || type || 'audio/webm').split(';')[0];
        const blob = new Blob(chunks, { type: mime });
        if (blob.size < 500) return;
        const ext = mime.includes('mp4') ? 'm4a' : mime.includes('ogg') ? 'ogg' : 'webm';
        setClip({ file: new File([blob], `voice.${ext}`, { type: mime }), seconds: secs, url: URL.createObjectURL(blob) });
      };
      rec.current = mr;
      cancelled.current = false;
      started.current = Date.now();
      mr.start(1000);
      setClip(null);
      setSeconds(0);
      setRecording(true);
      timer.current = setInterval(() => {
        const s = Math.floor((Date.now() - started.current) / 1000);
        setSeconds(s);
        if (s >= VOICE_MAX_SECONDS && mr.state === 'recording') mr.stop();
      }, 250);
    } catch {
      release();
      onError?.();
    }
  }
  const stop = () => {
    if (rec.current?.state === 'recording') rec.current.stop();
  };
  const cancel = () => {
    cancelled.current = true;
    stop();
    setClip(null);
  };
  return { recording, seconds, clip, start, stop, cancel, clear: () => setClip(null) };
}

export function VoiceNote({ voice, mine }) {
  const { tr } = useI18n();
  const [state, setState] = useState('idle');
  const [progress, setProgress] = useState(0);
  const audio = useRef(null);
  const blobUrl = useRef(null);
  useEffect(
    () => () => {
      audio.current?.pause();
      if (blobUrl.current) URL.revokeObjectURL(blobUrl.current);
    },
    []
  );

  async function toggle() {
    if (state === 'playing') return audio.current.pause();
    if (!audio.current) {
      setState('loading');
      try {
        const res = await fetch(voice.url, { credentials: 'same-origin' });
        if (!res.ok) throw new Error('voice');
        blobUrl.current = URL.createObjectURL(await res.blob());
        const a = new Audio(blobUrl.current);
        // تسجيلات webm ما فيها مدة: نعتمد على المدة اللي انحفظت مع الرسالة
        a.ontimeupdate = () => setProgress(Math.min(1, a.currentTime / (Number.isFinite(a.duration) && a.duration > 0 ? a.duration : voice.seconds || 1)));
        a.onplay = () => setState('playing');
        a.onpause = () => setState((s) => (s === 'playing' ? 'paused' : s));
        a.onended = () => {
          setState('idle');
          setProgress(0);
        };
        audio.current = a;
      } catch {
        return setState('error');
      }
    }
    audio.current.play().catch(() => setState('error'));
  }

  const Icon = state === 'loading' ? Loader2 : state === 'playing' ? Pause : Play;
  return (
    <div className="mb-1 flex min-w-52 items-center gap-2.5">
      <button
        type="button"
        onClick={toggle}
        className={cx('flex size-10 shrink-0 items-center justify-center rounded-full transition', mine ? 'bg-white/20 text-white hover:bg-white/30' : 'bg-brand-600 text-white hover:bg-brand-700')}
        aria-label={state === 'playing' ? tr('وقّف البصمة', 'Pause voice note') : tr('شغّل البصمة', 'Play voice note')}
      >
        <Icon className={cx('size-5', state === 'loading' && 'animate-spin', Icon === Play && 'rtl:-scale-x-100')} />
      </button>
      <div className="min-w-0 flex-1">
        <div className={cx('h-1.5 overflow-hidden rounded-full', mine ? 'bg-white/25' : 'bg-slate-200')}>
          <span className={cx('block h-full rounded-full', mine ? 'bg-white' : 'bg-brand-500')} style={{ width: `${progress * 100}%` }} />
        </div>
        <span className={cx('mt-1 block text-xs tabular-nums', mine ? 'text-white/80' : 'text-slate-500')} dir="ltr">
          {state === 'error' ? tr('ما اشتغلت', "Couldn't play") : formatSeconds(voice.seconds ? (state === 'idle' ? voice.seconds : progress * voice.seconds) : 0)}
        </span>
      </div>
    </div>
  );
}
