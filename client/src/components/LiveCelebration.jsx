import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Globe, MessageCircle, PartyPopper, X } from 'lucide-react';
import { Button } from './ui.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { whatsappHref } from '../lib/format.js';

const COLORS = ['#12a150', '#ffc53d', '#ff5a3c', '#6fdc97', '#84cc16', '#fb923c'];
const KEY = (id) => `fazaa-live-seen-${id}`;

/**
 * احتفال صغير أول مرة تنتشر فيها الشركة: قصاصات ملونة تنزل، ومباركة، وزر يشارك صفحتها على الواتساب.
 * يطلع مرة وحدة لكل شركة (محفوظ في هذا المتصفح) وبس خلال أول أسبوعين من نشرها.
 */
export default function LiveCelebration({ company }) {
  const { tr } = useI18n();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (company.status !== 'verified' || !company.verifiedAt) return;
    if (Date.now() - new Date(company.verifiedAt).getTime() > 14 * 86_400_000) return;
    try {
      if (localStorage.getItem(KEY(company.id))) return;
    } catch {
      return;
    }
    setOpen(true);
  }, [company.id, company.status, company.verifiedAt]);

  const close = () => {
    try {
      localStorage.setItem(KEY(company.id), '1');
    } catch {
      /* بدون تخزين: يطلع مرة ثانية فقط */
    }
    setOpen(false);
  };
  useEffect(() => {
    if (!open) return undefined;
    const esc = (e) => e.key === 'Escape' && close();
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }); // eslint-disable-line react-hooks/exhaustive-deps

  if (!open) return null;
  const url = `${window.location.origin}/companies/${company.slug}`;
  const share = tr(`صارت ${company.name} على فزعة! اطلب خدماتنا من هنا: ${url}`, `${company.name} is now on Fazaa! Book us here: ${url}`);
  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="live-title">
      <button type="button" className="sheet-backdrop absolute inset-0 bg-black/35" onClick={close} aria-label={tr('إغلاق', 'Close')} />
      <div className="confetti pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
        {Array.from({ length: 36 }, (_, i) => (
          <span key={i} style={{ '--x': `${(i * 37) % 100}%`, '--d': `${(i % 9) * 0.12}s`, '--r': `${(i * 47) % 360}deg`, '--c': COLORS[i % COLORS.length], '--s': `${6 + (i % 4) * 3}px` }} />
        ))}
      </div>
      <div className="picker-pop relative w-full max-w-md rounded-[32px] bg-[var(--surface)] p-7 text-center shadow-2xl">
        <button type="button" onClick={close} className="absolute end-3 top-3 rounded-full p-2 text-slate-500 hover:bg-slate-100" aria-label={tr('إغلاق', 'Close')}><X className="size-5" /></button>
        <span className="celebrate-pop mx-auto flex size-20 items-center justify-center rounded-[28px] bg-linear-to-br from-[#6fdc97] to-[#12a150] text-white shadow-[0_18px_40px_-18px] shadow-brand-600">
          <PartyPopper className="size-10" />
        </span>
        <h2 id="live-title" className="mt-5 text-2xl font-extrabold">{tr('مبروك! شركتك صارت ظاهرة للعملاء', 'Congrats — you’re live!')}</h2>
        <p className="mt-2 text-slate-600">{tr(`${company.name} تطلع الحين في نتائج البحث وصفحات الخدمات، وبتوصلك الطلبات هنا وعلى إيميلك.`, `${company.name} now shows in search and service pages. Requests will arrive here and by email.`)}</p>
        <div className="mt-6 grid gap-2">
          <Button variant="whatsapp" href={whatsappHref('', share)} target="_blank" rel="noopener noreferrer" size="lg"><MessageCircle className="size-5" /> {tr('شارك صفحتك على الواتساب', 'Share on WhatsApp')}</Button>
          <Button variant="secondary" to={`/companies/${company.slug}`} onClick={close}><Globe className="size-4.5" /> {tr('شوف صفحتك العامة', 'View your public page')}</Button>
        </div>
      </div>
    </div>,
    document.body
  );
}
