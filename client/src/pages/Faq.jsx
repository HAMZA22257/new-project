import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, MessageCircle, Users, Building2, HelpCircle } from 'lucide-react';
import { Button, EmptyState, cx } from '../components/ui.jsx';
import PageHero from '../components/PageHero.jsx';
import FaqItem from '../components/FaqItem.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useSite } from '../lib/site.jsx';
import { normalize } from '../lib/catalog.js';
import { whatsappHref } from '../lib/format.js';
import { usePageTitle } from '../lib/usePageTitle.js';
import { useHideBusiness } from '../lib/auth.jsx';

export default function Faq() {
  const { tr, isAr } = useI18n();
  const { faq, contact } = useSite();
  // العميل المسجّل يشوف أسئلة العملاء بس (أسئلة الشركات عن الباقات والاشتراكات ما تخصه)
  const customer = useHideBusiness();
  const [picked, setAudience] = useState('customers');
  const audience = customer ? 'customers' : picked;
  const [query, setQuery] = useState('');
  usePageTitle(tr('الأسئلة الشائعة', 'FAQ'));

  const items = useMemo(() => {
    const list = (faq?.items || [])
      .map((it) => ({ ...it, q: isAr ? it.qAr : it.qEn || it.qAr, a: isAr ? it.aAr : it.aEn || it.aAr }))
      .filter((it) => it.q && it.a && (!customer || it.audience === 'customers'));
    const needle = normalize(query.trim());
    // البحث يشمل الفئتين؛ بدون بحث نعرض الفئة المختارة فقط
    if (needle) return list.filter((it) => normalize(`${it.q} ${it.a}`).includes(needle));
    return list.filter((it) => it.audience === audience);
  }, [faq, isAr, audience, query, customer]);

  const tabs = [
    ['customers', tr('للعملاء', 'For customers'), Users],
    ['companies', tr('للشركات', 'For businesses'), Building2],
  ];

  return (
    <>
      <PageHero
        title={tr('الأسئلة الشائعة', 'Frequently asked questions')}
        subtitle={customer ? tr('إجابات سريعة عن الطلبات والدفع والمواعيد وحسابك.', 'Quick answers about requests, payments, appointments and your account.') : tr('إجابات سريعة لأكثر الأسئلة اللي توصلنا من العملاء والشركات.', 'Quick answers to the questions customers and businesses ask us most.')}
      >
        <label className="animate-rise relative mt-6 block max-w-xl" style={{ '--delay': '140ms' }}>
          <span className="sr-only">{tr('دوّر في الأسئلة', 'Search the questions')}</span>
          <Search className="pointer-events-none absolute start-3.5 top-1/2 size-5 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input className="input h-12 ps-11 shadow-[var(--shadow-card)]" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={tr('دوّر في الأسئلة...', 'Search the questions...')} />
        </label>
      </PageHero>

      <div className="container-page max-w-3xl py-10">
        {!query.trim() && !customer && (
          <div className="mb-6 flex gap-2" role="tablist" aria-label={tr('الفئة', 'Audience')}>
            {tabs.map(([key, label, IconC]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={audience === key}
                onClick={() => setAudience(key)}
                className={cx('inline-flex items-center gap-2 rounded-full px-4 py-2 text-[0.9375rem] font-semibold transition', audience === key ? 'bg-brand-600 text-white shadow-sm' : 'bg-white text-slate-700 ring-1 ring-slate-200 hover:ring-brand-300')}
              >
                <IconC className="size-4.5" aria-hidden="true" /> {label}
              </button>
            ))}
          </div>
        )}

        {items.length ? (
          <div key={`${audience}-${query ? 'q' : ''}`} className="page-enter space-y-3">
            {items.map((it, i) => <FaqItem key={`${it.audience}-${i}-${it.q}`} q={it.q} a={it.a} defaultOpen={i === 0 && !query} />)}
          </div>
        ) : (
          <EmptyState icon={HelpCircle} title={tr('ما فيه أسئلة مطابقة', 'No matching questions')} description={tr('جرّب كلمة ثانية، أو راسلنا على طول.', 'Try another word, or message us directly.')} />
        )}

        <div className="mt-10 flex flex-col items-start gap-4 rounded-2xl border border-slate-200 bg-white p-6 sm:flex-row sm:items-center">
          <div className="flex-1">
            <p className="text-lg font-bold text-ink-700">{tr('ما لقيت إجابتك؟', 'Didn’t find your answer?')}</p>
            <p className="text-slate-600">{tr('فريق فزعة يرد عليك بأسرع وقت.', 'The Fazaa team will get back to you quickly.')}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {contact?.whatsapp && (
              <Button variant="whatsapp" href={whatsappHref(contact.whatsapp)} target="_blank" rel="noopener noreferrer">
                <MessageCircle className="size-4.5" /> {tr('واتساب', 'WhatsApp')}
              </Button>
            )}
            <Button to="/contact">{tr('كلّمنا', 'Contact us')}</Button>
          </div>
        </div>
        <p className="mt-6 text-center text-sm text-slate-500">
          {tr('تعرّف أكثر على', 'Learn more about')} <Link to="/how-it-works" className="link">{tr('طريقة عمل فزعة', 'how Fazaa works')}</Link>
        </p>
      </div>
    </>
  );
}
