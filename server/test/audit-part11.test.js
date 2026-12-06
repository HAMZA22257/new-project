// فحص الجزء ١١ (فزعة ماركت: التصفح والمحادثات ولوحة البائع و«مطلوب»): كل اختبار هنا يفشل بدون الإصلاح المقابل.
import { test, before, after } from 'node:test';
import { setup, assert, createAdmin, verifiedCompany, registerVerified, makeImage, makePdf } from './helpers.js';

let ctx;
let admin;
let seller;
let catalog;
let meta;

before(async () => {
  ctx = await setup();
  admin = await createAdmin(ctx);
  seller = await verifiedCompany(ctx, admin, { name: 'مصنع الفحص الحادي عشر' });
  catalog = (await ctx.client().get('/api/catalog')).body;
  meta = (await ctx.client().get('/api/market/meta')).body;
});
after(() => ctx.close());

const riyadh = () => catalog.cities.find((c) => c.slug === 'riyadh');
const steel = () => meta.categories.flatMap((c) => [c, ...c.children]).find((c) => c.slug === 'steel');
const listingBody = (overrides = {}) => ({
  categoryId: steel().id, title: 'حديد تسليح فائض مقاس 12 ملم', material: 'حديد تسليح',
  description: 'فائض من مشروع إنشائي، حديد تسليح مقاس 12 ملم بحالة ممتازة ومخزن في مستودع مغطى.',
  condition: 'new', grade: 'B500B', specs: [], unit: 'ton', quantity: 20, minOrderQty: 2, unitPrice: 500, priceNegotiable: false, vatIncluded: true,
  cityId: riyadh().id, pickupAvailable: true, deliveryAvailable: true, deliveryNotes: 'التوصيل داخل الرياض خلال يومين', pickupAddress: 'المنطقة الصناعية الثانية',
  ...overrides,
});
async function publishListing(overrides = {}) {
  const res = await seller.owner.post('/api/market/seller/listings', listingBody(overrides));
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const id = res.body.listing.id;
  assert.equal((await seller.owner.upload(`/api/market/seller/listings/${id}/images`, 'photos', await makeImage())).status, 201);
  const sub = await seller.owner.post(`/api/market/seller/listings/${id}/submit`);
  assert.equal(sub.status, 200, JSON.stringify(sub.body));
  if (sub.body.listing.status === 'pending_review') assert.equal((await admin.post(`/api/admin/market/listings/${id}/moderate`, { action: 'approve' })).status, 200);
  return id;
}

test('two halves of a phone number sent at the same moment do not both stay in a market chat', async () => {
  const listingId = await publishListing();
  for (let round = 0; round < 3; round++) {
    const buyer = await registerVerified(ctx, { name: `مشتري الرسائل المتزامنة ${round + 1}` });
    const first = await buyer.post(`/api/market/listings/${listingId}/messages`, { body: 'السلام عليكم، المادة متوفرة؟' });
    assert.equal(first.status, 201, JSON.stringify(first.body));
    const send = (body) => buyer.post(`/api/market/threads/${first.body.threadId}/messages`, { body });
    const sent = await Promise.all([send('0551'), send('234567')]);
    const kept = (await ctx.sql`SELECT body FROM market_messages WHERE thread_id = ${first.body.threadId} AND sender_side = 'buyer' ORDER BY id`).map((m) => m.body);
    assert.ok(!(kept.includes('0551') && kept.includes('234567')), `round ${round + 1}: both halves stayed: ${kept.join(' + ')}`);
    for (const r of sent.filter((x) => x.status !== 201)) assert.equal(r.body.error.code, 'contact_info_blocked');
  }
});

test('an edit or a new certificate that lands just after the admin removed the listing does not bring it back', async () => {
  for (const send of [
    (id) => seller.owner.request('PATCH', `/api/market/seller/listings/${id}`, { body: listingBody({ unitPrice: 480 }) }),
    (id) => seller.owner.upload(`/api/market/seller/listings/${id}/documents`, 'file', makePdf(), { title: 'شهادة مطابقة' }),
  ]) {
    const id = await publishListing();
    // الإدارة تحذف الإعلان في معاملة لسه ما انقفلت: طلب البائع يقرأ الحالة القديمة ثم ينتظر القفل
    let release;
    const held = new Promise((r) => (release = r));
    const removal = ctx.sql.begin(async (tx) => {
      await tx`UPDATE market_listings SET status = 'removed', status_reason = 'مخالف' WHERE id = ${id}`;
      await held;
    });
    await new Promise((r) => setTimeout(r, 150));
    const pending = send(id);
    await new Promise((r) => setTimeout(r, 400));
    release();
    await removal;
    await pending;
    assert.equal((await ctx.sql`SELECT status FROM market_listings WHERE id = ${id}`)[0].status, 'removed');
  }
});

test('14 bulk price edits at the same moment with a cold cities cache do not freeze the database', async () => {
  const id = await publishListing();
  const realNow = Date.now;
  Date.now = () => realNow() + 61_000; // ذاكرة المدن والتصنيفات (60 ثانية) منتهية
  try {
    const started = realNow();
    const res = await Promise.all(Array.from({ length: 14 }, (_, i) => seller.owner.post('/api/market/seller/listings/bulk', { ids: [id], field: 'price', mode: 'set', value: 400 + i })));
    assert.deepEqual([...new Set(res.map((r) => r.status))], [200], JSON.stringify(res.find((r) => r.status !== 200)?.body));
    assert.ok(realNow() - started < 10_000, `took ${realNow() - started}ms`);
  } finally {
    Date.now = realNow;
  }
});

test('«wanted»: 12 posts at the same moment stop at the 5 open posts limit, and 6 offers from one seller stop at 3', async () => {
  const buyer = await registerVerified(ctx, { name: 'مشتري مطلوب' });
  const post = (i) => buyer.post('/api/market/wanted', { title: `مطلوب حديد تسليح دفعة ${i + 1}`, categoryId: steel().id, cityId: riyadh().id });
  const posts = await Promise.all(Array.from({ length: 12 }, (_, i) => post(i)));
  assert.equal(posts.filter((r) => r.status === 201).length, 5, JSON.stringify(posts.map((r) => r.status)));
  const [{ n }] = await ctx.sql`SELECT COUNT(*)::int AS n FROM market_wanted w JOIN users u ON u.id = w.user_id WHERE u.email = ${buyer.email}`;
  assert.equal(n, 5);

  const wantedId = posts.find((r) => r.status === 201).body.wanted.id;
  const listings = [];
  for (let i = 0; i < 6; i++) listings.push(await publishListing({ title: `حديد تسليح عرض رقم ${i + 1} مقاس 16` }));
  const offers = await Promise.all(listings.map((listingId) => seller.owner.post(`/api/market/wanted/${wantedId}/offers`, { listingId })));
  assert.equal(offers.filter((r) => r.status === 201).length, 3, JSON.stringify(offers.map((r) => r.status)));
  const [{ n: saved }] = await ctx.sql`SELECT COUNT(*)::int AS n FROM market_wanted_offers WHERE wanted_id = ${wantedId}`;
  assert.equal(saved, 3);
});
