import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useI18n } from '../lib/i18n.jsx';

/** خريطة صغيرة لموقع شركة واحدة (OpenStreetMap) — تُحمّل فقط عند فتح صفحة شركة لها موقع */
export default function LocationMap({ lat, lng, label, className }) {
  const { tr } = useI18n();
  const box = useRef(null);

  useEffect(() => {
    const map = L.map(box.current, { scrollWheelZoom: false, zoomControl: false, attributionControl: true, dragging: !L.Browser.mobile }).setView([lat, lng], 14);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>',
    }).addTo(map);
    L.marker([lat, lng], { icon: L.divIcon({ className: 'fazaa-pin', html: '<span></span>', iconSize: [30, 30], iconAnchor: [15, 30] }), title: label || '' }).addTo(map);
    return () => map.remove();
  }, [lat, lng, label]);

  return <div ref={box} className={className} role="img" aria-label={tr('موقع الشركة على الخريطة', 'Company location on the map')} />;
}
