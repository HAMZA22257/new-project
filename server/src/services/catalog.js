import { sql } from '../db/index.js';

// التصنيفات والخدمات والمدن والأحياء تُقرأ كثيرًا وتتغير نادرًا — تُحفظ في الذاكرة لمدة قصيرة
// وتُحدّث فورًا عند أي تعديل من الإدارة (وتلقائيًا في باقي نسخ الخادم بعد انتهاء المدة).
const TTL = 60_000;
let cache = null;
let loading = null;

export function invalidateCatalog() {
  cache = null;
}

async function load() {
  const [categories, services, types, cities, areas] = await Promise.all([
    sql`SELECT id, slug, name_ar, name_en, description_ar, description_en, icon FROM categories WHERE is_active ORDER BY sort_order, id`,
    sql`SELECT id, category_id, slug, name_ar, name_en, icon, is_urgent, questions, reminder_months FROM services WHERE is_active ORDER BY sort_order, id`,
    sql`SELECT id, service_id, name_ar, name_en FROM service_types WHERE is_active ORDER BY sort_order, id`,
    sql`SELECT id, slug, name_ar, name_en, region_ar, region_en, lat, lng FROM cities WHERE is_active ORDER BY sort_order, id`,
    sql`SELECT id, city_id, slug, name_ar, name_en, lat, lng FROM areas WHERE is_active ORDER BY sort_order, id`,
  ]);

  const typesBySvc = new Map();
  for (const t of types) {
    if (!typesBySvc.has(t.service_id)) typesBySvc.set(t.service_id, []);
    typesBySvc.get(t.service_id).push({ id: t.id, nameAr: t.name_ar, nameEn: t.name_en });
  }
  const svcByCat = new Map();
  for (const s of services) {
    if (!svcByCat.has(s.category_id)) svcByCat.set(s.category_id, []);
    svcByCat.get(s.category_id).push({
      id: s.id, categoryId: s.category_id, slug: s.slug, nameAr: s.name_ar, nameEn: s.name_en, icon: s.icon, urgent: s.is_urgent, types: typesBySvc.get(s.id) || [],
      // أسئلة الطلب الجاهزة (نوع المكيف، عدد الوحدات...) وتذكير الصيانة الدورية
      questions: Array.isArray(s.questions) ? s.questions : [],
      reminderMonths: s.reminder_months ?? null,
    });
  }
  const areasByCity = new Map();
  for (const a of areas) {
    if (!areasByCity.has(a.city_id)) areasByCity.set(a.city_id, []);
    areasByCity.get(a.city_id).push({ id: a.id, slug: a.slug, nameAr: a.name_ar, nameEn: a.name_en, lat: a.lat, lng: a.lng });
  }

  const loaded = {
    loadedAt: Date.now(),
    data: {
      categories: categories
        .map((c) => ({
          id: c.id,
          slug: c.slug,
          nameAr: c.name_ar,
          nameEn: c.name_en,
          descriptionAr: c.description_ar,
          descriptionEn: c.description_en,
          icon: c.icon,
          services: svcByCat.get(c.id) || [],
        }))
        // التصنيف بدون خدمات مفعلة لا يظهر للعامة
        .filter((c) => c.services.length > 0),
      cities: cities.map((c) => ({
        id: c.id,
        slug: c.slug,
        nameAr: c.name_ar,
        nameEn: c.name_en,
        regionAr: c.region_ar,
        regionEn: c.region_en,
        lat: c.lat,
        lng: c.lng,
        areas: areasByCity.get(c.id) || [],
      })),
    },
  };
  // نسخة الواجهة بدون الأحياء (آلاف) — تُجلب لكل مدينة عند الحاجة
  loaded.publicData = { ...loaded.data, cities: loaded.data.cities.map(({ areas, ...c }) => ({ ...c, areaCount: areas.length })) };
  return loaded;
}

export async function getCatalog() {
  if (cache && Date.now() - cache.loadedAt < TTL) return cache.data;
  if (!loading) {
    loading = load()
      .then((c) => {
        cache = c;
        return c;
      })
      .finally(() => {
        loading = null;
      });
  }
  return (await loading).data;
}

export async function getPublicCatalog() {
  await getCatalog();
  return cache.publicData;
}

export async function findService(slugOrId) {
  const { categories } = await getCatalog();
  for (const cat of categories) {
    for (const s of cat.services) if (s.slug === slugOrId || s.id === Number(slugOrId)) return { ...s, category: cat };
  }
  return null;
}

export async function findCategory(slugOrId) {
  const { categories } = await getCatalog();
  return categories.find((c) => c.slug === slugOrId || c.id === Number(slugOrId)) || null;
}

export async function findCity(slugOrId) {
  const { cities } = await getCatalog();
  return cities.find((c) => c.slug === slugOrId || c.id === Number(slugOrId)) || null;
}

/** حي داخل مدينة محددة (يرفض حيًا من مدينة أخرى) */
export async function findArea(cityId, areaSlugOrId) {
  const city = await findCity(cityId);
  if (!city) return null;
  return city.areas.find((a) => a.slug === areaSlugOrId || a.id === Number(areaSlugOrId)) || null;
}
