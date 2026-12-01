import fs from 'node:fs';
import { normalizeArabic } from '../lib/text.js';

// محافظات ومدن المناطق الـ13 وأحياؤها — البيانات ومصدرها في geoData.json.
// تُستورد مرة لكل إصدار (geo.version): الحذف أو التعديل من لوحة الإدارة بعدها ما يرجع.
export const GEO_VERSION = 1;

const key = (s) => normalizeArabic(s).replace(/^حي /, '').replace(/ /g, '');

function freeSlug(base, taken) {
  let slug = base;
  for (let i = 2; taken.has(slug); i++) slug = `${base.slice(0, 44)}-${i}`;
  taken.add(slug);
  return slug;
}

/** يضيف الناقص فقط (المطابقة بالاسم داخل المنطقة/المدينة) — ما يغيّر أي معرّف أو رابط موجود */
export async function importGeo(tx) {
  const geo = JSON.parse(fs.readFileSync(new URL('./geoData.json', import.meta.url), 'utf8'));
  const cities = await tx`SELECT id, slug, name_ar, region_ar FROM cities`;
  const citySlugs = new Set(cities.map((c) => c.slug));

  for (const [i, [slug, nameAr, nameEn, region, lat, lng, areas]] of geo.cities.entries()) {
    const [regionAr, regionEn] = geo.regions[region];
    // مدينة أضافتها الإدارة بدون منطقة تُطابق بالاسم فقط
    let city = cities.find((c) => key(c.name_ar) === key(nameAr) && (!c.region_ar || key(c.region_ar) === key(regionAr)));
    if (!city) {
      [city] = await tx`
        INSERT INTO cities (slug, name_ar, name_en, region_ar, region_en, lat, lng, sort_order)
        VALUES (${freeSlug(slug, citySlugs)}, ${nameAr}, ${nameEn}, ${regionAr}, ${regionEn}, ${lat}, ${lng}, ${100 + i})
        RETURNING id`;
    }
    if (!areas.length) continue;
    const existing = await tx`SELECT slug, name_ar FROM areas WHERE city_id = ${city.id}`;
    const names = new Set(existing.map((a) => key(a.name_ar)));
    const slugs = new Set(existing.map((a) => a.slug));
    const rows = areas
      .map(([s, ar, en], j) => ({ s, ar, en, j }))
      .filter((a) => !names.has(key(a.ar)))
      .map((a) => ({ city_id: city.id, slug: freeSlug(a.s, slugs), name_ar: a.ar, name_en: a.en, sort_order: 1000 + a.j }));
    if (rows.length) await tx`INSERT INTO areas ${tx(rows, 'city_id', 'slug', 'name_ar', 'name_en', 'sort_order')}`;
  }
}
