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
