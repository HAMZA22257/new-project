import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { LocateFixed } from 'lucide-react';
import { Button, TextField } from './ui.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useMyLocation } from '../lib/geo.js';
import { mapsLink, parseMapsLink, SAUDI_BOUNDS } from '../lib/maps.js';

/**
 * اختيار الموقع: ضغطة على الخريطة (أو سحب الدبوس)، أو «موقعي الحالي»، أو لصق رابط من خرائط جوجل.
 * الخريطة نفسها OpenStreetMap لأن خريطة جوجل التفاعلية تحتاج مفتاح مدفوع.
 * الحدود = السعودية، فما يقدر يختار مكان يرفضه الخادم.
 */
export default function MapPicker({ value, center, onChange }) {
  const { tr } = useI18n();
  const box = useRef(null);
  const map = useRef(null);
  const pin = useRef(null);
  const changed = useRef(onChange);
  changed.current = onChange;
  const [link, setLink] = useState('');
  const [linkError, setLinkError] = useState('');
  const me = useMyLocation((found) => {
    const spot = parseMapsLink(`${found.lat},${found.lng}`);
    if (!spot) return setLinkError(tr('موقعك الحالي برا السعودية، اختر المكان على الخريطة', 'You are outside Saudi Arabia, pick the place on the map'));
    setLinkError('');
    changed.current(spot);
    map.current?.setView([spot.lat, spot.lng], 17);
  }, { precise: true });

  useEffect(() => {
    const start = value || center || { lat: 24.7136, lng: 46.6753 };
    const m = L.map(box.current, { maxBounds: SAUDI_BOUNDS, maxBoundsViscosity: 1, minZoom: 5 }).setView([start.lat, start.lng], value ? 17 : 12);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>',
    }).addTo(m);
    m.on('click', (e) => {
      const spot = parseMapsLink(`${e.latlng.lat.toFixed(6)},${e.latlng.lng.toFixed(6)}`);
      if (spot) changed.current(spot);
    });
    map.current = m;
    // النافذة تكبر بحركة: الخريطة تعيد حساب مقاسها أول ما يستقر
    const watch = typeof ResizeObserver === 'function' ? new ResizeObserver(() => m.invalidateSize()) : null;
    watch?.observe(box.current);
    return () => {
      watch?.disconnect();
      m.remove();
      map.current = null;
      pin.current = null;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // تغيّرت المدينة أو الحي ولسه ما اختار نقطة: الخريطة تروح لها
  useEffect(() => {
    if (!value && center) map.current?.setView([center.lat, center.lng], 13);
  }, [center?.lat, center?.lng]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    if (!value) {
      pin.current?.remove();
      pin.current = null;
      return;
    }
    if (!pin.current) {
      pin.current = L.marker([value.lat, value.lng], { draggable: true, icon: L.divIcon({ className: 'fazaa-pin', html: '<span></span>', iconSize: [30, 30], iconAnchor: [15, 30] }) }).addTo(m);
      pin.current.on('dragend', () => {
        const at = pin.current.getLatLng();
        const spot = parseMapsLink(`${at.lat.toFixed(6)},${at.lng.toFixed(6)}`);
        if (spot) changed.current(spot);
      });
    }
    pin.current.setLatLng([value.lat, value.lng]);
    if (!m.getBounds().contains([value.lat, value.lng])) m.panTo([value.lat, value.lng]);
  }, [value?.lat, value?.lng]); // eslint-disable-line react-hooks/exhaustive-deps

  function paste(text) {
    setLink(text);
    if (!text.trim()) return setLinkError('');
    const spot = parseMapsLink(text);
    if (!spot) return setLinkError(tr('ما لقينا إحداثيات في الرابط، انسخ الرابط الكامل من المتصفح أو دوس على المكان في الخريطة', 'No coordinates in that link, copy the full link or tap the place on the map'));
    setLinkError('');
    onChange(spot);
    map.current?.setView([spot.lat, spot.lng], 17);
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-600">{tr('دوس على مكانك في الخريطة وتقدر تسحب الدبوس', 'Tap your place on the map, you can drag the pin')}</p>
      <div ref={box} className="fazaa-map relative isolate h-64 w-full overflow-hidden rounded-2xl ring-1 ring-[var(--line)]" role="application" aria-label={tr('خريطة اختيار الموقع', 'Location picker map')} />
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="soft" size="sm" onClick={me.locate} loading={me.locating}><LocateFixed className="size-4" /> {tr('موقعي الحالي', 'My location')}</Button>
        {value && (
          <>
            <a href={mapsLink(value)} target="_blank" rel="noopener noreferrer" className="link text-sm">{tr('تأكد منه في خرائط جوجل', 'Check it in Google Maps')}</a>
            <button type="button" onClick={() => { setLink(''); onChange(null); }} className="link text-sm">{tr('شيل الموقع', 'Remove location')}</button>
          </>
        )}
      </div>
      {value && <p className="text-sm font-semibold tabular-nums text-slate-700" dir="ltr">{value.lat.toFixed(6)}, {value.lng.toFixed(6)}</p>}
      {me.error && <p className="text-sm text-slate-600" role="status">{tr('ما قدرنا نحدد موقعك، دوس على مكانك في الخريطة', 'Could not get your location, tap your place on the map')}</p>}
      <TextField label={tr('أو الصق رابط الموقع من خرائط جوجل', 'Or paste a Google Maps link')} dir="ltr" inputMode="url" value={link} onChange={(e) => paste(e.target.value)} />
      {linkError && <p className="text-sm text-rose-700" role="status">{linkError}</p>}
    </div>
  );
}
