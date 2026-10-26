import { sql } from '../db/index.js';

/*
  "فين الناس بتقف": كل خطوة تنحسب مرة لكل زيارة (المتصفح يرسلها مرة بالجلسة)، وإرسال الطلب ينحسب من السيرفر.
  أرقام يومية بس — بدون أي بيانات عن الشخص.
*/
export const FUNNEL_STEPS = ['visit', 'search', 'company_view', 'request_form', 'request_sent'];

export async function countStep(step, n = 1) {
  if (!FUNNEL_STEPS.includes(step)) return;
  await sql`
    INSERT INTO funnel_daily (day, step, count) VALUES ((now() AT TIME ZONE 'Asia/Riyadh')::date, ${step}, ${n})
    ON CONFLICT (day, step) DO UPDATE SET count = funnel_daily.count + EXCLUDED.count`;
}

export async function funnelReport(days = 30) {
  const rows = await sql`
    SELECT step, SUM(count)::int AS n FROM funnel_daily
    WHERE day > (now() AT TIME ZONE 'Asia/Riyadh')::date - ${days}::int GROUP BY step`;
  const by = Object.fromEntries(rows.map((r) => [r.step, r.n]));
  return FUNNEL_STEPS.map((step, i) => {
    const count = by[step] || 0;
    const prev = i ? by[FUNNEL_STEPS[i - 1]] || 0 : null;
    return { step, count, fromPrev: prev ? Math.round((count / prev) * 1000) / 10 : null };
  });
}
