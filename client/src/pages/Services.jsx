import { memo, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import PageHero from '../components/PageHero.jsx';
import ServiceTile, { typesHint } from '../components/ServiceTile.jsx';
import { PageLoader, cx } from '../components/ui.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useCatalog } from '../lib/catalog.js';
import { usePageTitle } from '../lib/usePageTitle.js';
import { arCount } from '../lib/format.js';

const countLabel = (n, tr) => tr(`${n} ${arCount(n, 'خدمة', 'خدمات')}`, `${n} ${n === 1 ? 'service' : 'services'}`);

/** القسم الظاهر حاليًا أثناء التمرير (لتمييزه في القائمة الجانبية) */
function useActiveSection(ids) {
  const [active, setActive] = useState(ids[0]);
  useEffect(() => {
    if (!ids.length || typeof IntersectionObserver === 'undefined') return undefined;
    const io = new IntersectionObserver(
      (entries) => {
        const hit = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (hit) setActive(hit.target.id);
      },
      { rootMargin: '-30% 0px -60% 0px' }
    );
    ids.forEach((id) => {
      const el = document.getElementById(id);
      if (el) io.observe(el);
    });
    return () => io.disconnect();
  }, [ids.join('|')]); // eslint-disable-line react-hooks/exhaustive-deps
  return active;
}

export default function Services() {
  const { tr, L } = useI18n();
  const { categories, services, isLoading } = useCatalog();
  usePageTitle(tr('كل الخدمات', 'All services'));

  return (
    <>
      <PageHero
        title={tr('كل الخدمات', 'All services')}
        subtitle={tr(`${services.length || ''} ${arCount(services.length, 'خدمة', 'خدمات')} في ${categories.length || ''} ${arCount(categories.length, 'قسم', 'أقسام')}. اختر الخدمة وتشوف الشركات اللي تقدمها وأسعارها وتقييماتها.`, `${services.length} ${services.length === 1 ? 'service' : 'services'} in ${categories.length} ${categories.length === 1 ? 'category' : 'categories'}. Pick one to compare providers, prices and reviews.`)}
      >
        <nav className="no-scrollbar -mx-4 mt-7 flex gap-2 overflow-x-auto px-4 pb-1 lg:hidden" aria-label={tr('الأقسام', 'Categories')}>
          {categories.map((cat) => (
            <a key={cat.id} href={`#cat-${cat.id}`} className="hero-chip">
              <Icon name={cat.icon} className="size-4 text-brand-600" /> {L(cat)}
            </a>
          ))}
        </nav>
      </PageHero>

      {isLoading ? (
        <PageLoader />
      ) : (
        <div className="container-page grid gap-10 py-12 lg:grid-cols-[230px_minmax(0,1fr)]">
          <CategoryNav categories={categories} />

          <CategorySections categories={categories} />
        </div>
      )}
    </>
  );
}

/** القائمة الجانبية: تتابع القسم الظاهر لحالها — تغيّر القسم يعيد رسمها هي بس، مو كل البطاقات (كان يقطّع التمرير) */
function CategoryNav({ categories }) {
  const { tr, L } = useI18n();
  const ids = categories.map((c) => `cat-${c.id}`);
  const active = useActiveSection(ids);
  return (
    <nav className="sticky top-24 hidden self-start lg:block" aria-label={tr('الأقسام', 'Categories')}>
      <ul className="space-y-0.5 border-s border-[var(--line)]">
        {categories.map((cat) => {
          const on = active === `cat-${cat.id}`;
          return (
            <li key={cat.id}>
              <a href={`#cat-${cat.id}`} aria-current={on ? 'true' : undefined} className={cx('-ms-px flex items-center gap-2.5 border-s-2 py-2 ps-4 text-[0.9375rem] transition', on ? 'border-brand-600 font-bold text-brand-800' : 'border-transparent text-slate-600 hover:text-slate-900')}>
                <Icon name={cat.icon} className={cx('size-4 shrink-0', on ? 'text-brand-600' : 'text-slate-400')} />
                <span className="flex-1">{L(cat)}</span>
                <span className="text-xs tabular-nums text-slate-500">{cat.services.length}</span>
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** كل الأقسام والبطاقات (~150 بطاقة): ما تنرسم من جديد مع التمرير */
const CategorySections = memo(function CategorySections({ categories }) {
  const { tr, L } = useI18n();
  return (
    <div className="space-y-16">
      {categories.map((cat) => (
        <section key={cat.id} id={`cat-${cat.id}`} aria-labelledby={`cat-h-${cat.id}`} className="scroll-mt-28" data-reveal>
          <div className="mb-5 flex flex-wrap items-center gap-3">
            <span className="flex size-11 items-center justify-center rounded-[13px] bg-brand-600 text-white">
              <Icon name={cat.icon} className="size-5" />
            </span>
            <div>
              <h2 id={`cat-h-${cat.id}`} className="text-xl font-bold sm:text-2xl">{L(cat)}</h2>
              <p className="text-sm text-slate-500">{countLabel(cat.services.length, tr)}</p>
            </div>
            <Link to={`/search?category=${cat.slug}`} className="link ms-auto text-sm">{tr('كل شركات هذا القسم', 'All companies in this category')}</Link>
          </div>
          <div className="reveal-items grid grid-cols-2 gap-3 sm:grid-cols-3">
            {cat.services.map((s, i) => (
              <div key={s.id} style={{ '--i': i % 3 }}>
                <ServiceTile service={s} to={`/services/${s.slug}`} hint={typesHint(s, L, tr)} />
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
});
