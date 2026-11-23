import { sql } from '../db/index.js';
import { randomRef } from '../lib/crypto.js';
import { notify } from './notifications.js';

/** "عرض الحي": شكل العرض للواجهة */
export const dealView = (d) => ({
  id: d.id,
  companyId: d.company_id,
  serviceId: d.service_id,
  cityId: d.city_id,
  areaId: d.area_id,
  title: d.title,
  details: d.details,
  basePrice: Number(d.base_price),
  dealPrice: Math.round(Number(d.base_price) * (100 - d.discount_percent)) / 100,
  percent: d.discount_percent,
  minPeople: d.min_people,
  maxPeople: d.max_people,
  joined: d.joined ?? 0,
  endsAt: d.ends_at,
  status: d.status === 'open' && new Date(d.ends_at) < new Date() ? 'failed' : d.status,
  createdAt: d.created_at,
});

export async function joinedCount(dealId, q = sql) {
  const [{ n }] = await q`SELECT COUNT(*)::int AS n FROM group_deal_members WHERE deal_id = ${dealId}`;
  return n;
}

/** العرض اكتمل: طلب لكل مشترك ما انفتح له طلب للحين (بالسعر المخفّض) */
export async function openRequestsFor(d, tx, { justReached = false } = {}) {
  // الحساب الموقوف أو المحذوف ما ينفتح له طلب (ولا تنتقل بياناته للشركة)
  const members = await tx`SELECT m.* FROM group_deal_members m JOIN users u ON u.id = m.user_id AND u.status = 'active' WHERE m.deal_id = ${d.id} AND m.request_id IS NULL`;
  const price = Math.round(Number(d.base_price) * (100 - d.discount_percent)) / 100;
  const label = `عرض الحي: ${d.title} — خصم ${d.discount_percent}%`.slice(0, 200);
  const [company] = await tx`SELECT id, name, owner_id FROM companies WHERE id = ${d.company_id}`;
  for (const m of members) {
    const ref = `SL-${randomRef(8)}`;
    const [row] = await tx`
      INSERT INTO service_requests (ref, customer_id, company_id, service_id, details, city_id, area_id, address, preferred_time, contact_phone, package_label, package_amount)
      VALUES (${ref}, ${m.user_id}, ${d.company_id}, ${d.service_id}, ${`${label}${d.details ? `\n${d.details}` : ''}`.slice(0, 2000)}, ${d.city_id}, ${d.area_id},
              ${m.address}, 'any', ${m.contact_phone}, ${label}, ${price})
      RETURNING id`;
    await tx`UPDATE group_deal_members SET request_id = ${row.id} WHERE deal_id = ${d.id} AND user_id = ${m.user_id}`;
    await tx`INSERT INTO request_events (request_id, actor_id, status, note) VALUES (${row.id}, ${m.user_id}, 'new', 'group_deal')`;
    await notify(m.user_id, 'deal_reached', { title: d.title, ref }, `/account/requests/${ref}`, { email: true }, tx);
  }
  if (members.length) {
    await notify(company.owner_id, 'deal_company_reached', { title: d.title, count: members.length, first: justReached }, '/company/requests', { email: true }, tx);
  }
}

/** المهمة: العروض اللي خلص وقتها وما اكتملت ← تنقفل ونبلّغ المشتركين */
export async function runDealJobs() {
  const failed = await sql`UPDATE group_deals SET status = 'failed' WHERE status = 'open' AND ends_at < now() RETURNING *`;
  for (const d of failed) {
    const members = await sql`SELECT user_id FROM group_deal_members WHERE deal_id = ${d.id}`;
    for (const m of members) await notify(m.user_id, 'deal_failed', { title: d.title }, '/deals').catch(() => {});
  }
  return { dealsFailed: failed.length };
}
