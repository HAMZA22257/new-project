import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { I18nProvider } from './lib/i18n.jsx';
import { AuthProvider } from './lib/auth.jsx';
import { SiteProvider } from './lib/site.jsx';
import { ToastProvider } from './lib/toast.jsx';
import App from './App.jsx';
import { captureReferral } from './lib/referral.js';
import { installErrorReporting } from './lib/errorReport.js';
import { initVitals } from './lib/vitals.js';

captureReferral();
trackStep('visit');
installErrorReporting();
initVitals();
import { playIntro } from './lib/intro.js';
import { initInstall } from './lib/install.js';
import { initSpotlight } from './lib/spotlight.js';
import { initReveal } from './lib/reveal.js';
import './index.css';
import { trackStep } from './lib/funnel.js';
import { initOfflineCache } from './lib/offline.js';
import { initAutoUpdate } from './lib/autoUpdate.js';
import { applyTextSize } from './lib/textSize.js';
import { reloadForNewVersion } from './lib/lazyPage.jsx';

// يلتقط عرض "تثبيت التطبيق" من المتصفح مبكرًا (قبل رسم الواجهة)
initInstall();
initSpotlight();
initReveal();

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (count, err) => count < 2 && (err?.status === 0 || err?.status >= 500),
      refetchOnWindowFocus: false,
      staleTime: 15_000,
    },
  },
});

initOfflineCache(queryClient);
initAutoUpdate();
// ملف مسبق التحميل من نسخة قديمة (بعد تحديث الموقع): نعيد التحميل مرة وحدة ونجيب الجديدة
window.addEventListener('vite:preloadError', (e) => {
  if (reloadForNewVersion()) e.preventDefault();
});
applyTextSize();

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <I18nProvider>
        <SiteProvider>
          <ToastProvider>
            <BrowserRouter>
              <AuthProvider>
                <App />
              </AuthProvider>
            </BrowserRouter>
          </ToastProvider>
        </SiteProvider>
      </I18nProvider>
    </QueryClientProvider>
  </StrictMode>
);

// بعد أول رسم للواجهة: يختفي شعار البداية وتظهر العناصر بالتتابع
setTimeout(playIntro, 0);
