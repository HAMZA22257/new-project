// فحص الجزء ١٧ (قاعدة البيانات): كل اختبار هنا يفشل بدون الإصلاح المقابل.
import { test, before, after } from 'node:test';
import { setup, assert, createAdmin, verifiedCompany } from './helpers.js';

let ctx;
let admin;
let co;

before(async () => {
  ctx = await setup();
  admin = await createAdmin(ctx);
  co = await verifiedCompany(ctx, admin);
});
after(() => ctx.close());

test('a payment made half an hour after midnight (Riyadh) on the 1st counts in the new month, not the old one', async () => {
  const [{ id: planId }] = await ctx.sql`SELECT id FROM plans ORDER BY id LIMIT 1`;
  // أول الشهر 00:30 بتوقيت الرياض = آخر يوم من الشهر اللي قبله 21:30 بتوقيت UTC
  await ctx.sql`
    INSERT INTO payments (ref, company_id, plan_id, amount_halalas, status, provider, paid_at)
    VALUES ('PAY-AUDIT17', ${co.companyId}, ${planId}, 7700, 'paid', 'manual',
            (date_trunc('month', now() AT TIME ZONE 'Asia/Riyadh') + interval '30 minutes') AT TIME ZONE 'Asia/Riyadh')`;
  const [{ month }] = await ctx.sql`SELECT to_char(now() AT TIME ZONE 'Asia/Riyadh', 'YYYY-MM') AS month`;
  const stats = await admin.get('/api/admin/stats');
  assert.equal(stats.body.totals.revenueMonth, 77, JSON.stringify(stats.body.totals));
  const revenue = await admin.get('/api/admin/revenue');
  assert.equal(revenue.status, 200, JSON.stringify(revenue.body));
  assert.equal(revenue.body.months[0].month, month);
  assert.equal(revenue.body.months[0].subscriptions, 77, JSON.stringify(revenue.body.months.slice(0, 2)));
});
