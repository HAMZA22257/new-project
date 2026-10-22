import { Download, Share, Smartphone } from 'lucide-react';
import { Button, cx } from './ui.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useSite } from '../lib/site.jsx';
import { useInstall } from '../lib/install.js';

/** بطاقة "ثبّت تطبيق فزعة" — تظهر فقط إذا كان التثبيت متاحًا في هذا المتصفح. tone="dark" للخلفيات الداكنة (الفوتر) */
export default function InstallApp({ compact, className, tone }) {
  const { tr } = useI18n();
  const { brandName } = useSite();
  const { canPrompt, isInstalled, iosHint, install } = useInstall();
  if (isInstalled || (!canPrompt && !iosHint)) return null;

  if (compact) {
    return canPrompt ? (
      <Button size="sm" variant="soft" onClick={install} className={className}>
        <Download className="size-4" /> {tr('ثبّت التطبيق', 'Install app')}
      </Button>
    ) : null;
  }

  const dark = tone === 'dark';
  const muted = dark ? 'text-white/65' : 'text-slate-600';
  return (
    <div className={cx('flex items-start gap-3 rounded-xl border p-4', dark ? 'border-white/10 bg-white/5' : 'border-slate-200 bg-slate-50', className)}>
      <span className={cx('flex size-10 shrink-0 items-center justify-center rounded-xl', dark ? 'bg-white/10 text-white' : 'bg-brand-600 text-white')}>
        <Smartphone className="size-5" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className={cx('font-bold', dark ? 'text-white' : 'text-slate-900')}>{tr(`تطبيق ${brandName}`, `${brandName} app`)}</p>
        {canPrompt ? (
          <>
            <p className={cx('text-sm', muted)}>{tr('حطه في شاشتك الرئيسية ويفتح مثل التطبيق، بدون تحميل من المتجر.', 'Add it to your home screen and open it like an app — no app store needed.')}</p>
            <Button size="sm" variant={dark ? 'white' : 'primary'} className="mt-2" onClick={install}>
              <Download className="size-4" /> {tr('ثبّت التطبيق', 'Install app')}
            </Button>
          </>
        ) : (
          <p className={cx('text-sm', muted)}>
            {tr('في الآيفون: اضغط زر المشاركة', 'On iPhone: tap the Share button')} <Share className="inline size-4 align-text-bottom" aria-hidden="true" />{' '}
            {tr('وبعدين اختر "إضافة إلى الشاشة الرئيسية".', 'then choose “Add to Home Screen”.')}
          </p>
        )}
      </div>
    </div>
  );
}
