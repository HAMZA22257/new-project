// الجولة 25: تقييم الفني، التوزيع التلقائي، مستويات العملاء، «سنتك مع فزعة»، قوالب العروض، رسوم وأسئلة وفيديو الشركة،
// خريطة الطلب، تنبيهات الاحتيال، تقرير الإيرادات، رسالة الشركات بالإيميل، llms.txt، صور خريطة الموقع، حالة الخدمة، الفحص الشهري
import { test, before, after } from 'node:test';
import { setup, assert, createAdmin, verifiedCompany, registerVerified, outbox, uniqueEmail } from './helpers.js';

let ctx;
let admin;
let co;
before(async () => {
  ctx = await setup();
  admin = await createAdmin(ctx);
  co = await verifiedCompany(ctx, admin, { name: 'مؤسسة الجولة 25 للتكييف' });
});
after(() => ctx.close());

async function newRequest(customer, company = co) {
  const f = new FormData();
  for (const [k, v] of Object.entries({ companyId: company.companyId, serviceId: company.service.id, details: 'صيانة مكيف سبليت في الصالة', cityId: company.city.id, contactPhone: '0551112233' })) f.append(k, String(v));
  const res = await customer.request('POST', '/api/requests', { form: f });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.ref;
}

test('auto-assign sends an accepted request to the technician with the least work, and the customer can rate the technician', async () => {
  assert.equal((await admin.post(`/api/admin/companies/${co.companyId}/plan`, { action: 'grant', planCode: 'pro_monthly', amount: 199, note: 'اختبار' })).status, 200);
  for (const name of ['فني أول', 'فني ثاني']) assert.equal((await co.owner.post('/api/company/team', { name, email: uniqueEmail('tech') })).status, 201);
  assert.equal((await co.owner.patch('/api/company', { autoAssign: true })).status, 200);
  assert.equal((await co.owner.get('/api/company')).body.company.autoAssign, true);
  const customer = await registerVerified(ctx);
  const first = await newRequest(customer);
  const second = await newRequest(customer);
  for (const ref of [first, second]) assert.equal((await co.owner.post(`/api/requests/${ref}/status`, { status: 'accepted' })).status, 200);
  const techs = await ctx.sql`SELECT assigned_to FROM service_requests WHERE ref IN (${first}, ${second})`;
  assert.equal(new Set(techs.map((t) => t.assigned_to)).size, 2, 'one each — the least busy first');
  assert.ok(techs.every((t) => t.assigned_to));

  for (const status of ['in_progress', 'completed']) await co.owner.post(`/api/requests/${first}/status`, { status });
  const view = (await customer.get(`/api/requests/${first}`)).body.request;
  assert.ok(view.technician?.name);
  const f = new FormData();
  for (const [k, v] of Object.entries({ quality: 5, punctuality: 4, conduct: 5, value: 4, techRating: 2 })) f.append(k, String(v));
  assert.equal((await customer.request('POST', `/api/requests/${first}/review`, { form: f })).status, 201);
  const [rv] = await ctx.sql`SELECT tech_rating FROM reviews WHERE request_id = (SELECT id FROM service_requests WHERE ref = ${first})`;
  assert.equal(rv.tech_rating, 2);
  const team = (await co.owner.get('/api/company/team')).body.team;
  assert.ok(team.some((m) => m.rating === 2), 'the technician’s own stars count for him');
  await co.owner.patch('/api/company', { autoAssign: false });
  await ctx.sql`UPDATE companies SET plan = 'free', plan_expires_at = NULL WHERE id = ${co.companyId}`;
});

test('customer tiers: silver after 3 completed jobs gives 1.25× points; the year summary counts them', async () => {
  const customer = await registerVerified(ctx);
  const refs = [];
  for (let i = 0; i < 3; i++) refs.push(await newRequest(customer));
  for (const ref of refs) {
    await co.owner.post(`/api/requests/${ref}/status`, { status: 'accepted' });
    assert.equal((await co.owner.post(`/api/requests/${ref}/quote`, { amount: 200 })).status, 200);
    for (const status of ['in_progress', 'completed']) assert.equal((await co.owner.post(`/api/requests/${ref}/status`, { status })).status, 200);
  }
  // النقاط على الشغل المدفوع عن طريق فزعة بس
  await ctx.sql`UPDATE service_requests SET pay_status = 'released' WHERE ref = ANY(${refs})`;
  const { runLoyaltyJobs } = await import('../src/services/loyalty.js');
  await runLoyaltyJobs();
  const points = await ctx.sql`SELECT points FROM loyalty_ledger WHERE reason = 'request_completed' AND user_id = (SELECT id FROM users WHERE email = ${customer.email}) ORDER BY points`;
  assert.deepEqual(points.map((p) => p.points), [25, 25, 25], 'all three land after the third job, at the silver rate');
  const loyalty = (await customer.get('/api/me/loyalty')).body;
  assert.equal(loyalty.tier.name, 'silver');
  assert.deepEqual(loyalty.tier.next, { name: 'gold', at: 10 });
  const year = (await customer.get(`/api/me/year?year=${new Date().getFullYear()}`)).body;
  assert.equal(year.completed, 3);
  assert.equal(year.spent, 600);
  assert.equal(year.companies[0].count, 3);
  assert.equal(year.pointsEarned, 75);
});

