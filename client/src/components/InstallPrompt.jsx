import { useEffect, useState } from 'react';
import { Download, MoreVertical, Share, SquarePlus } from 'lucide-react';
import { Button, Modal } from './ui.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useSite } from '../lib/site.jsx';
import { iosBrowser, useInstall } from '../lib/install.js';

// «لاحقًا» يخفيها لين يفتح الموقع من جديد (ريفرش) — طلب صاحب الموقع: تطلع كل مرة يفتح الموقع على الجوال
let dismissed = false;
const isPhone = () => typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse) and (max-width: 900px)').matches;

/**
 * نافذة «ثبّت التطبيق» على الجوال بعد ما تفتح الصفحة بثانية:
 *  - أندرويد: زر «ثبّت» واحد يفتح نافذة التثبيت الحقيقية من المتصفح
 *  - آيفون: خطوات زر المشاركة — سفاري (تحت) غير كروم (فوق جنب العنوان)
 */
export default function InstallPrompt() {
  const { tr } = useI18n();
  const { brandName } = useSite();
  const { canPrompt, isInstalled, install } = useInstall();
  const [open, setOpen] = useState(false);
  const browser = typeof navigator === 'undefined' ? null : iosBrowser();

  useEffect(() => {
    if (dismissed || isInstalled || !isPhone()) return undefined;
    // ما نطلع فوق نافذة ثانية مفتوحة (مثل «مبروك شركتك صارت ظاهرة»): نستنى لين تتسكر
    let t;
    const tryOpen = () => {
      if (document.querySelector('[role="dialog"]')) t = setTimeout(tryOpen, 2000);
      else setOpen(true);
    };
    t = setTimeout(tryOpen, 1200);
    return () => clearTimeout(t);
  }, [isInstalled]);

  const close = () => {
    dismissed = true;
    setOpen(false);
  };
  if (isInstalled) return null;

  const step = (n, children) => (
    <li className="flex items-start gap-1.5">
      <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-brand-600 text-xs font-bold text-white">{n}</span>
      {/* النص جنب الرقم دايمًا، ويلف تحت نفسه على الشاشات الضيقة */}
      <span className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">{children}</span>
    </li>
  );
  const shareIcon = <Share className="size-5 text-brand-700" aria-label={tr('زر المشاركة', 'Share button')} />;

  return (
    <Modal
      open={open}
      onClose={close}
      title={tr(`ثبّت تطبيق ${brandName}`, `Install the ${brandName} app`)}
      footer={
        <>
          <Button variant="secondary" onClick={close}>{tr('لاحقًا', 'Later')}</Button>
          {canPrompt && (
            <Button
              onClick={async () => {
                await install();
                close();
              }}
            >
              <Download className="size-4" /> {tr('ثبّت', 'Install')}
            </Button>
          )}
        </>
      }
    >
      <div className="flex items-center gap-4">
        <img src="/brand/icon-192.png" alt="" width="64" height="64" className="size-16 shrink-0 rounded-2xl shadow-md ring-1 ring-[var(--line)]" />
        <p className="text-[0.9375rem] text-slate-700">{tr('حطه في شاشتك الرئيسية ويفتح مثل التطبيق: أسرع، بملء الشاشة، وتوصلك الإشعارات — بدون تحميل من المتجر.', 'Add it to your home screen and it opens like an app: faster, full screen, with notifications — no app store needed.')}</p>
      </div>
      {!canPrompt && (
        <ol className="mt-4 space-y-3 rounded-2xl bg-[var(--mist)] p-4 text-[0.9375rem] text-slate-800">
          {browser === 'chrome' ? (
            <>
              {step(1, <>{tr('اضغط زر المشاركة', 'Tap the Share button')} {shareIcon} {tr('فوق جنب رابط الموقع', 'at the top, next to the address')}</>)}
              {step(2, <>{tr('اختر «إضافة إلى الشاشة الرئيسية»', 'Choose “Add to Home Screen”')} <SquarePlus className="size-5 text-brand-700" aria-hidden="true" /></>)}
              {step(3, tr('اضغط «إضافة» — وأيقونة فزعة صارت في شاشتك 🎉', 'Tap “Add” — the Fazaa icon is on your screen 🎉'))}
            </>
          ) : browser ? (
            <>
              {step(1, <>{tr('اضغط زر المشاركة', 'Tap the Share button')} {shareIcon} {tr('تحت في سفاري', 'at the bottom of Safari')}</>)}
              {step(2, <>{tr('انزل واختر «إضافة إلى الشاشة الرئيسية»', 'Scroll and choose “Add to Home Screen”')} <SquarePlus className="size-5 text-brand-700" aria-hidden="true" /></>)}
              {step(3, tr('اضغط «إضافة» — وأيقونة فزعة صارت في شاشتك 🎉', 'Tap “Add” — the Fazaa icon is on your screen 🎉'))}
            </>
          ) : (
            // أندرويد بدون نافذة تثبيت جاهزة (مثلاً الرابط مو https): من قائمة المتصفح
            <>
              {step(1, <>{tr('اضغط قائمة المتصفح', 'Open the browser menu')} <MoreVertical className="size-5 text-brand-700" aria-hidden="true" /> {tr('فوق', 'at the top')}</>)}
              {step(2, tr('اختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية»', 'Choose “Install app” or “Add to Home screen”'))}
            </>
          )}
        </ol>
      )}
    </Modal>
  );
}
