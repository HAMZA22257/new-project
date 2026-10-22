// الجولة 8 — فزعة ماركت: صور المحادثة، عرض السعر (قبول أو رد بسعر ثاني)، التعديل الجماعي، وتنبيه نزول السعر
import { test, before, after } from 'node:test';
import { setup, assert, createAdmin, verifiedCompany, registerVerified, makeImage } from './helpers.js';

let ctx;
let admin;
let seller;
let catalog;
let meta;

before(async () => {
  ctx = await setup();
  admin = await createAdmin(ctx);
  seller = await verifiedCompany(ctx, admin, { name: 'مؤسسة الحديد للتجارة' });
  catalog = (await ctx.client().get('/api/catalog')).body;
  meta = (await ctx.client().get('/api/market/meta')).body;
});
after(async () => {
  await ctx.close();
});

const riyadh = () => catalog.cities.find((c) => c.slug === 'riyadh');
const steel = () => meta.categories.flatMap((c) => [c, ...c.children]).find((c) => c.slug === 'steel');
async function publish(overrides = {}) {
  const res = await seller.owner.post('/api/market/seller/listings', {
    categoryId: steel().id, title: 'حديد تسليح فائض مقاس 16 ملم', material: 'حديد', description: 'فائض مشروع إنشائي بحالة ممتازة ومخزن في مستودع مغطى.',
    condition: 'new', specs: [], unit: 'ton', quantity: 30, minOrderQty: 1, unitPrice: 2500, priceNegotiable: true, vatIncluded: true,
    cityId: riyadh().id, pickupAvailable: true, deliveryAvailable: false, pickupAddress: 'المنطقة الصناعية', ...overrides,
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const id = res.body.listing.id;
  assert.equal((await seller.owner.upload(`/api/market/seller/listings/${id}/images`, 'photos', await makeImage())).status, 201);
  const sub = await seller.owner.post(`/api/market/seller/listings/${id}/submit`);
  if (sub.body.listing.status === 'pending_review') await admin.post(`/api/admin/market/listings/${id}/moderate`, { action: 'approve' });
  return id;
}

test('market chat: photos with or without text, private to the two sides', async () => {
  const id = await publish();
  const buyer = await registerVerified(ctx, { name: 'مشتري الصور' });
  const first = await buyer.post(`/api/market/listings/${id}/messages`, { body: 'السلام عليكم، الحديد متوفر؟' });
  assert.equal(first.status, 201, JSON.stringify(first.body));
  const threadId = first.body.threadId;
  const img = await makeImage(600, 400, 'jpeg');
  const f = new FormData();
  f.append('photo', new Blob([img.buffer], { type: img.type }), img.name);
  const sent = await seller.owner.request('POST', `/api/market/threads/${threadId}/messages`, { form: f });
  assert.equal(sent.status, 201, JSON.stringify(sent.body));
  assert.match(sent.body.message.photo, /\/photo$/);
  const thread = (await buyer.get(`/api/market/threads/${threadId}`)).body.thread;
  const photoMsg = thread.messages.find((m) => m.photo);
  assert.equal((await buyer.get(photoMsg.photo)).status, 200);
  assert.equal((await buyer.get(`${photoMsg.photo}?size=thumb`)).status, 200);
  const stranger = await registerVerified(ctx, { name: 'متطفل' });
  assert.equal((await stranger.get(photoMsg.photo)).status, 404);
  // رسالة فاضية بدون صورة: مرفوضة
  assert.equal((await buyer.request('POST', `/api/market/threads/${threadId}/messages`, { form: new FormData() })).status, 422);
  // قائمة المحادثات تعرض 📷 لآخر رسالة صورة
  const threads = (await buyer.get('/api/market/threads')).body.threads;
  assert.equal(threads.find((t) => t.id === threadId).lastMessage, '📷');
});

test('offers: the seller accepts the buyer’s price with one tap, or counters with another price', async () => {
  const id = await publish({ title: 'حديد تسليح للعرض والتفاوض' });
  const buyer = await registerVerified(ctx, { name: 'مشتري يفاوض' });
  const offer = async (price) => {
    const res = await buyer.post(`/api/market/listings/${id}/inquiries`, { quantity: 2, fulfillment: 'pickup', proposedUnitPrice: price });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    return res.body.ref;
  };
  const a = await offer(2200);
  let res = await seller.owner.post(`/api/market/orders/${a}/actions`, { action: 'confirm', unitPrice: 2200 });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  let notes = (await buyer.get('/api/me/notifications')).body.notifications;
  assert.ok(notes.some((n) => n.type === 'market_offer_accepted' && n.data.ref === a));

  const b = await offer(2000);
  res = await seller.owner.post(`/api/market/orders/${b}/actions`, { action: 'confirm', unitPrice: 2350 });
  assert.equal(res.status, 200);
  notes = (await buyer.get('/api/me/notifications')).body.notifications;
  const counter = notes.find((n) => n.type === 'market_offer_countered' && n.data.ref === b);
  assert.equal(counter.data.unitPrice, 2350);
  assert.equal(counter.data.offer, 2000);
  const order = (await buyer.get(`/api/market/orders/${b}`)).body.order;
  assert.equal(order.unitPrice, 2350);
  assert.equal(order.proposedUnitPrice, 2000);
});

test('bulk edit: prices by percent and quantities by a set value, only on the seller’s own listings', async () => {
  const x = await publish({ title: 'حديد مجمّع أول', unitPrice: 1000, quantity: 10 });
  const y = await publish({ title: 'حديد مجمّع ثاني', unitPrice: 2000, quantity: 5 });
  const other = await verifiedCompany(ctx, admin, { name: 'بائع ثاني للحديد' });
  let res = await seller.owner.post('/api/market/seller/listings/bulk', { ids: [x, y], field: 'price', mode: 'percent', value: -10 });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.updated, 2);
  const px = (await seller.owner.get(`/api/market/seller/listings/${x}`)).body.listing;
  const py = (await seller.owner.get(`/api/market/seller/listings/${y}`)).body.listing;
  assert.equal(px.unitPrice, 900);
  assert.equal(py.unitPrice, 1800);
  res = await seller.owner.post('/api/market/seller/listings/bulk', { ids: [x, y], field: 'quantity', mode: 'set', value: 0 });
  assert.equal(res.body.updated, 2);
  assert.equal((await seller.owner.get(`/api/market/seller/listings/${x}`)).body.listing.status, 'sold_out');
  assert.equal((await other.owner.post('/api/market/seller/listings/bulk', { ids: [x], field: 'price', mode: 'set', value: 1 })).body.updated, 0, 'not your listing');
  assert.equal((await seller.owner.post('/api/market/seller/listings/bulk', { ids: [x], field: 'price', mode: 'percent', value: -95 })).status, 422);
});

test('price drop: a buyer who saved a listing hears when its price falls 3% or more, once per drop', async () => {
  const { runPriceDropAlerts } = await import('../src/services/reminders.js');
  const id = await publish({ title: 'كابلات نحاس فائضة', unitPrice: 500 });
  const buyer = await registerVerified(ctx, { name: 'مشتري يحفظ' });
  assert.equal((await buyer.post(`/api/market/listings/${id}/favorite`)).status, 200);
  // نزول بسيط (1%) ما يستاهل تنبيه
  await seller.owner.post('/api/market/seller/listings/bulk', { ids: [id], field: 'price', mode: 'set', value: 495 });
  await runPriceDropAlerts();
  assert.equal((await buyer.get('/api/me/notifications')).body.notifications.filter((n) => n.type === 'market_price_drop').length, 0);
  await seller.owner.post('/api/market/seller/listings/bulk', { ids: [id], field: 'price', mode: 'set', value: 450 });
  await runPriceDropAlerts();
  await runPriceDropAlerts();
  const notes = (await buyer.get('/api/me/notifications')).body.notifications.filter((n) => n.type === 'market_price_drop');
  assert.equal(notes.length, 1);
  assert.equal(notes[0].data.from, 500);
  assert.equal(notes[0].data.to, 450);
  assert.equal(notes[0].link, `/market/l/${id}`);
});
