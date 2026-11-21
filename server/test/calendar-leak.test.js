// فحص الأمان (2026-11-16): حساب شركة جديد بدون ملف شركة كان يسحب مواعيد كل الشركات من رابط التقويم.
import { test, before, after } from 'node:test';
import { setup, assert, createAdmin, verifiedCompany, registerVerified } from './helpers.js';

let ctx;
before(async () => {
  ctx = await setup();
});
after(() => ctx.close());

test('a company account without a company profile gets no calendar feed; real owners still get only their own', async () => {
  const admin = await createAdmin(ctx);
  const co = await verifiedCompany(ctx, admin, { name: 'تكييف التقويم' });
  const customer = await registerVerified(ctx, { name: 'عميل التقويم' });
  const catalog = (await ctx.client().get('/api/catalog')).body;
  const form = new FormData();
  const fields = { companyId: co.companyId, serviceId: co.service.id, details: 'المكيف ما يبرد ويحتاج فحص', cityId: catalog.cities.find((c) => c.slug === 'riyadh').id, contactPhone: '0559876543' };
  for (const [k, v] of Object.entries(fields)) form.append(k, String(v));
  const created = await customer.request('POST', '/api/requests', { form });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const ref = created.body.ref;
  const day = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
  await ctx.sql`UPDATE service_requests SET status = 'accepted', appointment_date = ${day}::date, appointment_time = 'evening' WHERE ref = ${ref}`;

  const owner = await co.owner.get('/api/me/calendar-feed');
  const ownerFeed = await ctx.client().get(new URL(owner.body.url).pathname);
  assert.equal(ownerFeed.status, 200);
  assert.ok(ownerFeed.buffer.toString().includes(`UID:${ref}@fazaa`), 'the real owner sees the appointment');

  // حساب "شركة" جديد: سجّل لكن ما أنشأ ملف شركة بعد
  const bare = await registerVerified(ctx, { accountType: 'company', name: 'مالك جديد' });
  const link = await bare.get('/api/me/calendar-feed');
  assert.equal(link.status, 200, 'the link itself is still handed out');
  const leak = await ctx.client().get(new URL(link.body.url).pathname);
  assert.equal(leak.status, 404, 'but it shows nothing, certainly not other companies’ appointments');
  assert.ok(!leak.buffer.toString().includes(ref));
});
