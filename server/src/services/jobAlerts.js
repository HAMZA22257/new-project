import { sql } from '../db/index.js';
import { notify } from './notifications.js';

const NOTIFY_LIMIT = 40;
// مشتركين Pro يشوفون الشغل الجديد أول، والباقي بعد هالمدة
export const FREE_DELAY_MINUTES = 30;

const companyIsPro = sql`COALESCE(c.plan = 'pro' AND c.plan_expires_at > now(), false)`;

/** يبلّغ الشركات اللي تقدم الخدمة في المدينة (الأعلى درجة أول) ويرجّع عددهم */
export async function notifyJobCompanies(job, { pro }) {
  const companies = await sql`
    SELECT c.id, c.owner_id FROM companies c, (SELECT ${job.city_id}::int AS city_id, ${job.area_id}::int AS area_id) j
    WHERE c.status = 'verified' AND c.accepts_requests AND (c.vacation_until IS NULL OR c.vacation_until < current_date)
      AND EXISTS (SELECT 1 FROM company_services cs WHERE cs.company_id = c.id AND cs.service_id = ${job.service_id})
      AND (c.city_id = j.city_id OR EXISTS (
        SELECT 1 FROM company_service_areas sa WHERE sa.company_id = c.id AND sa.city_id = j.city_id
          AND (sa.area_id IS NULL OR j.area_id IS NULL OR sa.area_id = j.area_id)))
      AND c.owner_id <> ${job.customer_id} AND ${companyIsPro} = ${pro}
    ORDER BY c.fazaa_score DESC NULLS LAST LIMIT ${NOTIFY_LIMIT}`;
  for (const c of companies) await notify(c.owner_id, 'open_job_new', { id: job.id }, `/company/jobs/${job.id}`, {}).catch(() => {});
  return companies.length;
}

/** شغل جديد: Pro أول. ولو ما فيه ولا شركة Pro تخدمه، يوصل للكل الحين عشان العميل ما ينتظر */
export async function announceJob(job) {
  const pro = await notifyJobCompanies(job, { pro: true });
  if (pro) return pro;
  await sql`UPDATE open_jobs SET free_notified_at = now() WHERE id = ${job.id}`;
  return notifyJobCompanies(job, { pro: false });
}

/** المهمة الدورية: بعد نص ساعة الشغل يوصل لباقي الشركات */
export async function runJobFreeAlerts() {
  const jobs = await sql`
    UPDATE open_jobs SET free_notified_at = now()
    WHERE free_notified_at IS NULL AND status = 'open' AND expires_at > now()
      AND created_at < now() - ${FREE_DELAY_MINUTES} * interval '1 minute'
    RETURNING *`;
  for (const job of jobs) await notifyJobCompanies(job, { pro: false });
  return { jobFreeAlerts: jobs.length };
}
