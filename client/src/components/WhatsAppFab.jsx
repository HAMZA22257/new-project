import { useLocation } from 'react-router-dom';
import { useI18n } from '../lib/i18n.jsx';
import { useSite } from '../lib/site.jsx';
import { whatsappNumber } from '../lib/format.js';

// صفحات فيها أزرار سفلية ثابتة أو محادثات — لا نغطيها بزر الواتساب
const HIDDEN_ON = [/^\/companies\//, /^\/market\/messages/, /^\/admin/];

/** زر واتساب عائم للتواصل مع إدارة فزعة — يظهر فقط إذا أدخل المالك رقم واتساب في إعدادات الموقع */
export default function WhatsAppFab() {
  const { tr } = useI18n();
  const { contact, brandName } = useSite();
  const { pathname } = useLocation();
  const number = contact?.whatsapp ? whatsappNumber(contact.whatsapp) : '';
  if (!number || HIDDEN_ON.some((re) => re.test(pathname))) return null;
  const text = encodeURIComponent(tr(`السلام عليكم فريق ${brandName}، عندي استفسار:`, `Hi ${brandName} team, I have a question:`));
  const label = tr('كلّمنا واتساب', 'Chat with us on WhatsApp');
  return (
    <a
      href={`https://wa.me/${number}?text=${text}`}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={label}
      title={label}
      className="wa-fab group fixed bottom-5 end-5 z-40 flex items-center gap-2 rounded-full bg-whatsapp p-3.5 text-white shadow-lg ring-4 ring-white/70 transition hover:brightness-105 sm:bottom-6 sm:end-6"
    >
      <svg viewBox="0 0 24 24" className="size-7" fill="currentColor" aria-hidden="true">
        <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38a9.87 9.87 0 0 0 4.74 1.21h.01c5.46 0 9.91-4.45 9.91-9.91A9.85 9.85 0 0 0 12.04 2Zm0 18.15h-.01a8.2 8.2 0 0 1-4.19-1.15l-.3-.18-3.12.82.83-3.04-.2-.31a8.22 8.22 0 0 1-1.26-4.38c0-4.54 3.7-8.24 8.25-8.24 2.2 0 4.27.86 5.83 2.42a8.18 8.18 0 0 1 2.41 5.83c0 4.54-3.7 8.24-8.24 8.24Zm4.52-6.17c-.25-.12-1.47-.72-1.69-.81-.23-.08-.39-.12-.56.13-.16.25-.64.81-.79.97-.14.17-.29.19-.54.06-.25-.12-1.05-.39-1.99-1.23-.74-.66-1.23-1.47-1.38-1.72-.14-.25-.02-.38.11-.51.11-.11.25-.29.37-.43.13-.15.17-.25.25-.42.08-.17.04-.31-.02-.43-.06-.13-.56-1.35-.77-1.85-.2-.48-.41-.42-.56-.43h-.48c-.17 0-.43.06-.66.31-.23.25-.87.85-.87 2.07 0 1.22.89 2.4 1.01 2.56.12.17 1.75 2.67 4.24 3.74.59.26 1.05.41 1.41.52.59.19 1.13.16 1.56.1.48-.07 1.47-.6 1.67-1.18.21-.58.21-1.07.15-1.18-.06-.1-.23-.17-.48-.29Z" />
      </svg>
      <span className="hidden max-w-0 overflow-hidden whitespace-nowrap text-sm font-semibold transition-[max-width,padding] duration-300 group-hover:max-w-56 group-hover:pe-1 sm:inline">{label}</span>
    </a>
  );
}
