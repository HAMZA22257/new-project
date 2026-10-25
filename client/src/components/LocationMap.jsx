import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useI18n } from '../lib/i18n.jsx';

/** خريطة صغيرة لموقع واحد (OpenStreetMap): موقع شركة، أو الفني وهو في الطريق (الدبوس يتحرك مع كل تحديث) */
export default function LocationMap({ lat, lng, label, className, ariaLabel }) {
  const { tr } = useI18n();
  const box = useRef(null);
  const map = useRef(null);
  const pin = useRef(null);

  useEffect(() => {
    const m = L.map(box.current, { scrollWheelZoom: false, zoomControl: false, attributionControl: true, dragging: !L.Browser.mobile }).setView([lat, lng], 14);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>',
    }).addTo(m);
    pin.current = L.marker([lat, lng], { icon: L.divIcon({ className: 'fazaa-pin', html: '<span></span>', iconSize: [30, 30], iconAnchor: [15, 30] }), title: label || '' }).addTo(m);
    map.current = m;
    return () => {
      m.remove();
      map.current = null;
      pin.current = null;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    pin.current?.setLatLng([lat, lng]);
    map.current?.panTo([lat, lng]);
  }, [lat, lng]);

  return <div ref={box} className={className} role="img" aria-label={ariaLabel || tr('موقع الشركة على الخريطة', 'Company location on the map')} />;
}
