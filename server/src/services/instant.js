import { sql, one } from '../db/index.js';
import { HOUR } from '../lib/time.js';

/*
  الحجز الفوري: الشركة تختار أسعار ثابتة "تنحجز فوري"، والعميل يشوف الأيام والفترات الفاضية
  ويحجز — والطلب يتأكد على طول (مقبول + موعد) بدون انتظار رد.
  الفترات: الصبح 9–12، العصر 1–5، المسا 5–9 (نفس فترات المواعيد في الموقع).
  الفترة متاحة لو: الشركة فاتحة وقتها، مو في إجازة، والحجوزات فيها أقل من سعة الشركة.
*/

export const SLOTS = { morning: ['09:00', '12:00'], afternoon: ['13:00', '17:00'], evening: ['17:00', '21:00'] };
export const BOOKING_DAYS = 10;
// أقل وقت قبل بداية الفترة عشان تنحجز (الشركة تلحق تستعد)
const LEAD_MINUTES = 90;

const riyadh = (ms) => {
  const d = new Date(ms + 3 * HOUR);
  return { date: d.toISOString().slice(0, 10), day: d.getUTCDay(), minutes: d.getUTCHours() * 60 + d.getUTCMinutes() };
};
const toMin = (t) => {
  const [h, m] = String(t).split(':').map(Number);
  return h * 60 + m;
};

/** الفترة داخل دوام اليوم؟ (الدوام لازم يغطي ساعتين على الأقل من الفترة) */
function slotOpen(hours, slot) {
  if (!hours || hours.is_closed || !hours.opens || !hours.closes) return false;
  const [s, e] = SLOTS[slot].map(toMin);
  const opens = toMin(hours.opens);
  let closes = toMin(hours.closes);
  if (closes <= opens) closes += 24 * 60; // دوام يعدّي منتصف الليل
  return Math.min(e, closes) - Math.max(s, opens) >= 120;
}

/** الأيام والفترات للحجز الفوري (الأيام الجاية) — [{ date, slots: [{ time, available }] }] */
export async function instantSlots(company, { now = Date.now(), days = BOOKING_DAYS } = {}) {
  if (company.status !== 'verified' || !company.accepts_requests) return [];
  const hours = new Map((await sql`SELECT * FROM company_hours WHERE company_id = ${company.id}`).map((h) => [h.day, h]));
  const today = riyadh(now);
  const until = riyadh(now + (days - 1) * 24 * HOUR).date;
  const booked = new Map(
    (
      await sql`
        SELECT appointment_date::text AS date, appointment_time AS time, COUNT(*)::int AS n FROM service_requests
        WHERE company_id = ${company.id} AND status IN ('accepted', 'in_progress')
          AND appointment_date BETWEEN ${today.date}::date AND ${until}::date
        GROUP BY 1, 2`
    ).map((r) => [`${r.date}|${r.time}`, r.n])
  );
  const blocked = new Set((company.instant_blocked_dates || []).map((d) => (d instanceof Date ? d.toISOString() : String(d)).slice(0, 10)));
  const vacation = company.vacation_until ? String(company.vacation_until instanceof Date ? company.vacation_until.toISOString() : company.vacation_until).slice(0, 10) : null;
  const out = [];
  for (let i = 0; i < days; i++) {
    const d = riyadh(now + i * 24 * HOUR);
    if (vacation && d.date <= vacation) continue;
    if (blocked.has(d.date)) continue;
    const slots = Object.keys(SLOTS)
      .filter((slot) => slotOpen(hours.get(d.day), slot))
      .filter((slot) => i > 0 || toMin(SLOTS[slot][0]) - today.minutes >= LEAD_MINUTES)
      .map((slot) => ({ time: slot, available: (booked.get(`${d.date}|${slot}`) || 0) < company.instant_capacity }));
    if (slots.length) out.push({ date: d.date, slots });
  }
  return out;
}

/** أقرب موعد فاضي لكل شركة (لبطاقات البحث): Map(id → { date, time }) — نشوف الأيام الأربعة الجاية بس */
export async function earliestSlots(ids) {
  const out = new Map();
  if (!ids.length) return out;
  const rows = await sql`SELECT * FROM companies WHERE id IN ${sql(ids)}`;
  for (const c of rows) {
    for (const d of await instantSlots(c, { days: 4 })) {
      const s = d.slots.find((x) => x.available);
      if (s) {
        out.set(c.id, { date: d.date, time: s.time });
        break;
      }
    }
  }
  return out;
}

