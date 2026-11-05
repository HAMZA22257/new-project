import { useMemo, useRef, useState } from 'react';
import { lastCity, saveLastCity } from '../lib/lastCity.js';
import { useNavigate } from 'react-router-dom';
import { Search, MapPin, LocateFixed, Loader2, Map, Wallet, Mic, History } from 'lucide-react';
import { useI18n } from '../lib/i18n.jsx';
import { useVoiceInput, understandSpeech } from '../lib/voice.js';
import { useCatalog, normalize, nearestCity } from '../lib/catalog.js';
import { useMyLocation } from '../lib/geo.js';
import { toQuery } from '../lib/api.js';
import { arCount } from '../lib/format.js';
import Icon from './Icon.jsx';
import { Picker, BudgetPicker } from './Picker.jsx';
import { cx } from './ui.jsx';

const fieldCls =
  'h-13 w-full rounded-full border border-transparent bg-slate-50 text-base text-slate-900 placeholder:text-slate-500 transition hover:border-[var(--line)] focus:border-brand-400 focus:bg-[var(--input-bg)] focus:outline-none focus:ring-4 focus:ring-brand-100 disabled:opacity-60';

/** البحث بالخدمة + المدينة + الحي + الميزانية (اختياري) */
// آخر عمليات البحث (في جهاز الزائر بس)
const RECENT_KEY = 'fazaa-recent-searches';
function recentSearches() {
  try {
    const list = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
    return Array.isArray(list) ? list.filter((x) => x && typeof x.text === 'string' && x.text) : [];
  } catch {
    return [];
  }
}
function rememberSearch(item) {
  if (!item.text) return;
  try {
    const list = recentSearches().filter((x) => !(x.text === item.text && x.city === item.city));
    localStorage.setItem(RECENT_KEY, JSON.stringify([item, ...list].slice(0, 6)));
  } catch {
    // التخزين مقفول
  }
}

