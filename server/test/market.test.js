// فزعة ماركت: الإعلانات والمراجعة، البحث، الطلبات وآلة الحالات، الدفع عبر البوابة، العمولة، الاسترداد،
// النزاعات، المحادثات وحماية التواصل، المستحقات، والإدارة.
// بوابة ميسّر تُحاكى بخادم HTTP محلي يطبق نفس شكل واجهة ميسّر (الفواتير + الاسترداد) — للاختبار فقط.
import http from 'node:http';
import crypto from 'node:crypto';
import { once } from 'node:events';
import { test, before, after } from 'node:test';
import { setup, assert, createAdmin, verifiedCompany, registerVerified, makeImage, makePdf, uniqueCr } from './helpers.js';

const SECRET = 'sk_test_' + 'm'.repeat(24);
const WEBHOOK_SECRET = 'whsec_test_' + 'k'.repeat(20);
const invoices = new Map();
const payments = new Map();
const refundCalls = [];
let gateway;

function startGateway() {
  gateway = http.createServer(async (req, res) => {
    if (req.headers.authorization !== `Basic ${Buffer.from(`${SECRET}:`).toString('base64')}`) {
      res.writeHead(401, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ type: 'authentication_error' }));
    }
    let body = '';
    for await (const chunk of req) body += chunk;
    res.setHeader('content-type', 'application/json');
    if (req.method === 'POST' && req.url === '/v1/invoices') {
      const data = JSON.parse(body);
      const id = crypto.randomUUID();
      const inv = { id, status: 'initiated', amount: data.amount, currency: data.currency, metadata: data.metadata, url: `https://checkout.moyasar.com/invoices/${id}`, payments: [] };
      invoices.set(id, { ...inv, request: data });
      res.writeHead(201);
      return res.end(JSON.stringify(inv));
    }
    let m = req.url.match(/^\/v1\/invoices\/([0-9a-f-]{36})$/);
    if (req.method === 'GET' && m && invoices.has(m[1])) return res.end(JSON.stringify(invoices.get(m[1])));
    m = req.url.match(/^\/v1\/payments\/([0-9a-f-]{36})\/refund$/);
    if (req.method === 'POST' && m && payments.has(m[1])) {
      const p = payments.get(m[1]);
      const { amount } = JSON.parse(body || '{}');
      if (!(amount > 0) || p.refunded + amount > p.amount) {
        res.writeHead(400);
        return res.end(JSON.stringify({ type: 'invalid_request_error' }));
      }
      p.refunded += amount;
      p.status = 'refunded';
      refundCalls.push({ id: p.id, amount });
      return res.end(JSON.stringify(p));
    }
    m = req.url.match(/^\/v1\/payments\/([0-9a-f-]{36})$/);
    if (req.method === 'GET' && m && payments.has(m[1])) return res.end(JSON.stringify(payments.get(m[1])));
    res.writeHead(404);
    res.end(JSON.stringify({ type: 'not_found' }));
  });
  gateway.listen(0, '127.0.0.1');
  return once(gateway, 'listening');
}

function payInvoice(id, overrides = {}) {
  const inv = invoices.get(id);
  const pay = { id: crypto.randomUUID(), status: 'paid', amount: inv.amount, fee: 250, refunded: 0 };
  payments.set(pay.id, pay);
  Object.assign(inv, { status: 'paid', payments: [pay] }, overrides);
  return pay;
}

let ctx;
let admin;
let seller;
let buyer;
let catalog;
let meta;

before(async () => {
  await startGateway();
  ctx = await setup({
    MOYASAR_SECRET_KEY: SECRET,
    MOYASAR_WEBHOOK_SECRET: WEBHOOK_SECRET,
    MOYASAR_API_BASE: `http://127.0.0.1:${gateway.address().port}/v1`,
  });
  admin = await createAdmin(ctx);
  seller = await verifiedCompany(ctx, admin, { name: 'مصنع الفائض للحديد' });
  buyer = await registerVerified(ctx, { name: 'مشتري المواد' });
  catalog = (await ctx.client().get('/api/catalog')).body;
  meta = (await ctx.client().get('/api/market/meta')).body;
  // الحسابات هنا مكتوبة على 10% (الافتراضي الحين 7%)
  const { marketSettings, saveMarketSettings } = await import('../src/services/marketSettings.js');
  assert.equal((await marketSettings()).commissionPercent, 7, 'default is 7%');
  await saveMarketSettings({ ...(await marketSettings()), commissionPercent: 10 });
});
after(async () => {
  gateway.close();
  await ctx.close();
});

const riyadh = () => catalog.cities.find((c) => c.slug === 'riyadh');
const jeddah = () => catalog.cities.find((c) => c.slug === 'jeddah');
const category = (slug) => meta.categories.flatMap((c) => [c, ...c.children]).find((c) => c.slug === slug);

function listingBody(overrides = {}) {
  return {
    categoryId: category('steel').id,
    title: 'حديد تسليح فائض مقاس 12 ملم',
    material: 'حديد تسليح',
    description: 'فائض من مشروع إنشائي، حديد تسليح مقاس 12 ملم بحالة ممتازة ومخزن في مستودع مغطى.',
    condition: 'new',
    grade: 'B500B',
    specs: [{ label: 'المقاس', value: '12 ملم' }, { label: 'الطول', value: '12 متر' }],
    unit: 'ton',
    quantity: 20,
    minOrderQty: 2,
    unitPrice: 500,
    priceNegotiable: false,
    vatIncluded: true,
    cityId: riyadh().id,
    pickupAvailable: true,
    deliveryAvailable: true,
    deliveryNotes: 'التوصيل داخل الرياض خلال يومين',
    pickupAddress: 'المنطقة الصناعية الثانية، مستودع 14',
    ...overrides,
  };
}

async function createListing(owner, overrides = {}) {
  const res = await owner.post('/api/market/seller/listings', listingBody(overrides));
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const id = res.body.listing.id;
  const up = await owner.upload(`/api/market/seller/listings/${id}/images`, 'photos', await makeImage());
  assert.equal(up.status, 201, JSON.stringify(up.body));
  return id;
}

async function publishListing(owner, overrides = {}) {
  const id = await createListing(owner, overrides);
  const sub = await owner.post(`/api/market/seller/listings/${id}/submit`);
  assert.equal(sub.status, 200, JSON.stringify(sub.body));
  if (sub.body.listing.status === 'pending_review') {
    const ok = await admin.post(`/api/admin/market/listings/${id}/moderate`, { action: 'approve' });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
  }
  return id;
}

async function inquire(client, listingId, body = {}) {
  const res = await client.post(`/api/market/listings/${listingId}/inquiries`, { quantity: 2, fulfillment: 'pickup', ...body });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.ref;
}

async function act(client, ref, action, extra = {}) {
  return client.post(`/api/market/orders/${ref}/actions`, { action, ...extra });
}

async function webhookPaid(invoiceId, amount) {
  const event = {
    id: crypto.randomUUID(),
    type: 'payment_paid',
    secret_token: WEBHOOK_SECRET,
    live: false,
    data: { id: crypto.randomUUID(), status: 'paid', amount, invoice_id: invoiceId },
  };
  const res = await ctx.client().request('POST', '/api/payments/moyasar/webhook', { body: event, csrf: false, origin: null });
  assert.equal(res.status, 200, JSON.stringify(res.body));
}

