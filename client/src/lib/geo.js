import { useState } from 'react';
import { useI18n } from './i18n.jsx';

/**
 * "استخدم موقعي": يطلب الموقع فقط عند ضغط المستخدم، ولا يُحفظ أو يُرسل لأي شركة.
 * onFound({ lat, lng }) يُستدعى عند النجاح (مثل اختيار أقرب مدينة).
 */
export function useMyLocation(onFound) {
  const { tr } = useI18n();
  const [coords, setCoords] = useState(null);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState('');

  function locate() {
    setError('');
    if (!navigator.geolocation) return setError(tr('المتصفح ما يدعم تحديد الموقع', 'Location not supported'));
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const found = { lat: Number(pos.coords.latitude.toFixed(4)), lng: Number(pos.coords.longitude.toFixed(4)) };
        setCoords(found);
        setLocating(false);
        onFound?.(found);
      },
      () => {
        setLocating(false);
        setError(tr('ما قدرنا نحدد موقعك. اختر المدينة بنفسك.', "Couldn't get your location. Pick a city instead."));
      },
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 300_000 }
    );
    return undefined;
  }

  return { coords, locating, error, locate, clear: () => setCoords(null) };
}
