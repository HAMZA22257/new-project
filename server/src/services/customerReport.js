import { sql } from '../db/index.js';
import { config } from '../config.js';
import { sendMail, emails } from '../integrations/email.js';
import { pointsBalance } from './loyalty.js';
import { assetView } from './homeAssets.js';
import { walletBalance } from './gifts.js';

/*
  تقرير العميل الشهري: أول الشهر (بتوقيت الرياض) نرسل لكل عميل كان له نشاط آخر 3 شهور ملخص الشهر اللي فات:
  كم طلب خلص، كم صرف ووفّر، نقاطه ورصيده، والصيانات اللي قرّب موعدها من "بيتي". مرة وحدة بالشهر، ويقدر يوقفه.
*/
const BATCH = 200;

export async function runCustomerMonthlyReports(now = Date.now()) {
  const r = new Date(now + 3 * 3600_000);
  const month = r.toISOString().slice(0, 7);
  const prevStart = new Date(Date.UTC(r.getUTCFullYear(), r.getUTCMonth() - 1, 1)).toISOString().slice(0, 10);
  const thisStart = `${month}-01`;
  const prevLabel = prevStart.slice(0, 7);
  const users = await sql`
    SELECT u.id, u.name, u.email FROM users u
    WHERE u.role = 'customer' AND u.status = 'active' AND u.monthly_report AND u.email_verified_at IS NOT NULL
      AND u.monthly_report_month IS DISTINCT FROM ${month}
      AND (EXISTS (SELECT 1 FROM service_requests sr WHERE sr.customer_id = u.id AND sr.created_at > now() - interval '90 days')
           OR EXISTS (SELECT 1 FROM home_assets a WHERE a.user_id = u.id))
    LIMIT ${BATCH}`;
  let sent = 0;
  for (const u of users) {
    const [mark] = await sql`UPDATE users SET monthly_report_month = ${month} WHERE id = ${u.id} AND monthly_report_month IS DISTINCT FROM ${month} RETURNING id`;
    if (!mark) continue;
    const [s] = await sql`
      SELECT COUNT(*)::int AS completed,
             COALESCE(SUM(COALESCE(quote_amount, package_amount, 0)), 0)::float8 AS spent,
             COALESCE(SUM(pay_discount_halalas), 0)::float8 / 100 AS saved
      FROM service_requests
      WHERE customer_id = ${u.id} AND status = 'completed'
        AND (completed_at AT TIME ZONE 'Asia/Riyadh')::date >= ${prevStart}::date AND (completed_at AT TIME ZONE 'Asia/Riyadh')::date < ${thisStart}::date`;
    const assets = (await sql`SELECT * FROM home_assets WHERE user_id = ${u.id}`).map(assetView).filter((a) => a.dueInDays != null && a.dueInDays <= 30).sort((a, b) => a.dueInDays - b.dueInDays).slice(0, 5);
    const points = await pointsBalance(u.id);
    const wallet = (await walletBalance(u.id)) / 100;
    // ما فيه شي يستاهل الإيميل: نتخطاه (وانحسب الشهر)
    if (!s.completed && !assets.length && !points && !wallet) continue;
    await sendMail({ to: u.email, ...emails.customerMonthly({ name: u.name, month: prevLabel, ...s, points, wallet, assets, link: `${config.appUrl}/account`, homeLink: `${config.appUrl}/account/home`, profileLink: `${config.appUrl}/account/profile` }) }).catch(() => {});
    sent++;
  }
  return { customerReports: sent };
}