/** طلب كامل حتى الدفع: استفسار ← تأكيد البائع ← فاتورة ← دفع مؤكد من البوابة */
async function paidOrder(listingId, { qty = 2, buyerClient = buyer } = {}) {
  const ref = await inquire(buyerClient, listingId, { quantity: qty });
  const confirmed = await act(seller.owner, ref, 'confirm');
  assert.equal(confirmed.status, 200, JSON.stringify(confirmed.body));
  const checkout = await buyerClient.post(`/api/market/orders/${ref}/checkout`);
  assert.equal(checkout.status, 200, JSON.stringify(checkout.body));
  const [p] = await ctx.sql`SELECT * FROM market_payments WHERE ref = ${checkout.body.ref}`;
  payInvoice(p.provider_id);
  await webhookPaid(p.provider_id, p.amount_halalas);
  const [o] = await ctx.sql`SELECT * FROM market_orders WHERE ref = ${ref}`;
  assert.equal(o.status, 'paid');
  return { ref, order: o, payment: p };
}

// ═════════════════════════ وحدات صغيرة ═════════════════════════

test('contact guard: blocks phones, emails, links, handles and obfuscations; allows normal specs and prices', async () => {
  const { detectContactInfo } = await import('../src/lib/contactGuard.js');
  const blocked = [
    'كلمني على 0551234567',
    'رقمي ٠٥٥١٢٣٤٥٦٧',
    'جوال 055 123 4567',
    '+966 55 123 4567',
    'صفر خمسة خمسة واحد اثنين ثلاثة اربعة خمسة ستة سبعة',
    'ايميلي ahmed@gmail.com',
    'ahmed (at) company (dot) com',
    'تواصل واتساب',
    'شوف موقعنا www.example.sa',
    'example . com',
    'follow @steel_sa',
    'حوّل على SA0380000000608010167519',
    'telegram: steelseller',
  ];
  for (const text of blocked) assert.equal(detectContactInfo(text).found, true, `should block: ${text}`);
  const allowed = [
    'الكمية 2,500 كجم بسعر 1,250,000 ريال',
    'مقاسات 12 14 16 18 20 25 ملم',
    'حديد تسليح B500B طول 12 متر قطر 16mm',
    'ميزان رقمي بحالة ممتازة',
    'signal cable 4x16 mm2',
    'نسبة النقاء 99.9% والكثافة 7.85 جم/سم3',
    'التسليم خلال 3 أيام عمل من تاريخ الدفع',
  ];
  for (const text of allowed) assert.equal(detectContactInfo(text).found, false, `should allow: ${text}`);
});

test('money: 10% commission on 1,000 SAR = 100, seller gets 900; refunds and IBAN validation', async () => {
  const { settlement, lineTotal, normalizeSaudiIban, percentToBp } = await import('../src/lib/money.js');
  assert.deepEqual(settlement({ subtotal: 100000, deliveryFee: 0, refunded: 0, bp: 1000 }), { total: 100000, net: 100000, commission: 10000, sellerAmount: 90000 });
  // التوصيل لا تُحسب عليه عمولة
  assert.equal(settlement({ subtotal: 100000, deliveryFee: 5000, refunded: 0, bp: 1000 }).sellerAmount, 95000);
  // ...لحد 500 ريال بس: بضاعة بهللة وتوصيل 10,000 ريال (تهرّب من العمولة) ← العمولة على 9,500 ريال
  assert.equal(settlement({ subtotal: 1, deliveryFee: 1000000, refunded: 0, bp: 1000 }).commission, 95000);
  assert.equal(settlement({ subtotal: 100000, deliveryFee: 50000, refunded: 0, bp: 1000 }).commission, 10000);
  // استرداد جزئي 200 ريال من بضاعة 1000 ← العمولة 80 والبائع 720
  assert.deepEqual(settlement({ subtotal: 100000, deliveryFee: 0, refunded: 20000, bp: 1000 }), { total: 100000, net: 80000, commission: 8000, sellerAmount: 72000 });
  assert.equal(lineTotal(2.5, 50000), 125000);
  assert.equal(lineTotal(0.333, 100), 33);
  assert.equal(percentToBp(7.5), 750);
  assert.equal(normalizeSaudiIban('SA03 8000 0000 6080 1016 7519'), 'SA0380000000608010167519');
  assert.equal(normalizeSaudiIban('SA0380000000608010167518'), null, 'checksum must fail');
  assert.equal(normalizeSaudiIban('GB82WEST12345698765432'), null);
});

// ═════════════════════════ الإعلانات والمراجعة ═════════════════════════

test('only verified businesses can sell; customers cannot reach the seller dashboard', async () => {
  assert.equal((await buyer.get('/api/market/seller/overview')).status, 403);
  const draft = await registerVerified(ctx, { accountType: 'company' });
  await draft.post('/api/company', { crNumber: uniqueCr(), name: 'شركة غير موثقة', cityId: riyadh().id, phone: '0551231231' });
  const overview = await draft.get('/api/market/seller/overview');
  assert.equal(overview.body.eligibility.canSell, false);
  assert.equal(overview.body.eligibility.reason, 'company_not_verified');
  const denied = await draft.post('/api/market/seller/listings', listingBody());
  assert.equal(denied.status, 403);
  assert.equal(denied.body.error.code, 'company_not_verified');
  assert.equal((await seller.owner.get('/api/market/seller/overview')).body.eligibility.canSell, true);
});

test('listing validation: contact info, prohibited items, subcategory, image required; review before publishing', async () => {
  const withPhone = await seller.owner.post('/api/market/seller/listings', listingBody({ description: 'للتواصل اتصل على 0551234567 مباشرة بدون فزعة' }));
  assert.equal(withPhone.status, 422);
  assert.equal(withPhone.body.error.fields.description, 'contact_info_not_allowed');
  const inSpecs = await seller.owner.post('/api/market/seller/listings', listingBody({ specs: [{ label: 'البريد', value: 'sales@steel.com' }] }));
  assert.equal(inSpecs.body.error.fields.specs, 'contact_info_not_allowed');

  const weapons = await seller.owner.post('/api/market/seller/listings', listingBody({ title: 'أسلحة قديمة للبيع', categoryId: category('other-materials').id }));
  assert.equal(weapons.status, 422);
  assert.equal(weapons.body.error.code, 'prohibited_item');
  const [flag] = await ctx.sql`SELECT * FROM market_flags WHERE kind = 'prohibited_term' ORDER BY id DESC LIMIT 1`;
  assert.ok(flag, 'prohibited attempt is recorded for admin review');
  // كلمة سليمة تحتوي حروف كلمة ممنوعة لا تُرفض (مطابقة كلمات كاملة)
  const fine = await seller.owner.post('/api/market/seller/listings', listingBody({ title: 'ألواح زجاج وإزعاج أقل', categoryId: category('construction-materials').id }));
  assert.equal(fine.status, 201, JSON.stringify(fine.body));

  const parentOnly = await seller.owner.post('/api/market/seller/listings', listingBody({ categoryId: category('metals').id }));
  assert.equal(parentOnly.body.error.fields.categoryId, 'subcategory_required');

  const created = await seller.owner.post('/api/market/seller/listings', listingBody());
  const id = created.body.listing.id;
  assert.equal(created.body.listing.status, 'draft');
  const noImage = await seller.owner.post(`/api/market/seller/listings/${id}/submit`);
  assert.equal(noImage.status, 422);
  assert.equal(noImage.body.error.code, 'listing_needs_image');

  await seller.owner.upload(`/api/market/seller/listings/${id}/images`, 'photos', await makeImage());
  const submitted = await seller.owner.post(`/api/market/seller/listings/${id}/submit`);
  assert.equal(submitted.body.listing.status, 'pending_review');
  // غير ظاهر للعامة قبل موافقة الإدارة
  assert.equal((await ctx.client().get(`/api/market/listings/${id}`)).status, 404);
  assert.equal((await seller.owner.get(`/api/market/listings/${id}`)).status, 200, 'owner can preview');
  const rejected = await admin.post(`/api/admin/market/listings/${id}/moderate`, { action: 'reject' });
  assert.equal(rejected.status, 422, 'reject requires a reason');
  assert.equal((await admin.post(`/api/admin/market/listings/${id}/moderate`, { action: 'approve' })).status, 200);
  const pub = await ctx.client().get(`/api/market/listings/${id}`);
  assert.equal(pub.status, 200);
  assert.equal(pub.body.listing.status, 'published');
  assert.equal(pub.body.listing.pickupAddress, undefined, 'private pickup address is never public');
  assert.deepEqual(
    { v: pub.body.listing.seller.verifiedBusiness, cr: pub.body.listing.seller.crVerified, phone: pub.body.listing.seller.phone },
    { v: true, cr: true, phone: undefined }
  );
  const notes = (await seller.owner.get('/api/me/notifications')).body.notifications.map((n) => n.type);
  assert.ok(notes.includes('market_listing_approved'));
});

