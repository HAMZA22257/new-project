import { Fragment, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, Check, Clock, Lightbulb, Link2, MessageCircle } from 'lucide-react';
import PageHero from '../components/PageHero.jsx';
import Icon from '../components/Icon.jsx';
import { Button, EmptyState, PageLoader, Pagination, cx } from '../components/ui.jsx';
import NotFound from './NotFound.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useCatalog } from '../lib/catalog.js';
import { useToast } from '../lib/toast.jsx';
import { get, toQuery } from '../lib/api.js';
import { formatDate, readTime } from '../lib/format.js';
import { usePageTitle } from '../lib/usePageTitle.js';

/** نص المقال: "## " عنوان فرعي، "- " عنصر قائمة، وباقي الأسطر فقرات — يُعرض كنص فقط (بدون HTML) */
export function ArticleBody({ text }) {
  const blocks = [];
  for (const raw of String(text || '').split('\n')) {
    const line = raw.trim();
    const last = blocks[blocks.length - 1];
    if (!line) blocks.push({ type: 'gap' });
    else if (line.startsWith('## ')) blocks.push({ type: 'h', text: line.slice(3) });
    else if (/^[-•]\s/.test(line)) {
      if (last?.type === 'ul') last.items.push(line.slice(2));
      else blocks.push({ type: 'ul', items: [line.slice(2)] });
    } else if (last?.type === 'p') last.text += ` ${line}`;
    else blocks.push({ type: 'p', text: line });
  }
  return (
    <div className="space-y-4 text-[1.0625rem] leading-8 text-slate-700">
      {blocks.map((b, i) => (
        <Fragment key={i}>
          {b.type === 'h' && <h2 className="pt-3 text-xl font-bold text-ink-700">{b.text}</h2>}
          {b.type === 'p' && <p>{b.text}</p>}
          {b.type === 'ul' && (
            <ul className="space-y-2.5">
              {b.items.map((it, j) => (
                <li key={j} className="flex gap-3">
                  <span className="mt-2 flex size-5 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-600"><Check className="size-3.5" /></span>
                  <span>{it}</span>
                </li>
              ))}
            </ul>
          )}
        </Fragment>
      ))}
    </div>
  );
}

function ArticleCard({ a }) {
  const { L, locale, isAr } = useI18n();
  return (
    <Link to={`/tips/${a.slug}`} className="group flex flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white transition hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-lg">
      <div className="relative aspect-[16/9] overflow-hidden bg-[linear-gradient(135deg,var(--night),var(--color-brand-600))]">
        {a.cover ? (
          <img src={a.cover} alt="" loading="lazy" className="size-full object-cover transition duration-500 group-hover:scale-105" />
        ) : (
          <span className="absolute inset-0 flex items-center justify-center text-white/90">
            <span className="flex size-16 items-center justify-center rounded-2xl bg-white/10 ring-1 ring-white/20">
              {a.service ? <Icon name={a.service.icon} className="size-8" /> : <Lightbulb className="size-8" />}
            </span>
          </span>
        )}
        {a.service && <span className="absolute start-3 top-3 rounded-full bg-white/90 px-2.5 py-1 text-xs font-semibold text-ink-700">{L(a.service)}</span>}
      </div>
      <div className="flex flex-1 flex-col p-5">
        <h2 className="text-lg font-bold leading-snug group-hover:text-brand-700">{L(a, 'title')}</h2>
        {L(a, 'excerpt') && <p className="mt-2 line-clamp-3 text-slate-600">{L(a, 'excerpt')}</p>}
        <p className="mt-auto flex items-center gap-3 pt-4 text-sm text-slate-500">
          <span className="flex items-center gap-1"><Clock className="size-3.5" />{readTime(a.readMinutes, isAr)}</span>
          <span>{formatDate(a.publishedAt, locale)}</span>
        </p>
      </div>
    </Link>
  );
}

