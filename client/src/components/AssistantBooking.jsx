import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ClipboardList, Zap } from 'lucide-react';
import { Button, Modal } from './ui.jsx';
import { RequestModal } from './CompanyModals.jsx';
import InstantBook from './InstantBook.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useAuth } from '../lib/auth.jsx';
import { formatPrice } from '../lib/format.js';
import { get } from '../lib/api.js';

/**
 * المساعد يحجز بدال العميل: يفتح نموذج الطلب الحقيقي حق الشركة فوق المحادثة، معبّى بالخدمة والمدينة والمشكلة.
 * لو الشركة عندها حجز فوري لنفس الخدمة: يخيّره "موعد فوري يتأكد على طول" أو "طلب عادي".
 * العميل يراجع ويضغط إرسال — بدون ما يطلع من المحادثة أو يدوّر على الصفحة.
 */
export default function AssistantBooking({ slug, order, onClose, onSent, onNavigate }) {
  const { tr, locale } = useI18n();
  const { user } = useAuth();
  const [mode, setMode] = useState(null);
  const { data, error } = useQuery({ queryKey: ['company', slug], queryFn: () => get(`/companies/${slug}`) });
  if (!data && !error) {
    return (
      <Modal open onClose={onClose} title={tr('أجهّز لك الطلب...', 'Preparing your request...')}>
        <p className="py-6 text-center text-slate-500">{tr('لحظة...', 'One moment...')}</p>
      </Modal>
    );
  }
  const c = data?.company;
  const ready = c && c.acceptsRequests && !c.vacationUntil && data.offerings.length > 0 && !data.preview && !data.isOwner;
  if (!ready) {
    return (
      <Modal
        open
        onClose={onClose}
        title={tr('ما قدرت أجهّز الطلب هنا', 'I couldn’t prepare the request here')}
        footer={
          <>
            <Button variant="secondary" onClick={onClose}>{tr('رجوع', 'Back')}</Button>
            <Button to={`/companies/${slug}`} onClick={onNavigate}>{tr('افتح صفحة الشركة', 'Open the company page')}</Button>
          </>
        }
      >
        <p className="text-[15px] text-slate-700">
          {c?.vacationUntil
            ? tr('الشركة في إجازة الحين — اختر شركة ثانية من القائمة، أو شوف صفحتها.', 'This company is on leave — pick another one from the list, or see its page.')
            : tr('الشركة ما تستقبل طلبات من هنا الحين — اختر شركة ثانية من القائمة، أو شوف صفحتها.', 'This company isn’t taking requests here right now — pick another one, or see its page.')}
        </p>
      </Modal>
    );
  }
  // أسعار "تنحجز فوري" لنفس الخدمة (للعميل المسجّل — الزائر يسجّل دخوله من نموذج الطلب العادي)
  const instant = user?.role === 'customer' ? data.offerings.filter((o) => o.serviceId === order?.serviceId).flatMap((o) => o.prices.filter((p) => p.instant).map((p) => ({ o, p }))).slice(0, 3) : [];
  if (mode?.instant) return <InstantBook company={c} offering={mode.instant.o} price={mode.instant.p} initialDetails={order?.details || ''} onClose={onClose} onSent={onSent} />;
  if (instant.length && mode !== 'request') {
    return (
      <Modal open onClose={onClose} title={tr(`كيف تبي تحجز عند ${c.name}؟`, `How would you like to book with ${c.name}?`)}>
        <div className="space-y-2.5">
          {instant.map(({ o, p }) => (
            <button key={p.id} type="button" onClick={() => setMode({ instant: { o, p } })} className="flex w-full items-center gap-3 rounded-2xl border border-brand-200 bg-brand-50 p-3.5 text-start transition hover:border-brand-400">
              <Zap className="size-5 shrink-0 text-brand-700" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <span className="block font-bold text-brand-900">{tr('موعد فوري — يتأكد على طول', 'Instant slot — confirmed right away')}</span>
                <span className="block truncate text-sm text-slate-600">
                  {[o.title, p.label].filter(Boolean).join(' — ')}
                  {p.min != null && ` · ${p.priceType === 'from' ? tr('من ', 'from ') : ''}${formatPrice(p.min, locale)}`}
                </span>
              </span>
            </button>
          ))}
          <button type="button" onClick={() => setMode('request')} className="flex w-full items-center gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-3.5 text-start transition hover:border-brand-300">
            <ClipboardList className="size-5 shrink-0 text-slate-600" aria-hidden="true" />
            <span className="min-w-0 flex-1">
              <span className="block font-bold text-slate-900">{tr('طلب عادي', 'Regular request')}</span>
              <span className="block text-sm text-slate-600">{tr('توصف المشكلة والشركة ترد عليك بالسعر والموعد', 'Describe the job and the company replies with a price and time')}</span>
            </span>
          </button>
        </div>
      </Modal>
    );
  }
  return <RequestModal open company={c} offerings={data.offerings} initial={order} onClose={onClose} onSent={onSent} />;
}
