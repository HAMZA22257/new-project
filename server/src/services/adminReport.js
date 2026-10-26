import { sql } from '../db/index.js';
import { config } from '../config.js';
import { getSetting, setSetting } from './settings.js';
import { sendMail, emails } from '../integrations/email.js';
import { funnelReport } from './funnel.js';

/*
  تقرير أسبوعي لصاحب الموقع على الإيميل (كل 7 أيام): الطلبات، الشركات الجديدة، الفلوس، والمشاكل اللي تحتاجه.
  كل رقم معه رقم الأسبوع اللي قبله عشان تشوف الاتجاه.
*/
const KEY = 'admin.weekly_report';

export async function weeklyStats() {
  const range = (from, to) => sql`created_at > now() - ${`${from} days`}::interval AND created_at <= now() - ${`${to} days`}::interval`;
  const one = async (q) => (await q)[0];
  const period = async (from, to) =>
    one(sql`
      SELECT
        (SELECT COUNT(*)::int FROM users WHERE role = 'customer' AND ${range(from, to)}) AS customers,
        (SELECT COUNT(*)::int FROM companies WHERE verified_at > now() - ${`${from} days`}::interval AND verified_at <= now() - ${`${to} days`}::interval) AS companies,
        (SELECT COUNT(*)::int FROM service_requests WHERE ${range(from, to)}) AS requests,
        (SELECT COUNT(*)::int FROM service_requests WHERE status = 'completed' AND completed_at > now() - ${`${from} days`}::interval AND completed_at <= now() - ${`${to} days`}::interval) AS completed,
        (SELECT COALESCE(SUM(amount_halalas), 0)::bigint FROM request_payments WHERE kind = 'charge' AND applied AND paid_at > now() - ${`${from} days`}::interval AND paid_at <= now() - ${`${to} days`}::interval) AS paid,
        (SELECT COALESCE(SUM(commission_halalas), 0)::bigint FROM request_payouts WHERE ${range(from, to)}) AS commission`);
  const [now, before] = [await period(7, 0), await period(14, 7)];
  const todo = await one(sql`
    SELECT
      (SELECT COUNT(*)::int FROM request_payouts WHERE status = 'pending') AS payouts,
      (SELECT COALESCE(SUM(amount_halalas), 0)::bigint FROM request_payouts WHERE status = 'pending') AS payouts_amount,
      (SELECT COUNT(*)::int FROM payment_issues WHERE status = 'escalated') AS issues,
      (SELECT COUNT(*)::int FROM reports WHERE status = 'open') AS reports,
      (SELECT COUNT(*)::int FROM error_logs WHERE resolved_at IS NULL AND last_seen > now() - interval '7 days') AS errors`).catch(() => ({}));
  return { now, before, todo, funnel: await funnelReport(7) };
}

export async function runAdminWeeklyReport() {
  const last = await getSetting(KEY);
  if (last?.at && Date.now() - new Date(last.at).getTime() < 7 * 86_400_000) return { adminReport: 0 };
  const admins = await sql`SELECT name, email FROM users WHERE role = 'admin' AND status = 'active'`;
  if (!admins.length) return { adminReport: 0 };
  await setSetting(KEY, { at: new Date().toISOString() });
  const stats = await weeklyStats();
  for (const a of admins) await sendMail({ to: a.email, ...emails.adminWeekly(a.name, stats, `${config.appUrl}/admin`) }).catch(() => {});
  return { adminReport: admins.length };
}
