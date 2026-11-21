import { useCallback, useRef } from 'react';
import { useSite } from '../lib/site.jsx';

// حماية النماذج من البرامج الآلية (Cloudflare Turnstile). تظهر فقط لما الإدارة تحط المفتاح على الخادم، وبدونه ما يتغير شي.
let scriptPromise = null;
function loadScript() {
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      s.async = true;
      s.onload = resolve;
      s.onerror = () => {
        scriptPromise = null;
        reject(new Error('turnstile_script'));
      };
      document.head.appendChild(s);
    });
  }
  return scriptPromise;
}

/**
 * const human = useTurnstile();
 * ... {human.widget} داخل النموذج، وعند الإرسال: { ..., turnstileToken: human.token() }، وبعد كل محاولة human.reset()
 * (الرمز يصلح لمحاولة وحدة بس)
 */
export function useTurnstile() {
  const siteKey = useSite().auth?.turnstileSiteKey || '';
  const widgetId = useRef(null);
  const tokenRef = useRef('');

  // مرجع بدالة: يرسم الأداة لما يظهر المكان، ويشيلها لما يختفي (مثل الانتقال بين خطوات الدخول)
  const setBox = useCallback(
    (el) => {
      if (widgetId.current != null) {
        window.turnstile?.remove?.(widgetId.current);
        widgetId.current = null;
        tokenRef.current = '';
      }
      if (!el || !siteKey) return;
      loadScript()
        .then(() => {
          if (!el.isConnected || widgetId.current != null || !window.turnstile) return;
          widgetId.current = window.turnstile.render(el, {
            sitekey: siteKey,
            theme: 'light',
            language: document.documentElement.lang === 'en' ? 'en' : 'ar',
            callback: (t) => {
              tokenRef.current = t;
            },
            'expired-callback': () => {
              tokenRef.current = '';
            },
            'error-callback': () => {
              tokenRef.current = '';
            },
          });
        })
        .catch(() => {});
    },
    [siteKey]
  );

  return {
    enabled: !!siteKey,
    widget: siteKey ? <div ref={setBox} className="flex min-h-[65px] justify-center" /> : null,
    token: () => tokenRef.current,
    reset: () => {
      tokenRef.current = '';
      if (widgetId.current != null) window.turnstile?.reset?.(widgetId.current);
    },
  };
}
