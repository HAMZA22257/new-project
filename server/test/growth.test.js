// ميزات النمو: عروض الأسعار، صور التقييمات، خدمات الطوارئ، نصائح فزعة، وصفحات محركات البحث ومعاينات الروابط
import { test, before, after } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setup, assert, createAdmin, verifiedCompany, registerVerified, makeImage } from './helpers.js';

// واجهة مبنية وهمية حتى يمر الخادم بمسار كتابة العناوين ووسوم المعاينة داخل index.html
const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'fazaa-dist-'));
fs.writeFileSync(
  path.join(dist, 'index.html'),
  '<!doctype html><html lang="ar"><head><title>Fazaa</title><meta name="description" content="default" /></head><body><div id="root"></div></body></html>'
);

let ctx;
let admin;
let a;
let b;
let customer;
before(async () => {
  ctx = await setup({ CLIENT_DIST: dist });
  admin = await createAdmin(ctx);
  a = await verifiedCompany(ctx, admin, { name: 'تكييف الأمانة' });
  b = await verifiedCompany(ctx, admin, { name: 'تكييف الريادة' });
  customer = await registerVerified(ctx, { name: 'سارة القحطاني' });
});
after(async () => {
  await ctx.close();
  fs.rmSync(dist, { recursive: true, force: true });
});

async function quoteRequest(companyIds, { client = customer, serviceId = a.service.id } = {}) {
  const form = new FormData();
  const fields = { serviceId, details: 'أحتاج غسيل ثلاث مكيفات سبليت مع فحص الفريون', cityId: a.city.id, contactPhone: '0559876543' };
  for (const [k, v] of Object.entries(fields)) form.append(k, String(v));
  for (const id of companyIds) form.append('companyIds', String(id));
  return client.request('POST', '/api/requests/quotes', { form });
}

const types = async (client) => (await client.get('/api/me/notifications')).body.notifications.map((n) => n.type);

let chosenRef;

test('quotes: one request to several companies, each sends a price, the customer compares and chooses', async () => {
  const created = await quoteRequest([a.companyId, b.companyId]);
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const { group, refs } = created.body;
  assert.match(group, /^QG-/);
  assert.equal(refs.length, 2);

  // كل شركة ترى طلبها فقط، بدون رابط المجموعة أو جوال العميل
  const viewA = (await a.owner.get(`/api/requests/${refs[0]}`)).body.request;
  assert.equal(viewA.isQuoteRequest, true);
  assert.equal(viewA.canQuote, true);
  assert.equal(viewA.quoteGroup, undefined);
  assert.equal(viewA.contactPhone, null);
  assert.equal((await a.owner.get(`/api/requests/${refs[1]}`)).status, 404);
  const inbox = (await a.owner.get('/api/company/requests?status=new')).body.requests;
  assert.equal(inbox.find((r) => r.ref === refs[0]).isQuoteRequest, true);
  assert.ok((await types(a.owner)).includes('quote_request_new'));

  assert.equal((await customer.post(`/api/requests/quotes/${group}/choose`, { ref: refs[0] })).status, 409, 'nothing to choose before a price arrives');

  assert.equal((await a.owner.post(`/api/requests/${refs[0]}/quote`, { amount: 300, note: 'يشمل تعبئة الفريون' })).status, 200);
  assert.equal((await b.owner.post(`/api/requests/${refs[1]}/quote`, { amount: 250 })).status, 200);
  assert.equal((await customer.post(`/api/requests/${refs[0]}/quote`, { amount: 1 })).status, 403, 'customers cannot quote');
  assert.equal((await b.owner.post(`/api/requests/${refs[0]}/quote`, { amount: 1 })).status, 404, 'other companies cannot quote');
  assert.ok((await types(customer)).includes('quote_received'));

  const cmp = await customer.get(`/api/requests/quotes/${group}`);
  assert.equal(cmp.status, 200);
  assert.deepEqual(cmp.body.quotes.map((q) => Number(q.amount)), [250, 300], 'cheapest first');
  assert.equal(cmp.body.quotes[1].note, 'يشمل تعبئة الفريون');
  assert.equal(cmp.body.chosen, null);
  const stranger = await registerVerified(ctx);
  assert.equal((await stranger.get(`/api/requests/quotes/${group}`)).status, 404);
  assert.equal((await stranger.post(`/api/requests/quotes/${group}/choose`, { ref: refs[1] })).status, 404);

  assert.equal((await customer.post(`/api/requests/quotes/${group}/choose`, { ref: refs[1] })).status, 200);
  const done = (await customer.get(`/api/requests/quotes/${group}`)).body;
  assert.equal(done.chosen, refs[1]);
  assert.deepEqual(Object.fromEntries(done.quotes.map((q) => [q.ref, q.status])), { [refs[1]]: 'accepted', [refs[0]]: 'cancelled' });
  assert.equal((await customer.post(`/api/requests/quotes/${group}/choose`, { ref: refs[0] })).status, 409, 'only one quote can be chosen');
  assert.ok((await types(a.owner)).includes('quote_not_chosen'));
  assert.ok((await types(b.owner)).includes('quote_chosen'));
  // الجوال ما يطلع للشركة المختارة إلا بعد ما يدفع العميل داخل فزعة
  assert.equal((await b.owner.get(`/api/requests/${refs[1]}`)).body.request.contactPhone, null);
  await ctx.sql`UPDATE service_requests SET pay_status = 'held' WHERE ref = ${refs[1]}`;
  assert.equal((await b.owner.get(`/api/requests/${refs[1]}`)).body.request.contactPhone, '+966559876543');
  chosenRef = refs[1];
});

