// فيديو المشكلة: لحد 30 ثانية و25 ميجا (نتأكد في الجهاز قبل الرفع)
export const VIDEO_MAX_SECONDS = 30;
export const VIDEO_MAX_MB = 25;

/** مدة الفيديو بالثواني (أو null لو المتصفح ما قدر يقرأها) */
function duration(file) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement('video');
    v.preload = 'metadata';
    const done = (d) => {
      URL.revokeObjectURL(url);
      resolve(d);
    };
    v.onloadedmetadata = () => done(Number.isFinite(v.duration) ? v.duration : null);
    v.onerror = () => done(null);
    setTimeout(() => done(null), 8000);
    v.src = url;
  });
}

/** يرجع رسالة الخطأ (بالعربي/الإنجليزي) أو null لو الفيديو تمام */
export async function videoProblem(file, tr) {
  if (!/^video\/(mp4|webm|quicktime)$/.test(file.type)) return tr('الفيديو لازم يكون MP4 أو MOV أو WebM', 'Video must be MP4, MOV or WebM');
  if (file.size > VIDEO_MAX_MB * 1024 * 1024) return tr(`الفيديو كبير — الحد ${VIDEO_MAX_MB} ميجا`, `Video too large — max ${VIDEO_MAX_MB} MB`);
  const d = await duration(file);
  if (d != null && d > VIDEO_MAX_SECONDS + 1) return tr(`الفيديو أطول من ${VIDEO_MAX_SECONDS} ثانية — قصّه وارفعه`, `Video longer than ${VIDEO_MAX_SECONDS}s — trim it first`);
  return null;
}
