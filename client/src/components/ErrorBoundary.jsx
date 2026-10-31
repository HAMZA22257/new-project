import { Component } from 'react';
import { useLocation } from 'react-router-dom';
import { RefreshCw, TriangleAlert } from 'lucide-react';
import { Button, EmptyState } from './ui.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { reportError } from '../lib/errorReport.js';
import { isChunkError, reloadForNewVersion } from '../lib/lazyPage.jsx';

function Fallback() {
  const { tr } = useI18n();
  return (
    <div className="container-page under-header py-10">
      <EmptyState
        icon={TriangleAlert}
        title={tr('صار خطأ في هذي الصفحة', 'Something went wrong on this page')}
        description={tr('سجّلنا الخطأ عشان نصلحه. حدّث الصفحة، أو ارجع للرئيسية.', 'We logged it so we can fix it. Reload, or go back home.')}
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <Button onClick={() => window.location.reload()}><RefreshCw className="size-4.5" /> {tr('حدّث الصفحة', 'Reload')}</Button>
            <Button variant="secondary" href="/">{tr('الرئيسية', 'Home')}</Button>
          </div>
        }
      />
    </div>
  );
}

class Boundary extends Component {
  state = { error: null };
  static getDerivedStateFromError(error) {
    return { error };
  }
  componentDidCatch(error, info) {
    // ملف صفحة من نسخة قديمة (بعد تحديث الموقع): نعيد التحميل بدل شاشة الخطأ
    if (isChunkError(error) && reloadForNewVersion()) return;
    reportError(error?.message || String(error), `${error?.stack || ''}\n${info?.componentStack || ''}`);
  }
  componentDidUpdate(prev) {
    // التنقل لصفحة ثانية يرجّع الموقع طبيعي
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null });
  }
  render() {
    return this.state.error ? <Fallback /> : this.props.children;
  }
}

/** لو جزء من الصفحة طاح، تطلع رسالة وزر تحديث بدل ما يصير الموقع كله أبيض */
export default function ErrorBoundary({ children }) {
  const { pathname } = useLocation();
  return <Boundary resetKey={pathname}>{children}</Boundary>;
}