test('"review" terms force moderation even when review is optional; editing content re-triggers review', async () => {
  const settings = (await admin.get('/api/admin/market/settings')).body.settings;
  assert.equal((await admin.put('/api/admin/market/settings', { ...settings, requireListingReview: false })).status, 200);
  try {
    const direct = await createListing(seller.owner, { title: 'ألمنيوم مستعمل نظيف', categoryId: category('aluminum').id });
    const sub = await seller.owner.post(`/api/market/seller/listings/${direct}/submit`);
    assert.equal(sub.body.listing.status, 'published', 'published directly when review is off');

    const pesticide = await createListing(seller.owner, { title: 'عبوات مبيدات زراعية فائضة', categoryId: category('other-materials').id });
    const sub2 = await seller.owner.post(`/api/market/seller/listings/${pesticide}/submit`);
    assert.equal(sub2.body.listing.status, 'pending_review');
    assert.ok(sub2.body.listing.flaggedTerms.length > 0);
  } finally {
    await admin.put('/api/admin/market/settings', settings);
  }
  const id = await publishListing(seller.owner, { title: 'نحاس خردة نظيف', categoryId: category('copper').id, unit: 'kg', quantity: 800, minOrderQty: 50, unitPrice: 28 });
  const full = (await seller.owner.get(`/api/market/seller/listings/${id}`)).body.listing;
  // تعديل السعر والكمية فقط لا يحتاج مراجعة
  const priceOnly = await seller.owner.patch(`/api/market/seller/listings/${id}`, listingBody({ title: full.title, categoryId: full.categoryId, material: full.material, description: full.description, grade: full.grade, specs: full.specs, unit: 'kg', quantity: 700, minOrderQty: 50, unitPrice: 27 }));
  assert.equal(priceOnly.body.listing.status, 'published');
  const content = await seller.owner.patch(`/api/market/seller/listings/${id}`, listingBody({ title: 'نحاس خردة نظيف جدًا', categoryId: full.categoryId, material: full.material, description: full.description, grade: full.grade, specs: full.specs, unit: 'kg', quantity: 700, minOrderQty: 50, unitPrice: 27 }));
  assert.equal(content.body.listing.status, 'pending_review');
  await admin.post(`/api/admin/market/listings/${id}/moderate`, { action: 'approve' });
});

// ═════════════════════════ البحث ═════════════════════════

test('public search: no login needed; category (with sub-categories), city, price, condition, delivery, sorting, pagination', async () => {
  const other = await verifiedCompany(ctx, admin, { name: 'مستودعات جدة للأخشاب', cityId: jeddah().id });
  await publishListing(other.owner, { title: 'خشب بناء مستعمل', categoryId: category('wood').id, cityId: jeddah().id, condition: 'used', unitPrice: 90, unit: 'piece', quantity: 400, minOrderQty: 20, deliveryAvailable: false });
  const anon = ctx.client();

  const metals = await anon.get('/api/market/listings?category=metals');
  assert.equal(metals.status, 200);
  assert.ok(metals.body.results.length >= 2, 'parent category includes steel, copper, aluminum...');
  assert.ok(metals.body.results.every((l) => [category('steel').id, category('copper').id, category('aluminum').id, category('other-metals').id].includes(l.categoryId)));

  const wood = await anon.get(`/api/market/listings?city=jeddah&condition=used`);
  assert.equal(wood.body.total, 1);
  assert.equal(wood.body.results[0].title, 'خشب بناء مستعمل');
  assert.equal((await anon.get('/api/market/listings?city=jeddah&delivery=delivery')).body.total, 0);

  const text = await anon.get(`/api/market/listings?q=${encodeURIComponent('الحديد التسليح')}`);
  assert.ok(text.body.results.some((l) => l.title.includes('حديد')));

  const cheap = await anon.get('/api/market/listings?priceMax=100');
  assert.ok(cheap.body.results.every((l) => l.unitPrice <= 100));
  const asc = (await anon.get('/api/market/listings?sort=price_asc')).body.results.map((l) => l.unitPrice);
  assert.deepEqual(asc, [...asc].sort((a, b) => a - b));
  const desc = (await anon.get('/api/market/listings?sort=price_desc')).body.results.map((l) => l.unitPrice);
  assert.deepEqual(desc, [...desc].sort((a, b) => b - a));
  const nearest = await anon.get(`/api/market/listings?sort=nearest&lat=21.5&lng=39.2`);
  assert.equal(nearest.body.results[0].cityId, jeddah().id, 'Jeddah listing is closest to a Jeddah location');

  const injection = await anon.get(`/api/market/listings?q=${encodeURIComponent("حديد%' OR 1=1 --")}`);
  assert.equal(injection.status, 200);
  assert.ok(injection.body.results.every((l) => l.title.includes('حديد') || l.material?.includes('حديد')), 'input is treated as plain text');
  const wildcard = await anon.get(`/api/market/listings?q=${encodeURIComponent('_%_ حديد')}`);
  assert.equal(wildcard.status, 200);
  assert.equal((await anon.get('/api/market/listings?sort=evil')).status, 422);
  assert.equal(metals.body.pageSize, 12);
});

// ═════════════════════════ الطلب والدفع والعمولة والمستحقات ═════════════════════════

