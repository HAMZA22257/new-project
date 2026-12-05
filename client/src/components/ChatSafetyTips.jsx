import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { post } from '../lib/api.js';
import { useI18n } from '../lib/i18n.jsx';

// تعليمات أمان ثابتة فوق خانة الكتابة في كل محادثة (خدمات وماركت)
const TIPS = [
  ['ضمان فزعة يشمل بس المدفوع عن طريق فزعة — أي مبلغ تدفعه مباشرة برا المنصة على مسؤوليتك ولا نقدر نرجّعه.', 'Fazaa’s guarantee covers only what you pay through Fazaa — anything paid directly outside the platform is at your own risk and can’t be refunded.'],
  ['لا تعطي أحد كود التحقق (OTP) أو بيانات بطاقتك أو كلمة المرور أو موافقة نفاذ — فزعة ما تطلبها أبدًا.', 'Never share a verification code (OTP), card details, password or Nafath approval — Fazaa never asks for them.'],
  ['لا تدفع عربون أو مبلغ مقدم قبل الخدمة إلا من زر الدفع داخل فزعة، ولا ترسل بطاقات شحن لأحد، حتى لو قال لك «أرخص».', 'Never pay a deposit or advance before the service except through the pay button inside Fazaa, and never send gift cards, even for a “discount”.'],
  ['لا تفتح روابط يرسلها لك أحد، وتأكد من رمز الوصول قبل ما تفتح الباب للفني.', 'Don’t open links someone sends you, and check the arrival code before opening the door.'],
  ['حسّيت بشي غريب؟ بلّغ من زر «إبلاغ» وفريقنا يتابع.', 'Something feels off? Use the Report button and our team will follow up.'],
];

export function ChatSafetyTips() {
  const { tr } = useI18n();
  return (
    <details className="group rounded-xl border border-amber-200 bg-amber-50 text-amber-950">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-xs font-bold">
        <ShieldAlert className="size-4 shrink-0 text-amber-700" aria-hidden="true" />
        <span className="flex-1">{tr('احمِ نفسك: الدفع داخل فزعة بس، ولا تعطي أحد أي كود', 'Stay safe: pay inside Fazaa only, never share a code')}</span>
        <span className="text-amber-700 group-open:hidden">{tr('التفاصيل', 'Details')}</span>
      </summary>
      <ul className="list-disc space-y-1 px-3 pb-3 ps-7 text-xs leading-relaxed">
        {TIPS.map(([ar, en]) => <li key={en}>{tr(ar, en)}</li>)}
      </ul>
    </details>
  );
}

const TERMS = [
  ['فزعة منصة وسيطة تجمعك بمقدم الخدمة أو البائع، وليست طرفًا في الاتفاق بينكم.', 'Fazaa is an intermediary that connects you with the provider or seller; it is not a party to your agreement.'],
  ['فزعة ما تطلب أي عربون أو مبلغ إلا من زر الدفع داخل فزعة، وما يتصل بك أحد من فزعة يطلب فلوس أو كود.', 'Fazaa never asks for a deposit or any payment except through the pay button inside Fazaa, and no one from Fazaa will call you asking for money or a code.'],
  ['أي مبلغ تدفعه مباشرة لمقدم الخدمة أو البائع برا فزعة (كاش، تحويل بنكي، STC Pay، بطاقات شحن) على مسؤوليتك، وفزعة غير مسؤولة عنه ولا تعوّض عنه في حال النصب أو الاحتيال.', 'Any money you pay directly to the provider or seller outside Fazaa (cash, bank transfer, STC Pay, gift cards) is at your own risk; Fazaa is not responsible and does not compensate for it in case of fraud.'],
  ['مشاركة كود التحقق أو بيانات البطاقة أو كلمة المرور أو موافقة نفاذ مع أي أحد على مسؤوليتك.', 'Sharing a verification code, card details, password or Nafath approval with anyone is at your own risk.'],
  ['المحادثة مراقبة آليًا لحمايتك، وتُحفظ ويمكن تسليمها للجهات المختصة عند الطلب نظامًا.', 'Chats are automatically monitored for your protection, are stored, and may be handed to the authorities when lawfully requested.'],
];

/** إقرار قبل كل محادثة: ما تقدر تكتب إلا بعد ما توافق، والموافقة تتسجل في الخادم كإثبات */
export function ChatTermsGate({ chat, id, children, onAccept }) {
  const { tr } = useI18n();
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  if (ok) return children ?? null;
  // الموافقة هي الإثبات: ما تنفتح المحادثة إلا بعد ما تتسجل في الخادم
  const accept = async () => {
    setBusy(true);
    setFailed(false);
    try {
      await post('/me/chat-terms', { chat, id: id == null ? undefined : String(id) });
      setOk(true);
      onAccept?.();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-3 border-t border-amber-200 bg-amber-50 p-4 text-amber-950" role="region" aria-label={tr('شروط المحادثة', 'Chat terms')}>
      <p className="flex items-center gap-2 font-bold">
        <ShieldAlert className="size-5 shrink-0 text-amber-700" aria-hidden="true" />
        {tr('قبل ما تبدأ المحادثة، اقرأ ووافق:', 'Before you start chatting, read and agree:')}
      </p>
      <ul className="list-disc space-y-1.5 ps-5 text-sm leading-relaxed">
        {TERMS.map(([ar, en]) => <li key={en}>{tr(ar, en)}</li>)}
      </ul>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={accept} disabled={busy} className="rounded-xl bg-brand-600 px-4 py-2 text-sm font-bold text-white hover:bg-brand-700 disabled:opacity-60">
          {tr('قرأت وأوافق، ابدأ المحادثة', 'I have read and agree — start chatting')}
        </button>
        <Link to="/terms" target="_blank" className="text-sm font-semibold underline">{tr('الشروط والأحكام كاملة', 'Full terms')}</Link>
      </div>
      {failed && <p role="alert" className="text-sm font-semibold text-red-700">{tr('ما قدرنا نسجّل موافقتك، جرّب مرة ثانية.', 'We couldn’t record your agreement — please try again.')}</p>}
    </div>
  );
}
