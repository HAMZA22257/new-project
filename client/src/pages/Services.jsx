import { Link } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { PageLoader, cx } from '../components/ui.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useCatalog } from '../lib/catalog.js';
import { usePageTitle } from '../lib/usePageTitle.js';
import { tone } from '../lib/palette.js';

export default function Services() {
  const { tr, L } = useI18n();
  const { categories, isLoading } = useCatalog();
  usePageTitle(tr('كل الخدمات', 'All services'));

  if (isLoading) return <PageLoader />;
  return (
    <div className="container-page py-10">
      <h1 className="text-3xl font-bold">{tr('كل الخدمات', 'All services')}</h1>
      <p className="mt-2 text-slate-600">{tr('اختر الخدمة لتشاهد الشركات التي تقدمها وأسعارها وتقييماتها.', 'Choose a service to see companies, prices and reviews.')}</p>
      <div className="mt-8 space-y-10">
        {categories.map((cat, ci) => {
          const t = tone(ci);
          return (
            <section key={cat.id} aria-labelledby={`cat-${cat.id}`}>
              <div className="mb-4 flex items-center gap-3">
                <span className={cx('flex size-10 items-center justify-center rounded-xl text-white shadow-sm', t.solid)}>
                  <Icon name={cat.icon} />
                </span>
                <h2 id={`cat-${cat.id}`} className="text-xl font-bold">{L(cat)}</h2>
                <Link to={`/search?category=${cat.slug}`} className="link ms-auto text-sm">{tr('كل شركات هذا القسم', 'All companies in this category')}</Link>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {cat.services.map((s) => (
                  <Link key={s.id} to={`/search?service=${s.slug}`} className={cx('card flex items-start gap-3 p-4 transition hover:-translate-y-0.5 hover:shadow-lift', t.border)}>
                    <span className={cx('flex size-11 shrink-0 items-center justify-center rounded-xl', t.soft, t.icon)}>
                      <Icon name={s.icon} className="size-5.5" />
                    </span>
                    <span>
                      <span className="block font-bold text-slate-900">{L(s)}</span>
                      <span className="mt-0.5 block text-sm text-slate-500">{s.types.slice(0, 4).map((x) => L(x)).join(' · ')}</span>
                    </span>
                  </Link>
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