test('quotes: at most 3 companies, all must offer the service, customers only', async () => {
  const tooMany = await quoteRequest([a.companyId, b.companyId, 999998, 999999]);
  assert.equal(tooMany.status, 422);
  const plumbing = (await ctx.client().get('/api/catalog')).body.categories.flatMap((c) => c.services).find((s) => s.slug === 'plumbing');
  const notOffered = await quoteRequest([a.companyId], { serviceId: plumbing.id });
  assert.equal(notOffered.status, 422);
  assert.equal(notOffered.body.error.fields.serviceId, 'service_not_offered');
  assert.equal((await quoteRequest([b.companyId], { client: a.owner })).status, 403);
});

test('reviews with photos: public, shown with the company reply, removed with the review', async () => {
  assert.equal((await b.owner.post(`/api/requests/${chosenRef}/status`, { status: 'in_progress' })).status, 200);
  assert.equal((await b.owner.post(`/api/requests/${chosenRef}/status`, { status: 'completed' })).status, 200);

  const form = new FormData();
  for (const [k, v] of Object.entries({ quality: 5, punctuality: 5, conduct: 4, value: 5, comment: 'شغل نظيف وسعر ممتاز' })) form.append(k, String(v));
  for (let i = 0; i < 2; i++) {
    const img = await makeImage(320, 240, 'jpeg');
    form.append('photos', new Blob([img.buffer], { type: img.type }), `done-${i}.jpg`);
  }
  const res = await customer.request('POST', `/api/requests/${chosenRef}/review`, { form });
  assert.equal(res.status, 201, JSON.stringify(res.body));

  const pub = (await ctx.client().get(`/api/companies/${b.slug}/reviews`)).body.reviews[0];
  assert.equal(pub.photos.length, 2);
  assert.match(pub.photos[0].url, /^\/uploads\/reviews\/[0-9a-f]{32}\.webp$/);
  const file = await ctx.client().get(pub.photos[0].url);
  assert.equal(file.status, 200);
  assert.equal(file.headers.get('content-type'), 'image/webp');
  assert.equal((await customer.get(`/api/requests/${chosenRef}`)).body.request.review.photos.length, 2);
  assert.equal((await customer.get('/api/me/reviews')).body.reviews[0].photos.length, 2);

  assert.equal((await b.owner.post(`/api/company/reviews/${pub.id}/reply`, { reply: 'شكرًا لثقتك، سعدنا بخدمتك' })).status, 204);
  const replied = (await ctx.client().get(`/api/companies/${b.slug}/reviews`)).body.reviews[0];
  assert.equal(replied.reply, 'شكرًا لثقتك، سعدنا بخدمتك');
  assert.equal((await b.owner.get('/api/company/reviews')).body.reviews[0].photos.length, 2);

  assert.equal((await admin.del(`/api/admin/reviews/${pub.id}`)).status, 200);
  assert.equal((await ctx.client().get(pub.photos[0].url)).status, 404, 'photo files are deleted with the review');
  assert.equal(await ctx.sql`SELECT 1 FROM review_photos`.then((r) => r.length), 0);
});

