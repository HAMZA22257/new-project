// مزايا التفاعل: تذكير التقييم، الردود الجاهزة، التقرير الأسبوعي، تنبيهات الماركت، شارة السعر المناسب، ونجوم جوجل
import { test, before, after } from 'node:test';
import { setup, assert, createAdmin, verifiedCompany, registerVerified, makeImage, outbox } from './helpers.js';

let ctx;
let admin;
let company;
let catalog;
let meta;

before(async () => {
  ctx = await setup();
  admin = await createAdmin(ctx);
  company = await verifiedCompany(ctx, admin, { name: 'مؤسسة الاختبار للتكييف' });
  catalog = (await ctx.client().get('/api/catalog')).body;
  meta = (await ctx.client().get('/api/market/meta')).body;
});
after(async () => {
  await ctx.close();
});

const riyadh = () => catalog.cities.find((c) => c.slug === 'riyadh');

async function completedRequest(customer) {
  const form = new FormData();
  const fields = { companyId: company.companyId, serviceId: company.service.id, details: 'أحتاج صيانة مكيف سبليت في الصالة', cityId: riyadh().id, contactPhone: '0559876543' };
  for (const [k, v] of Object.entries(fields)) form.append(k, String(v));
  const created = await customer.request('POST', '/api/requests', { form });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const ref = created.body.request?.ref || created.body.ref;
  for (const status of ['accepted', 'in_progress', 'completed']) {
    assert.equal((await company.owner.post(`/api/requests/${ref}/status`, { status })).status, 200);
  }
  return ref;
}

test('review reminder: two days after completion, once, and never for reviewed requests', async () => {
  const { runReviewReminders } = await import('../src/services/engagement.js');
  const customer = await registerVerified(ctx, { name: 'عميل التذكير' });
  const pending = await completedRequest(customer);
  const reviewed = await completedRequest(customer);
  assert.equal((await customer.post(`/api/requests/${reviewed}/review`, { quality: 5, punctuality: 5, conduct: 5, value: 5, comment: 'شغل ممتاز ومرتب' })).status, 201);

  // قبل مرور يومين: ما فيه تذكير
  await runReviewReminders();
  let notes = (await customer.get('/api/me/notifications')).body.notifications;
  assert.equal(notes.filter((n) => n.type === 'review_reminder').length, 0);

  await ctx.sql`UPDATE service_requests SET completed_at = now() - interval '3 days' WHERE ref IN ${ctx.sql([pending, reviewed])}`;
  await runReviewReminders();
  await runReviewReminders(); // مرة ثانية: ما يتكرر
  notes = (await customer.get('/api/me/notifications')).body.notifications.filter((n) => n.type === 'review_reminder');
  assert.equal(notes.length, 1, 'one reminder, only for the request without a review');
  assert.equal(notes[0].data.ref, pending);
  assert.equal(notes[0].link, `/account/requests/${pending}`);
});

test('saved replies: a company keeps its own reply templates (max 20), others cannot see or delete them', async () => {
  const add = await company.owner.post('/api/company/replies', { title: 'تأكيد موعد', body: 'هلا والله، نقدر نجيك بكرة الساعة 5 العصر إن شاء الله.' });
  assert.equal(add.status, 201, JSON.stringify(add.body));
  const list = (await company.owner.get('/api/company/replies')).body.replies;
  assert.equal(list.length, 1);
  assert.equal(list[0].title, 'تأكيد موعد');

  const other = await verifiedCompany(ctx, admin, { name: 'شركة ثانية للسباكة', serviceSlug: 'plumbing' });
  assert.equal((await other.owner.get('/api/company/replies')).body.replies.length, 0);
  await other.owner.del(`/api/company/replies/${list[0].id}`);
  assert.equal((await company.owner.get('/api/company/replies')).body.replies.length, 1, 'cannot delete another company’s reply');
  assert.equal((await company.owner.del(`/api/company/replies/${list[0].id}`)).status, 200);
  assert.equal((await company.owner.get('/api/company/replies')).body.replies.length, 0);
});

test('weekly report: emailed once a week to verified companies, and can be switched off', async () => {
  const { runWeeklyReports } = await import('../src/services/engagement.js');
  await ctx.sql`UPDATE companies SET weekly_report_at = now() - interval '8 days'`;
  const before = (await outbox()).length;
  const first = await runWeeklyReports();
  assert.ok(first.sent >= 1);
  const mails = (await outbox()).slice(before);
  assert.ok(mails.some((m) => /تقرير أسبوعك/.test(m.subject)));
  assert.equal((await runWeeklyReports()).sent, 0, 'not again within the week');

  assert.equal((await company.owner.patch('/api/company', { weeklyReport: false })).status, 200);
  assert.equal((await company.owner.get('/api/company')).body.company.weeklyReport, false);
  await ctx.sql`UPDATE companies SET weekly_report_at = now() - interval '8 days'`;
  const after = await runWeeklyReports();
  const mailsAfter = (await outbox()).slice(before + first.sent);
  assert.equal(mailsAfter.filter((m) => m.subject.includes('مؤسسة الاختبار للتكييف')).length, 0, 'switched-off company gets no report');
  assert.ok(after.sent >= 0);
});

