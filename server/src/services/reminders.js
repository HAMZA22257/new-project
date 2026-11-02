import { sql } from '../db/index.js';
import { riyadhNow, DAY } from '../lib/time.js';
import { notify } from './notifications.js';

/*
  تذكيرات تلقائية (بدون أي تدخل من الإدارة):
    - موعد الزيارة: قبله بيوم، وقبله بساعتين (للعميل والشركة والفني المسؤول)
    - الصيانة الدورية: بعد كم شهر من نفس الخدمة (المكيف كل 6 شهور مثلًا) نرجّع العميل لنفس الشركة
    - الطلب العاجل اللي وصل شركة مسكّرة: نذكّرها أول ما تفتح
*/

// بداية كل فترة بتوقيت الرياض (للتذكير قبل ساعتين)، و"أي وقت" = تذكير الصبح
const SLOT_START = { morning: '09:00', afternoon: '13:00', evening: '17:00', any: '09:00' };
const SLOT_AR = { morning: 'الصبح', afternoon: 'العصر', evening: 'المسا', any: '' };
const minutes = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** متى يوصل تذكير "اليوم": قبل بداية الفترة بساعتين (وتذكير "أي وقت" الساعة 8 الصبح) */
export function soonReminderDue(slot, time) {
  const start = minutes(SLOT_START[slot] || SLOT_START.any);
  const now = minutes(time);
  const from = slot === 'any' || !slot ? 8 * 60 : start - 120;
  return now >= from && now < start + 3 * 60;
}

async function remindBoth(r, when, tx) {
  const data = { ref: r.ref, when, service: r.service_ar, slot: SLOT_AR[r.appointment_time || 'any'], company: r.company_name };
  const email = when === 'tomorrow';
  await notify(r.customer_id, 'appointment_reminder', { ...data, side: 'customer' }, `/account/requests/${r.ref}`, { email }, tx);
  await notify(r.owner_id, 'appointment_reminder', { ...data, side: 'company' }, `/company/requests/${r.ref}`, {}, tx);
  if (r.assigned_to && r.assigned_to !== r.owner_id) await notify(r.assigned_to, 'appointment_reminder', { ...data, side: 'company' }, `/team/jobs/${r.ref}`, {}, tx);
}

export async function runAppointmentReminders(now = Date.now()) {
  const r = riyadhNow(now);
  const tomorrow = new Date(Date.parse(r.date) + DAY).toISOString().slice(0, 10);
  const rows = await sql`
    SELECT sr.id, sr.ref, sr.customer_id, sr.appointment_date::text AS date, sr.appointment_time, sr.appt_day_reminded_at, sr.appt_soon_reminded_at,
           sr.assigned_to, c.owner_id, c.name AS company_name, s.name_ar AS service_ar
    FROM service_requests sr JOIN companies c ON c.id = sr.company_id JOIN services s ON s.id = sr.service_id
    WHERE sr.status IN ('accepted', 'in_progress') AND sr.appointment_date IN (${r.date}::date, ${tomorrow}::date)
      AND (sr.appt_day_reminded_at IS NULL OR sr.appt_soon_reminded_at IS NULL)
    LIMIT 500`;
  let day = 0;
  let soon = 0;
  for (const row of rows) {
    // تذكير "بكرة": من الساعة 9 الصبح لين آخر اليوم اللي قبل الموعد
    if (row.date === tomorrow && !row.appt_day_reminded_at && r.time >= '09:00') {
      await sql.begin(async (tx) => {
        const [claimed] = await tx`UPDATE service_requests SET appt_day_reminded_at = now() WHERE id = ${row.id} AND appt_day_reminded_at IS NULL RETURNING id`;
        if (claimed) {
          await remindBoth(row, 'tomorrow', tx);
          day++;
        }
      });
    }
    if (row.date === r.date && !row.appt_soon_reminded_at && soonReminderDue(row.appointment_time, r.time)) {
      await sql.begin(async (tx) => {
        const [claimed] = await tx`
          UPDATE service_requests SET appt_soon_reminded_at = now(), appt_day_reminded_at = COALESCE(appt_day_reminded_at, now())
          WHERE id = ${row.id} AND appt_soon_reminded_at IS NULL RETURNING id`;
        if (claimed) {
          await remindBoth(row, 'today', tx);
          soon++;
        }
      });
    }
  }
  return { day, soon };
}

