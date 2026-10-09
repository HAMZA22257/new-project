// أدوات الوقت بتوقيت الرياض (UTC+3 بدون توقيت صيفي)

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

export function riyadhNow(now = Date.now()) {
  const d = new Date(now + 3 * HOUR);
  return { day: d.getUTCDay(), time: d.toISOString().slice(11, 16), date: d.toISOString().slice(0, 10) };
}

export function addMs(ms, from = Date.now()) {
  return new Date(from + ms);
}

export function isOpenAt(hours, { day, time }) {
  const prev = (day + 6) % 7;
  return hours.some((h) => {
    if (h.is_closed || !h.opens || !h.closes) return false;
    if (h.opens <= h.closes) return h.day === day && time >= h.opens && time < h.closes;
    // دوام يمتد بعد منتصف الليل
    return (h.day === day && time >= h.opens) || (h.day === prev && time < h.closes);
  });
}

/** تاريخ اليوم بتوقيت UTC بصيغة YYYY-MM-DD بعد إزاحة أيام */
export function isoDay(offsetDays = 0, from = Date.now()) {
  return new Date(from + offsetDays * DAY).toISOString().slice(0, 10);
}