test('full deal: inquiry → confirm → server-priced checkout → verified payment → fulfilment → completion → 10% commission → payout', async () => {
  const listingId = await publishListing(seller.owner);
  const anon = ctx.client();
  assert.equal((await anon.post(`/api/market/listings/${listingId}/inquiries`, { quantity: 2, fulfillment: 'pickup' })).status, 401);
  const own = await seller.owner.post(`/api/market/listings/${listingId}/inquiries`, { quantity: 2, fulfillment: 'pickup' });
  assert.equal(own.status, 403);
  assert.equal(own.body.error.code, 'cannot_buy_own_listing');
  const below = await buyer.post(`/api/market/listings/${listingId}/inquiries`, { quantity: 1, fulfillment: 'pickup' });
  assert.match(below.body.error.fields.quantity, /^below_moq/);
  const above = await buyer.post(`/api/market/listings/${listingId}/inquiries`, { quantity: 21, fulfillment: 'pickup' });
  assert.match(above.body.error.fields.quantity, /^exceeds_available/);

  // الواجهة ترسل سعرًا وعمولة مزيفين — الخادم يتجاهلهما تمامًا
  const res = await buyer.post(`/api/market/listings/${listingId}/inquiries`, { quantity: 2, fulfillment: 'pickup', unitPrice: 1, commission: 0, total: 1, sellerId: 999 });
  assert.equal(res.status, 201);
  const ref = res.body.ref;
  let order = (await buyer.get(`/api/market/orders/${ref}`)).body.order;
  assert.equal(order.status, 'inquiry');
  assert.equal(order.subtotal, 1000);
  assert.equal(order.commission, undefined, 'buyer never sees the commission split');
  assert.ok((await seller.owner.get('/api/me/notifications')).body.notifications.some((n) => n.type === 'market_inquiry_new'));

  // البائع لا يستطيع رفع السعر لإعلان غير قابل للتفاوض
  const raise = await act(seller.owner, ref, 'confirm', { unitPrice: 900 });
  assert.equal(raise.status, 422);
  assert.equal(raise.body.error.fields.unitPrice, 'price_increase_not_allowed');
  // المشتري لا يستطيع تنفيذ إجراءات البائع
  assert.equal((await act(buyer, ref, 'confirm')).status, 409);

  const confirmed = await act(seller.owner, ref, 'confirm', { commission: 0 });
  assert.equal(confirmed.status, 200);
  order = confirmed.body.order;
  assert.equal(order.status, 'order_created');
  assert.equal(order.commissionPercent, 10);
  assert.equal(order.commission, 100);
  assert.equal(order.sellerAmount, 900);
  const [listing] = await ctx.sql`SELECT quantity_available FROM market_listings WHERE id = ${listingId}`;
  assert.equal(listing.quantity_available, 18, 'quantity is reserved when the seller confirms');

  // الدفع: المبلغ من قاعدة البيانات فقط
  const checkout = await buyer.post(`/api/market/orders/${ref}/checkout`, { amount: 1 });
  assert.equal(checkout.status, 200);
  assert.match(checkout.body.url, /^https:\/\/checkout\.moyasar\.com\//);
  assert.equal((await seller.owner.post(`/api/market/orders/${ref}/checkout`)).status, 403, 'only the buyer pays');
  const [payment] = await ctx.sql`SELECT * FROM market_payments WHERE ref = ${checkout.body.ref}`;
  assert.equal(payment.amount_halalas, 100000);
  const sent = invoices.get(payment.provider_id).request;
  assert.equal(sent.amount, 100000);
  assert.equal(sent.metadata.kind, 'market');
  assert.equal(sent.metadata.order_ref, ref);

  // فاتورة مدفوعة بمبلغ مختلف (تلاعب) ← لا تُعتمد
  payInvoice(payment.provider_id, { amount: 100 });
  const tampered = await buyer.post(`/api/market/orders/${ref}/payments/${payment.ref}/verify`);
  assert.equal(tampered.body.error, 'payment_mismatch');
  assert.equal(tampered.body.order.status, 'payment_pending');
  invoices.get(payment.provider_id).amount = 100000;
  // إشعار مزيف بدون الرمز السري يُرفض
  const forged = await ctx.client().request('POST', '/api/payments/moyasar/webhook', {
    body: { id: crypto.randomUUID(), type: 'payment_paid', secret_token: 'nope', data: { invoice_id: payment.provider_id } }, csrf: false, origin: null,
  });
  assert.equal(forged.status, 401);
  await webhookPaid(payment.provider_id, 100000);
  order = (await buyer.get(`/api/market/orders/${ref}`)).body.order;
  assert.equal(order.status, 'paid');
  assert.equal(order.paymentStatus, 'paid');
  assert.equal(order.seller.pickupAddress, 'المنطقة الصناعية الثانية، مستودع 14', 'pickup address revealed to the buyer after payment');
  assert.equal(order.seller.contact, null, 'contact details stay hidden until completion');

  // التنفيذ
  assert.equal((await act(buyer, ref, 'mark_ready')).status, 409);
  assert.equal((await act(seller.owner, ref, 'start_processing')).status, 200);
  assert.equal((await act(seller.owner, ref, 'mark_ready')).status, 200);
  assert.equal((await act(seller.owner, ref, 'mark_delivered')).status, 200);
  assert.equal((await act(seller.owner, ref, 'confirm_receipt')).status, 409, 'seller cannot confirm receipt');
  const done = await act(buyer, ref, 'confirm_receipt');
  assert.equal(done.status, 200);
  assert.equal(done.body.order.status, 'completed');
  assert.equal(done.body.order.seller.contact, null, 'contacts never revealed in market (owner rule: everything stays on Fazaa)');

  const ledger = await ctx.sql`SELECT type, amount_halalas FROM market_transactions WHERE order_id = (SELECT id FROM market_orders WHERE ref = ${ref}) ORDER BY id`;
  assert.deepEqual(ledger.map((l) => [l.type, l.amount_halalas]), [['buyer_payment', 100000], ['processing_fee', 250], ['commission', 10000]]);

  // المستحق معلق حتى يضيف البائع حسابًا وتعتمده الإدارة
  let [payout] = await ctx.sql`SELECT * FROM market_payouts WHERE order_id = (SELECT id FROM market_orders WHERE ref = ${ref})`;
  assert.equal(payout.status, 'on_hold');
  assert.equal(payout.amount_halalas, 90000);
  const badIban = await seller.owner.put('/api/market/seller/payout-account', { beneficiaryName: 'مصنع الفائض للحديد', iban: 'SA0380000000608010167518' });
  assert.equal(badIban.body.error.fields.iban, 'invalid_iban');
  const acct = await seller.owner.put('/api/market/seller/payout-account', { beneficiaryName: 'مصنع الفائض للحديد', bankName: 'بنك الرياض', iban: 'SA03 8000 0000 6080 1016 7519' });
  assert.equal(acct.status, 200);
  assert.equal(acct.body.account.status, 'pending');
  assert.ok(!JSON.stringify(acct.body).includes('608010167519'), 'full IBAN is never returned to the seller UI');
  const [stored] = await ctx.sql`SELECT iban_enc FROM market_payout_accounts WHERE company_id = ${seller.companyId}`;
  assert.ok(!stored.iban_enc.includes('608010167519'), 'IBAN is encrypted at rest');

  const early = await admin.post(`/api/admin/market/payouts/${payout.id}`, { action: 'mark_paid', reference: 'TRX-1' });
  assert.equal(early.status, 409);
  assert.equal((await admin.post(`/api/admin/market/payout-accounts/${seller.companyId}`, { action: 'verify' })).status, 200);
  [payout] = await ctx.sql`SELECT * FROM market_payouts WHERE id = ${payout.id}`;
  assert.equal(payout.status, 'pending');
  const detail = await admin.get(`/api/admin/market/payouts/${payout.id}`);
  assert.equal(detail.body.payout.account.iban, 'SA0380000000608010167519');
  assert.equal((await admin.post(`/api/admin/market/payouts/${payout.id}`, { action: 'mark_paid' })).status, 422, 'bank reference is required');
  assert.equal((await admin.post(`/api/admin/market/payouts/${payout.id}`, { action: 'mark_paid', reference: 'RJHI-889911' })).status, 200);
  order = (await seller.owner.get(`/api/market/orders/${ref}`)).body.order;
  assert.equal(order.status, 'paid_out');
  const payouts = (await seller.owner.get('/api/market/seller/payouts')).body.payouts;
  assert.equal(payouts.find((p) => p.orderRef === ref).reference, 'RJHI-889911');
  const audit = await admin.get('/api/admin/audit?action=admin.market');
  assert.ok(audit.body.logs.some((l) => l.action === 'admin.market_payout_iban_viewed'));
});

test('IDOR: strangers cannot see orders, threads or disputes (404); buyers cannot use admin endpoints (403)', async () => {
  const listingId = await publishListing(seller.owner, { title: 'ألواح ألمنيوم فائضة', categoryId: category('aluminum').id });
  const ref = await inquire(buyer, listingId);
  const stranger = await registerVerified(ctx);
  assert.equal((await stranger.get(`/api/market/orders/${ref}`)).status, 404);
  assert.equal((await act(stranger, ref, 'cancel')).status, 404);
  const other = await verifiedCompany(ctx, admin, { name: 'شركة أخرى' });
  assert.equal((await other.owner.get(`/api/market/orders/${ref}`)).status, 404);
  assert.equal((await act(other.owner, ref, 'confirm')).status, 404);
  assert.equal((await other.owner.get(`/api/market/seller/listings/${listingId}`)).status, 404, 'cannot open another seller listing in the dashboard');
  assert.equal((await other.owner.patch(`/api/market/seller/listings/${listingId}`, listingBody())).status, 404);
  assert.equal((await buyer.get('/api/admin/market/overview')).status, 403);
  assert.equal((await seller.owner.put('/api/admin/market/settings', { commissionPercent: 0 })).status, 403);
  const [{ thread_id }] = await ctx.sql`SELECT thread_id FROM market_orders WHERE ref = ${ref}`;
  assert.equal((await stranger.get(`/api/market/threads/${thread_id}`)).status, 404);
  const content = await createAdmin(ctx);
  await ctx.sql`UPDATE users SET admin_scopes = '{content}' WHERE email = ${content.email}`;
  assert.equal((await content.get(`/api/market/orders/${ref}`)).status, 404, 'a content helper cannot open orders');
  assert.equal((await content.get(`/api/market/threads/${thread_id}`)).status, 404, 'or their chats');
  assert.equal((await act(buyer, ref, 'cancel')).status, 200);
  assert.equal((await act(buyer, ref, 'hack')).status, 422);
});

test('quantity reservation is atomic: confirming more than the remaining stock fails', async () => {
  const listingId = await publishListing(seller.owner, { title: 'لفائف بلاستيك', categoryId: category('plastics').id, unit: 'roll', quantity: 3, minOrderQty: 1, unitPrice: 200 });
  const b2 = await registerVerified(ctx);
  const r1 = await inquire(buyer, listingId, { quantity: 2 });
  const r2 = await inquire(b2, listingId, { quantity: 2 });
  assert.equal((await act(seller.owner, r1, 'confirm')).status, 200);
  const second = await act(seller.owner, r2, 'confirm');
  assert.equal(second.status, 409);
  assert.equal(second.body.error.code, 'insufficient_quantity');
  // إلغاء الأول يعيد الكمية
  assert.equal((await act(buyer, r1, 'cancel')).status, 200);
  const [l] = await ctx.sql`SELECT quantity_available, status FROM market_listings WHERE id = ${listingId}`;
  assert.equal(l.quantity_available, 3);
  assert.equal(l.status, 'published');
  assert.equal((await act(seller.owner, r2, 'confirm')).status, 200);
});

test('seller cancels after payment → full refund through the gateway, quantity released', async () => {
  const listingId = await publishListing(seller.owner, { title: 'حديد مشكل فائض', quantity: 10 });
  const { ref } = await paidOrder(listingId);
  const noReason = await act(seller.owner, ref, 'cancel');
  assert.equal(noReason.status, 422);
  const before = refundCalls.length;
  const res = await act(seller.owner, ref, 'cancel', { reason: 'تلف جزء من المخزون' });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.order.status, 'refunded');
  assert.equal(res.body.order.paymentStatus, 'refunded');
  assert.equal(res.body.order.refunded, 1000);
  assert.equal(refundCalls.length, before + 1);
  assert.equal(refundCalls.at(-1).amount, 100000);
  const [l] = await ctx.sql`SELECT quantity_available FROM market_listings WHERE id = ${listingId}`;
  assert.equal(l.quantity_available, 10);
  assert.ok((await buyer.get('/api/me/notifications')).body.notifications.some((n) => n.type === 'market_refund'));
});

