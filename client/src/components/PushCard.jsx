import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BellRing, BellOff, Smartphone, X } from 'lucide-react';
import { Button, cx } from './ui.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useToast } from '../lib/toast.jsx';
import { get, post, put } from '../lib/api.js';
import { errorMessage } from '../lib/messages.js';
import { disablePush, enablePush, pushState } from '../lib/push.js';

function usePushState() {
  const [state, setState] = useState('loading');
  useEffect(() => {
    let alive = true;
    pushState()
      .then((s) => alive && setState(s))
      .catch(() => alive && setState('unsupported'));
    return () => {
      alive = false;
    };
  }, []);
  return [state, setState];
}

/** بطاقة تفعيل إشعارات الجوال (صفحة الإشعارات) */
export function PushCard({ className }) {
  const { tr } = useI18n();
  const toast = useToast();
  const [state, setState] = usePushState();
  const [busy, setBusy] = useState(false);
  if (state === 'loading') return null;

  async function toggle() {
    setBusy(true);
    try {
      const next = state === 'on' ? await disablePush() : await enablePush();
      setState(next);
      if (next === 'on') toast.success(tr('تمام! بتوصلك إشعارات فزعة على هذا الجهاز.', 'Done! Fazaa notifications will reach this device.'));
      if (next === 'denied') toast.error(tr('المتصفح منع الإشعارات. فعّلها من إعدادات المتصفح للموقع.', 'The browser blocked notifications. Allow them in the site settings.'));
    } catch {
      toast.error(tr('ما قدرنا نفعّل الإشعارات على هذا المتصفح.', 'Could not enable notifications in this browser.'));
    } finally {
      setBusy(false);
    }
  }

  async function test() {
    const res = await post('/me/push/test').catch(() => null);
    if (!res?.sent) toast.error(tr('ما وصل الإشعار — جرّب تطفيها وتشغّلها مرة ثانية.', 'The test did not arrive — try turning it off and on.'));
  }

  const on = state === 'on';
  return (
    <section className={cx('panel flex flex-wrap items-center gap-4 p-5', className)}>
      <span className={cx('service-icon size-12!', on ? 'tone-0' : 'tone-1')}>{on ? <BellRing className="size-6" /> : <Smartphone className="size-6" />}</span>
      <div className="min-w-0 flex-1">
        <h2 className="font-bold">{tr('إشعارات على جوالك', 'Notifications on your phone')}</h2>
        <p className="text-sm text-slate-600">
          {state === 'unsupported'
            ? tr('هذا المتصفح ما يدعم الإشعارات. على الآيفون: ثبّت فزعة على الشاشة الرئيسية أول (مشاركة ← إضافة للشاشة الرئيسية).', 'This browser does not support notifications. On iPhone, add Fazaa to your Home Screen first.')
            : state === 'denied'
              ? tr('الإشعارات مقفلة من المتصفح. افتح إعدادات الموقع في المتصفح واسمح بالإشعارات.', 'Notifications are blocked. Allow them in your browser’s site settings.')
              : on
                ? tr('شغّالة على هذا الجهاز: طلبات جديدة، رسايل، مواعيد، وعروض أسعار — حتى والموقع مقفول.', 'On for this device: new requests, messages, visits and quotes — even when the site is closed.')
                : tr('يوصلك تنبيه على طول بأي طلب أو رسالة أو موعد أو عرض سعر، حتى والموقع مقفول.', 'Get instant alerts for requests, messages, visits and quotes, even when the site is closed.')}
        </p>
      </div>
      {['on', 'off'].includes(state) && (
        <div className="flex flex-wrap gap-2">
          {on && <Button variant="ghost" size="sm" onClick={test}>{tr('جرّب إشعار', 'Send a test')}</Button>}
          <Button variant={on ? 'secondary' : 'primary'} loading={busy} onClick={toggle}>
            {on ? <BellOff className="size-4.5" /> : <BellRing className="size-4.5" />} {on ? tr('أوقفها', 'Turn off') : tr('فعّل الإشعارات', 'Turn on')}
          </Button>
        </div>
      )}
      {on && <PushPrefs />}
    </section>
  );
}

