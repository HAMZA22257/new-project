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

/**
 * أقرب وقت تفتح فيه الشركة (Date) حسب ساعات دوامها بتوقيت الرياض — الحين لو هي فاتحة، أو null لو ما لها دوام.
 * hours = صفوف company_hours (day, opens, closes, is_closed)
 */
export function nextOpenAt(hours, now = Date.now()) {
  const r = riyadhNow(now);
  if (isOpenAt(hours, r)) return new Date(now);
  for (let i = 0; i < 8; i++) {
    const day = (r.day + i) % 7;
    const h = hours.find((x) => x.day === day && !x.is_closed && x.opens);
    if (!h || (i === 0 && h.opens <= r.time)) continue;
    const date = new Date(Date.parse(r.date) + i * DAY).toISOString().slice(0, 10);
    return new Date(Date.parse(`${date}T${h.opens}:00+03:00`));
  }
  return null;
}

/** تاريخ اليوم بتوقيت UTC بصيغة YYYY-MM-DD بعد إزاحة أيام */
export function isoDay(offsetDays = 0, from = Date.now()) {
  return new Date(from + offsetDays * DAY).toISOString().slice(0, 10);
}

/** اليوم (بتوقيت الرياض) بين اليوم و maxDays قدّام؟ للمواعيد والتواريخ اللي يدخلها المستخدم */
export function dayInRange(date, maxDays = 120) {
  return date >= riyadhNow().date && date <= new Date(Date.now() + maxDays * DAY).toISOString().slice(0, 10);
}
