// الخطوط الاختيارية (من لوحة الإدارة) تتحمّل فقط إذا انختارت — IBM Plex مضمّن دائمًا في index.css.
// كذا ملف التنسيقات الأساسي يبقى خفيف ويفتح الموقع أسرع.
const ARABIC = {
  rubik: () => import('@fontsource-variable/rubik/wght.css'),
  almarai: () => Promise.all([import('@fontsource/almarai/400.css'), import('@fontsource/almarai/700.css'), import('@fontsource/almarai/800.css')]),
  plex: () => Promise.all([import('@fontsource/ibm-plex-sans-arabic/400.css'), import('@fontsource/ibm-plex-sans-arabic/600.css'), import('@fontsource/ibm-plex-sans-arabic/700.css')]),
  tajawal: () => Promise.all([import('@fontsource/tajawal/400.css'), import('@fontsource/tajawal/500.css'), import('@fontsource/tajawal/700.css')]),
  cairo: () => Promise.all([import('@fontsource/cairo/400.css'), import('@fontsource/cairo/600.css'), import('@fontsource/cairo/700.css')]),
  readex: () => Promise.all([import('@fontsource/readex-pro/400.css'), import('@fontsource/readex-pro/600.css'), import('@fontsource/readex-pro/700.css')]),
};
const LATIN = {
  rubik: () => import('@fontsource-variable/rubik/wght.css'),
  figtree: () => import('@fontsource-variable/figtree/wght.css'),
  jakarta: () => import('@fontsource-variable/plus-jakarta-sans/wght.css'),
  inter: () => import('@fontsource-variable/inter/wght.css'),
  plex: () => Promise.all([import('@fontsource/ibm-plex-sans/400.css'), import('@fontsource/ibm-plex-sans/600.css'), import('@fontsource/ibm-plex-sans/700.css')]),
};
const loaded = new Set();
const run = (map, key) => {
  if (!map[key] || loaded.has(map[key])) return;
  loaded.add(map[key]);
  map[key]().catch(() => loaded.delete(map[key]));
};
export const loadFont = (key) => run(ARABIC, key);
export const loadLatinFont = (key) => run(LATIN, key);
/** لمعاينة كل الخطوط في لوحة الإدارة */
export function loadAllFonts() {
  Object.keys(ARABIC).forEach(loadFont);
  Object.keys(LATIN).forEach(loadLatinFont);
}