export default function SearchBox({ initial = {}, variant = 'hero', slim = false }) {
  const { tr, L, isAr } = useI18n();
  const { services, cities, serviceBySlug, cityBySlug } = useCatalog();
  const navigate = useNavigate();
  const initService = initial.service ? serviceBySlug(initial.service) : null;
  const [text, setText] = useState(initial.q || (initService ? L(initService) : ''));
  const [serviceSlug, setServiceSlug] = useState(initial.service || null);
  // بحث جديد (الرئيسية): نبدأ بآخر مدينة اختارها. صفحة النتائج تاخذ مدينتها من الرابط
  const [city, setCity] = useState(() => initial.city || (Object.keys(initial).length ? '' : lastCity()));
  const [area, setArea] = useState(initial.area || '');
  const [budget, setBudget] = useState(initial.priceMax || '');
  // موقعي ← أقرب مدينة، والنتائج بالأقرب أولًا
  const { coords, locating, error: locError, locate, clear: clearCoords } = useMyLocation(({ lat, lng }) => {
    const c = nearestCity(cities, lat, lng);
    if (c) {
      setCity(c.slug);
      setArea('');
    }
  });
  const [open, setOpen] = useState(false);
  const [recent] = useState(recentSearches);
  const [active, setActive] = useState(-1);
  // أحدث قيمة للنص والمدينة (البحث بالصوت يرسل بعد ما تتحدث الحالة)
  const textRef = useRef(text);
  textRef.current = text;
  const cityRef = useRef(city);
  cityRef.current = city;
  const areaRef = useRef(area);
  areaRef.current = area;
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

  // البحث بالصوت: "أبي سباك في الرياض" ← الخدمة والمدينة وندوّر على طول
  const voice = useVoiceInput({
    lang: isAr ? 'ar-SA' : 'en-US',
    onText: (t) => {
      setText(t);
      setServiceSlug(null);
    },
    onEnd: (said) => {
      if (!said) return;
      const got = understandSpeech(said, { services, cities });
      const nextCity = got.city ? got.city.slug : city;
      if (got.city) {
        setCity(got.city.slug);
        setArea('');
      }
      if (got.service) {
        setText(L(got.service));
        setServiceSlug(got.service.slug);
        setTimeout(() => submit(null, { service: got.service.slug, text: L(got.service), city: nextCity }), 350);
      } else {
        setText(got.text);
        setOpen(true);
      }
    },
  });

  function submit(e, override) {
    e?.preventDefault();
    const text = override?.text ?? textRef.current;
    const city = override?.city ?? cityRef.current;
    const area = areaRef.current;
    let service = override?.service ?? serviceSlug;
    const t = normalize(text);
    if (service) {
      const s = serviceBySlug(service);
      if (!s || (normalize(s.nameAr) !== t && normalize(s.nameEn) !== t)) service = null;
    }
    if (!service && t) {
      const exact = services.find((s) => normalize(s.nameAr) === t || normalize(s.nameEn) === t);
      if (exact) service = exact.slug;
    }
    rememberSearch({ text: text.trim(), service: service || null, city: city || null });
    saveLastCity(city);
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
    <form onSubmit={submit} role="search" className={cx('w-full', hero && 'rounded-[32px] bg-white p-2.5 shadow-[var(--shadow-float)] ring-1 ring-[var(--line)] sm:p-3')}>
      <div className={cx('grid gap-2 md:grid-cols-[1.6fr_1fr_1fr_0.8fr_auto]', slim && 'max-md:grid-cols-[minmax(0,1fr)_auto]')}>
        <div className="relative">
          <label htmlFor="what" className="sr-only">{tr('وش تحتاج؟', 'What do you need?')}</label>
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
            placeholder={voice.listening ? tr('تكلّم الحين… مثلًا: أبي سباك', 'Speak now… e.g. I need a plumber') : tr('وش تحتاج؟ مثلًا: صيانة مكيفات', 'What do you need? e.g. AC repair')}
            className={cx(fieldCls, 'ps-11', voice.supported ? 'pe-12' : 'pe-3')}
            role="combobox"
            aria-expanded={open}
            aria-controls="what-list"
            aria-autocomplete="list"
          />
          {voice.supported && (
            <button
              type="button"
              onClick={voice.listening ? voice.stop : voice.start}
              aria-pressed={voice.listening}
              aria-label={voice.listening ? tr('وقّف التسجيل', 'Stop listening') : tr('دوّر بصوتك', 'Search by voice')}
              title={tr('دوّر بصوتك', 'Search by voice')}
              className={cx(
                'absolute end-2 top-1/2 flex size-9 -translate-y-1/2 items-center justify-center rounded-full transition',
                voice.listening ? 'mic-live bg-coral-600 text-white' : 'text-slate-500 hover:bg-brand-50 hover:text-brand-700'
              )}
            >
              <Mic className="size-5" />
            </button>
          )}
          {open && suggestions.length > 0 && (
            <ul id="what-list" role="listbox" className="picker-pop absolute inset-x-0 top-full z-40 mt-2 max-h-80 overflow-auto rounded-[24px] border border-[var(--line)] bg-[var(--surface)] p-2 shadow-[var(--shadow-float)]">
              {!normalize(text) && recent.length > 0 && (
                <li role="presentation" className="mb-1 border-b border-[var(--line)] pb-1">
                  <p className="px-3 pt-1 text-xs font-bold text-slate-500">{tr('آخر عمليات البحث', 'Recent searches')}</p>
                  {recent.map((x) => (
                    <button key={`${x.text}|${x.city}`} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { setText(x.text); setServiceSlug(x.service); if (x.city) setCity(x.city); setOpen(false); submit(null, { text: x.text, service: x.service, city: x.city || city }); }} className="flex w-full items-center gap-2 rounded-2xl px-3 py-2 text-start text-sm transition hover:bg-brand-50">
                      <History className="size-4 text-slate-400" /> {x.text}{x.city && cityBySlug(x.city) ? <span className="text-slate-500"> · {L(cityBySlug(x.city))}</span> : null}
                    </button>
                  ))}
                </li>
              )}
              {suggestions.map((s, i) => (
                <li key={s.id} role="option" aria-selected={i === active}>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => choose(s)}
                    className={cx('flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-start transition hover:bg-brand-50', i === active && 'bg-brand-50')}
                  >
                    <span className="flex size-9 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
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

        <div className={cx('contents', slim && 'max-md:hidden')}>
        <Picker
          label={tr('المدينة', 'City')}
          icon={MapPin}
          value={city}
          onChange={(v) => {
            setCity(v);
            setArea('');
            clearCoords();
          }}
          allLabel={tr('كل المدن', 'All cities')}
          searchable
          options={cities.map((c) => ({ value: c.slug, label: L(c), hint: c.areas?.length ? tr(`${c.areas.length} ${arCount(c.areas.length, 'حي', 'أحياء')}`, `${c.areas.length} districts`) : undefined }))}
          header={(close) => (
            <button
              type="button"
              onClick={() => {
                locate();
                close();
              }}
              className="flex w-full items-center gap-3 rounded-2xl bg-brand-50 px-3 py-2.5 text-start text-[15px] font-semibold text-brand-800 transition hover:bg-brand-100"
            >
              <span className="flex size-8 items-center justify-center rounded-xl bg-brand-500 text-white">
                {locating ? <Loader2 className="size-4.5 animate-spin" /> : <LocateFixed className="size-4.5" />}
              </span>
              {tr('استخدم موقعي (أقرب مدينة)', 'Use my location (nearest city)')}
            </button>
          )}
        />

        <Picker
          label={tr('الحي', 'District')}
          icon={Map}
          value={area}
          onChange={setArea}
          disabled={!areas.length}
          allLabel={tr('كل الأحياء', 'All districts')}
          placeholder={city ? tr('كل الأحياء', 'All districts') : tr('الحي (اختر المدينة أول)', 'District (pick a city first)')}
          searchable
          options={areas.map((a) => ({ value: a.slug, label: L(a) }))}
        />

        <BudgetPicker label={tr('الميزانية', 'Budget')} icon={Wallet} value={budget} onChange={setBudget} />
        </div>

        <button type="submit" className="flex h-13 shrink-0 items-center justify-center gap-2 rounded-full bg-brand-600 px-8 text-base font-bold text-white shadow-[0_12px_24px_-12px] shadow-brand-600/70 transition hover:bg-brand-700 active:scale-[0.98]">
          <Search className="size-5" aria-hidden="true" />
          {tr('دوّر', 'Search')}
        </button>
      </div>
      {(locError || coords) && (
        <p className={cx('px-2 pt-2 text-sm', locError ? 'text-red-600' : 'text-emerald-700')}>
          {locError || tr('حددنا موقعك — بنعرض لك الأقرب أول. موقعك ما ينحفظ وما نشاركه مع الشركات.', 'Got your location — showing the closest first. We never store or share it.')}
        </p>
      )}
    </form>
  );
}
