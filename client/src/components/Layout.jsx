import { useEffect, useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { MailWarning, Megaphone } from 'lucide-react';
import Header from './Header.jsx';
import Footer from './Footer.jsx';
import { Button, cx } from './ui.jsx';
import { useAuth } from '../lib/auth.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useSite } from '../lib/site.jsx';
import { useToast } from '../lib/toast.jsx';
import { post } from '../lib/api.js';
import { errorMessage } from '../lib/messages.js';

function VerifyEmailBanner() {
  const { user } = useAuth();
  const { tr, locale } = useI18n();
  const toast = useToast();
  const [sending, setSending] = useState(false);
  if (!user || user.emailVerified) return null;
  return (
    <div className="border-b border-amber-200 bg-amber-50">
      <div className="container-page flex flex-wrap items-center gap-x-4 gap-y-2 py-2.5 text-[15px] text-amber-900">
        <MailWarning className="size-5 shrink-0" aria-hidden="true" />
        <p className="flex-1">
          {tr('أرسلنا رمز تأكيد إلى', 'We sent a confirmation code to')} <bdi className="font-semibold">{user.email}</bdi>.{' '}
          {tr('أكّد بريدك لتتمكن من إرسال الطلبات وتسجيل شركتك.', 'Verify it to send requests and register a company.')}
        </p>
        <Button size="sm" variant="secondary" to="/verify-email">{tr('إدخال الرمز', 'Enter code')}</Button>
        <Button
          size="sm"
          variant="ghost"
          loading={sending}
          onClick={async () => {
            setSending(true);
            try {
              await post('/auth/resend-verification');
              toast.success(tr('تم إرسال رمز جديد إلى بريدك.', 'A new code was sent to your email.'));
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
          <a href={link} target="_blank" rel="noopener noreferrer" className="underline-offset-4 hover:underline">{content}</a>
        )
      ) : (
        content
      )}
    </div>
  );
}

export function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

export default function Layout() {
  const { tr } = useI18n();
  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:start-2 focus:top-2 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-2">
        {tr('تخطَّ إلى المحتوى', 'Skip to content')}
      </a>
      <Announcement />
      <Header />
      <VerifyEmailBanner />
      <main id="main" className="flex-1">
        <Outlet />
      </main>
      <Footer />
    </div>
  );
}