/** الصيانة الدورية: طلب مكتمل صار له "كم شهر" وما طلب العميل نفس الخدمة بعده */
export async function runUpkeepReminders({ limit = 100 } = {}) {
  const rows = await sql`
    SELECT sr.id, sr.ref, sr.customer_id, s.reminder_months AS months, s.name_ar AS service_ar, c.name AS company_name, c.slug AS company_slug
    FROM service_requests sr
    JOIN services s ON s.id = sr.service_id AND s.reminder_months IS NOT NULL AND s.is_active
    JOIN companies c ON c.id = sr.company_id AND c.status = 'verified'
    JOIN users u ON u.id = sr.customer_id AND u.status = 'active'
    WHERE sr.status = 'completed' AND sr.upkeep_reminded_at IS NULL
      AND sr.completed_at <= now() - make_interval(months => s.reminder_months)
      AND sr.completed_at > now() - make_interval(months => s.reminder_months + 2)
      AND NOT EXISTS (
        SELECT 1 FROM service_requests later WHERE later.customer_id = sr.customer_id AND later.service_id = sr.service_id
          AND later.created_at > sr.completed_at)
    ORDER BY sr.completed_at LIMIT ${limit}`;
  let sent = 0;
  for (const r of rows) {
    await sql.begin(async (tx) => {
      const [claimed] = await tx`UPDATE service_requests SET upkeep_reminded_at = now() WHERE id = ${r.id} AND upkeep_reminded_at IS NULL RETURNING id`;
      if (!claimed) return;
      await notify(
        r.customer_id,
        'upkeep_reminder',
        { ref: r.ref, months: r.months, service: r.service_ar, company: r.company_name },
        `/companies/${r.company_slug}?again=${r.ref}`,
        { email: true },
        tx
      );
      sent++;
    });
  }
  return { sent };
}

/** طلبات عاجلة وصلت شركات وهي مسكّرة: أول ما تفتح نذكّرها (مرة وحدة) */
export async function runOpeningNotices() {
  const rows = await sql`
    SELECT sr.id, sr.ref, c.owner_id FROM service_requests sr JOIN companies c ON c.id = sr.company_id
    WHERE sr.status = 'new' AND sr.opens_at IS NOT NULL AND sr.opens_at <= now() AND sr.open_notified_at IS NULL
      AND sr.opens_at > now() - interval '1 day'
    LIMIT 200`;
  for (const r of rows) {
    await sql.begin(async (tx) => {
      const [claimed] = await tx`UPDATE service_requests SET open_notified_at = now() WHERE id = ${r.id} AND open_notified_at IS NULL RETURNING id`;
      if (claimed) await notify(r.owner_id, 'urgent_request_waiting', { ref: r.ref }, `/company/requests/${r.ref}`, { email: true }, tx);
    });
  }
  return { notified: rows.length };
}

/** فزعة ماركت: سعر إعلان في المحفوظة نزل 3% أو أكثر من وقت ما حفظه المشتري → نبلّغه (ونحدّث السعر المحفوظ) */
export async function runPriceDropAlerts({ limit = 300 } = {}) {
  const rows = await sql`
    SELECT f.user_id, f.listing_id, f.saved_price_halalas AS was, l.unit_price_halalas AS now, l.title
    FROM market_favorites f JOIN market_listings l ON l.id = f.listing_id AND l.status = 'published'
    JOIN users u ON u.id = f.user_id AND u.status = 'active'
    WHERE f.saved_price_halalas IS NOT NULL AND l.unit_price_halalas <= f.saved_price_halalas * 0.97
    LIMIT ${limit}`;
  for (const r of rows) {
    await sql.begin(async (tx) => {
      const [claimed] = await tx`
        UPDATE market_favorites SET saved_price_halalas = ${r.now}, price_alerted_at = now()
        WHERE user_id = ${r.user_id} AND listing_id = ${r.listing_id} AND saved_price_halalas = ${r.was} RETURNING user_id`;
      if (claimed) {
        const sar = (h) => Math.round(Number(h)) / 100;
        await notify(r.user_id, 'market_price_drop', { title: r.title, from: sar(r.was), to: sar(r.now), listingId: r.listing_id }, `/market/l/${r.listing_id}`, { email: true }, tx);
      }
    });
  }
  return { alerted: rows.length };
}

