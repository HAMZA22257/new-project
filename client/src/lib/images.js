// صور متجاوبة: الخادم يحفظ نسختين من كل صورة (مصغرة 640 بكسل + الأصلية حتى 1600)،
// والمتصفح يختار الأنسب لحجم الشاشة ← الجوال ما ينزّل الصورة الكبيرة على الفاضي
const THUMB = 640;

/** srcSet لصورة فيها { url, thumb, width, height } — أو undefined لو ما فيه فرق بين النسختين */
export function srcSet(img) {
  if (!img?.thumb || !img?.url) return undefined;
  const w = Number(img.width) || 1600;
  const h = Number(img.height) || w;
  const thumbW = Math.round(w * Math.min(1, THUMB / Math.max(w, h)));
  if (thumbW >= w) return undefined;
  return `${img.thumb} ${thumbW}w, ${img.url} ${w}w`;
}
