import { useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageCircle } from 'lucide-react';
import { Button } from './ui.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useToast } from '../lib/toast.jsx';
import { del, get } from '../lib/api.js';
import { errorMessage } from '../lib/messages.js';

/** «وش يعرف عني مساعد فزعة»: الملاحظات اللي حفظها من محادثاتك، وتمسحها بضغطة */
export default function AssistantMemory() {
  const { tr, locale } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const { data } = useQuery({ queryKey: ['assistant-memory'], queryFn: () => get('/me/assistant-memory') });
  if (!data) return null;
  async function forget() {
    try {
      await del('/me/assistant-memory');
      qc.setQueryData(['assistant-memory'], { notes: '' });
      toast.success(tr('تم — المساعد نسي كل اللي كان يعرفه عنك', 'Done — the assistant forgot everything about you'));
    } catch (err) {
      toast.error(errorMessage(err, locale));
    }
  }
  return (
    <section className="panel space-y-3 p-5 sm:p-6">
      <h2 className="flex items-center gap-2 font-sans text-lg font-bold"><MessageCircle className="size-5 text-brand-600" /> {tr('ذاكرة مساعد فزعة', 'Fazaa assistant memory')}</h2>
      <p className="text-sm text-slate-600">{tr('المساعد يحفظ ملاحظات قصيرة من محادثاتك (مثل مدينتك وأجهزتك وطريقتك في الكلام) عشان يخدمك أسرع. ما يحفظ أرقام أو عناوين تفصيلية أو بيانات دفع.', 'The assistant keeps short notes from your chats (city, appliances, how you like to talk) to help you faster. It never stores numbers, exact addresses or payment details.')}</p>
      {data.notes ? (
        <>
          <p className="whitespace-pre-line rounded-2xl bg-[var(--mist)] p-4 text-[0.9375rem] text-slate-800">{data.notes}</p>
          <Button variant="danger-soft" onClick={forget}>{tr('امسح الذاكرة', 'Erase memory')}</Button>
        </>
      ) : (
        <p className="text-sm text-slate-500">{tr('ما فيه شي محفوظ للحين.', 'Nothing saved yet.')}</p>
      )}
    </section>
  );
}
