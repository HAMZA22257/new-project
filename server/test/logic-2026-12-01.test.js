// أخطاء منطقية (1 ديسمبر 2026): مين ألغى الطلب لازم ينحسب على الطرف الصح
import { test, before, after } from 'node:test';
import { setup, assert, createAdmin, verifiedCompany, registerVerified } from './helpers.js';

let ctx;
let co;
let catalog;
before(async () => {
  ctx = await setup();
  const admin = await createAdmin(ctx);
  co = await verifiedCompany(ctx, admin, { name: 'مؤسسة المنطق للتكييف' });
  catalog = (await ctx.client().get('/api/catalog')).body;
});
after(() => ctx.close());

let seq = 0;
async function acceptedRequest(customer) {
  const f = new FormData();
  for (const [k, v] of Object.entries({ companyId: co.companyId, serviceId: co.service.id, details: `صيانة مكيف سبليت في الغرفة رقم ${++seq}`, cityId: catalog.cities[0].id, contactPhone: '0551112233' })) f.append(k, String(v));
  const ref = (await customer.request('POST', '/api/requests', { form: f })).body.ref;
  assert.equal((await co.owner.post(`/api/requests/${ref}/status`, { status: 'accepted' })).status, 200);
  return ref;
}
const reliability = async () => {
  const { refreshFazaaScores } = await import('../src/services/fazaaScore.js');
  await refreshFazaaScores();
  const [c] = await ctx.sql`SELECT fazaa_score_parts FROM companies WHERE id = ${co.companyId}`;
  return c.fazaa_score_parts.reliability;
};

test('cancellations count against whoever caused them (customer summary + company score)', async () => {
  const { customerSummary } = await import('../src/services/customerRatings.js');
  const customer = await registerVerified(ctx, { name: 'عميل الإلغاءات' });
  const [{ id: customerId }] = await ctx.sql`SELECT id FROM users WHERE name = 'عميل الإلغاءات'`;
  const start = await reliability();

  // العميل ألغى بعد القبول: عليه هو، مو على الشركة
  const mine = await acceptedRequest(customer);
  assert.equal((await customer.post(`/api/requests/${mine}/status`, { status: 'cancelled', reason: 'not_needed' })).status, 200);
  // النظام ألغى حجز فوري لأن العميل ما دفع العربون: نفس الشي
  const unpaid = await acceptedRequest(customer);
  await ctx.sql`UPDATE service_requests SET status = 'cancelled', cancel_reason = 'other' WHERE ref = ${unpaid}`;
  await ctx.sql`INSERT INTO request_events (request_id, actor_id, status, note) SELECT id, NULL, 'cancelled', 'deposit_unpaid' FROM service_requests WHERE ref = ${unpaid}`;
  assert.equal(await reliability(), start, 'company score must not drop for the customer’s cancellations');
  assert.equal((await customerSummary(customerId)).cancelled, 2);

  // الشركة ألغت بعد القبول: عليها هي، مو على العميل
  const theirs = await acceptedRequest(customer);
  assert.equal((await co.owner.post(`/api/requests/${theirs}/status`, { status: 'cancelled' })).status, 200);
  assert.ok((await reliability()) < start, 'company score drops when the company cancels');
  assert.equal((await customerSummary(customerId)).cancelled, 2, 'the company’s cancellation is not the customer’s');
});

test('a company on vacation is not "open now" (search filter, card and company page)', async () => {
  const open247 = Array.from({ length: 7 }, (_, day) => ({ day, isClosed: false, opens: '00:00', closes: '24:00' }));
  assert.equal((await co.owner.put('/api/company/hours', { hours: open247 })).status, 200);
  const c = ctx.client();
  const found = async () => (await c.get('/api/search?openNow=1')).body.results.find((r) => r.id === co.companyId);
  assert.ok((await found())?.openNow);
  const before = (await c.get(`/api/companies/${co.slug}`)).body;
  assert.equal(before.company?.openNow ?? before.openNow, true);

  await ctx.sql`UPDATE companies SET vacation_until = (now() AT TIME ZONE 'Asia/Riyadh')::date + 3 WHERE id = ${co.companyId}`;
  assert.equal(await found(), undefined);
  const page = (await c.get(`/api/companies/${co.slug}`)).body;
  assert.equal(page.company?.openNow ?? page.openNow, false);
  await ctx.sql`UPDATE companies SET vacation_until = NULL WHERE id = ${co.companyId}`;
});

test('a late recurring visit is booked for today, not a date that already passed', async () => {
  const { createSchedule, runScheduleJobs } = await import('../src/services/schedules.js');
  const customer = await registerVerified(ctx, { name: 'عميل الزيارات' });
  const ref = await acceptedRequest(customer);
  for (const status of ['in_progress', 'completed']) assert.equal((await co.owner.post(`/api/requests/${ref}/status`, { status })).status, 200);
  const [src] = await ctx.sql`SELECT id, customer_id FROM service_requests WHERE ref = ${ref}`;
  const s = await createSchedule({ customerId: src.customer_id, companyId: co.companyId, sourceRequestId: src.id, everyDays: 14 });
  await ctx.sql`UPDATE request_schedules SET next_date = next_date - 40 WHERE id = ${s.id}`;
  await runScheduleJobs();
  const [{ today }] = await ctx.sql`SELECT (now() AT TIME ZONE 'Asia/Riyadh')::date::text AS today`;
  const [visit] = await ctx.sql`SELECT preferred_date::text AS d FROM service_requests WHERE schedule_id = ${s.id}`;
  assert.equal(visit.d, today);
  const [after] = await ctx.sql`SELECT (next_date - (now() AT TIME ZONE 'Asia/Riyadh')::date)::int AS gap FROM request_schedules WHERE id = ${s.id}`;
  assert.equal(after.gap, 14);
});
