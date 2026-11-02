import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, PenLine } from 'lucide-react';
import { Button, Modal } from './ui.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useToast } from '../lib/toast.jsx';
import { post, upload } from '../lib/api.js';
import { errorMessage } from '../lib/messages.js';

/** لوحة توقيع (بالإصبع أو الماوس) — ترجع صورة PNG */
function Pad({ onChange }) {
  const canvas = useRef(null);
  const drawing = useRef(false);
  useEffect(() => {
    const c = canvas.current;
    const ratio = window.devicePixelRatio || 1;
    c.width = c.offsetWidth * ratio;
    c.height = c.offsetHeight * ratio;
    const ctx = c.getContext('2d');
    ctx.scale(ratio, ratio);
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#1f2a24';
  }, []);
  const point = (e) => {
    const r = canvas.current.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  return (
    <canvas
      ref={canvas}
      className="h-44 w-full touch-none rounded-2xl border-2 border-dashed border-[var(--line)] bg-white"
      onPointerDown={(e) => {
        drawing.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
        const ctx = canvas.current.getContext('2d');
        ctx.beginPath();
        ctx.moveTo(...point(e));
      }}
      onPointerMove={(e) => {
        if (!drawing.current) return;
        const ctx = canvas.current.getContext('2d');
        ctx.lineTo(...point(e));
        ctx.stroke();
        onChange(canvas.current);
      }}
      onPointerUp={() => {
        drawing.current = false;
      }}
    />
  );
}

/** «أوافق على العرض»: العرض الصغير (أقل من 1000 ريال) يكفيه ضغطة — والشركة يوصلها إشعار */
export function ApproveQuote({ r, onDone }) {
  const { tr, locale } = useI18n();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  async function approve() {
    setBusy(true);
    try {
      onDone(await post(`/requests/${r.ref}/quote/approve`));
      toast.success(tr('وافقت على العرض ✓ — بلّغنا الشركة', 'Quote approved ✓ — we told the company'));
    } catch (err) {
      toast.error(errorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  }
  return <Button size="sm" onClick={approve} loading={busy}><CheckCircle2 className="size-4" /> {tr('أوافق على العرض', 'Approve the quote')}</Button>;
}

/** "اعتمد العرض بتوقيعك": العميل يوقّع على عرض السعر الكبير */
export default function SignQuote({ r, onDone }) {
  const { tr, locale } = useI18n();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [canvas, setCanvas] = useState(null);
  const [busy, setBusy] = useState(false);
  const [key, setKey] = useState(0);
  async function save() {
    setBusy(true);
    try {
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
      const form = new FormData();
      form.append('signature', blob, 'signature.png');
      onDone(await upload(`/requests/${r.ref}/quote/sign`, form));
      setOpen(false);
      toast.success(tr('اعتمدت العرض بتوقيعك ✓', 'Quote signed ✓'));
    } catch (err) {
      toast.error(errorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Button size="sm" variant="secondary" onClick={() => setOpen(true)}><PenLine className="size-4" /> {tr('اعتمد العرض بتوقيعك', 'Sign the quote')}</Button>
      {open && (
        <Modal open onClose={() => setOpen(false)} title={tr('وقّع على عرض السعر', 'Sign the quote')}>
          <div className="space-y-3">
            <p className="text-sm text-slate-600">{tr('توقيعك يثبت إنك موافق على السعر والبنود — يطلع في العرض المطبوع. لو الشركة غيّرت السعر بعدها يسقط التوقيع.', 'Your signature confirms the price and items and appears on the printed quote. It is void if the company changes the price.')}</p>
            <Pad key={key} onChange={setCanvas} />
            <div className="flex justify-between gap-2">
              <Button variant="ghost" onClick={() => { setKey((k) => k + 1); setCanvas(null); }}>{tr('امسح', 'Clear')}</Button>
              <Button onClick={save} loading={busy} disabled={!canvas}>{tr('اعتمد', 'Sign')}</Button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
