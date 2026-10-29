import { sql } from '../db/index.js';
import { SLOTS } from './instant.js';
import { notify } from './notifications.js';

/*
  "ضمان الموعد": الطلب مقبول وله موعد بفترة محددة، وخلصت الفترة بساعة والشركة ما بدأت ولا قالت "في الطريق"
  ← العميل ياخذ نقاط تعويض (تتحملها فزعة) ويوصله إشعار، والشركة يوصلها تنبيه وينحسب عليها في درجة فزعة.
  مرة وحدة لكل طلب. الطلب يبقى مفتوح (ممكن يكون صار تأجيل بالاتفاق برا الموقع).
*/
export const MISSED_POINTS = 100;
const GRACE_MINUTES = 60;

export async function runMissedAppointments(now = Date.now()) {
  const nowRiyadh = new Date(now + 3 * 3600_000);
  const today = nowRiyadh.toISOString().slice(0, 10);
  const minutes = nowRiyadh.getUTCHours() * 60 + nowRiyadh.getUTCMinutes();
  // الفترات اللي خلصت (+ ساعة سماح) اليوم
  const endedToday = Object.entries(SLOTS)
    .filter(([, [, end]]) => {
      const [h, m] = end.split(':').map(Number);
      return h * 60 + m + GRACE_MINUTES <= minutes;
    })
    .map(([slot]) => slot);
  const rows = await sql`
    SELECT sr.id, sr.ref, sr.customer_id, sr.company_id, sr.assigned_to, c.owner_id, c.name AS company_name
    FROM service_requests sr JOIN companies c ON c.id = sr.company_id
    WHERE sr.status = 'accepted' AND sr.missed_at IS NULL AND sr.on_the_way_at IS NULL AND sr.reschedule_requested_at IS NULL
      AND sr.appointment_date IS NOT NULL AND sr.appointment_time IN ('morning', 'afternoon', 'evening')
      AND sr.appointment_date > ${today}::date - 3
      AND (sr.appointment_date < ${today}::date OR (sr.appointment_date = ${today}::date AND sr.appointment_time IN ${sql(endedToday.length ? endedToday : ['none'])}))
    LIMIT 200`;
  let missed = 0;
  for (const r of rows) {
    const done = await sql.begin(async (tx) => {
      const [u] = await tx`UPDATE service_requests SET missed_at = now() WHERE id = ${r.id} AND missed_at IS NULL AND status = 'accepted' RETURNING id`;
      if (!u) return false;
      await tx`
        INSERT INTO loyalty_ledger (user_id, points, reason, request_id) VALUES (${r.customer_id}, ${MISSED_POINTS}, 'missed_appointment', ${r.id})
        ON CONFLICT DO NOTHING`;
      await notify(r.customer_id, 'appointment_missed', { company: r.company_name, ref: r.ref, points: MISSED_POINTS }, `/account/requests/${r.ref}`, { email: true }, tx);
      await notify(r.owner_id, 'appointment_missed_company', { ref: r.ref }, `/company/requests/${r.ref}`, { email: true }, tx);
      if (r.assigned_to && r.assigned_to !== r.owner_id) await notify(r.assigned_to, 'appointment_missed_company', { ref: r.ref }, `/team/jobs/${r.ref}`, {}, tx);
      return true;
    });
    if (done) missed++;
  }
  return { missedAppointments: missed };
}
