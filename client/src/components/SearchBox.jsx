import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, MapPin, LocateFixed, Loader2, Map, Wallet } from 'lucide-react';
import { useI18n } from '../lib/i18n.jsx';
import { useCatalog, normalize, nearestCity } from '../lib/catalog.js';
import { toQuery } from '../lib/api.js';
import Icon from './Icon.jsx';
import { cx } from './ui.jsx';

const fieldCls =
  'h-13 w-full rounded-xl border border-slate-200 bg-slate-50 text-base text-slate-900 placeholder:text-slate-500 focus:border-brand-500 focus:bg-white focus:outline-none focus:ring-4 focus:ring-brand-100 disabled:opacity-60';

/** البحث بالخدمة + المدينة + الحي + الميزانية (اختياري) */
export default function SearchBox({ initial = {}, variant = 'hero' }) {
  const { tr, L } = useI18n();
  const { services, cities, serviceBySlug, cityBySlug } = useCatalog();
  const navigate = useNavigate();
  const initService = initial.service ? serviceBySlug(initial.service) : null;
  const [text, setText] = useState(initial.q || (initService ? L(initService) : ''));
  const [serviceSlug, setServiceSlug] = useState(initial.service || null);
  const [city, setCity] = useState(initial.city || '');
  const [area, setArea] = useState(initial.area || '');
  const [budget, setBudget] = useState(initial.priceMax || '');
  const [coords, setCoords] = useState(null);
  const [locating, setLocating] = useState(false);
  const [locError, setLocError] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const areas = cityBySlug(city)?.areas || [];

  const suggestions = useMemo(() => {
    const n = normalize(text);
    if (!n) return services.slice(0, 8);
    return services
      .filter((s) => normalize(s.nameAr).includes(n) || normalize(s.nameEn).includes(n) || normalize(s.category.nameAr).includes(n))
      .slice(0, 8);
  }, [text, services]);

  function choose(s) {
    setText(L(s));
    setServiceSlug(s.slug);
    setOpen(false);
  }

  function useMyLocation() {
    setLocError('');
    if (!navigator.geolocation) return setLocError(tr('المتصفح لا يدعم تحديد الموقع', 'Location not supported'));
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        const c = nearestCity(cities, latitude, longitude);
        setCoords({ lat: latitude.toFixed(4), lng: longitude.toFixed(4) });
        if (c) {
          setCity(c.slug);
          setArea('');
        }
        setLocating(false);
      },
      () => {
        setLocating(false);
        setLocError(tr('لم نتمكن من تحديد موقعك. اختر المدينة يدويًا.', "Couldn't get your location. Pick a city instead."));
      },
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 300_000 }
    );
  }

  function submit(e) {
    e?.preventDefault();
    let service = serviceSlug;
    const t = normalize(text);
    if (service) {
      const s = serviceBySlug(service);
      if (!s || (normalize(s.nameAr) !== t && normalize(s.nameEn) !== t)) service = null;
    }
    if (!service && t) {
      const exact = services.find((s) => normalize(s.nameAr) === t || normalize(s.nameEn) === t);
      if (exact) service = exact.slug;
    }
    const max = Number(budget);
    navigate(
      `/search${toQuery({
        service: service || undefined,
        q: service ? undefined : text.trim() || undefined,
        city: city || undefined,
        area: city && area ? area : undefined,
        priceMax: budget !== '' && max > 0 ? Math.round(max) : undefined,
        lat: coords?.lat,
        lng: coords?.lng,
        sort: coords ? 'nearest' : undefined,
      })}`
    );
  }

  function onKeyDown(e) {
    if (!open || !suggestions.length) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((i) => (i + 1) % suggestions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => (i <= 0 ? suggestions.length - 1 : i - 1));
    } else if (e.key === 'Enter' && active >= 0) {
      e.preventDefault();
      choose(suggestions[active]);
    } else if (e.key === 'Escape') setOpen(false);
  }

  const hero = variant === 'hero';

  return (
    <form onSubmit={submit} role="search" className={cx('w-full', hero && 'rounded-2xl bg-white p-2.5 shadow-lift ring-1 ring-ink-100 sm:p-3')}>
      <div className="grid gap-2 md:grid-cols-[1.6fr_1fr_1fr_0.8fr_auto]">
        <div className="relative">
          <label htmlFor="what" className="sr-only">{tr('ماذا تحتاج؟', 'What do you need?')}</label>
          <Search className="pointer-events-none absolute start-3.5 top-1/2 size-5 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input
            id="what"
            value={text}
            autoComplete="off"
            onChange={(e) => {
              setText(e.target.value);
              setServiceSlug(null);
              setOpen(true);
              setActive(-1);
            }}
            onFocus={() => setOpen(true)}
            onBlur={() => setTimeout(() => setOpen(false), 150)}
            onKeyDown={onKeyDown}
            placeholder={tr('ماذا تحتاج؟ مثال: صيانة مكيفات', 'What do you need? e.g. AC repair')}
            className={cx(fieldCls, 'ps-11 pe-3')}
            role="combobox"
            aria-expanded={open}
            aria-controls="what-list"
            aria-autocomplete="list"
          />
          {open && suggestions.length > 0 && (
            <ul id="what-list" role="listbox" className="absolute inset-x-0 top-full z-20 mt-1.5 max-h-80 overflow-auto rounded-xl border border-slate-200 bg-white py-1.5 shadow-lg">
              {suggestions.map((s, i) => (
                <li key={s.id} role="option" aria-selected={i === active}>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => choose(s)}
                    className={cx('flex w-full items-center gap-3 px-3.5 py-2.5 text-start hover:bg-brand-50', i === active && 'bg-brand-50')}
                  >
                    <span className="flex size-8 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
                      <Icon name={s.icon} className="size-4.5" />
                    </span>
                    <span>
                      <span className="block font-medium text-slate-900">{L(s)}</span>
                      <span className="block text-xs text-slate-500">{L(s.category)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="relative">
          <label htmlFor="where" className="sr-only">{tr('المدينة', 'City')}</label>
          <MapPin className="pointer-events-none absolute start-3.5 top-1/2 size-5 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <select
            id="where"
            value={city}
            onChange={(e) => {
              setCity(e.target.value);
              setArea('');
              setCoords(null);
            }}
            className={cx(fieldCls, 'appearance-none ps-11 pe-12')}
          >
            <option value="">{tr('كل المدن', 'All cities')}</option>
            {cities.map((c) => (
              <option key={c.id} value={c.slug}>{L(c)}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={useMyLocation}
            className="absolute end-1.5 top-1/2 flex size-10 -translate-y-1/2 items-center justify-center rounded-lg text-brand-600 hover:bg-brand-50"
            title={tr('استخدم موقعي', 'Use my location')}
            aria-label={tr('استخدم موقعي', 'Use my location')}
          >
            {locating ? <Loader2 className="size-5 animate-spin" /> : <LocateFixed className={cx('size-5', coords && 'text-emerald-600')} />}
          </button>
        </div>

        <div className="relative">
          <label htmlFor="area" className="sr-only">{tr('الحي', 'District')}</label>
          <Map className="pointer-events-none absolute start-3.5 top-1/2 size-5 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <select id="area" value={area} onChange={(e) => setArea(e.target.value)} disabled={!areas.length} className={cx(fieldCls, 'appearance-none ps-11 pe-3')}>
            <option value="">{city && !areas.length ? tr('كل الأحياء', 'All districts') : tr('الحي (اختياري)', 'District (optional)')}</option>
            {areas.map((a) => (
              <option key={a.id} value={a.slug}>{L(a)}</option>
            ))}
          </select>
        </div>

        <div className="relative">
          <label htmlFor="budget" className="sr-only">{tr('الميزانية القصوى بالريال', 'Max budget in SAR')}</label>
          <Wallet className="pointer-events-none absolute start-3.5 top-1/2 size-5 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input
            id="budget"
            type="number"
            inputMode="numeric"
            min="1"
            step="1"
            value={budget}
            onChange={(e) => setBudget(e.target.value)}
            placeholder={tr('الميزانية (ريال)', 'Budget (SAR)')}
            className={cx(fieldCls, 'ps-11 pe-3')}
          />
        </div>

        <button type="submit" className="h-13 shrink-0 rounded-xl bg-brand-600 px-7 text-base font-bold text-white transition hover:bg-brand-700">
          {tr('ابحث', 'Search')}
        </button>
      </div>
      {(locError || coords) && (
        <p className={cx('px-2 pt-2 text-sm', locError ? 'text-red-600' : 'text-emerald-700')}>
          {locError || tr('تم تحديد موقعك — سنعرض الأقرب أولًا. موقعك لا يُحفظ ولا يُشارك مع الشركات.', "Location found — showing nearest first. It isn't stored or shared.")}
        </p>
      )}
    </form>
  );
}
