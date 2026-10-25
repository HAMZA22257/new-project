// الجولة 12: "مساعد فزعة" (يفهم المشكلة والمدينة ويطلّع أفضل الشركات، ويجاوب الأسئلة الشائعة) + "ضمان فزعة"
import { test, before, after } from 'node:test';
import { setup, assert, createAdmin, verifiedCompany, registerVerified } from './helpers.js';

let ctx;
let admin;
let ac;
let plumber;
let catalog;
before(async () => {
  ctx = await setup();
  admin = await createAdmin(ctx);
  ac = await verifiedCompany(ctx, admin, { name: 'مؤسسة البرودة للتكييف' });
  plumber = await verifiedCompany(ctx, admin, { name: 'مؤسسة السباكة السريعة', serviceSlug: 'plumbing' });
  catalog = (await ctx.client().get('/api/catalog')).body;
});
after(() => ctx.close());

const ask = (client, message, context = {}) => client.post('/api/assistant', { message, context });

let seq = 0;
async function completedRequest(customer, co) {
  const f = new FormData();
  for (const [k, v] of Object.entries({ companyId: co.companyId, serviceId: co.service.id, details: `صيانة مكيف سبليت في الصالة رقم ${++seq}`, cityId: catalog.cities[0].id, contactPhone: '0551112233' })) f.append(k, String(v));
  const ref = (await customer.request('POST', '/api/requests', { form: f })).body.ref;
  for (const status of ['accepted', 'in_progress', 'completed']) assert.equal((await co.owner.post(`/api/requests/${ref}/status`, { status })).status, 200);
  return ref;
}

test('assistant: greets visitors (no account needed) with quick service buttons', async () => {
  const res = await ask(ctx.client(), '');
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.match(res.body.reply.text, /مساعد فزعة/);
  assert.ok(res.body.reply.chips.length >= 3);
});

test('assistant: understands the problem + city in everyday words and shows the best companies', async () => {
  const res = await ask(ctx.client(), 'المكيف ما يبرد عندي في الرياض');
  const r = res.body.reply;
  assert.equal(r.context.service, 'ac');
  assert.equal(r.context.city, 'riyadh');
  assert.ok(r.companies.some((c) => c.id === ac.companyId), JSON.stringify(r));
  assert.ok(r.links.some((l) => l.to.includes('service=ac') && l.to.includes('city=riyadh')));
});

test('assistant: asks for the city, then continues from the answer alone', async () => {
  const first = (await ask(ctx.client(), 'أبي سباك ضروري')).body.reply;
  assert.equal(first.context.service, 'plumbing');
  assert.equal(first.cityPicker, true);
  const second = (await ask(ctx.client(), 'الرياض', first.context)).body.reply;
  assert.equal(second.context.city, 'riyadh');
  assert.ok(second.companies.some((c) => c.id === plumber.companyId), JSON.stringify(second));
});

test('assistant: answers common questions (cancellation, guarantee) and English messages in English', async () => {
  const cancel = (await ask(ctx.client(), 'كيف ألغي الحجز؟')).body.reply;
  assert.match(cancel.text, /24/);
  const warranty = (await ask(ctx.client(), 'وش هو الضمان؟')).body.reply;
  assert.match(warranty.text, /48/);
  const en = (await ask(ctx.client(), 'I need a plumber in Riyadh')).body.reply;
  assert.equal(en.context.service, 'plumbing');
  assert.match(en.text, /plumb/i);
});

test('assistant: tells a signed-in customer where their latest request is', async () => {
  const customer = await registerVerified(ctx, { name: 'عميل يسأل' });
  const ref = await completedRequest(customer, ac);
  const r = (await ask(customer, 'وين وصل طلبي؟')).body.reply;
  assert.ok(r.text.includes(ref), r.text);
  assert.ok(r.links[0].to.endsWith(ref));
});

test('assistant: messages it doesn’t understand are counted for the admin (no personal data)', async () => {
  await ask(ctx.client(), 'زقزقة بلبل فوق الشجرة');
  await ask(ctx.client(), 'زقزقة بلبل فوق الشجرة');
  const res = await admin.get('/api/admin/assistant');
  assert.equal(res.status, 200);
  assert.equal(res.body.ai, false);
  const miss = res.body.misses.find((m) => m.phrase.includes('زقزقه'));
  assert.equal(miss.hits, 2);
});

test('guarantee: company picks a period → badge in search + "with guarantee" filter', async () => {
  assert.equal((await ac.owner.patch('/api/company', { warrantyDays: 5 })).status, 422, 'only the listed periods');
  assert.equal((await ac.owner.patch('/api/company', { warrantyDays: 30 })).status, 200);
  const all = (await ctx.client().get('/api/search?service=ac')).body.results;
  assert.equal(all.find((c) => c.id === ac.companyId).warrantyDays, 30);
  const only = (await ctx.client().get('/api/search?warranty=1')).body.results.map((c) => c.id);
  assert.ok(only.includes(ac.companyId) && !only.includes(plumber.companyId));
  assert.equal((await ctx.client().get(`/api/companies/${ac.slug}`)).body.company.warrantyDays, 30);
});