test('quote templates, extra fees, company FAQs and the intro video endpoint', async () => {
  const saved = await co.owner.post('/api/company/quote-templates', { name: 'تنظيف 3 مكيفات', items: [{ label: 'تنظيف مكيف سبليت', qty: 3, price: 80 }], vat: 'added' });
  assert.equal(saved.status, 201, JSON.stringify(saved.body));
  assert.equal(saved.body.templates[0].items[0].qty, 3);
  const other = await verifiedCompany(ctx, admin, { name: 'شركة ثانية للقوالب' });
  assert.equal((await other.owner.get('/api/company/quote-templates')).body.templates.length, 0, 'each company sees its own');
  assert.equal((await other.owner.del(`/api/company/quote-templates/${saved.body.templates[0].id}`)).status, 200);
  assert.equal((await co.owner.get('/api/company/quote-templates')).body.templates.length, 1, 'another company cannot delete it');

  const blocked = await co.owner.patch('/api/company', { faqs: [{ q: 'كيف أتواصل؟', a: 'كلمنا على 0551234567' }] });
  assert.equal(blocked.body.error.code, 'contact_info_blocked');
  assert.equal((await co.owner.patch('/api/company', { urgentFee: 50, nightFee: 30, faqs: [{ q: 'تشتغلون يوم الجمعة؟', a: 'إيه، بعد العصر.' }] })).status, 200);
  const [{ slug }] = await ctx.sql`SELECT slug FROM companies WHERE id = ${co.companyId}`;
  const pub = (await ctx.client().get(`/api/companies/${slug}`)).body.company;
  assert.equal(pub.urgentFee, 50);
  assert.equal(pub.nightFee, 30);
  assert.equal(pub.faqs[0].a, 'إيه، بعد العصر.');
  assert.equal(pub.introVideo, null);
  assert.equal((await ctx.client().get(`/api/companies/${slug}/video`)).status, 404);
  assert.equal((await co.owner.post('/api/company/intro-video', {})).status, 422);
});

test('district demand is a Pro feature; admin fraud signals and monthly revenue', async () => {
  assert.equal((await co.owner.get('/api/company/demand')).body.error.code, 'pro_required');
  await ctx.sql`UPDATE companies SET plan = 'pro', plan_expires_at = now() + interval '1 day' WHERE id = ${co.companyId}`;
  assert.ok(Array.isArray((await co.owner.get('/api/company/demand')).body.areas));
  await ctx.sql`UPDATE companies SET plan = 'free', plan_expires_at = NULL WHERE id = ${co.companyId}`;

  const a = await registerVerified(ctx);
  const b = await registerVerified(ctx);
  await ctx.sql`UPDATE users SET phone = '+966559998877' WHERE email IN (${a.email}, ${b.email})`;
  const fraud = (await admin.get('/api/admin/fraud')).body;
  assert.ok(fraud.phones.some((p) => p.key === '+966559998877' && p.users.length === 2));
  assert.equal((await a.get('/api/admin/fraud')).status, 403);

  const revenue = (await admin.get('/api/admin/revenue')).body.months;
  assert.equal(revenue.length, 12);
  assert.ok('net' in revenue[0] && 'services' in revenue[0]);
});

test('broadcast to companies can also go by email', async () => {
  const before = (await outbox()).length;
  const res = await admin.post('/api/admin/notifications/broadcast', { audience: 'companies', titleAr: 'تحديث للشركات', titleEn: 'Update', bodyAr: 'فيه ميزة جديدة', bodyEn: 'New feature', email: true });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.emailed, true);
  for (let i = 0; i < 50 && (await outbox()).length === before; i++) await new Promise((r) => setTimeout(r, 100));
  assert.ok((await outbox()).length > before, 'emails go out in the background');
});

test('llms.txt, sitemap images, the status page and the monthly site check', async () => {
  const llms = await ctx.client().get('/llms.txt');
  assert.equal(llms.status, 200);
  assert.match(llms.buffer.toString('utf8'), /# فزعة/);
  const map = (await ctx.client().get('/sitemap.xml')).buffer.toString('utf8');
  assert.match(map, /xmlns:image=/);
  const status = (await ctx.client().get('/api/status')).body;
  assert.equal(status.services.database, true);
  assert.ok(!JSON.stringify(status).match(/key|secret/i), 'no keys or details');
  const { runSiteCheck } = await import('../src/services/siteCheck.js');
  const out = await runSiteCheck({ base: ctx.base });
  assert.ok(out.siteChecked > 0);
  assert.equal(out.broken, 0, JSON.stringify(out.details.broken));
});

