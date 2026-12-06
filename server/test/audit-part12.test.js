// فحص الجزء ١٢ (طلبات فزعة ماركت والاسترداد والمستحقات): كل اختبار هنا يفشل بدون الإصلاح المقابل. بوابة ميسّر وهمية (للاختبار فقط).
import http from 'node:http';
import crypto from 'node:crypto';
import { once } from 'node:events';
import { test, before, after } from 'node:test';
import { setup, assert, createAdmin, verifiedCompany, registerVerified, makeImage } from './helpers.js';

const WEBHOOK_SECRET = 'whsec_test_' + 'k'.repeat(20);
const invoices = new Map();
const payments = new Map();
let lostRefund = false;
let gateway;
let ctx;
let admin;
let seller;
let buyer;
let listingId;

before(async () => {
  gateway = http.createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    res.setHeader('content-type', 'application/json');
    if (req.method === 'POST' && req.url === '/v1/invoices') {
      const data = JSON.parse(body);
      const id = crypto.randomUUID();
      const inv = { id, status: 'initiated', amount: data.amount, currency: data.currency, metadata: data.metadata, url: `https://checkout.moyasar.com/invoices/${id}`, payments: [] };
      invoices.set(id, inv);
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
      if (lostRefund) {
        res.writeHead(500);
        return res.end('{}');
      }
      return res.end(JSON.stringify(p));
    }
    m = req.url.match(/^\/v1\/payments\/([0-9a-f-]{36})$/);
    if (req.method === 'GET' && m && payments.has(m[1])) return res.end(JSON.stringify(payments.get(m[1])));
    res.writeHead(404);
    res.end(JSON.stringify({ type: 'not_found' }));
  });
  gateway.listen(0, '127.0.0.1');
  await once(gateway, 'listening');
  ctx = await setup({
    MOYASAR_SECRET_KEY: 'sk_test_' + 'm'.repeat(24),
    MOYASAR_WEBHOOK_SECRET: WEBHOOK_SECRET,
    MOYASAR_API_BASE: `http://127.0.0.1:${gateway.address().port}/v1`,
  });
  admin = await createAdmin(ctx);
  seller = await verifiedCompany(ctx, admin, { name: 'مصنع الفحص الثاني عشر' });
  buyer = await registerVerified(ctx, { name: 'مشتري الفحص الثاني عشر' });
  const riyadh = (await buyer.get('/api/catalog')).body.cities.find((c) => c.slug === 'riyadh');
  const steel = (await buyer.get('/api/market/meta')).body.categories.flatMap((c) => [c, ...c.children]).find((c) => c.slug === 'steel');
  const res = await seller.owner.post('/api/market/seller/listings', {
    categoryId: steel.id, title: 'حديد تسليح فائض مقاس 12 ملم', material: 'حديد تسليح',
    description: 'فائض من مشروع إنشائي، حديد تسليح مقاس 12 ملم بحالة ممتازة ومخزن في مستودع مغطى.',
    condition: 'new', grade: 'B500B', specs: [], unit: 'ton', quantity: 500, minOrderQty: 2, unitPrice: 500, priceNegotiable: false, vatIncluded: true,
    cityId: riyadh.id, pickupAvailable: true, deliveryAvailable: true, deliveryNotes: 'التوصيل داخل الرياض خلال يومين', pickupAddress: 'المنطقة الصناعية الثانية',
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  listingId = res.body.listing.id;
  assert.equal((await seller.owner.upload(`/api/market/seller/listings/${listingId}/images`, 'photos', await makeImage())).status, 201);
  const sub = await seller.owner.post(`/api/market/seller/listings/${listingId}/submit`);
  assert.equal(sub.status, 200, JSON.stringify(sub.body));
  if (sub.body.listing.status === 'pending_review') assert.equal((await admin.post(`/api/admin/market/listings/${listingId}/moderate`, { action: 'approve' })).status, 200);
});
after(async () => {
  gateway.close();
  await ctx.close();
});

const act = (client, ref, action, extra = {}) => client.post(`/api/market/orders/${ref}/actions`, { action, ...extra });
const orderRow = async (ref) => (await ctx.sql`SELECT * FROM market_orders WHERE ref = ${ref}`)[0];

function payInvoice(id) {
  const inv = invoices.get(id);
  const pay = { id: crypto.randomUUID(), status: 'paid', amount: inv.amount, fee: 250, refunded: 0 };
  payments.set(pay.id, pay);
  Object.assign(inv, { status: 'paid', payments: [pay] });
  return pay;
}

