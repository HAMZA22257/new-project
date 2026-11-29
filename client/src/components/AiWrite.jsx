import { useState } from 'react';
import { MessageCircle } from 'lucide-react';
import { Button } from './ui.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useToast } from '../lib/toast.jsx';
import { post } from '../lib/api.js';
import { errorMessage } from '../lib/messages.js';

/** "اكتبها لي ✨": الذكاء الاصطناعي يكتب مسودة (وصف، رد، أو بنود سعر) — الشركة تراجعها قبل ما ترسل */
export function AiWriteButton({ kind, requestRef, hint, label, onResult, className }) {
  const { tr, locale } = useI18n();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  async function go() {
    setBusy(true);
    try {
      onResult(await post('/company/ai/write', { kind, ref: requestRef, hint: hint || undefined }));
    } catch (err) {
      toast.error(errorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Button size="sm" variant="secondary" loading={busy} onClick={go} className={className}>
      <MessageCircle className="size-4 text-amber-500" /> {label || tr('اكتبها لي', 'Write it for me')}
    </Button>
  );
}
