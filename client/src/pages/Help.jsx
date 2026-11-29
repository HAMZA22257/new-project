import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, MessageCircleQuestion, Search, MessageCircle } from 'lucide-react';
import PageHero from '../components/PageHero.jsx';
import { CATEGORY_ICONS } from '../components/Assistant.jsx';
import { Button, PageLoader, cx } from '../components/ui.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { get, toQuery } from '../lib/api.js';
import { openAssistant } from '../lib/assistant.js';
import { usePageTitle } from '../lib/usePageTitle.js';
import { useHideBusiness } from '../lib/auth.jsx';

/** سؤال وجواب (يفتح ويقفل) */
function Item({ it, open, onToggle }) {
  return (
    <li className="rounded-2xl ring-1 ring-[var(--line)]">
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex w-full items-center gap-3 px-4 py-3 text-start font-semibold">
        <span className="flex-1">{it.q}</span>
        <ChevronDown className={cx('size-4.5 shrink-0 text-slate-400 transition', open && 'rotate-180')} aria-hidden="true" />
      </button>
      {open && (
        <div className="border-t border-[var(--line)] px-4 py-3">
          <p className="leading-8 text-slate-700">{it.a}</p>
          {it.links?.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-2">
              {it.links.map((l) => <Link key={l.to} to={l.to} className="rounded-full bg-brand-50 px-3 py-1.5 text-sm font-semibold text-brand-800 ring-1 ring-brand-100 hover:bg-brand-100">{l.label}</Link>)}
            </div>
          )}
        </div>
      )}
    </li>
  );
}

/** مركز المساعدة: ابحث بأي كلام، أو تصفّح كل المواضيع — ولو ما لقيت، اسأل المساعد */
export default function HelpPage() {
  const { tr, locale } = useI18n();
  usePageTitle(tr('مركز المساعدة', 'Help center'));
  const lang = locale === 'en' ? 'en' : 'ar';
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  const [open, setOpen] = useState(null);
  const [cat, setCat] = useState(null);
  const customer = useHideBusiness();
  useEffect(() => {
    const id = setTimeout(() => setDebounced(q.trim()), 250);
    return () => clearTimeout(id);
  }, [q]);
  const { data } = useQuery({ queryKey: ['help-topics', lang], queryFn: () => get(`/assistant/topics?lang=${lang}`), staleTime: 5 * 60_000 });
  const { data: found, isFetching } = useQuery({
    queryKey: ['help-search', lang, debounced],
    queryFn: () => get(`/assistant/search${toQuery({ q: debounced, lang })}`),
    enabled: debounced.length >= 2,
  });
  if (!data) return <PageLoader />;
  // العميل: بدون قسم الشركات ومواضيع الشركات والفنيين (الباقات والعمولة والمستحقات)
  const categories = customer
    ? data.categories
        .filter((c) => c.id !== 'business')
        .map((c) => ({ ...c, topics: c.topics.filter((tp) => tp.aud !== 'company' && tp.aud !== 'staff') }))
        .filter((c) => c.topics.length)
    : data.categories;
  const shown = cat ? categories.filter((c) => c.id === cat) : categories;
  return (
    <>
      <PageHero title={tr('مركز المساعدة', 'Help center')} subtitle={customer ? tr('اكتب سؤالك بأي كلام — «كيف أسترجع فلوسي؟»، «الفني ما جا»، «متى يوصل الفني؟» — وتلقى الجواب على طول.', 'Type your question any way you like and get the answer right away.') : tr('اكتب سؤالك بأي كلام — «كيف أسترجع فلوسي؟»، «الفني ما جا»، «كم العمولة؟» — وتلقى الجواب على طول.', 'Type your question any way you like and get the answer right away.')}>
        <form className="mt-5 max-w-2xl" onSubmit={(e) => { e.preventDefault(); if (debounced) openAssistant(debounced); }}>
          <label htmlFor="help-q" className="sr-only">{tr('ابحث في المساعدة', 'Search help')}</label>
          <div className="relative">
            <Search className="pointer-events-none absolute start-4 top-1/2 size-5 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input id="help-q" value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr('وش سؤالك؟', 'What’s your question?')} className="input h-14 w-full rounded-full ps-12 text-lg" autoComplete="off" />
          </div>
        </form>
      </PageHero>
      <div className="container-page space-y-8 py-8">
        {debounced.length >= 2 && (
          <section className="space-y-3">
            <h2 className="text-lg font-bold">{tr('نتائج البحث', 'Results')}</h2>
            {isFetching && !found ? <PageLoader /> : found?.results.length ? (
              <ul className="space-y-2">{found.results.map((it) => <Item key={it.id} it={it} open={open === `s-${it.id}`} onToggle={() => setOpen(open === `s-${it.id}` ? null : `s-${it.id}`)} />)}</ul>
            ) : (
              <p className="text-slate-600">{tr('ما لقينا موضوع قريب — اسأل المساعد، هو يفهم أكثر 👇', 'No close topic — ask the assistant 👇')}</p>
            )}
            <Button variant="secondary" onClick={() => openAssistant(debounced)}><MessageCircle className="size-4.5" /> {tr('اسأل المساعد بنفس السؤال', 'Ask the assistant this')}</Button>
          </section>
        )}
        <section>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setCat(null)} className={cx('rounded-full px-4 py-2 text-sm font-semibold ring-1 transition', !cat ? 'bg-brand-600 text-white ring-brand-600' : 'ring-[var(--line)] hover:ring-brand-300')}>{tr('الكل', 'All')}</button>
            {categories.map((c) => {
              const IconC = CATEGORY_ICONS[c.icon] || MessageCircle;
              return (
                <button key={c.id} type="button" onClick={() => setCat(c.id)} className={cx('inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold ring-1 transition', cat === c.id ? 'bg-brand-600 text-white ring-brand-600' : 'ring-[var(--line)] hover:ring-brand-300')}>
                  <IconC className="size-4" aria-hidden="true" /> {c.label}
                </button>
              );
            })}
          </div>
        </section>
        {shown.map((c) => (
          <section key={c.id} className="space-y-3">
            <h2 className="text-xl font-extrabold">{c.label}</h2>
            <ul className="space-y-2">{c.topics.map((it) => <Item key={it.id} it={it} open={open === it.id} onToggle={() => setOpen(open === it.id ? null : it.id)} />)}</ul>
          </section>
        ))}
        <section className="panel flex flex-wrap items-center justify-between gap-4 p-5">
          <p className="flex items-center gap-2 font-bold"><MessageCircleQuestion className="size-5 text-brand-600" /> {tr('ما لقيت جوابك؟', 'Didn’t find your answer?')}</p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => openAssistant('')}><MessageCircle className="size-4.5" /> {tr('اسأل مساعد فزعة', 'Ask the assistant')}</Button>
            <Button variant="secondary" to="/account/support">{tr('كلّم الدعم', 'Contact support')}</Button>
          </div>
        </section>
      </div>
    </>
  );
}
