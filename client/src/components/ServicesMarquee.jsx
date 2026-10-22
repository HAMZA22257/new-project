import { Link } from 'react-router-dom';
import Icon from './Icon.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useCatalog } from '../lib/catalog.js';

/** شريط يمر بكل الخدمات باستمرار (يتوقف عند المرور عليه) — النسخة الثانية للتكرار السلس فقط ومخفية عن قارئ الشاشة */
export default function ServicesMarquee() {
  const { tr, L } = useI18n();
  const { services } = useCatalog();
  if (!services.length) return null;

  const list = (copy) => (
    <ul aria-hidden={copy || undefined}>
      {services.map((s) => (
        <li key={s.id}>
          <Link
            to={`/services/${s.slug}`}
            tabIndex={copy ? -1 : undefined}
            className="inline-flex items-center gap-2 whitespace-nowrap rounded-full border border-slate-200 bg-white px-4 py-2 text-[15px] font-semibold text-slate-700 transition hover:border-brand-300 hover:text-brand-700"
          >
            <Icon name={s.icon} className="size-4.5 text-brand-600" /> {L(s)}
          </Link>
        </li>
      ))}
    </ul>
  );

  return (
    <section className="border-b border-slate-200 bg-white py-4" aria-label={tr('كل الخدمات', 'All services')}>
      <div className="marquee">
        <div className="marquee-track">
          {list(false)}
          {list(true)}
        </div>
      </div>
    </section>
  );
}
