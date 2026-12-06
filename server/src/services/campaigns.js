import { sql } from '../db/index.js';
import { notify } from './notifications.js';
import { isPro } from './companies.js';

/*
  "ذكّر عملاءك": رسالة من الشركة لعملائها اللي خلصوا معها طلب (آخر سنتين) — الكل، أو اللي ما رجعوا من 3 شهور.
  مرتين بالشهر (4 لـ Pro)، توصل كإشعار وإيميل، والعميل يوقفها بضغطة من صفحة الشركة.
*/
export const MONTHLY = { free: 2, pro: 4 };
const MAX_RECIPIENTS = 2000;

export const monthlyLimit = (company) => (isPro(company) ? MONTHLY.pro : MONTHLY.free);

export async function sentThisMonth(companyId, q = sql) {
  const [{ n }] = await q`
    SELECT COUNT(*)::int AS n FROM company_campaigns
    WHERE company_id = ${companyId} AND date_trunc('month', created_at AT TIME ZONE 'Asia/Riyadh') = date_trunc('month', now() AT TIME ZONE 'Asia/Riyadh')`;
  return n;
}

/** العملاء اللي توصلهم الرسالة */
export async function audienceIds(company, { audience = 'all', serviceId = null } = {}, q = sql) {
  const rows = await q`
    SELECT DISTINCT sr.customer_id AS id FROM service_requests sr JOIN users u ON u.id = sr.customer_id AND u.status = 'active' AND u.role = 'customer'
    WHERE sr.company_id = ${company.id} AND sr.status = 'completed' AND sr.completed_at > now() - interval '2 years'
      AND sr.customer_id <> ${company.owner_id}
      ${serviceId ? q`AND sr.service_id = ${serviceId}` : q``}
      AND NOT EXISTS (SELECT 1 FROM company_mutes m WHERE m.company_id = ${company.id} AND m.user_id = sr.customer_id)
      ${audience === 'inactive'
        ? q`AND NOT EXISTS (SELECT 1 FROM service_requests x WHERE x.company_id = ${company.id} AND x.customer_id = sr.customer_id AND x.created_at > now() - interval '90 days')`
        : q``}
    LIMIT ${MAX_RECIPIENTS}`;
  return rows.map((r) => r.id);
}

/** يحفظ الحملة ويرجع مستلميها. الإرسال نفسه في deliverCampaign بعد ما تنقفل المعاملة */
export async function saveCampaign(company, { title, body, audience, serviceId }, q = sql) {
  const ids = await audienceIds(company, { audience, serviceId }, q);
  if (!ids.length) return { recipients: 0 };
  const [c] = await q`
    INSERT INTO company_campaigns (company_id, title, body, audience, service_id, recipients)
    VALUES (${company.id}, ${title}, ${body}, ${audience}, ${serviceId ?? null}, ${ids.length}) RETURNING *`;
  return { ...c, ids };
}

export async function deliverCampaign(company, { title, body, ids }) {
  for (const id of ids) {
    await notify(id, 'company_campaign', { company: company.name, title, body, slug: company.slug }, `/companies/${company.slug}?from=campaign`, { email: true }).catch(() => {});
  }
}

/** "تابع الشركة": اللي حفظوا الشركة في المحفوظة يوصلهم إشعار لما تنزّل عرض أو عرض حي جديد */
export async function notifyFollowers(company, { title, link, kind = 'offer' }) {
  const rows = await sql`
    SELECT f.user_id FROM favorites f JOIN users u ON u.id = f.user_id AND u.status = 'active'
    WHERE f.company_id = ${company.id} AND f.user_id <> ${company.owner_id}
      AND NOT EXISTS (SELECT 1 FROM company_mutes m WHERE m.company_id = ${company.id} AND m.user_id = f.user_id)
    LIMIT 1000`;
  for (const r of rows) await notify(r.user_id, 'company_followed_offer', { company: company.name, title, kind }, link).catch(() => {});
  return rows.length;
}