test('disputes: freeze the order, evidence stays private, admin partial refund settles commission on the remaining value', async () => {
  const listingId = await publishListing(seller.owner, { title: 'حديد زاوية فائض', quantity: 10 });
  const { ref } = await paidOrder(listingId);
  await act(seller.owner, ref, 'mark_ready');
  await act(seller.owner, ref, 'mark_delivered');
  const stranger = await registerVerified(ctx);
  assert.equal((await stranger.post(`/api/market/orders/${ref}/dispute`, { reason: 'damaged', description: 'وصلت الكمية وفيها تلف واضح في عدد من القطع' })).status, 404);
  const tooShort = await buyer.post(`/api/market/orders/${ref}/dispute`, { reason: 'damaged', description: 'تالف' });
  assert.equal(tooShort.status, 422);
  const opened = await buyer.post(`/api/market/orders/${ref}/dispute`, { reason: 'damaged', description: 'وصلت الكمية وفيها تلف واضح في عدد من القطع', requestedRefund: 300 });
  assert.equal(opened.status, 201, JSON.stringify(opened.body));
  const dref = opened.body.ref;
  let order = (await buyer.get(`/api/market/orders/${ref}`)).body.order;
  assert.equal(order.status, 'disputed');
  assert.equal(order.statusBeforeDispute, 'delivered');
  assert.equal((await act(buyer, ref, 'confirm_receipt')).status, 409, 'order is frozen during a dispute');
  assert.equal((await buyer.post(`/api/market/orders/${ref}/dispute`, { reason: 'other', description: 'نزاع ثاني على نفس الطلب للتجربة' })).status, 409);

  const ev = await buyer.upload(`/api/market/disputes/${dref}/evidence`, 'file', await makeImage(), { note: 'صورة التلف' });
  assert.equal(ev.status, 201, JSON.stringify(ev.body));
  const fileUrl = ev.body.dispute.entries.find((e) => e.file).file.url;
  assert.equal((await seller.owner.get(fileUrl)).status, 404, 'evidence files stay with the author side and admin (a file is an open channel)');
  assert.equal((await admin.get(fileUrl)).status, 200);
  assert.equal((await stranger.get(fileUrl)).status, 404);
  assert.equal((await ctx.client().get(fileUrl)).status, 401);
  assert.equal((await seller.owner.post(`/api/market/disputes/${dref}/notes`, { body: 'التلف حدث أثناء النقل من طرف المشتري' })).status, 201);

  assert.equal((await admin.post(`/api/admin/market/disputes/${dref}/actions`, { action: 'request_evidence', note: 'نحتاج صورًا لبوليصة الشحن' })).status, 200);
  assert.equal((await ctx.sql`SELECT status FROM market_disputes WHERE ref = ${dref}`)[0].status, 'awaiting_evidence');
  const tooMuch = await admin.post(`/api/admin/market/disputes/${dref}/actions`, { action: 'resolve', resolution: 'refund_partial', refundAmount: 1000, note: 'قرار' });
  assert.equal(tooMuch.status, 422);
  const resolved = await admin.post(`/api/admin/market/disputes/${dref}/actions`, { action: 'resolve', resolution: 'refund_partial', refundAmount: 200, note: 'تعويض جزئي عن القطع التالفة' });
  assert.equal(resolved.status, 200, JSON.stringify(resolved.body));
  assert.equal(resolved.body.dispute.status, 'resolved');
  const [o] = await ctx.sql`SELECT * FROM market_orders WHERE ref = ${ref}`;
  assert.equal(o.status, 'completed');
  assert.equal(o.refunded_halalas, 20000);
  assert.equal(o.commission_halalas, 8000, '10% of the remaining 800 SAR');
  assert.equal(o.seller_amount_halalas, 72000);
  assert.equal(o.payment_status, 'partially_refunded');
  const [payout] = await ctx.sql`SELECT amount_halalas FROM market_payouts WHERE order_id = ${o.id}`;
  assert.equal(payout.amount_halalas, 72000);
  // قيد قاعدة البيانات يمنع أي تعديل غير متسق للعمولة
  await assert.rejects(ctx.sql`UPDATE market_orders SET commission_halalas = 0 WHERE id = ${o.id}`, (err) => err.code === '23514');
});

