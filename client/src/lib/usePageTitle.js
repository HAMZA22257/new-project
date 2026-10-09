import { useEffect } from 'react';
import { useSite } from './site.jsx';
import { useI18n } from './i18n.jsx';

export function usePageTitle(title) {
  const { brandName, seo } = useSite();
  const { isAr } = useI18n();
  useEffect(() => {
    const fallback = (isAr ? seo?.titleAr : seo?.titleEn) || brandName;
    document.title = title ? `${title} — ${brandName}` : fallback;
  }, [title, brandName, seo, isAr]);
}
