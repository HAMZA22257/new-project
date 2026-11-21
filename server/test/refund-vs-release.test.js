// فحص الأمان (2026-11-16): الاسترداد والتحويل للشركة ما ينجحون مع بعض على نفس المبلغ المحجوز (وإلا ندفع مرتين). بوابة ميسّر وهمية.
import http from 'node:http';
import crypto from 'node:crypto';
import { once } from 'node:events';
import { test, before, after } from 'node:test';
import { setup, assert, createAdmin, verifiedCompany, registerVerified } from './helpers.js';

const invoices = new Map();
const payments = new Map();
const refundCalls = [];
let gate = null; // لو تعبّى: طلب الاسترداد يوقف عند البوابة لين نفتحه
let gateway;

function startGateway() {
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
      refundCalls.push({ id: m[1], amount: JSON.parse(body).amount });
      if (gate) await gate.promise;
      return res.end(JSON.stringify(payments.get(m[1])));
    }
    res.writeHead(404);
    res.end('{}');
  });
  gateway.listen(0, '127.0.0.1');
  return once(gateway, 'listening');
}
function payInvoice(id) {
  const inv = invoices.get(id);
  const pay = { id: crypto.randomUUID(), status: 'paid', amount: inv.amount, fee: 200, refunded: 0 };
  payments.set(pay.id, pay);
  Object.assign(inv, { status: 'paid', payments: [pay] });
}

let ctx;
let admin;
let ac;
let catalog;
before(async () => {
  await startGateway();
  ctx = await setup({
    MOYASAR_SECRET_KEY: 'sk_test_' + 's'.repeat(24),
    MOYASAR_WEBHOOK_SECRET: 'whsec_test_' + 'w'.repeat(20),
    MOYASAR_API_BASE: `http://127.0.0.1:${gateway.address().port}/v1`,
  });
  admin = await createAdmin(ctx);
  ac = await verifiedCompany(ctx, admin, { name: 'مؤسسة الاسترداد للتكييف' });
  catalog = (await ctx.client().get('/api/catalog')).body;
});
after(async () => {
  await ctx.close();
  gateway.close();
});

async function paidCompletedRequest(customer, amount = 400) {
  const f = new FormData();
  const fields = { companyId: ac.companyId, serviceId: ac.service.id, details: 'المكيف ما يبرد ويطلع صوت غريب من الوحدة الخارجية', cityId: catalog.cities.find((c) => c.slug === 'riyadh').id, contactPhone: '0559876543' };
  for (const [k, v] of Object.entries(fields)) f.append(k, String(v));
  const created = await customer.request('POST', '/api/requests', { form: f });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const ref = created.body.ref;
  assert.equal((await ac.owner.post(`/api/requests/${ref}/status`, { status: 'accepted' })).status, 200);
  assert.equal((await ac.owner.post(`/api/requests/${ref}/quote`, { amount })).status, 200);
  const pay = await customer.post(`/api/requests/${ref}/pay`, {});
  assert.equal(pay.status, 200, JSON.stringify(pay.body));
  payInvoice(pay.body.url.split('/').pop());
  await customer.post(`/api/requests/${ref}/pay/sync`);
  await ctx.sql`UPDATE service_requests SET status = 'completed', completed_at = now() WHERE ref = ${ref}`;
  return ref;
}
const payouts = async (ref) => (await ctx.sql`SELECT p.* FROM request_payouts p JOIN service_requests sr ON sr.id = p.request_id WHERE sr.ref = ${ref}`).length;

test('while a refund is in flight at the gateway, the customer cannot release the same money to the company', async () => {
  const customer = await registerVerified(ctx);
  const ref = await paidCompletedRequest(customer);
  assert.equal((await customer.post(`/api/requests/${ref}/pay-issue`, { reason: 'poor_quality', details: 'المكيف لسه يسرّب' })).status, 201);

  const before = refundCalls.length;
  gate = {};
  gate.promise = new Promise((resolve) => (gate.open = resolve));
  const refunding = ac.owner.post(`/api/requests/${ref}/pay-issue/refund`);
  // ننتظر لين يوصل طلب الاسترداد للبوابة (يعني سجل "قيد التنفيذ" انكتب)
  for (let i = 0; i < 100 && refundCalls.length === before; i++) await new Promise((r) => setTimeout(r, 50));
  assert.equal(refundCalls.length, before + 1, 'the refund reached the gateway');

  const release = await customer.post(`/api/requests/${ref}/release`);
  assert.equal(release.status, 409, 'release is refused while the refund is pending');
  assert.equal(await payouts(ref), 0, 'no payout was created');

  gate.open();
  gate = null;
  assert.equal((await refunding).status, 200);
  assert.equal((await customer.get(`/api/requests/${ref}`)).body.request.payment.status, 'refunded');
  assert.equal(await payouts(ref), 0, 'still no payout after the refund finished');
  assert.equal((await customer.post(`/api/requests/${ref}/release`)).status, 409, 'and release stays refused afterwards');
});

test('once the money is released to the company, a refund of it is refused without calling the gateway', async () => {
  const customer = await registerVerified(ctx);
  const ref = await paidCompletedRequest(customer);
  assert.equal((await customer.post(`/api/requests/${ref}/release`)).status, 200);
  assert.equal(await payouts(ref), 1);
  const { refundCharge } = await import('../src/services/requestPayments.js');
  const [charge] = await ctx.sql`SELECT cp.id FROM request_payments cp JOIN service_requests sr ON sr.id = cp.request_id WHERE sr.ref = ${ref} AND cp.kind = 'charge' AND cp.applied`;
  const before = refundCalls.length;
  assert.equal(await refundCharge(charge.id), false);
  assert.equal(refundCalls.length, before, 'the gateway was not asked to refund released money');
});