test('dispute resolved with a full refund returns the money and closes the order', async () => {
  const listingId = await publishListing(seller.owner, { title: 'حديد مجلفن فائض', quantity: 10 });
  const { ref } = await paidOrder(listingId);
  const opened = await buyer.post(`/api/market/orders/${ref}/dispute`, { reason: 'seller_unresponsive', description: 'البائع لا يرد منذ أسبوع ولم يجهز الطلب' });
  const res = await admin.post(`/api/admin/market/disputes/${opened.body.ref}/actions`, { action: 'resolve', resolution: 'refund_full', note: 'البائع لم يلتزم' });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const [o] = await ctx.sql`SELECT * FROM market_orders WHERE ref = ${ref}`;
  assert.equal(o.status, 'refunded');
  assert.equal(o.refunded_halalas, o.total_halalas);
  const [l] = await ctx.sql`SELECT quantity_available FROM market_listings WHERE id = ${listingId}`;
  assert.equal(l.quantity_available, 10, 'goods never left: quantity restored');
});

test('jobs: unpaid orders expire and release stock; a late payment is auto-refunded and flagged; delivered orders auto-complete', async () => {
  const { runMarketJobs } = await import('../src/services/marketOrders.js');
  const listingId = await publishListing(seller.owner, { title: 'أنابيب حديد فائضة', quantity: 6 });
  const ref = await inquire(buyer, listingId);
  await act(seller.owner, ref, 'confirm');
  const checkout = await buyer.post(`/api/market/orders/${ref}/checkout`);
  const [p] = await ctx.sql`SELECT * FROM market_payments WHERE ref = ${checkout.body.ref}`;
  await ctx.sql`UPDATE market_orders SET payment_due_at = now() - interval '1 minute' WHERE ref = ${ref}`;
  const result = await runMarketJobs();
  assert.ok(result.expiredUnpaid >= 1);
  let [o] = await ctx.sql`SELECT * FROM market_orders WHERE ref = ${ref}`;
  assert.equal(o.status, 'cancelled');
  assert.equal(o.cancelled_by, 'system');
  assert.equal((await ctx.sql`SELECT quantity_available FROM market_listings WHERE id = ${listingId}`)[0].quantity_available, 6);

  // المشتري دفع متأخرًا بعد الإلغاء ← لا يُطبق على الطلب ويُسترد تلقائيًا
  const before = refundCalls.length;
  payInvoice(p.provider_id);
  await webhookPaid(p.provider_id, p.amount_halalas);
  [o] = await ctx.sql`SELECT * FROM market_orders WHERE ref = ${ref}`;
  assert.equal(o.status, 'cancelled');
  const [charge] = await ctx.sql`SELECT status, applied FROM market_payments WHERE id = ${p.id}`;
  assert.deepEqual({ ...charge }, { status: 'paid', applied: false });
  assert.equal(refundCalls.length, before + 1);
  const [refund] = await ctx.sql`SELECT status FROM market_payments WHERE parent_payment_id = ${p.id}`;
  assert.equal(refund.status, 'succeeded');
  assert.ok((await ctx.sql`SELECT 1 FROM market_flags WHERE kind = 'payment_after_cancel' AND order_id = ${o.id}`).length);

  // الإكمال التلقائي بعد مهلة تأكيد الاستلام
  const deal = await paidOrder(listingId);
  await act(seller.owner, deal.ref, 'mark_ready');
  await act(seller.owner, deal.ref, 'mark_delivered');
  await ctx.sql`UPDATE market_orders SET auto_complete_at = now() - interval '1 minute' WHERE ref = ${deal.ref}`;
  await runMarketJobs();
  const [done] = await ctx.sql`SELECT status, commission_halalas FROM market_orders WHERE ref = ${deal.ref}`;
  assert.equal(done.status, 'completed');
  assert.equal(done.commission_halalas, 10000);
});

test('bank transfer: admin records a received transfer (exact amount only) and the order becomes paid', async () => {
  const listingId = await publishListing(seller.owner, { title: 'كمرات حديد', quantity: 10 });
  const ref = await inquire(buyer, listingId);
  await act(seller.owner, ref, 'confirm');
  const wrong = await admin.post(`/api/admin/market/orders/${ref}/actions`, { action: 'record_bank_payment', amount: 999, reference: 'SARIE-1' });
  assert.equal(wrong.status, 422);
  assert.equal(wrong.body.error.fields.amount, 'amount_mismatch');
  const ok = await admin.post(`/api/admin/market/orders/${ref}/actions`, { action: 'record_bank_payment', amount: 1000, reference: 'SARIE-12345' });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal(ok.body.order.status, 'paid');
  assert.equal(ok.body.order.payments[0].provider, 'bank_transfer');
});

// ═════════════════════════ المحادثات وحماية التواصل ═════════════════════════

test('messaging: contact details are blocked server-side before the deal completes; attempts are flagged', async () => {
  const listingId = await publishListing(seller.owner, { title: 'سكراب نحاس', categoryId: category('copper').id, unit: 'kg', quantity: 500, minOrderQty: 50, unitPrice: 30 });
  const first = await buyer.post(`/api/market/listings/${listingId}/messages`, { body: 'السلام عليكم، هل الكمية متاحة للاستلام هذا الأسبوع؟' });
  assert.equal(first.status, 201, JSON.stringify(first.body));
  const threadId = first.body.threadId;

  const phone = await buyer.post(`/api/market/threads/${threadId}/messages`, { body: 'كلمني على ٠٥٥١٢٣٤٥٦٧ أسرع' });
  assert.equal(phone.status, 422);
  assert.equal(phone.body.error.code, 'contact_info_blocked');
  assert.ok(phone.body.error.kinds.includes('phone'));
  const email = await seller.owner.post(`/api/market/threads/${threadId}/messages`, { body: 'راسلنا على sales (at) copper (dot) com' });
  assert.equal(email.status, 422);
  const [{ n }] = await ctx.sql`SELECT COUNT(*)::int AS n FROM market_flags WHERE kind = 'contact_info_attempt' AND thread_id = ${threadId}`;
  assert.equal(n, 2);

  const reply = await seller.owner.post(`/api/market/threads/${threadId}/messages`, { body: 'نعم متاحة، والاستلام من المستودع يوم الأحد.' });
  assert.equal(reply.status, 201);
  const dup = await seller.owner.post(`/api/market/threads/${threadId}/messages`, { body: 'نعم متاحة، والاستلام من المستودع يوم الأحد.' });
  assert.equal(dup.status, 429);

  const unreadOf = async () => (await buyer.get('/api/market/threads')).body.threads.find((t) => t.id === threadId).unread;
  assert.equal(await unreadOf(), 1);
  assert.ok((await buyer.get('/api/market/unread')).body.messages >= 1);
  const view = await buyer.get(`/api/market/threads/${threadId}`);
  assert.equal(view.body.thread.messages.length, 2);
  assert.equal(view.body.thread.unlocked, false);
  assert.ok(!JSON.stringify(view.body).includes('٠٥٥١٢٣٤٥٦٧'), 'blocked text is never stored');
  assert.equal(await unreadOf(), 0, 'opening the thread marks it read');
  const list = (await seller.owner.get('/api/market/threads')).body.threads;
  assert.ok(list.some((t) => t.id === threadId && t.side === 'seller'));
  assert.equal((await seller.owner.post(`/api/market/listings/${listingId}/messages`, { body: 'رسالة لإعلاني' })).status, 403);

  // بلاغ على رسالة
  const msgId = view.body.thread.messages.find((m) => m.side === 'seller').id;
  assert.equal((await buyer.post('/api/market/reports', { targetType: 'message', messageId: msgId, reason: 'spam' })).status, 201);
  assert.equal((await buyer.post('/api/market/reports', { targetType: 'message', messageId: msgId, reason: 'spam' })).status, 409);
  const flags = await admin.get('/api/admin/market/flags');
  assert.ok(flags.body.flags.some((f) => f.kind === 'contact_info_attempt'));
});

