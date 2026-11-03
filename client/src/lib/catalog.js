import { useQuery } from '@tanstack/react-query';
import { get } from './api.js';
import { boot, bootAt } from './boot.js';

export function useCatalog() {
  const q = useQuery({ queryKey: ['catalog'], queryFn: () => get('/catalog'), staleTime: 5 * 60_000, initialData: boot.catalog, initialDataUpdatedAt: bootAt });
  const data = q.data || { categories: [], cities: [] };
  const services = data.categories.flatMap((c) => c.services.map((s) => ({ ...s, category: c })));
  return {
    ...q,
    categories: data.categories,
    cities: data.cities,
    services,
    serviceBySlug: (slug) => services.find((s) => s.slug === slug),
    serviceById: (id) => services.find((s) => s.id === Number(id)),
    cityBySlug: (slug) => data.cities.find((c) => c.slug === slug),
    cityById: (id) => data.cities.find((c) => c.id === Number(id)),
    areaById: (cityId, areaId) => data.cities.find((c) => c.id === Number(cityId))?.areas?.find((a) => a.id === Number(areaId)),
    areaBySlug: (citySlug, areaSlug) => data.cities.find((c) => c.slug === citySlug)?.areas?.find((a) => a.slug === areaSlug),
  };
}

/** نص مناطق الخدمة: "الرياض (كل الأحياء)، جدة: الروضة، الحمراء" */
export function describeAreas(serviceAreas, cityById, L, tr) {
  const byCity = new Map();
  for (const a of serviceAreas || []) {
    if (!byCity.has(a.cityId)) byCity.set(a.cityId, []);
    if (a.areaId) byCity.get(a.cityId).push(a.areaId);
  }
  return [...byCity.entries()]
    .map(([cityId, areaIds]) => {
      const city = cityById(cityId);
      if (!city) return null;
      if (!areaIds.length) return `${L(city)} (${tr('كل الأحياء', 'all districts')})`;
      const names = areaIds.map((id) => city.areas?.find((x) => x.id === id)).filter(Boolean).map((a) => L(a));
      return `${L(city)}: ${names.join(tr('، ', ', '))}`;
    })
    .filter(Boolean);
}

// تطبيع عربي بسيط لمطابقة الاقتراحات في مربع البحث
export function normalize(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/[ً-ٰٟ]/g, '')
    .replace(/[إأآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .trim();
}

export function nearestCity(cities, lat, lng) {
  let best = null;
  let bestD = Infinity;
  for (const c of cities) {
    if (c.lat == null) continue;
    const d = (c.lat - lat) ** 2 + ((c.lng - lng) * Math.cos((lat * Math.PI) / 180)) ** 2;
    if (d < bestD) {
      bestD = d;
      best = c;
    }
  }
  return best;
}
