import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { MessageCircle } from 'lucide-react';
import { useI18n } from '../lib/i18n.jsx';
import { useAuth } from '../lib/auth.jsx';

// نافذة المحادثة تتحمّل بس لما يفتحها الزائر (ما تثقّل أول تحميل للموقع)
const Assistant = lazy(() => import('./Assistant.jsx'));

// لوحة الإدارة والمحادثات وصفحات الطباعة — ما نغطيها بالزر (لوحة الشركة والفني فيها الزر: يسألون عن المنصة كمان)
const HIDDEN_ON = [/^\/admin/, /^\/company\/requests\/./, /^\/team\/jobs\/./, /^\/market\/messages/, /^\/market\/seller/, /^\/account\/requests\/./, /^\/account\/support\/./, /^\/print/];

export default function AssistantLauncher() {
  const { tr } = useI18n();
  const { user } = useAuth();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [initial, setInitial] = useState('');
  const buttonRef = useRef(null);

  useEffect(() => {
    const onOpen = (e) => {
      setInitial(e.detail?.message || '');
      setLoaded(true);
      setOpen(true);
    };
    window.addEventListener('fazaa:assistant', onOpen);
    return () => window.removeEventListener('fazaa:assistant', onOpen);
  }, []);
  const close = useCallback(() => {
    setOpen(false);
    buttonRef.current?.focus();
  }, []);

  const hidden = HIDDEN_ON.some((re) => re.test(pathname));
  if (hidden && !open) return null;
  // صفحة الشركة على الجوال فيها أزرار ثابتة تحت — نرفع الزر فوقها
  const raised = /^\/companies\//.test(pathname);
  // أيقونة بس في كل الصفحات (طلب صاحب الموقع): الزر الكبير بالكلام كان يغطي على المحتوى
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
          title={tr('اسأل مساعد فزعة', 'Ask the assistant')}
          className={`wa-fab fixed start-5 z-40 flex items-center rounded-full bg-brand-600 p-3.5 text-white shadow-lg ring-4 ring-white/70 transition hover:bg-brand-700 sm:bottom-6 sm:start-6 ${raised ? 'bottom-24' : 'bottom-5'}`}
        >
          <MessageCircle className="size-6" aria-hidden="true" />
        </button>
      )}
      {loaded && (
        <Suspense fallback={null}>
          <Assistant open={open} onClose={close} initialMessage={initial} key={`${initial || 'chat'}:${user?.id ?? 0}`} />
        </Suspense>
      )}
    </>
  );
}
