import { lazy, Suspense, useEffect, useState, useRef } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { MailWarning, Megaphone, WifiOff } from 'lucide-react';
import { applyUpdateIfWaiting } from '../lib/autoUpdate.js';
import Header from './Header.jsx';
import { useInstall } from '../lib/install.js';
import Footer from './Footer.jsx';
import { safeHref } from '../lib/safeHref.js';
import WhatsAppFab from './WhatsAppFab.jsx';
import AssistantLauncher from './AssistantLauncher.jsx';
import BottomNav from './BottomNav.jsx';
import { useEnterClass } from '../lib/motion.js';
import { Button, PageLoader, cx } from './ui.jsx';
import { useAuth } from '../lib/auth.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useSite } from '../lib/site.jsx';
import { useToast } from '../lib/toast.jsx';

const InstallPrompt = lazy(() => import('./InstallPrompt.jsx'));
// شريط التطبيق المثبّت بس: زوار الموقع ما يحمّلونه
const AppBar = lazy(() => import('./AppBar.jsx'));
const PullToRefresh = lazy(() => import('./PullToRefresh.jsx'));
import { patch, post } from '../lib/api.js';
import { errorMessage } from '../lib/messages.js';
import { forgetCompanyInvite, forgetReferral, storedCompanyInvite, storedReferral } from '../lib/referral.js';
import { useOnline } from '../lib/offline.js';
import ErrorBoundary from './ErrorBoundary.jsx';

/** بدون إنترنت: الصفحات تطلع بآخر نسخة محفوظة، والإرسال يرجع يشتغل أول ما يرجع النت */
function OfflineBanner() {
  const { tr } = useI18n();
  const online = useOnline();
  if (online) return null;
  return (
    <div role="status" className="relative z-40 bg-slate-800 px-4 py-2 text-center text-sm font-semibold text-white">
      <WifiOff className="me-1.5 inline size-4 align-[-3px]" aria-hidden="true" />
      {tr('أنت بدون إنترنت — تشوف آخر نسخة محفوظة، وكل شي يتحدث لحاله أول ما يرجع النت.', 'You’re offline — showing the last saved copy. Everything updates when you’re back online.')}
    </div>
  );
}

function VerifyEmailBanner() {
  const { user } = useAuth();
  const { tr, locale } = useI18n();
  const toast = useToast();
  const [sending, setSending] = useState(false);
  if (!user || user.emailVerified) return null;
  return (
    <div className="border-b border-amber-200 bg-amber-50">
      <div className="container-page flex flex-wrap items-center gap-x-4 gap-y-2 py-2.5 text-[0.9375rem] text-amber-900">
        <MailWarning className="size-5 shrink-0" aria-hidden="true" />
        <p className="flex-1">
          {tr('أرسلنا لك رمز تأكيد على', 'We sent a confirmation code to')} <bdi className="font-semibold">{user.email}</bdi>.{' '}
          {user.role === 'company' ? tr('أكّد إيميلك عشان تقدر تسجّل شركتك وتستقبل الطلبات.', 'Confirm it to register your company and receive requests.') : tr('أكّد إيميلك عشان تقدر ترسل طلبات وتتابعها.', 'Confirm it to send and follow your requests.')}
        </p>
        <Button size="sm" variant="secondary" to="/verify-email">{tr('أدخل الرمز', 'Enter code')}</Button>
        <Button
          size="sm"
          variant="ghost"
          loading={sending}
          onClick={async () => {
            setSending(true);
            try {
              await post('/auth/resend-verification');
              toast.success(tr('أرسلنا رمز جديد على إيميلك.', 'A new code was sent to your email.'));
            } catch (err) {
              toast.error(errorMessage(err, locale));
            } finally {
              setSending(false);
            }
          }}
        >
          {tr('إعادة الإرسال', 'Resend')}
        </Button>
      </div>
    </div>
  );
}

const ANNOUNCE_TONES = {
  brand: 'bg-brand-700 text-white',
  pop: 'bg-coral-600 text-white',
  sun: 'bg-accent-100 text-accent-800',
  dark: 'bg-ink-700 text-white',
};

function Announcement() {
  const { announcement } = useSite();
  const { tr, isAr } = useI18n();
  const text = isAr ? announcement?.textAr : announcement?.textEn || announcement?.textAr;
  if (!announcement?.enabled || !text) return null;
  const content = (
    <span className="flex items-center justify-center gap-2">
      <Megaphone className="size-4 shrink-0" aria-hidden="true" /> {text}
    </span>
  );
  const link = announcement.link;
  return (
    <div className={cx('px-4 py-2 text-center text-sm font-medium', ANNOUNCE_TONES[announcement.tone] || ANNOUNCE_TONES.brand)} role="region" aria-label={tr('إعلان', 'Announcement')}>
      {link ? (
        link.startsWith('/') ? (
          <Link to={link} className="underline-offset-4 hover:underline">{content}</Link>
        ) : (
          <a href={safeHref(link)} target="_blank" rel="noopener noreferrer" className="underline-offset-4 hover:underline">{content}</a>
        )
      ) : (
        content
      )}
    </div>
  );
}

