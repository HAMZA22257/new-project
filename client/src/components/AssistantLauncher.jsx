import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Sparkles } from 'lucide-react';
import { useI18n } from '../lib/i18n.jsx';

// نافذة المحادثة تتحمّل بس لما يفتحها الزائر (ما تثقّل أول تحميل للموقع)
const Assistant = lazy(() => import('./Assistant.jsx'));

// لوحة الإدارة والمحادثات وصفحات الطباعة — ما نغطيها بالزر (لوحة الشركة والفني فيها الزر: يسألون عن المنصة كمان)
const HIDDEN_ON = [/^\/admin/, /^\/company\/requests\/./, /^\/team\/jobs\/./, /^\/market\/messages/, /^\/market\/seller/, /^\/account\/requests\/./, /^\/account\/support\/./, /^\/print/];

export default function AssistantLauncher() {
  const { tr } = useI18n();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [initial, setInitial] = useState('');
  const buttonRef = useRef(null);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onOpen = (e) => {
      setInitial(e.detail?.message || '');
      setLoaded(true);
      setOpen(true);
    };
    window.addEventListener('fazaa:assistant', onOpen);
    return () => window.removeEventListener('fazaa:assistant', onOpen);
  }, []);
  const onHome = pathname === '/';
  useEffect(() => {
    if (!onHome) return undefined;
    const onScroll = () => setScrolled(window.scrollY > 400);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [onHome]);
  const close = useCallback(() => {
    setOpen(false);
    buttonRef.current?.focus();
  }, []);

  const hidden = HIDDEN_ON.some((re) => re.test(pathname));
  if (hidden && !open) return null;
  // صفحة الشركة على الجوال فيها أزرار ثابتة تحت — نرفع الزر فوقها
  const raised = /^\/companies\//.test(pathname);
  // أول الرئيسية: الزر أيقونة بس عشان ما يغطي سطر "اكتب مشكلتك لمساعد فزعة" اللي تحت البحث
  const compact = onHome && !scrolled;
  const label = tr('مساعد فزعة', 'Fazaa assistant');
  return (
    <>
      {!open && !hidden && (
        <button
          ref={buttonRef}
          type="button"
          onClick={() => {
            setInitial('');
            setLoaded(true);
            setOpen(true);
          }}
          onMouseEnter={() => setLoaded(true)}
          aria-label={label}
          className={`wa-fab fixed start-5 z-40 flex items-center gap-2 rounded-full bg-brand-600 p-3.5 text-white shadow-lg ring-4 ring-white/70 transition hover:bg-brand-700 sm:bottom-6 sm:start-6 ${compact ? '' : 'sm:pe-5'} ${raised ? 'bottom-24' : 'bottom-5'}`}
        >
          <Sparkles className="size-6" aria-hidden="true" />
          <span className={`hidden text-sm font-bold ${compact ? '' : 'sm:inline'}`}>{tr('اسأل مساعد فزعة', 'Ask the assistant')}</span>
        </button>
      )}
      {loaded && (
        <Suspense fallback={null}>
          <Assistant open={open} onClose={close} initialMessage={initial} key={initial || 'chat'} />
        </Suspense>
      )}
    </>
  );
}