/** طلب وصل لصفحة الدفع والمشتري دفع عند ميسّر. الإشعار يوصل لو webhook = true */
async function checkedOutOrder({ webhook = true } = {}) {
  const inq = await buyer.post(`/api/market/listings/${listingId}/inquiries`, { quantity: 2, fulfillment: 'pickup' });
  assert.equal(inq.status, 201, JSON.stringify(inq.body));
  const ref = inq.body.ref;
  assert.equal((await act(seller.owner, ref, 'confirm')).status, 200);
  const checkout = await buyer.post(`/api/market/orders/${ref}/checkout`);
  assert.equal(checkout.status, 200, JSON.stringify(checkout.body));
  const [p] = await ctx.sql`SELECT * FROM market_payments WHERE ref = ${checkout.body.ref}`;
  const pay = payInvoice(p.provider_id);
  if (webhook) {
    const event = { id: crypto.randomUUID(), type: 'payment_paid', secret_token: WEBHOOK_SECRET, live: false, data: { id: crypto.randomUUID(), status: 'paid', amount: p.amount_halalas, invoice_id: p.provider_id } };
    assert.equal((await ctx.client().request('POST', '/api/payments/moyasar/webhook', { body: event, csrf: false, origin: null })).status, 200);
    assert.equal((await orderRow(ref)).status, 'paid');
  }
  return { ref, payment: p, pay };
}

test('a market refund the gateway carried out is not recorded as failed when its answer is lost', async () => {
  const { ref, pay } = await checkedOutOrder();
  lostRefund = true;
  const res = await act(seller.owner, ref, 'cancel', { reason: 'تلف جزء من المخزون' });
  lostRefund = false;
  assert.equal(pay.refunded, pay.amount, 'the gateway did refund the buyer');
  const order = await orderRow(ref);
  // بدون الإصلاح: الطلب يبقى «مدفوع»، يكمل للتسليم، وينشأ مستحق للبائع بمبلغ رجع للمشتري
  assert.equal(order.status, 'refunded', 'the order is still open for delivery and payout after the buyer got the money back');
  assert.equal(order.refunded_halalas, order.total_halalas);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const [refund] = await ctx.sql`SELECT status FROM market_payments WHERE order_id = ${order.id} AND kind = 'refund'`;
  assert.equal(refund.status, 'succeeded');
});

test('a real gateway refusal is still recorded as a failed refund', async () => {
  const { ref, pay } = await checkedOutOrder();
  pay.amount = 1; // البوابة ترفض: المبلغ أكبر من الدفعة
  const res = await act(seller.owner, ref, 'cancel', { reason: 'تلف جزء من المخزون' });
  assert.equal(res.status, 502, JSON.stringify(res.body));
  assert.equal((await orderRow(ref)).status, 'paid');
});

test('50 abandoned checkouts do not hide a paid one whose notification was lost', async () => {
  const { runMarketJobs } = await import('../src/services/marketOrders.js');
  const [anyOrder] = await ctx.sql`SELECT id, buyer_id FROM market_orders ORDER BY id LIMIT 1`;
  // 50 فاتورة متروكة أقدم (ميسّر ما يعرفها أو لسه ما اندفعت)
  for (let i = 0; i < 50; i++) {
    await ctx.sql`
      INSERT INTO market_payments (ref, order_id, user_id, kind, amount_halalas, status, provider, provider_id, created_at, updated_at)
      VALUES (${`MP-ABCDEFGH${'ABCDEFGHJK'[Math.floor(i / 10)]}${'ABCDEFGHJK'[i % 10]}`}, ${anyOrder.id}, ${anyOrder.buyer_id}, 'charge', 100000, 'pending', 'moyasar', ${crypto.randomUUID()},
              now() - interval '1 hour', now() - interval '1 hour')`;
  }
  const { ref, payment } = await checkedOutOrder({ webhook: false });
  await ctx.sql`UPDATE market_payments SET created_at = now() - interval '20 minutes', updated_at = now() - interval '20 minutes' WHERE id = ${payment.id}`;
  await runMarketJobs();
  await runMarketJobs();
  assert.equal((await orderRow(ref)).status, 'paid', 'the paid invoice never got its turn');
});

test('verifying a payout account does not approve an IBAN the seller swapped in after the admin opened the list', async () => {
  const account = (iban) => seller.owner.request('PUT', '/api/market/seller/payout-account', { body: { beneficiaryName: 'مصنع الفحص الثاني عشر', bankName: 'مصرف الراجحي', iban } });
  const first = await account('SA0380000000608010167519');
  assert.equal(first.status, 200, JSON.stringify(first.body));
  const listed = (await admin.get('/api/admin/market/payout-accounts')).body.accounts.find((a) => a.companyId === seller.companyId);
  const swapped = await account('SA4420000001234567891234');
  assert.equal(swapped.status, 200, JSON.stringify(swapped.body));
  const stale = await admin.post(`/api/admin/market/payout-accounts/${seller.companyId}`, { action: 'verify', seen: listed.updatedAt });
  assert.equal(stale.status, 409, JSON.stringify(stale.body));
  assert.equal((await ctx.sql`SELECT status FROM market_payout_accounts WHERE company_id = ${seller.companyId}`)[0].status, 'pending');
  const fresh = (await admin.get('/api/admin/market/payout-accounts')).body.accounts.find((a) => a.companyId === seller.companyId);
  assert.equal((await admin.post(`/api/admin/market/payout-accounts/${seller.companyId}`, { action: 'verify', seen: fresh.updatedAt })).status, 200);
});
