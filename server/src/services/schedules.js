import { sql, one } from '../db/index.js';
import { randomRef } from '../lib/crypto.js';
import { log } from '../lib/logger.js';
import { notify } from './notifications.js';

/*
  الطلبات المتكررة وباقات الصيانة السنوية:
    - العميل يكرر طلب خلص (كل أسبوعين / شهر / شهرين / 3 / 6 شهور / سنة) مع نفس الشركة
    - أو يشترك في باقة صيانة سنوية من صفحة الشركة (عدد زيارات بسعر واحد — أول زيارة هي الطلب نفسه)
  قبل موعد كل زيارة بـ 3 أيام ينطلب طلب جديد تلقائيًا للشركة بنفس التفاصيل والعنوان، والعميل يوصله إشعار.
  كل شي تلقائي: لو الشركة ما عادت تقدم الخدمة أو انرفض أول طلب، التكرار يوقف لحاله.
*/
export const EVERY_CHOICES = [14, 30, 60, 90, 180, 365];
export const PLAN_VISITS = [2, 3, 4, 6, 12];
const LEAD_DAYS = 3;

const dateStr = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);

export const scheduleView = (s, side) =>
  s && {
    id: s.id,
    everyDays: s.every_days,
    nextDate: s.status === 'ended' ? null : dateStr(s.next_date),
    preferredTime: s.preferred_time,
    status: s.status,
    visitsTotal: s.visits_total,
    visitsMade: s.visits_made,
    label: s.plan_label,
    fromPlan: !!s.plan_id,
    canManage: side === 'customer' && s.status !== 'ended',
  };

/** جدول التكرار المرتبط بالطلب: اللي بدأ منه (لو شغال) أو اللي انطلب منه */
export const scheduleForRequest = (row) =>
  one(sql`
    SELECT * FROM request_schedules
    WHERE (source_request_id = ${row.id} AND status <> 'ended') OR id = ${row.schedule_id ?? 0}
    ORDER BY (status <> 'ended') DESC, id DESC LIMIT 1`);

export async function createSchedule(
  { customerId, companyId, sourceRequestId, planId = null, everyDays, visitsTotal = null, visitsMade = 0, preferredTime = 'any', label = null, amount = null },
  q = sql
) {
  const [s] = await q`
    INSERT INTO request_schedules (customer_id, company_id, source_request_id, plan_id, every_days, visits_total, visits_made, next_date, preferred_time, plan_label, visit_amount)
    VALUES (${customerId}, ${companyId}, ${sourceRequestId}, ${planId}, ${everyDays}, ${visitsTotal}, ${visitsMade},
            (now() AT TIME ZONE 'Asia/Riyadh')::date + ${everyDays}::int, ${preferredTime}, ${label}, ${amount})
    RETURNING *`;
  return s;
}

/** المهمة (كل 10 دقايق مع التذكيرات) */
export async function runScheduleJobs({ limit = 100 } = {}) {
  // أول طلب انرفض أو انلغى (مثلًا اشتراك باقة ما قبلته الشركة): التكرار يوقف
  const dead = await sql`
    UPDATE request_schedules s SET status = 'ended', updated_at = now()
    FROM service_requests sr
    WHERE sr.id = s.source_request_id AND s.status <> 'ended' AND sr.status IN ('rejected', 'cancelled')
    RETURNING s.id`;
  const due = await sql`
    SELECT id FROM request_schedules
    WHERE status = 'active' AND next_date <= (now() AT TIME ZONE 'Asia/Riyadh')::date + ${LEAD_DAYS}::int
    ORDER BY next_date LIMIT ${limit}`;
  let created = 0;
  let ended = dead.length;
  for (const { id } of due) {
    try {
      const result = await sql.begin((tx) => makeVisit(tx, id));
      if (result === 'created') created++;
      else if (result === 'ended') ended++;
    } catch (err) {
      log.error('schedule visit failed', { id, err });
    }
  }
  return { scheduleVisits: created, schedulesEnded: ended };
}

async function makeVisit(tx, id) {
  // قفل الصف: ما تنطلب الزيارة مرتين لو اشتغلت المهمة من نسختين
  const [s] = await tx`SELECT * FROM request_schedules WHERE id = ${id} AND status = 'active' FOR UPDATE SKIP LOCKED`;
  if (!s) return null;
  const src = await one(tx`SELECT * FROM service_requests WHERE id = ${s.source_request_id}`);
  const company = await one(tx`SELECT id, name, owner_id, status FROM companies WHERE id = ${s.company_id}`);
  const customer = await one(tx`SELECT status FROM users WHERE id = ${s.customer_id}`);
  const end = async (reason) => {
    await tx`UPDATE request_schedules SET status = 'ended', updated_at = now() WHERE id = ${s.id}`;
    if (reason && src) await notify(s.customer_id, 'schedule_ended', { company: company?.name, reason }, `/account/requests/${src.ref}`, { email: true }, tx);
    return 'ended';
  };
  if (!src || ['rejected', 'cancelled'].includes(src.status) || customer?.status !== 'active') return end(null);
  const offers = company?.status === 'verified' && (await one(tx`SELECT 1 FROM company_services WHERE company_id = ${company.id} AND service_id = ${src.service_id}`));
  if (!offers) return end('company');
  // أول طلب أو الزيارة اللي قبلها لسا ما ردت عليها الشركة: ننتظر (ما نكدّس طلبات)
  if (src.status === 'new' || (await one(tx`SELECT 1 FROM service_requests WHERE schedule_id = ${s.id} AND status = 'new'`))) return null;

  // الشركة تأخرت ترد على الزيارة اللي قبل: الموعد ما يرجع لتاريخ فات
  const [{ today }] = await tx`SELECT (now() AT TIME ZONE 'Asia/Riyadh')::date::text AS today`;
  const visitDate = dateStr(s.next_date) < today ? today : dateStr(s.next_date);
  const visitNo = s.visits_made + 1;
  const label = s.plan_label ? (s.visits_total ? `${s.plan_label} — زيارة ${visitNo} من ${s.visits_total}` : s.plan_label) : 'زيارة دورية';
  const ref = `SL-${randomRef(8)}`;
  const [row] = await tx`
    INSERT INTO service_requests (ref, customer_id, company_id, service_id, service_type_id, details, city_id, area_id, district, address, budget,
      preferred_date, preferred_time, contact_phone, answers, package_label, package_amount, schedule_id)
    VALUES (${ref}, ${src.customer_id}, ${src.company_id}, ${src.service_id}, ${src.service_type_id}, ${src.details}, ${src.city_id}, ${src.area_id},
      ${src.district}, ${src.address}, ${src.budget}, ${visitDate}, ${s.preferred_time}, ${src.contact_phone}, ${tx.json(src.answers || [])},
      ${label.slice(0, 200)}, ${s.visit_amount}, ${s.id})
    RETURNING id`;
  await tx`INSERT INTO request_events (request_id, actor_id, status) VALUES (${row.id}, ${null}, 'new')`;
  const done = s.visits_total != null && visitNo >= s.visits_total;
  await tx`
    UPDATE request_schedules SET visits_made = ${visitNo}, next_date = ${visitDate}::date + every_days, status = ${done ? 'ended' : 'active'}, updated_at = now()
    WHERE id = ${s.id}`;
  await notify(company.owner_id, 'request_new', { ref, company: company.name, recurring: true }, `/company/requests/${ref}`, { email: true }, tx);
  await notify(s.customer_id, 'schedule_visit_created', { ref, company: company.name, date: visitDate }, `/account/requests/${ref}`, { email: true }, tx);
  return 'created';
}