// ═════════════════════════ المحفوظات والبلاغات والإدارة ═════════════════════════

test('saved listings are stored in the database per user', async () => {
  const listingId = await publishListing(seller.owner, { title: 'ألواح خشب MDF', categoryId: category('wood').id, unit: 'piece', quantity: 100, minOrderQty: 10, unitPrice: 45 });
  assert.equal((await ctx.client().post(`/api/market/listings/${listingId}/favorite`)).status, 401);
  assert.equal((await buyer.post(`/api/market/listings/${listingId}/favorite`)).status, 200);
  const saved = (await buyer.get('/api/market/favorites')).body.listings;
  assert.ok(saved.some((l) => l.id === listingId));
  assert.equal((await ctx.sql`SELECT COUNT(*)::int AS n FROM market_favorites WHERE listing_id = ${listingId}`)[0].n, 1);
  assert.equal((await buyer.get(`/api/market/listings/${listingId}`)).body.listing.isFavorite, true);
  assert.equal((await buyer.del(`/api/market/listings/${listingId}/favorite`)).status, 200);
  assert.equal((await buyer.get('/api/market/favorites')).body.listings.length, 0);
});

test('admin: commission is configurable (new orders only), settings are validated, analytics are real', async () => {
  const settings = (await admin.get('/api/admin/market/settings')).body.settings;
  assert.equal(settings.commissionPercent, 10);
  assert.equal((await admin.put('/api/admin/market/settings', { ...settings, commissionPercent: 60 })).status, 422);
  assert.equal((await admin.put('/api/admin/market/settings', { ...settings, bankTransferEnabled: true, bankIban: '' })).status, 422);

  const listingId = await publishListing(seller.owner, { title: 'شبك حديد فائض', quantity: 10 });
  const oldRef = await inquire(buyer, listingId);
  await act(seller.owner, oldRef, 'confirm');
  assert.equal((await admin.put('/api/admin/market/settings', { ...settings, commissionPercent: 7.5 })).status, 200);
  try {
    const newRef = await inquire(await registerVerified(ctx), listingId);
    const confirmed = await act(seller.owner, newRef, 'confirm');
    assert.equal(confirmed.body.order.commissionPercent, 7.5);
    assert.equal(confirmed.body.order.commission, 75);
    const old = (await seller.owner.get(`/api/market/orders/${oldRef}`)).body.order;
    assert.equal(old.commissionPercent, 10, 'existing orders keep the commission they were confirmed with');
  } finally {
    await admin.put('/api/admin/market/settings', settings);
  }

  const overview = await admin.get('/api/admin/market/overview');
  assert.equal(overview.status, 200);
  const [{ gmv }] = await ctx.sql`SELECT COALESCE(SUM(total_halalas - refunded_halalas), 0)::bigint AS gmv FROM market_orders WHERE status IN ('completed', 'paid_out')`;
  assert.equal(overview.body.totals.gmv, gmv / 100);
  assert.equal(overview.body.series.length, 30);
  const commissions = await admin.get('/api/admin/market/commissions');
  assert.ok(commissions.body.orders.length >= 1);
});

test('admin: categories CRUD, prohibited terms, listing removal, seller and buyer suspension', async () => {
  const cat = await admin.post('/api/admin/market/categories', { slug: 'paper', nameAr: 'ورق وكرتون', nameEn: 'Paper & cardboard', icon: 'package' });
  assert.equal(cat.status, 201);
  const child = await admin.post('/api/admin/market/categories', { parentId: cat.body.id, slug: 'cardboard', nameAr: 'كرتون', nameEn: 'Cardboard' });
  assert.equal(child.status, 201);
  const grandchild = await admin.post('/api/admin/market/categories', { parentId: child.body.id, slug: 'too-deep', nameAr: 'مستوى ثالث', nameEn: 'Too deep' });
  assert.equal(grandchild.status, 422, 'only two levels');
  assert.equal((await admin.del(`/api/admin/market/categories/${cat.body.id}`)).status, 409, 'cannot delete a category with children');
  assert.ok((await ctx.client().get('/api/market/meta')).body.categories.some((c) => c.slug === 'paper'));

  const term = await admin.post('/api/admin/market/prohibited', { term: 'بطاريات مستعملة', action: 'block', reasonAr: 'تحتاج ترخيص نفايات خطرة' });
  assert.equal(term.status, 201);
  const blocked = await seller.owner.post('/api/market/seller/listings', listingBody({ title: 'بطاريات مستعملة للبيع', categoryId: category('other-materials').id }));
  assert.equal(blocked.body.error.code, 'prohibited_item');

  const listingId = await publishListing(seller.owner, { title: 'حديد تسليح 16 ملم', quantity: 10 });
  assert.equal((await admin.post(`/api/admin/market/listings/${listingId}/moderate`, { action: 'remove', reason: 'مخالف' })).status, 200);
  assert.equal((await ctx.client().get(`/api/market/listings/${listingId}`)).status, 404);
  assert.equal((await seller.owner.patch(`/api/market/seller/listings/${listingId}`, listingBody())).status, 403);

  // إيقاف البائع: تختفي إعلاناته من السوق ولا يستطيع الإضافة
  const s2 = await verifiedCompany(ctx, admin, { name: 'بائع للإيقاف' });
  const l2 = await publishListing(s2.owner, { title: 'خردة ألمنيوم', categoryId: category('aluminum').id });
  assert.equal((await admin.post(`/api/admin/market/sellers/${s2.companyId}/suspension`, { suspend: true })).status, 422, 'reason required');
  assert.equal((await admin.post(`/api/admin/market/sellers/${s2.companyId}/suspension`, { suspend: true, reason: 'بلاغات احتيال' })).status, 200);
  assert.equal((await ctx.client().get(`/api/market/listings/${l2}`)).status, 404);
  assert.ok(!(await ctx.client().get('/api/market/listings?q=خردة')).body.results.some((l) => l.id === l2));
  const denied = await s2.owner.post('/api/market/seller/listings', listingBody());
  assert.equal(denied.body.error.code, 'market_seller_suspended');
  await admin.post(`/api/admin/market/sellers/${s2.companyId}/suspension`, { suspend: false });
  assert.equal((await ctx.client().get(`/api/market/listings/${l2}`)).status, 200);

  // إيقاف المشتري
  const b3 = await registerVerified(ctx);
  const [{ id: b3id }] = await ctx.sql`SELECT id FROM users WHERE email = ${b3.email}`;
  assert.equal((await admin.post(`/api/admin/market/buyers/${b3id}/suspension`, { suspend: true, reason: 'تحايل متكرر' })).status, 200);
  const blockedBuy = await b3.post(`/api/market/listings/${l2}/inquiries`, { quantity: 2, fulfillment: 'pickup' });
  assert.equal(blockedBuy.status, 403);
  assert.equal(blockedBuy.body.error.code, 'market_buyer_suspended');
  const sellers = (await admin.get('/api/admin/market/participants?type=sellers')).body.sellers;
  assert.ok(sellers.some((s) => s.id === seller.companyId));
});