test('guarantee: claim → company schedules a free visit → customer confirms it’s fixed', async () => {
  const customer = await registerVerified(ctx, { name: 'عميل الضمان' });
  const ref = await completedRequest(customer, ac);
  const view = (await customer.get(`/api/requests/${ref}`)).body.request.warranty;
  assert.equal(view.days, 30);
  assert.equal(view.canClaim, true);
  assert.equal((await ac.owner.post(`/api/requests/${ref}/warranty`, { reason: 'رجع يسرّب' })).status, 403, 'only the customer claims');

  const claimed = await customer.post(`/api/requests/${ref}/warranty`, { reason: 'المكيف رجع يسرّب ماء' });
  assert.equal(claimed.status, 201, JSON.stringify(claimed.body));
  assert.equal(claimed.body.request.warranty.claim.status, 'open');
  assert.equal((await customer.post(`/api/requests/${ref}/warranty`, { reason: 'مرة ثانية' })).body.error.code, 'warranty_already_claimed');
  const [n] = await ctx.sql`SELECT n.data FROM notifications n JOIN companies c ON c.owner_id = n.user_id WHERE c.id = ${ac.companyId} AND n.type = 'warranty_claim'`;
  assert.equal(n.data.ref, ref);

  const day = new Date(Date.now() + 3 * 3600_000 + 2 * 86_400_000).toISOString().slice(0, 10);
  const scheduled = await ac.owner.post(`/api/requests/${ref}/warranty/respond`, { action: 'schedule', date: day, time: 'evening', note: 'نجيك نشيك التسريب' });
  assert.equal(scheduled.status, 200, JSON.stringify(scheduled.body));
  const c = (await customer.get(`/api/requests/${ref}`)).body.request.warranty.claim;
  assert.equal(c.status, 'scheduled');
  assert.equal(c.visitDate, day);
  assert.equal((await customer.post(`/api/requests/${ref}/warranty/resolve`)).status, 200);
  assert.equal((await customer.get(`/api/requests/${ref}`)).body.request.warranty.claim.status, 'resolved');
});

test('guarantee: no reply in 48 hours → marked automatically and counted in the Fazaa score; expired = no claim', async () => {
  const { runWarrantyJobs } = await import('../src/services/warranty.js');
  const { refreshFazaaScores } = await import('../src/services/fazaaScore.js');
  await refreshFazaaScores();
  const [before] = await ctx.sql`SELECT fazaa_score_parts FROM companies WHERE id = ${ac.companyId}`;

  const customer = await registerVerified(ctx, { name: 'عميل ينتظر' });
  const ref = await completedRequest(customer, ac);
  await customer.post(`/api/requests/${ref}/warranty`, { reason: 'رجع العطل نفسه' });
  await ctx.sql`UPDATE warranty_claims SET created_at = now() - interval '49 hours' WHERE request_id = (SELECT id FROM service_requests WHERE ref = ${ref})`;
  const r = await runWarrantyJobs();
  assert.ok(r.warrantyIgnored >= 1);
  assert.equal((await customer.get(`/api/requests/${ref}`)).body.request.warranty.claim.status, 'ignored');
  assert.equal((await ac.owner.post(`/api/requests/${ref}/warranty/respond`, { action: 'decline', note: 'متأخر شوي' })).body.error.code, 'warranty_closed');
  await refreshFazaaScores();
  const [afterRow] = await ctx.sql`SELECT fazaa_score_parts FROM companies WHERE id = ${ac.companyId}`;
  assert.ok(afterRow.fazaa_score_parts.reliability <= before.fazaa_score_parts.reliability);

  const old = await completedRequest(customer, ac);
  await ctx.sql`UPDATE service_requests SET completed_at = now() - interval '31 days' WHERE ref = ${old}`;
  assert.equal((await customer.get(`/api/requests/${old}`)).body.request.warranty.canClaim, false);
  assert.equal((await customer.post(`/api/requests/${old}/warranty`, { reason: 'رجع العطل' })).body.error.code, 'warranty_not_available');

  // شركة بدون ضمان: ما يطلع قسم الضمان أصلًا
  const noWarranty = await completedRequest(customer, plumber);
  assert.equal((await customer.get(`/api/requests/${noWarranty}`)).body.request.warranty, null);
});

test('honest ranking FAQ: default answer says Pro gets a small boost, and an old saved answer is updated', async () => {
  const faq = (await ctx.client().get('/api/settings')).body;
  const items = (faq.faq || faq.site?.faq || {}).items || [];
  const ranking = items.find((it) => it.qAr === 'أقدر أشتري ترتيب أعلى في نتائج البحث؟');
  assert.match(ranking.aAr, /4 نقاط من 100/);
  // نسخة محفوظة من لوحة الإدارة بالنص القديم ← الترحيل يصححها
  const fs = await import('node:fs');
  const old = { ...ranking, aAr: 'لا، ترتيب النتائج ما ينشرى. مشتركين Pro يطلعون في قسم لحاله عليه علامة واضحة، وهذا ما يأثر على ترتيب البحث.' };
  await ctx.sql`INSERT INTO platform_settings (key, value) VALUES ('site.faq', ${ctx.sql.json({ items: [items[0], old] })})
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`;
  await ctx.sql.unsafe(fs.readFileSync(new URL('../src/db/migrations/033_honest_ranking_faq.sql', import.meta.url), 'utf8'));
  const [row] = await ctx.sql`SELECT value FROM platform_settings WHERE key = 'site.faq'`;
  assert.equal(row.value.items.length, 2);
  assert.equal(row.value.items[0].qAr, items[0].qAr, 'order kept');
  assert.match(row.value.items[1].aAr, /دفعة صغيرة/);
  assert.match(row.value.items[1].aEn, /small boost/);
});
