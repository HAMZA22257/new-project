// فحص الجزء ١٦ (المهام و«انشر شغلك»): كل اختبار هنا يفشل بدون الإصلاح المقابل.
import { test, before, after } from 'node:test';
import { setup, assert, createAdmin, registerVerified, verifiedCompany } from './helpers.js';

let ctx;
let admin;
let co;

before(async () => {
  ctx = await setup();
  admin = await createAdmin(ctx);
  co = await verifiedCompany(ctx, admin);
});
after(() => ctx.close());

const jobBody = () => ({ serviceId: co.service.id, details: 'أبي تنظيف 3 مكيفات سبليت في الشقة اليوم', cityId: co.city.id, contactPhone: '0559876543' });

test('many job posts at the same moment do not pass the 3 open jobs limit', async () => {
  const customer = await registerVerified(ctx);
  const results = await Promise.all(Array.from({ length: 12 }, () => customer.post('/api/jobs', jobBody())));
  const [{ id }] = await ctx.sql`SELECT id FROM users WHERE email = ${customer.email}`;
  const [{ n }] = await ctx.sql`SELECT COUNT(*)::int AS n FROM open_jobs WHERE customer_id = ${id}`;
  assert.equal(n, 3, `open jobs: ${n}`);
  assert.equal(results.filter((r) => r.status === 201).length, 3);
  assert.ok(results.filter((r) => r.status !== 201).every((r) => r.body.error.code === 'too_many_open_jobs'));
});

test('a free-plan company cannot pass its monthly offers limit by sending many offers at once', async () => {
  await ctx.sql`UPDATE companies SET plan = 'free', plan_expires_at = NULL WHERE id = ${co.companyId}`;
  // 12 شغل مفتوح من 4 عملاء، وكلها ظاهرة للباقة المجانية
  for (let i = 0; i < 4; i++) {
    const customer = await registerVerified(ctx);
    for (let k = 0; k < 3; k++) assert.equal((await customer.post('/api/jobs', jobBody())).status, 201);
  }
  await ctx.sql`UPDATE open_jobs SET free_notified_at = now() WHERE free_notified_at IS NULL`;
  await ctx.sql`DELETE FROM job_bids WHERE company_id = ${co.companyId}`;
  const jobs = await ctx.sql`SELECT id FROM open_jobs WHERE status = 'open' ORDER BY id DESC LIMIT 12`;
  const results = await Promise.all(jobs.map((j) => co.owner.post(`/api/jobs/${j.id}/bids`, { amount: 250 })));
  const [{ n }] = await ctx.sql`SELECT COUNT(*)::int AS n FROM job_bids WHERE company_id = ${co.companyId}`;
  assert.equal(n, 10, `offers this month: ${n}`);
  assert.equal(results.filter((r) => r.status === 403 && r.body.error.code === 'job_bids_limit').length, 2);
});