/** هل الفترة لسه متاحة؟ (يُستدعى داخل معاملة مع قفل الشركة، عشان ما ينحجز نفس المكان مرتين) */
export async function slotStillFree(tx, company, date, time) {
  const days = await instantSlots(company, { days: BOOKING_DAYS });
  const day = days.find((d) => d.date === date);
  const slot = day?.slots.find((s) => s.time === time);
  if (!slot) return false;
  const [{ n }] = await tx`
    SELECT COUNT(*)::int AS n FROM service_requests
    WHERE company_id = ${company.id} AND status IN ('accepted', 'in_progress') AND appointment_date = ${date}::date AND appointment_time = ${time}`;
  return n < company.instant_capacity;
}

// سياسة الإلغاء: مجاني قبل الموعد بـ 24 ساعة. بعدها "إلغاء متأخر" — و3 إلغاءات متأخرة خلال 60 يوم توقف الحجز الفوري للعميل 30 يوم
export const FREE_CANCEL_HOURS = 24;
export const LATE_CANCEL_LIMIT = 3;

/** بداية الموعد (بتوقيت الرياض) كوقت حقيقي */
export function appointmentStart(date, time) {
  const start = (SLOTS[time] || ['09:00'])[0];
  return new Date(`${String(date).slice(0, 10)}T${start}:00+03:00`);
}

export function isLateCancel(request, now = Date.now()) {
  // الشركة غيّرت الموعد اللي حجزه العميل: الإلغاء بعدها مجاني دايمًا (ما نخسّره العربون على موعد ما اختاره)
  if (!request.instant || !request.appointment_date || request.company_moved_at) return false;
  const d = request.appointment_date instanceof Date ? request.appointment_date.toISOString().slice(0, 10) : String(request.appointment_date).slice(0, 10);
  return appointmentStart(d, request.appointment_time).getTime() - now < FREE_CANCEL_HOURS * HOUR;
}

/** العميل وقف عنه الحجز الفوري؟ (كثرة الإلغاء المتأخر) */
export async function instantBlockedFor(customerId) {
  const [{ n }] = await sql`
    SELECT COUNT(*)::int AS n FROM service_requests
    WHERE customer_id = ${customerId} AND late_cancelled AND updated_at > now() - interval '60 days'`;
  if (n < LATE_CANCEL_LIMIT) return false;
  const [{ last }] = await sql`SELECT MAX(updated_at) AS last FROM service_requests WHERE customer_id = ${customerId} AND late_cancelled`;
  return Date.now() - new Date(last).getTime() < 30 * 24 * HOUR;
}

/** السعر الفوري (ثابت ومفعّل) لهذي الشركة والخدمة */
export function instantPrice(priceId, companyId, serviceId) {
  return one(sql`
    SELECT p.id, p.label, p.amount_min, cs.title, cs.service_id, cs.service_type_id FROM prices p JOIN company_services cs ON cs.id = p.company_service_id
    WHERE p.id = ${priceId} AND cs.company_id = ${companyId} AND cs.service_id = ${serviceId} AND p.price_type = 'fixed' AND p.instant`);
}

/** تذكير لمرة وحدة: الشركة عندها أسعار ثابتة بس ما فعّلت الحجز الفوري (مع مهمة company-stats) */
export async function runInstantTips({ limit = 100 } = {}) {
  const rows = await sql`
    SELECT c.id, c.owner_id FROM companies c
    WHERE c.status = 'verified' AND c.instant_tip_at IS NULL
      AND EXISTS (SELECT 1 FROM prices p JOIN company_services cs ON cs.id = p.company_service_id WHERE cs.company_id = c.id AND p.price_type = 'fixed')
      AND NOT EXISTS (SELECT 1 FROM prices p JOIN company_services cs ON cs.id = p.company_service_id WHERE cs.company_id = c.id AND p.instant)
    LIMIT ${limit}`;
  const { notify } = await import('./notifications.js');
  for (const c of rows) {
    await notify(c.owner_id, 'instant_tip', {}, '/company/offerings');
    await sql`UPDATE companies SET instant_tip_at = now() WHERE id = ${c.id}`;
  }
  return { tips: rows.length };
}