export async function runReminderJobs() {
  return {
    appointments: await runAppointmentReminders(),
    upkeep: await runUpkeepReminders(),
    opening: await runOpeningNotices(),
    priceDrops: await runPriceDropAlerts(),
    quoteExpiry: await runQuoteExpiryReminders(),
    quoteWaiting: await runQuoteWaitingReminders(),
    schedule: await runScheduleReminders(),
  };
}

/** طلب مقبول (أو عرض اختاره العميل) وما له موعد من يوم: نذكّر الشركة مرة وحدة تحدده */
export async function runScheduleReminders() {
  const rows = await sql`
    UPDATE service_requests sr SET schedule_reminded_at = now()
    FROM companies c
    WHERE c.id = sr.company_id AND sr.status = 'accepted' AND sr.appointment_date IS NULL AND sr.schedule_reminded_at IS NULL
      AND sr.accepted_at BETWEEN now() - interval '7 days' AND now() - interval '24 hours'
    RETURNING sr.ref, c.owner_id`;
  for (const r of rows) await notify(r.owner_id, 'schedule_reminder', { ref: r.ref }, `/company/requests/${r.ref}`, { email: true }).catch(() => {});
  return rows.length;
}

/** عرض سعر من يومين والعميل ما وافق ولا فاوض (وما له مدة — هذاك له تذكير الانتهاء): نذكّره مرة وحدة */
export async function runQuoteWaitingReminders() {
  const rows = await sql`
    UPDATE service_requests sr SET quote_wait_reminded_at = now()
    FROM companies c
    WHERE c.id = sr.company_id AND sr.status IN ('new', 'accepted') AND sr.pay_status = 'none'
      AND sr.quote_amount IS NOT NULL AND sr.quote_wait_reminded_at IS NULL AND sr.counter_amount IS NULL
      AND sr.quoted_at BETWEEN now() - interval '14 days' AND now() - interval '2 days'
      AND (sr.quote_items->>'validDays') IS NULL
      AND (sr.quote_signed_at IS NULL OR sr.quote_signed_amount IS DISTINCT FROM sr.quote_amount)
    RETURNING sr.ref, sr.customer_id, sr.quote_amount, c.name AS company_name`;
  for (const r of rows) await notify(r.customer_id, 'quote_waiting', { ref: r.ref, company: r.company_name, amount: Number(r.quote_amount) }, `/account/requests/${r.ref}`, { email: true }).catch(() => {});
  return rows.length;
}

/** عرض السعر بمدة (validDays) وبينتهي بكرة والعميل ما رد: نذكّره مرة وحدة */
export async function runQuoteExpiryReminders() {
  const rows = await sql`
    UPDATE service_requests sr SET quote_expiry_reminded_at = now()
    FROM companies c
    WHERE c.id = sr.company_id AND sr.status = 'new' AND sr.quote_amount IS NOT NULL AND sr.quote_expiry_reminded_at IS NULL
      AND (sr.quote_items->>'validDays') IS NOT NULL
      AND sr.quoted_at + make_interval(days => (sr.quote_items->>'validDays')::int) BETWEEN now() AND now() + interval '1 day'
    RETURNING sr.ref, sr.customer_id, c.name AS company_name`;
  for (const r of rows) await notify(r.customer_id, 'quote_expiring', { ref: r.ref, company: r.company_name }, `/account/requests/${r.ref}`, { email: true }).catch(() => {});
  return rows.length;
}
