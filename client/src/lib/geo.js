import { useState } from 'react';
import { useI18n } from './i18n.jsx';

/**
 * "استخدم موقعي": يطلب الموقع فقط عند ضغط المستخدم. ما ينحفظ إلا لو حطه العميل في عنوان من عناوينه.
 * precise = أدق موقع ممكن (لتحديد البيت)، وإلا تقريبي يكفي لاختيار المدينة.
 * onFound({ lat, lng }) يُستدعى عند النجاح (مثل اختيار أقرب مدينة).
 */
export function useMyLocation(onFound, { precise = false } = {}) {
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
        const digits = precise ? 6 : 4;
        const found = { lat: Number(pos.coords.latitude.toFixed(digits)), lng: Number(pos.coords.longitude.toFixed(digits)) };
        setCoords(found);
        setLocating(false);
        onFound?.(found);
      },
      () => {
        setLocating(false);
        setError(tr('ما قدرنا نحدد موقعك. اختر المدينة بنفسك.', "Couldn't get your location. Pick a city instead."));
      },
      { enableHighAccuracy: precise, timeout: 10_000, maximumAge: precise ? 0 : 300_000 }
    );
    return undefined;
  }

  return { coords, locating, error, locate, clear: () => setCoords(null) };
}
