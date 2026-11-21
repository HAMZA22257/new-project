import { sql } from '../db/index.js';

/*
  مراقبة السرعة (للإدارة):
    - الطلبات البطيئة على الخادم: كل طلب أخذ ثانية أو أكثر ينحسب على "مساره" (بدون أي بيانات عن المستخدم)
    - سرعة الموقع عند الزوار الحقيقيين (Web Vitals) من المتصفح: LCP / INP / CLS / TTFB / FCP — حسب الصفحة والجهاز
*/

export const SLOW_MS = 1000;
export const VITALS = ['LCP', 'INP', 'CLS', 'TTFB', 'FCP'];

/** "POST /api/requests/:ref/status" — الأرقام والمراجع تتبدل برموز عشان كل المسارات المتشابهة تتجمع */
function routeOf(req) {
  const path = req.route ? `${req.baseUrl}${req.route.path}` : req.originalUrl.split('?')[0];
  const generic = path.replace(/\/SL-[A-Z0-9]{8}/g, '/:ref').replace(/\/\d+(?=\/|$)/g, '/:id');
  return `${req.method} ${generic}`.slice(0, 160);
}

export function recordSlow(req, ms) {
  sql`
    INSERT INTO slow_routes (day, route, hits, total_ms, max_ms) VALUES (current_date, ${routeOf(req)}, 1, ${ms}, ${ms})
    ON CONFLICT (day, route) DO UPDATE SET hits = slow_routes.hits + 1, total_ms = slow_routes.total_ms + EXCLUDED.total_ms,
      max_ms = GREATEST(slow_routes.max_ms, EXCLUDED.max_ms)`.catch(() => {});
}

const VITALS_PER_DAY = 50_000;
let vitalsToday = { day: '', n: 0 };

export async function recordVitals({ metrics, page, mobile, net }) {
  const day = new Date().toISOString().slice(0, 10);
  if (vitalsToday.day !== day) vitalsToday = { day, n: 0 };
  if (vitalsToday.n >= VITALS_PER_DAY) return;
  vitalsToday.n += metrics.length;
  const rows = metrics.map((m) => ({ name: m.name, value: Math.round(m.value), page, mobile, net: net || null }));
  if (rows.length) await sql`INSERT INTO web_vitals ${sql(rows, 'name', 'value', 'page', 'mobile', 'net')}`;
}

/** تقرير آخر 7 أيام */
export async function performanceReport() {
  const [slow, vitals] = await Promise.all([
    sql`
      SELECT route, SUM(hits)::int AS hits, ROUND(SUM(total_ms)::numeric / SUM(hits))::int AS avg_ms, MAX(max_ms)::int AS max_ms
      FROM slow_routes WHERE day > current_date - 7 GROUP BY route ORDER BY SUM(hits) DESC LIMIT 20`,
    sql`
      SELECT page, name, mobile, COUNT(*)::int AS n, (percentile_cont(0.75) WITHIN GROUP (ORDER BY value))::int AS p75
      FROM web_vitals WHERE day > current_date - 7 GROUP BY page, name, mobile ORDER BY COUNT(*) DESC, page, mobile, name LIMIT 300`,
  ]);
  return {
    slow: slow.map((r) => ({ route: r.route, hits: r.hits, avgMs: r.avg_ms, maxMs: r.max_ms })),
    vitals: vitals.map((r) => ({ page: r.page, name: r.name, mobile: r.mobile, samples: r.n, p75: r.p75 })),
  };
}

export async function prunePerformance() {
  const a = await sql`DELETE FROM slow_routes WHERE day < current_date - 30`;
  const b = await sql`DELETE FROM web_vitals WHERE day < current_date - 30`;
  return a.count + b.count;
}
