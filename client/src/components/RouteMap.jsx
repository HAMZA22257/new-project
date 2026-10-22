import { useEffect, useRef } from 'react';
import { MapPin } from 'lucide-react';
import Icon from './Icon.jsx';
import { useI18n } from '../lib/i18n.jsx';

/*
  خريطة الطرق في واجهة الرئيسية (رسم توضيحي — ليست بيانات حقيقية):
  شوارع وأحياء، دبوس "موقعك" في المنتصف، وخدمات حولك تنطلق نحوك واحدة تلو الأخرى = معنى "فزعة".
  الإحداثيات بمقاس 480×440 (viewBox) والعناصر فوقها بالنسبة المئوية، فتتمدد الخريطة مع أي عرض.
  الحركة تتوقف تلقائيًا عندما تخرج الخريطة من الشاشة (توفير للجهاز أثناء التمرير).
*/
const W = 480;
const H = 440;
const CENTER = [240, 230];

const MAIN = ['M0 100H480', 'M0 230H480', 'M0 360H480', 'M110 0V440', 'M240 0V440', 'M370 0V440'];
const MINOR = ['M0 165H480', 'M0 295H480', 'M175 0V440', 'M305 0V440', 'M45 0V440', 'M435 0V440'];
const RING = 'M-20 420C90 330 210 410 320 330S470 250 500 280';

// كل شركة: موضعها على الخريطة ومسار طريقها حتى موقعك
const NODES = [
  { at: [150, 100], d: 'M150 100H240V212' },
  { at: [370, 128], d: 'M370 128V230H258' },
  { at: [400, 295], d: 'M400 295H305V230H258' },
  { at: [110, 300], d: 'M110 300V230H222' },
  { at: [240, 380], d: 'M240 380V248' },
];

// أحياء للزينة (من المدينة الأولى في القائمة إن وُجدت)
const LABEL_SPOTS = [[70, 62], [320, 58], [428, 196], [62, 200], [176, 330], [395, 410], [80, 410]];
const FALLBACK_AREAS = [['العليا', 'Al Olaya'], ['الملقا', 'Al Malqa'], ['النرجس', 'An Narjis'], ['الياسمين', 'Al Yasmin'], ['حطين', 'Hittin'], ['الربيع', 'Ar Rabi'], ['الصحافة', 'As Sahafah']];

const pct = ([x, y]) => ({ left: `${(x / W) * 100}%`, top: `${(y / H) * 100}%` });

export default function RouteMap({ services = [], city }) {
  const { tr, L, isAr } = useI18n();
  const ref = useRef(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return undefined;
    const io = new IntersectionObserver(([e]) => el.classList.toggle('is-paused', !e.isIntersecting), { threshold: 0.05 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const areas = (city?.areas?.length >= LABEL_SPOTS.length ? city.areas.map((a) => L(a)) : FALLBACK_AREAS.map(([ar, en]) => (isAr ? ar : en))).slice(0, LABEL_SPOTS.length);
  const nodes = NODES.slice(0, Math.max(0, Math.min(NODES.length, services.length)));

  return (
    <div ref={ref} className="routemap" aria-hidden="true">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice">
        {/* مربعات المباني بين الشوارع */}
        {[45, 110, 175, 240, 305, 370].map((x, i) =>
          [100, 165, 230, 295, 360].map((y, j) => ((i + j) % 3 === 0 ? null : <rect key={`${x}-${y}`} className="rm-block" x={x + 10} y={y + 10} width={45} height={45} rx={8} />))
        )}
        {MINOR.map((d) => <path key={d} d={d} className="rm-street" strokeWidth={6} />)}
        {MAIN.map((d) => <path key={d} d={d} className="rm-street" strokeWidth={13} />)}
        <path d={RING} className="rm-street" strokeWidth={10} />
        {areas.map((name, i) => (
          <text key={name + i} x={LABEL_SPOTS[i][0]} y={LABEL_SPOTS[i][1]} className="rm-district" textAnchor="middle" direction={isAr ? 'rtl' : 'ltr'}>
            {name}
          </text>
        ))}
        {nodes.map((n, r) => (
          <g key={n.d} style={{ '--r': r }}>
            <path d={n.d} pathLength="1" className="rm-route" />
            <path d={n.d} pathLength="1" className="rm-comet" />
          </g>
        ))}
      </svg>

      {nodes.map((n, r) => {
        const s = services[r];
        return (
          <span key={s.slug} className="rm-node" style={{ ...pct(n.at), '--r': r }}>
            <span><Icon name={s.icon} className="size-4" /></span>
            {L(s)}
          </span>
        );
      })}

      <span className="rm-pin" style={pct(CENTER)}>
        <span className="rm-pin-dot" />
        <span className="rm-pin-label">{tr('موقعك', 'You')}</span>
      </span>

      {city && (
        <span className="absolute end-4 top-4 inline-flex items-center gap-1.5 rounded-full bg-[var(--surface)] px-3 py-1 text-xs font-bold text-slate-700 ring-1 ring-[var(--line)]">
          <MapPin className="size-3.5 text-brand-600" /> {L(city)}
        </span>
      )}
    </div>
  );
}