test('market can be switched off by the admin (enforced by the backend)', async () => {
  const settings = (await admin.get('/api/admin/market/settings')).body.settings;
  await admin.put('/api/admin/market/settings', { ...settings, enabled: false });
  try {
    const res = await ctx.client().get('/api/market/listings');
    assert.equal(res.status, 403);
    assert.equal(res.body.error.code, 'feature_disabled');
    assert.equal((await ctx.client().get('/api/market/meta')).body.enabled, false);
    assert.equal((await seller.owner.get('/api/market/seller/overview')).status, 403);
  } finally {
    await admin.put('/api/admin/market/settings', settings);
  }
  assert.equal((await ctx.client().get('/api/market/listings')).status, 200);
});

test('listing documents are private files for signed-in users only; PDFs with scripts are rejected', async () => {
  const id = await publishListing(seller.owner, { title: 'ألواح صلب مع شهادة مطابقة', quantity: 10 });
  const bad = await seller.owner.upload(`/api/market/seller/listings/${id}/documents`, 'file', makePdf('/OpenAction << /S /JavaScript /JS (app.alert(1)) >>'), { title: 'شهادة' });
  assert.equal(bad.status, 400);
  const ok = await seller.owner.upload(`/api/market/seller/listings/${id}/documents`, 'file', makePdf(), { title: 'شهادة المطابقة' });
  assert.equal(ok.status, 201, JSON.stringify(ok.body));
  const docId = ok.body.listing.documents[0].id;
  // فحص 2026-11-23: شهادة جديدة على إعلان منشور ترجّعه للمراجعة (مثل الصور الجديدة) — يظهر بعد موافقة الإدارة
  assert.equal(ok.body.listing.status, 'pending_review');
  assert.equal((await buyer.get(`/api/market/listings/${id}/documents/${docId}`)).status, 404, 'hidden until re-approved');
  assert.equal((await admin.post(`/api/admin/market/listings/${id}/moderate`, { action: 'approve' })).status, 200);
  assert.equal((await ctx.client().get(`/api/market/listings/${id}/documents/${docId}`)).status, 401);
  const dl = await buyer.get(`/api/market/listings/${id}/documents/${docId}`);
  assert.equal(dl.status, 200);
  assert.match(dl.headers.get('content-disposition'), /attachment/);
});

test('openapi documents the market endpoints', async () => {
  const doc = (await admin.get('/api/docs/openapi.json')).body;
  assert.ok(doc.paths['/api/market/listings']);
  assert.ok(doc.paths['/api/market/orders/{ref}/actions'].post);
  assert.ok(doc.paths['/api/admin/market/settings'].put);
  assert.ok(doc.paths['/api/market/seller/listings'].post);
});

test('messaging: asking for a verification code or paying outside is blocked and flagged', async () => {
  const listingId = await publishListing(seller.owner, { title: 'سكراب ألمنيوم', categoryId: category('copper').id, unit: 'kg', quantity: 300, minOrderQty: 50, unitPrice: 20 });
  const first = await buyer.post(`/api/market/listings/${listingId}/messages`, { body: 'السلام عليكم، الكمية متاحة؟' });
  const threadId = first.body.threadId;
  const code = await seller.owner.post(`/api/market/threads/${threadId}/messages`, { body: 'ارسل لي الكود اللي وصلك عشان أأكد الطلب' });
  assert.equal(code.status, 422);
  assert.equal(code.body.error.code, 'scam_blocked');
  const [flag] = await ctx.sql`SELECT severity FROM market_flags WHERE thread_id = ${threadId} AND kind = 'scam_attempt'`;
  assert.equal(flag?.severity, 'high');
  // الدفع برا فزعة في ماركت ينحجب (مو بس تنبيه)
  for (const body of ['حوّل لي العربون على حسابي', 'او ادفع على stc pay']) {
    const res = await seller.owner.post(`/api/market/threads/${threadId}/messages`, { body });
    assert.equal(res.status, 422);
    assert.equal(res.body.error.code, 'pay_outside_blocked');
  }
  const warns = await ctx.sql`SELECT 1 FROM market_messages WHERE thread_id = ${threadId} AND sender_side = 'system' AND body = 'scam_warning'`;
  assert.equal(warns.length, 1, 'the other side still sees one warning');
});

test('AI watch: 50%+ scam risk warns inside the chat and reaches the admin; admin verdicts become lessons', async () => {
  const { reviewMarketMessage, adminLessons } = await import('../src/services/marketWatch.js');
  const listingId = await publishListing(seller.owner, { title: 'سكراب حديد', categoryId: category('copper').id, unit: 'kg', quantity: 400, minOrderQty: 50, unitPrice: 10 });
  const first = await buyer.post(`/api/market/listings/${listingId}/messages`, { body: 'السلام عليكم، متاح؟' });
  const threadId = first.body.threadId;
  const [thread] = await ctx.sql`SELECT * FROM market_threads WHERE id = ${threadId}`;
  const [msg] = await ctx.sql`INSERT INTO market_messages (thread_id, sender_id, sender_side, body) VALUES (${threadId}, ${thread.seller_owner_id ?? null}, 'seller', 'الشحن عليك 300 ريال قبل لا أرسل') RETURNING id`;
  const args = { thread, side: 'seller', messageId: msg.id, body: 'الشحن عليك 300 ريال قبل لا أرسل', userId: null };

  assert.equal((await reviewMarketMessage(args, { ask: async () => ({ risk: 20, reason: 'كلام عادي' }) })).risk, 20);
  assert.equal((await ctx.sql`SELECT 1 FROM market_flags WHERE thread_id = ${threadId} AND kind = 'ai_scam'`).length, 0);

  let seen = '';
  const out = await reviewMarketMessage(args, { ask: async ({ content }) => { seen = content; return { risk: 85, reason: 'يطلب رسوم شحن مقدمة' }; } });
  assert.equal(out.risk, 85);
  assert.match(seen, /<last_message from="seller">/);
  const [flag] = await ctx.sql`SELECT id, severity, data FROM market_flags WHERE thread_id = ${threadId} AND kind = 'ai_scam'`;
  assert.equal(flag.severity, 'high');
  assert.equal(flag.data.risk, 85);
  assert.equal((await ctx.sql`SELECT 1 FROM market_messages WHERE thread_id = ${threadId} AND body = 'ai_scam_warning'`).length, 1);

  const listed = await admin.get('/api/admin/market/flags?kind=ai_scam');
  assert.ok(listed.body.flags.some((f) => f.id === flag.id && f.data.reason));
  assert.equal((await admin.post(`/api/admin/market/flags/${flag.id}/review`, { verdict: 'important' })).status, 200);
  assert.match(await adminLessons(), /important: الشحن عليك 300 ريال/);
  assert.equal((await admin.post(`/api/admin/market/flags/${flag.id}/review`, { verdict: 'nope' })).status, 422);
});
