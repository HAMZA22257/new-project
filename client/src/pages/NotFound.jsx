import { SearchX } from 'lucide-react';
import { Button, EmptyState } from '../components/ui.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { usePageTitle } from '../lib/usePageTitle.js';

export default function NotFound() {
  const { tr } = useI18n();
  usePageTitle(tr('الصفحة غير موجودة', 'Not found'));
  return (
    <div className="container-page py-16">
      <EmptyState
        icon={SearchX}
        title={tr('الصفحة غير موجودة', 'Page not found')}
        description={tr('ربما تم نقلها أو أن الرابط غير صحيح.', 'It may have moved or the link is wrong.')}
        action={<Button to="/">{tr('العودة للرئيسية', 'Back to home')}</Button>}
      />
    </div>
  );
}