test('emergency services are flagged in the public catalog', async () => {
  const catalog = (await ctx.client().get('/api/catalog')).body;
  const services = catalog.categories.flatMap((c) => c.services);
  assert.equal(services.find((s) => s.slug === 'towing').urgent, true);
  assert.equal(services.find((s) => s.slug === 'locksmith').urgent, true);
  assert.equal(services.find((s) => s.slug === 'ac').urgent, false);
});

test('tips: starter articles are public; drafts stay hidden; admin can publish, add a cover and delete', async () => {
  const list = (await ctx.client().get('/api/articles')).body;
  assert.equal(list.total, 5);
  const ac = list.articles.find((x) => x.slug === 'ac-maintenance-before-summer');
  assert.equal(ac.service.slug, 'ac');
  assert.ok(ac.readMinutes >= 1);
  const one = (await ctx.client().get('/api/articles/water-leak-signs')).body;
  assert.match(one.article.bodyAr, /## /);
  assert.equal(one.related.length, 3);
  assert.equal((await ctx.client().get('/api/articles?service=ac')).body.total, 1);

  const body = { titleAr: 'نصيحة جديدة للاختبار', titleEn: 'A brand new test tip', bodyAr: 'نص المقال التجريبي الطويل بما يكفي للنشر في الموقع.', status: 'draft' };
  assert.equal((await customer.post('/api/admin/articles', body)).status, 403);
  const draft = await admin.post('/api/admin/articles', body);
  assert.equal(draft.status, 201, JSON.stringify(draft.body));
  assert.equal(draft.body.article.slug, 'a-brand-new-test-tip');
  assert.equal((await ctx.client().get('/api/articles/a-brand-new-test-tip')).status, 404, 'drafts are not public');

  const taken = await admin.patch(`/api/admin/articles/${draft.body.article.id}`, { ...body, slug: 'water-leak-signs' });
  assert.equal(taken.status, 422);
  assert.equal(taken.body.error.fields.slug, 'slug_taken');

  const published = await admin.patch(`/api/admin/articles/${draft.body.article.id}`, { ...body, status: 'published', excerptAr: 'ملخص قصير' });
  assert.equal(published.status, 200, JSON.stringify(published.body));
  assert.ok(published.body.article.publishedAt);
  assert.equal((await ctx.client().get('/api/articles/a-brand-new-test-tip')).status, 200);

  const cover = await admin.upload(`/api/admin/articles/${draft.body.article.id}/cover`, 'cover', await makeImage(800, 450));
  assert.equal(cover.status, 200, JSON.stringify(cover.body));
  assert.equal((await ctx.client().get(cover.body.cover)).status, 200);
  assert.equal((await ctx.client().get('/api/articles/a-brand-new-test-tip')).body.article.cover, cover.body.cover);

  assert.equal((await admin.del(`/api/admin/articles/${draft.body.article.id}`)).status, 200);
  assert.equal((await ctx.client().get('/api/articles/a-brand-new-test-tip')).status, 404);
  assert.equal((await ctx.client().get(cover.body.cover)).status, 404, 'cover file deleted with the article');
});

test('seo: page titles and link previews are written into the page by the server', async () => {
  const client = ctx.client();
  const home = (await client.get('/')).buffer.toString('utf8');
  assert.match(home, /<meta property="og:image" content="[^"]+\/og\/default\.jpg"/);

  const company = (await client.get(`/companies/${b.slug}`)).buffer.toString('utf8');
  assert.match(company, /<title>تكييف الريادة/);
  assert.match(company, new RegExp(`/og/company/${b.slug}\\.jpg`));
  assert.match(company, /<link rel="canonical" href="[^"]+\/companies\//);

  const landing = (await client.get('/services/ac/riyadh')).buffer.toString('utf8');
  assert.match(landing, /<title>تكييف وتبريد في الرياض|<title>[^<]*في الرياض/);
  assert.doesNotMatch(landing, /noindex/);
  const empty = (await client.get('/services/ac/jeddah')).buffer.toString('utf8');
  assert.match(empty, /noindex/, 'cities without companies are not indexed');

  const tip = (await client.get('/tips/water-tank-cleaning')).buffer.toString('utf8');
  assert.match(tip, /<title>تنظيف خزان المياه/);
  assert.match(tip, /og:type" content="article"/);

  // لا حقن HTML من أسماء الشركات
  await ctx.sql`UPDATE companies SET name = ${'"><script>alert(1)</script>'} WHERE id = ${a.companyId}`;
  const evil = (await client.get(`/companies/${a.slug}`)).buffer.toString('utf8');
  assert.doesNotMatch(evil, /<script>alert/);
  await ctx.sql`UPDATE companies SET name = 'تكييف الأمانة' WHERE id = ${a.companyId}`;
});

test('seo: sitemap, robots and preview images', async () => {
  const client = ctx.client();
  const robots = (await client.get('/robots.txt')).buffer.toString('utf8');
  assert.match(robots, /Disallow: \/admin/);
  assert.match(robots, /Disallow: \/company\//);
  assert.doesNotMatch(robots, /Disallow: \/companies/);
  assert.match(robots, /Sitemap: .+\/sitemap\.xml/);
  assert.ok(robots.includes('Disallow: /history/'), 'private history links stay out of Google');

  const sitemap = await client.get('/sitemap.xml');
  assert.match(sitemap.headers.get('content-type'), /xml/);
  const xml = sitemap.buffer.toString('utf8');
  assert.match(xml, new RegExp(`/companies/${b.slug}<`));
  assert.match(xml, /\/services\/ac\/riyadh</);
  assert.doesNotMatch(xml, /\/services\/ac\/jeddah</);
  assert.match(xml, /\/tips\/water-leak-signs</);

  const og = await client.get(`/og/company/${b.slug}.jpg`);
  assert.equal(og.status, 200);
  assert.equal(og.headers.get('content-type'), 'image/jpeg');
  const sharp = (await import('sharp')).default;
  const meta = await sharp(og.buffer).metadata();
  assert.deepEqual([meta.width, meta.height], [1200, 630]);
  const fallback = await client.get('/og/company/does-not-exist.jpg');
  assert.equal(fallback.status, 200, 'unknown companies get the default preview');
});

test('quotes: approving one quote with one tap chooses it — the other companies are told and their requests close', async () => {
  const { group, refs } = (await quoteRequest([a.companyId, b.companyId])).body;
  await a.owner.post(`/api/requests/${refs[0]}/quote`, { amount: 300 });
  await b.owner.post(`/api/requests/${refs[1]}/quote`, { amount: 280 });
  const approved = await customer.post(`/api/requests/${refs[0]}/quote/approve`);
  assert.equal(approved.status, 200, JSON.stringify(approved.body));
  assert.equal(approved.body.request.status, 'accepted');
  const done = (await customer.get(`/api/requests/quotes/${group}`)).body;
  assert.equal(done.chosen, refs[0]);
  assert.deepEqual(Object.fromEntries(done.quotes.map((q) => [q.ref, q.status])), { [refs[0]]: 'accepted', [refs[1]]: 'cancelled' });
  assert.equal((await customer.post(`/api/requests/${refs[0]}/quote/approve`)).status, 200, 'approving again is harmless');
});

test('assistant: «compare the quotes» opens the customer’s quote comparison', async () => {
  const { group } = (await quoteRequest([a.companyId, b.companyId])).body;
  const reply = (await customer.post('/api/assistant', { message: 'ابي اقارن العروض' })).body.reply;
  assert.ok(reply.links.some((l) => l.to === `/account/quotes/${group}`), JSON.stringify(reply.links));
});