export default function Tips() {
  const { tr } = useI18n();
  usePageTitle(tr('نصائح فزعة', 'Fazaa tips'));
  const [page, setPage] = useState(1);
  const { data, isLoading } = useQuery({
    queryKey: ['articles', page],
    queryFn: () => get(`/articles${toQuery({ page })}`),
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <PageHero
        title={tr('نصائح فزعة', 'Fazaa tips')}
        subtitle={tr('نصائح قصيرة ومفيدة عن البيت والسيارة والصيانة، وكيف تختار الشركة المناسبة وتتفادى المفاجآت.', 'Short, useful tips about your home, car and maintenance — and how to pick the right company.')}
      />
      <div className="container-page py-10">
        {isLoading ? (
          <PageLoader />
        ) : data?.articles.length ? (
          <>
            <div className="reveal-items grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {data.articles.map((a) => <ArticleCard key={a.id} a={a} />)}
            </div>
            <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onChange={setPage} />
          </>
        ) : (
          <EmptyState icon={Lightbulb} title={tr('ما فيه نصائح للحين', 'No tips yet')} description={tr('نجهّز مقالات جديدة قريب.', 'New articles are on the way.')} />
        )}
      </div>
    </>
  );
}

export function TipArticle() {
  const { cities } = useCatalog();
  const { slug } = useParams();
  const { tr, L, locale, isAr, isRtl } = useI18n();
  const toast = useToast();
  const { data, isLoading, error } = useQuery({ queryKey: ['article', slug], queryFn: () => get(`/articles/${slug}`) });
  const a = data?.article;
  usePageTitle(a ? L(a, 'title') : null);
  const Back = isRtl ? ArrowRight : ArrowLeft;

  if (isLoading) return <PageLoader />;
  if (error || !a) return <NotFound />;

  const url = typeof window !== 'undefined' ? window.location.href : '';
  const title = L(a, 'title');
  async function copyLink() {
    try {
      await navigator.clipboard.writeText(url);
      toast.success(tr('نسخنا الرابط', 'Link copied'));
    } catch {
      toast.error(tr('ما قدرنا ننسخ', 'Could not copy'));
    }
  }

  return (
    <>
      <PageHero title={title} subtitle={L(a, 'excerpt') || null}>
        <div className="animate-rise mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-slate-500" style={{ '--delay': '140ms' }}>
          <Link to="/tips" className="flex items-center gap-1 font-semibold text-brand-700 hover:underline"><Back className="size-4" />{tr('نصائح فزعة', 'Fazaa tips')}</Link>
          {a.service && <Link to={`/services/${a.service.slug}`} className="flex items-center gap-1.5 hover:text-brand-700"><Icon name={a.service.icon} className="size-4" />{L(a.service)}</Link>}
          <span className="flex items-center gap-1"><Clock className="size-4" />{readTime(a.readMinutes, isAr)}</span>
          <span>{formatDate(a.publishedAt, locale)}</span>
        </div>
      </PageHero>

      <div className="container-page grid gap-8 py-10 lg:grid-cols-[minmax(0,1fr)_300px]">
        <article className="min-w-0">
          {a.cover && <img src={a.cover} alt="" className="mb-8 aspect-[16/9] w-full rounded-3xl object-cover" />}
          <ArticleBody text={L(a, 'body')} />
          <div className="mt-10 flex flex-wrap items-center gap-2 border-t border-slate-200 pt-6">
            <span className="me-1 text-sm font-semibold text-slate-600">{tr('شارك النصيحة:', 'Share:')}</span>
            <Button size="sm" variant="secondary" href={`https://wa.me/?text=${encodeURIComponent(`${title}\n${url}`)}`} target="_blank" rel="noopener noreferrer">
              <MessageCircle className="size-4" /> {tr('واتساب', 'WhatsApp')}
            </Button>
            <Button size="sm" variant="secondary" onClick={copyLink}><Link2 className="size-4" /> {tr('انسخ الرابط', 'Copy link')}</Button>
          </div>
        </article>

        <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
          <div className="night rounded-3xl p-6">
            <p className="text-lg font-bold">{a.service ? tr(`تحتاج ${L(a.service)}؟`, `Need ${L(a.service)}?`) : tr('تبي شركة موثوقة؟', 'Need a trusted company?')}</p>
            <p className="mt-2 text-white/75">{tr('قارن الشركات الموثّقة في مدينتك واطلب عروض أسعار.', 'Compare verified companies in your city and request quotes.')}</p>
            <Button variant="white" className="mt-4 w-full" to={a.service ? `/services/${a.service.slug}` : '/services'}>
              {a.service ? tr(`شركات ${L(a.service)}`, `${L(a.service)} companies`) : tr('تصفّح الخدمات', 'Browse services')}
            </Button>
          </div>
        </aside>
      </div>

      {a.service && cities.length > 0 && (
        <section className="container-page pb-6" aria-label={tr('الخدمة في مدينتك', 'This service in your city')}>
          <h2 className="mb-3 text-lg font-bold">{tr(`${L(a.service)} في مدينتك`, `${L(a.service)} in your city`)}</h2>
          <ul className="flex flex-wrap gap-2">
            {cities.slice(0, 8).map((c) => (
              <li key={c.id}>
                <Link to={`/services/${a.service.slug}/${c.slug}`} className="chip">{tr(`${L(a.service)} في ${L(c)}`, `${L(a.service)} in ${L(c)}`)}</Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {data.related.length > 0 && (
        <section className="border-t border-slate-200 bg-white/60">
          <div className="container-page py-10">
            <h2 className="mb-5 text-xl font-bold">{tr('نصائح ثانية', 'More tips')}</h2>
            <div className={cx('grid gap-5 sm:grid-cols-2 lg:grid-cols-3')}>
              {data.related.map((r) => <ArticleCard key={r.id} a={r} />)}
            </div>
          </div>
        </section>
      )}
    </>
  );
}
