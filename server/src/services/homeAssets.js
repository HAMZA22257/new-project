import { sql } from '../db/index.js';
import { notify } from './notifications.js';

/*
  "بيتي": أجهزة العميل وموعد صيانتها الجاي — نذكّره مرة وحدة قبل الموعد بأسبوع.
*/
// النوع ← الخدمة اللي تصلّحه، وكل كم شهر تنصح فيه الصيانة
export const ASSET_KINDS = {
  ac: { service: 'ac', months: 6 },
  water_heater: { service: 'plumbing', months: 12 },
  car: { service: 'car-maintenance', months: 6 },
  appliance: { service: 'appliances', months: 12 },
  water_tank: { service: 'tank-cleaning', months: 6 },
  water_filter: { service: 'water-filters', months: 6 },
  pool: { service: 'pools', months: 1 },
  pest: { service: 'pest-control', months: 6 },
  generator: { service: 'generators', months: 6 },
  elevator: { service: 'elevators', months: 3 },
  fire_safety: { service: 'fire-safety', months: 12 },
  other: { service: null, months: 12 },
};

const iso = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);
export function nextDue(a) {
  if (!a.last_service_on) return null;
  const d = new Date(a.last_service_on);
  d.setUTCMonth(d.getUTCMonth() + a.every_months);
  return iso(d);
}
export const assetView = (a) => {
  const due = nextDue(a);
  const days = due ? Math.round((new Date(`${due}T00:00:00Z`).getTime() - Date.now()) / 86_400_000) : null;
  return {
    id: a.id,
    kind: a.kind,
    label: a.label,
    brand: a.brand,
    everyMonths: a.every_months,
    lastServiceOn: iso(a.last_service_on),
    nextDueOn: due,
    dueInDays: days,
    serviceSlug: ASSET_KINDS[a.kind]?.service || null,
    notes: a.notes,
  };
};

/** المهمة: تذكير قبل الموعد بأسبوع (مرة لكل موعد) */
export async function runAssetJobs({ limit = 200 } = {}) {
  const due = await sql`
    SELECT a.* FROM home_assets a JOIN users u ON u.id = a.user_id AND u.status = 'active'
    WHERE a.last_service_on IS NOT NULL
      AND (a.last_service_on + make_interval(months => a.every_months))::date <= (now() AT TIME ZONE 'Asia/Riyadh')::date + 7
      AND a.reminded_for IS DISTINCT FROM (a.last_service_on + make_interval(months => a.every_months))::date
    LIMIT ${limit}`;
  for (const a of due) {
    const dueOn = nextDue(a);
    const [mine] = await sql`UPDATE home_assets SET reminded_for = ${dueOn} WHERE id = ${a.id} AND reminded_for IS DISTINCT FROM ${dueOn}::date RETURNING id`;
    if (mine) await notify(a.user_id, 'asset_due', { label: a.label, date: dueOn }, '/account/home', { email: true }).catch(() => {});
  }
  return { assetReminders: due.length };
}
