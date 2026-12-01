import { Link } from 'react-router-dom';
import { Home, Search, Siren } from 'lucide-react';
import { Button } from '../components/ui.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { usePageTitle } from '../lib/usePageTitle.js';
import SearchBox from '../components/SearchBox.jsx';
import { useCatalog } from '../lib/catalog.js';

/** خدمات منتشرة (روابط سريعة) */
function PopularServices() {
  const { L } = useI18n();
  const { serviceBySlug } = useCatalog();
  const list = ['ac', 'plumbing', 'electricity', 'cleaning', 'pest-control', 'car-maintenance'].map(serviceBySlug).filter(Boolean);
  if (!list.length) return null;
  return (
    <div className="mt-5 flex flex-wrap justify-center gap-2">
      {list.map((s) => <Link key={s.slug} to={`/services/${s.slug}`} className="rounded-full bg-[var(--mist)] px-3 py-1.5 text-sm font-semibold ring-1 ring-[var(--line)] hover:ring-brand-300">{L(s)}</Link>)}
    </div>
  );
}

/** صفحة 404: رقم كبير بلمسة الشعار (صاعقة صفراء)، وطرق واضحة للرجوع */
export default function NotFound() {
  const { tr } = useI18n();
  usePageTitle(tr('الصفحة مو موجودة', 'Not found'));
  return (
    <div className="container-page py-14 sm:py-20">
      <div className="mx-auto max-w-xl text-center">
        <p className="relative mx-auto inline-flex items-center font-black leading-none text-brand-600" style={{ fontSize: 'clamp(5rem, 18vw, 9rem)' }} aria-hidden="true">
          <span>4</span>
          <span className="relative mx-1 inline-flex size-[0.82em] items-center justify-center rounded-full bg-brand-50 text-[0.42em] ring-8 ring-brand-50/60">
            <svg viewBox="-30 -55 60 110" className="h-[1.4em] w-auto" aria-hidden="true"><path d="M8 -50L-24 6L-2 6L-10 50L24 -10L2 -10L14 -50Z" fill="#ffc53d" stroke="#08753a" strokeWidth="6" strokeLinejoin="round" /></svg>
          </span>
          <span>4</span>
        </p>
        <h1 className="mt-6 text-2xl font-bold sm:text-3xl">{tr('ما لقينا هذي الصفحة', 'We couldn’t find this page')}</h1>
        <p className="mt-2 text-slate-600">{tr('يمكن انتقلت، أو الرابط فيه غلط. جرّب واحد من هذولا:', 'It may have moved or the link is wrong. Try one of these:')}</p>
        <div className="mt-7 flex flex-wrap justify-center gap-2">
          <Button to="/"><Home className="size-4.5" /> {tr('الرئيسية', 'Home')}</Button>
          <Button variant="secondary" to="/search"><Search className="size-4.5" /> {tr('دوّر على شركة', 'Find a company')}</Button>
          <Button variant="secondary" to="/now"><Siren className="size-4.5" /> {tr('فزعة الآن', 'Fazaa Now')}</Button>
        </div>
      </div>
      <div className="mx-auto mt-8 max-w-4xl"><SearchBox variant="compact" /></div>
      <div className="text-center">
        <PopularServices />
        <p className="mt-6 text-sm text-slate-500">{tr('تحس فيه خطأ؟', 'Think this is a mistake?')} <Link to="/contact" className="link">{tr('بلّغنا', 'Tell us')}</Link></p>
      </div>
    </div>
  );
}
