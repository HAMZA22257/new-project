import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useI18n } from '../lib/i18n.jsx';

// خريطة الشركات في صفحة البحث (OpenStreetMap). تُحمّل فقط عند فتح عرض الخريطة.
// محتوى النوافذ يُبنى بعناصر DOM و textContent (أسماء الشركات مدخلات مستخدمين — لا نضعها كـ HTML).
const SAUDI_CENTER = [24.2, 45.1];

/** إزاحة صغيرة ثابتة للمواقع التقريبية (مركز المدينة) حتى لا تتكدس الدبابيس فوق بعض */
function spread(c) {
  if (!c.map?.approx) return [c.map.lat, c.map.lng];
  const a = (c.id * 137.5 * Math.PI) / 180;
  const r = 0.01 + (c.id % 7) * 0.004;
  return [c.map.lat + Math.sin(a) * r, c.map.lng + Math.cos(a) * r];
}

export default function CompaniesMap({ companies }) {
  const { tr, isAr, isRtl } = useI18n();
  const navigate = useNavigate();
  const box = useRef(null);
  const map = useRef(null);
  const layer = useRef(null);

  useEffect(() => {
    map.current = L.map(box.current, { scrollWheelZoom: false, zoomControl: true }).setView(SAUDI_CENTER, 5);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>',
    }).addTo(map.current);
    layer.current = L.layerGroup().addTo(map.current);
    return () => {
      map.current?.remove();
      map.current = null;
    };
  }, []);

  useEffect(() => {
    if (!map.current) return;
    layer.current.clearLayers();
    const points = [];
    for (const c of companies) {
      if (!c.map) continue;
      const pos = spread(c);
      points.push(pos);
      const icon = L.divIcon({
        className: c.map.approx ? 'fazaa-pin fazaa-pin-approx' : 'fazaa-pin',
        html: '<span></span>',
        iconSize: [30, 30],
        iconAnchor: [15, 30],
        popupAnchor: [0, -28],
      });
      const popup = document.createElement('div');
      popup.dir = isRtl ? 'rtl' : 'ltr';
      popup.className = 'fazaa-popup';
      const name = document.createElement('a');
      name.href = `/companies/${c.slug}`;
      name.textContent = c.name;
      name.addEventListener('click', (e) => {
        e.preventDefault();
        navigate(`/companies/${c.slug}`);
      });
      popup.append(name);
      const meta = document.createElement('p');
      meta.textContent = c.ratingCount > 0 ? `★ ${c.rating} (${c.ratingCount})` : tr('ما فيه تقييمات للحين', 'No reviews yet');
      popup.append(meta);
      if (c.map.approx) {
        const note = document.createElement('p');
        note.className = 'fazaa-popup-note';
        note.textContent = tr('موقع تقريبي (وسط المدينة)', 'Approximate location (city center)');
        popup.append(note);
      }
      L.marker(pos, { icon, title: c.name, keyboard: true }).bindPopup(popup).addTo(layer.current);
    }
    if (points.length === 1) map.current.setView(points[0], 13);
    else if (points.length > 1) map.current.fitBounds(points, { padding: [40, 40], maxZoom: 14 });
    else map.current.setView(SAUDI_CENTER, 5);
  }, [companies, isAr, tr, navigate]);

  return (
    <div className="overflow-hidden rounded-xl ring-1 ring-slate-200">
      <div ref={box} dir="ltr" className="fazaa-map relative z-0 h-[380px] w-full sm:h-[440px]" role="region" aria-label={tr('خريطة الشركات', 'Companies map')} />
    </div>
  );
}