function category(slug) {
  return meta.categories.flatMap((c) => [c, ...c.children]).find((c) => c.slug === slug);
}
async function publishListing(owner, overrides = {}) {
  const res = await owner.post('/api/market/seller/listings', {
    categoryId: category('steel').id, title: 'حديد تسليح فائض مقاس 12 ملم', material: 'حديد', description: 'فائض مشروع إنشائي بحالة ممتازة ومخزن في مستودع مغطى.',
    condition: 'new', specs: [], unit: 'ton', quantity: 20, minOrderQty: 2, unitPrice: 500, priceNegotiable: false, vatIncluded: true,
    cityId: riyadh().id, pickupAvailable: true, deliveryAvailable: false, pickupAddress: 'المنطقة الصناعية', ...overrides,
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const id = res.body.listing.id;
  assert.equal((await owner.upload(`/api/market/seller/listings/${id}/images`, 'photos', await makeImage())).status, 201);
  const sub = await owner.post(`/api/market/seller/listings/${id}/submit`);
  if (sub.body.listing.status === 'pending_review') await admin.post(`/api/admin/market/listings/${id}/moderate`, { action: 'approve' });
  return id;
}

test('market: "notify me" saved search alerts once for new matching listings; fair price badge', async () => {
  const { runMarketAlerts } = await import('../src/services/engagement.js');
  const buyer = await registerVerified(ctx, { name: 'مشتري حديد' });
  assert.equal((await buyer.post('/api/market/alerts', {})).status, 422, 'an alert needs at least one filter');
  const made = await buyer.post('/api/market/alerts', { q: 'حديد', city: 'riyadh' });
  assert.equal(made.status, 201, JSON.stringify(made.body));
  assert.equal((await buyer.get('/api/market/alerts')).body.alerts.length, 1);

  // إعلانات: سعرين عاديين وواحد أرخص بوضوح
  await publishListing(company.owner, { unitPrice: 500 });
  await publishListing(company.owner, { unitPrice: 520 });
  const cheap = await publishListing(company.owner, { unitPrice: 300, title: 'حديد تسليح فائض بسعر خاص' });

  const res = await runMarketAlerts();
  assert.equal(res.notified, 1);
  const notes = (await buyer.get('/api/me/notifications')).body.notifications.filter((n) => n.type === 'market_alert');
  assert.equal(notes.length, 1, 'one notification bundles all new matches');
  assert.equal(notes[0].data.count, 3);
  assert.match(notes[0].link, /^\/market\/search\?/);
  assert.equal((await runMarketAlerts()).notified, 0, 'nothing new → no repeat');

  const results = (await ctx.client().get('/api/market/listings?sort=newest')).body.results;
  assert.equal(results.find((l) => l.id === cheap).fairPrice, true);
  assert.equal(results.filter((l) => l.fairPrice).length, 1);

  const id = (await buyer.get('/api/market/alerts')).body.alerts[0].id;
  assert.equal((await buyer.del(`/api/market/alerts/${id}`)).status, 200);
  assert.equal((await buyer.get('/api/market/alerts')).body.alerts.length, 0);
});

test('company pages carry structured data so Google can show the rating stars', async () => {
  const { pageMeta, renderIndex } = await import('../src/services/seo.js');
  const m = await pageMeta(`/companies/${company.slug}`);
  const [biz, crumbs] = m.jsonLd;
  assert.equal(biz['@type'], 'LocalBusiness');
  assert.equal(biz.name, 'مؤسسة الاختبار للتكييف');
  assert.equal(crumbs['@type'], 'BreadcrumbList');
  assert.equal(crumbs.itemListElement.length, 3);
  // الأسئلة الشائعة لجوجل
  const faq = await pageMeta('/faq');
  assert.equal(faq.jsonLd['@type'], 'FAQPage');
  assert.ok(faq.jsonLd.mainEntity.length > 0);
  // روابط غير موجودة: 404 حقيقي، والصفحات المعروفة تبقى عادي
  for (const p of ['/companies/no-such-co', '/services/no-such', '/tips/no-such', '/no-such-page']) assert.equal((await pageMeta(p)).notFound, true, p);
  for (const p of ['/search', '/market/wanted', '/login', '/services', `/s/${company.slug}`]) assert.ok(!(await pageMeta(p)).notFound, p);
  // صفحة "خدمة في مدينة": مسار الصفحة + أسئلة وأجوبة الصفحة
  const landing = await pageMeta('/services/ac/riyadh');
  const blocks = [].concat(landing.jsonLd);
  assert.ok(blocks.some((b) => b['@type'] === 'BreadcrumbList'));
  assert.ok(blocks.some((b) => b['@type'] === 'FAQPage' && b.mainEntity.length >= 3));
  const html = renderIndex('<html><head><title>x</title><meta name="description" content="" /></head><body></body></html>', m);
  assert.match(html, /<script type="application\/ld\+json">\{"@context":"https:\/\/schema.org"/);
  assert.doesNotMatch(html.split('application/ld+json">')[1].split('</script>')[0], /</, 'no raw "<" inside the JSON block');
});