/** وش يوصل على الجوال — الأمان والدفع والتوثيق يوصلون دايمًا */
function PushPrefs() {
  const { tr, locale } = useI18n();
  const toast = useToast();
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ['push-prefs'], queryFn: () => get('/me/push') });
  const prefs = data?.prefs;
  if (!prefs) return null;
  const groups = [
    ['requests', tr('الطلبات والمواعيد وعروض الأسعار', 'Requests, visits and quotes')],
    ['messages', tr('الرسايل', 'Messages')],
    ['market', tr('طلبيات فزعة ماركت', 'Fazaa Market orders')],
    ['reminders', tr('التذكيرات والتنبيهات (صيانة دورية، نزول سعر، شركات جديدة)', 'Reminders and alerts (upkeep, price drops, new companies)')],
  ];
  async function change(key, value) {
    qc.setQueryData(['push-prefs'], (old) => ({ ...(old || {}), prefs: { ...prefs, [key]: value } }));
    try {
      const res = await put('/me/push/prefs', { [key]: value });
      qc.setQueryData(['push-prefs'], (old) => ({ ...(old || {}), prefs: res.prefs }));
    } catch (err) {
      qc.invalidateQueries({ queryKey: ['push-prefs'] });
      toast.error(errorMessage(err, locale));
    }
  }
  return (
    <div className="w-full border-t border-[var(--line)] pt-4">
      <p className="mb-2 text-sm font-bold">{tr('وش يوصلك على الجوال؟', 'What reaches your phone?')}</p>
      <ul className="grid gap-2 sm:grid-cols-2">
        {groups.map(([key, label]) => (
          <li key={key}>
            <label className="flex cursor-pointer items-center gap-3 rounded-2xl bg-[var(--mist)] px-3.5 py-2.5 text-sm">
              <input type="checkbox" className="size-4.5 accent-[var(--color-brand-600)]" checked={prefs[key]} onChange={(e) => change(key, e.target.checked)} />
              <span className="flex-1">{label}</span>
            </label>
          </li>
        ))}
      </ul>
      <label className="mt-2 flex cursor-pointer items-center gap-3 rounded-2xl bg-[var(--mist)] px-3.5 py-2.5 text-sm">
        <input type="checkbox" className="size-4.5 accent-[var(--color-brand-600)]" checked={!!prefs.quiet} onChange={(e) => change('quiet', e.target.checked)} />
        <span className="flex-1">{tr('وقت الراحة: لا تزعجني من 11 بالليل لـ 7 الصبح (إلا الطوارئ)', 'Quiet hours: nothing from 11 pm to 7 am (except emergencies)')}</span>
      </label>
      <p className="mt-2 text-xs text-slate-500">{tr('تنبيهات الأمان والدفع والتوثيق توصلك دايمًا. وكل شي يبقى ظاهر في صفحة الإشعارات داخل الموقع.', 'Security, payment and verification alerts always arrive. Everything still shows on the notifications page.')}</p>
    </div>
  );
}

const DISMISS_KEY = 'fazaa.pushPrompt';

/** دعوة صغيرة لتفعيل الإشعارات (بعد إرسال طلب، أو في لوحة الشركة) — تختفي لو رفضها المستخدم */
export function PushPrompt({ text, className }) {
  const { tr } = useI18n();
  const [state, setState] = usePushState();
  const [hidden, setHidden] = useState(() => {
    try {
      return localStorage.getItem(DISMISS_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [busy, setBusy] = useState(false);
  if (hidden || state !== 'off') return null;
  const dismiss = () => {
    setHidden(true);
    try {
      localStorage.setItem(DISMISS_KEY, '1');
    } catch {
      /* التخزين مقفل — تختفي لهذي الزيارة بس */
    }
  };
  async function enable() {
    setBusy(true);
    try {
      setState(await enablePush());
    } catch {
      setState('unsupported');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className={cx('flex items-center gap-3 rounded-[22px] bg-brand-50 p-3.5 ring-1 ring-brand-100', className)} role="region" aria-label={tr('إشعارات الجوال', 'Phone notifications')}>
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[var(--surface)] text-brand-700"><BellRing className="size-5" /></span>
      <p className="min-w-0 flex-1 text-[0.9375rem] text-slate-700">{text || tr('فعّل الإشعارات عشان يوصلك الرد على جوالك أول بأول.', 'Turn on notifications to get replies on your phone right away.')}</p>
      <Button size="sm" loading={busy} onClick={enable}>{tr('فعّل', 'Turn on')}</Button>
      <button type="button" onClick={dismiss} className="rounded-full p-1.5 text-slate-500 transition hover:bg-[var(--surface)] hover:text-slate-800" aria-label={tr('لا، شكرًا', 'No thanks')}>
        <X className="size-4" />
      </button>
    </div>
  );
}