export function ScrollToTop() {
  const { pathname } = useLocation();
  const first = useRef(true);
  useEffect(() => {
    // أول فتح: الصفحة فوق أصلًا. بعدها: قريب من الأعلى صعود ناعم، بعيد جدًا فوري (حتى لا يمر المستخدم على الصفحة كلها وهي تصعد)
    if (first.current) {
      first.current = false;
      return;
    }
    window.scrollTo({ top: 0, behavior: window.scrollY < 900 ? 'smooth' : 'instant' });
  }, [pathname]);
  return null;
}

// اللوحات (حسابي، الشركة، الإدارة، الماركت) لها قائمة ثابتة؛ صفحاتها الداخلية تتحرك داخل اللوحة نفسها
const SHELLS = new Set(['account', 'company', 'admin', 'market']);

/** لغة الموقع تنحفظ في الحساب: الإيميلات وإشعارات الجوال توصل بنفس اللغة */
function useSaveLocale() {
  const { user } = useAuth();
  const { locale } = useI18n();
  const saved = useRef(null);
  useEffect(() => {
    if (!user) return;
    const known = saved.current?.id === user.id ? saved.current.locale : user.locale;
    if (!known || known === locale) return;
    saved.current = { id: user.id, locale };
    patch('/me', { locale }).catch(() => {});
  }, [user, locale]);
}

/** كود دعوة صديق (?ref=U...) — ينربط بحساب العميل الجديد مرة وحدة */
function useAttachReferral() {
  const { user } = useAuth();
  const tried = useRef(false);
  useEffect(() => {
    if (tried.current || user?.role !== 'customer') return;
    const code = storedReferral();
    if (!code?.startsWith('U')) return;
    tried.current = true;
    post('/me/referral', { code })
      .then(forgetReferral)
      .catch(() => {});
  }, [user]);
}

/** "جيب عملاءك": عميل سجّل بعد ما فتح رابط شركة ← يتابعها وياخذ نقاط ترحيب */
function useAttachCompanyInvite() {
  const { user } = useAuth();
  const toast = useToast();
  const { tr } = useI18n();
  const tried = useRef(false);
  useEffect(() => {
    if (tried.current || user?.role !== 'customer') return;
    const slug = storedCompanyInvite();
    if (!slug) return;
    tried.current = true;
    post('/me/company-invite', { slug })
      .then((res) => {
        forgetCompanyInvite();
        if (res?.joined) toast.success(tr(`أهلًا فيك! ${res.company} أهدتك ${res.points} نقطة وصرت تتابعها 🎁`, `Welcome! ${res.company} gave you ${res.points} points 🎁`));
      })
      .catch(() => {});
  }, [user]); // eslint-disable-line react-hooks/exhaustive-deps
}

export default function Layout() {
  const { tr } = useI18n();
  const { isInstalled: isApp } = useInstall();
  useSaveLocale();
  useAttachReferral();
  useAttachCompanyInvite();
  const { pathname } = useLocation();
  // نسخة جديدة مستنية: تتحدّث وقت الانتقال بين الصفحات
  useEffect(() => applyUpdateIfWaiting(), [pathname]);
  const section = pathname.split('/')[1] || 'home';
  const transitionKey = SHELLS.has(section) ? section : pathname;
  const enterClass = useEnterClass(transitionKey);
  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:start-2 focus:top-2 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-2">
        {tr('روح للمحتوى', 'Skip to content')}
      </a>
      {/* الشرائط فوق الهيدر: أول قسم في الصفحة يمتد خلف الهيدر (بدون خلفية)، فلا يغطي الهيدر أي شريط */}
      <OfflineBanner />
      <Announcement />
      <VerifyEmailBanner />
      {/* التطبيق المثبّت: شريط علوي مثل التطبيقات (رجوع + اسم الصفحة) بدل هيدر الموقع */}
      {isApp ? <Suspense fallback={<header className="site-header app-bar sticky top-0 z-30" />}><AppBar /></Suspense> : <Header />}
      {/* أقل شي طول الشاشة: الفوتر يبدأ تحت، فما ينط لتحت لما يوصل محتوى الصفحة (اهتزاز الصفحة) */}
      <main id="main" className="min-h-[100dvh] flex-1">
        <div key={transitionKey} className={enterClass}>
          {/* الهيدر يبقى ظاهرًا أثناء تحميل صفحة لأول مرة */}
          {/* أغلب الصفحات تبدأ بقسم تحت الهيدر (under-header) — التحميل ياخذ نفس المكان فما تنط الصفحة لفوق لما تجهز */}
          <ErrorBoundary>
            <Suspense fallback={<div className="under-header"><PageLoader /></div>}>
              <Outlet />
            </Suspense>
          </ErrorBoundary>
        </div>
      </main>
      <Footer />
      <WhatsAppFab />
      <AssistantLauncher />
      <BottomNav />
      <Suspense fallback={null}>
        <InstallPrompt />
      </Suspense>
      {isApp && (
        <Suspense fallback={null}>
          <PullToRefresh />
        </Suspense>
      )}
    </div>
  );
}
