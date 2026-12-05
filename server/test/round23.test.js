// الجولة 23 (الفحص الأمني): مساعد الإدارة ما يشوف إلا قسمه، وإشعار الدفع اللي ما اكتمل يقدر يرجع
import http from 'node:http';
import crypto from 'node:crypto';
import { once } from 'node:events';
import { test, before, after } from 'node:test';
import { setup, assert, createAdmin, verifiedCompany, registerVerified } from './helpers.js';

const WEBHOOK_SECRET = 'whsec_test_' + 'r'.repeat(20);
const invoices = new Map();
let refunds = 0;
let gateway;
function startGateway() {
  gateway = http.createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    res.setHeader('content-type', 'application/json');
    if (req.method === 'POST' && req.url === '/v1/invoices') {
      const d = JSON.parse(body);
      const inv = { id: crypto.randomUUID(), status: 'initiated', amount: d.amount, currency: d.currency, metadata: d.metadata, url: 'https://pay.test/x', payments: [] };
      invoices.set(inv.id, inv);
      res.writeHead(201);
      return res.end(JSON.stringify(inv));
    }
    if (req.url.includes('/refund')) {
      refunds += 1;
      return res.end(JSON.stringify({ status: 'refunded' }));
    }
    const m = req.url.match(/^\/v1\/invoices\/([0-9a-f-]{36})$/);
    if (m && invoices.has(m[1])) return res.end(JSON.stringify(invoices.get(m[1])));
    res.end(JSON.stringify({ id: 'pay', status: 'paid', fee: 100 }));
  });
  gateway.listen(0, '127.0.0.1');
  return once(gateway, 'listening');
}

let ctx;
let admin;
let co;
let catalog;
before(async () => {
  await startGateway();
  ctx = await setup({ MOYASAR_SECRET_KEY: 'sk_test_' + 'r'.repeat(24), MOYASAR_WEBHOOK_SECRET: WEBHOOK_SECRET, MOYASAR_API_BASE: `http://127.0.0.1:${gateway.address().port}/v1` });
  admin = await createAdmin(ctx);
  co = await verifiedCompany(ctx, admin, { name: 'مؤسسة الجولة 23 للتكييف' });
  catalog = (await ctx.client().get('/api/catalog')).body;
});
after(async () => {
  await ctx.close();
  gateway.close();
});

async function newRequest(customer) {
  const f = new FormData();
  const fields = {
    companyId: co.companyId,
    serviceId: co.service.id,
    details: `المكيف ما يبرد ويطلع صوت غريب ${crypto.randomUUID().replace(/[^a-f]/g, "")}`,
    cityId: catalog.cities.find((c) => c.slug === 'riyadh').id,
    contactPhone: '0551234567',
  };
  for (const [k, v] of Object.entries(fields)) f.append(k, String(v));
  const created = await customer.request('POST', '/api/requests', { form: f });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  return created.body.ref;
}

async function assistant(scope) {
  const helper = await createAdmin(ctx);
  await ctx.sql`UPDATE users SET admin_scopes = ${[scope]} WHERE email = ${helper.email}`;
  return helper;
}

test('assistant admins only reach customer requests with the support scope', async () => {
  const customer = await registerVerified(ctx);
  const url = `/api/requests/${await newRequest(customer)}`;

  assert.equal((await (await assistant('content')).get(url)).status, 404, 'content helper sees no customer data');
  assert.equal((await (await assistant('finance')).get(url)).status, 404, 'finance helper sees no customer data');
  assert.equal((await (await assistant('support')).get(url)).status, 200, 'support helper handles requests');
  assert.equal((await admin.get(url)).status, 200, 'the owner sees everything');
});

test('a webhook that crashed mid-way is processed when the gateway delivers it again', async () => {
  const id = crypto.randomUUID();
  await ctx.sql`INSERT INTO webhook_events (provider, event_id, type, payload) VALUES ('moyasar', ${id}, 'payment_paid', '{}')`;
  const event = { id, type: 'payment_paid', secret_token: WEBHOOK_SECRET, live: false, data: { id: crypto.randomUUID(), status: 'paid' } };
  const anon = ctx.client();
  const send = () => anon.request('POST', '/api/payments/moyasar/webhook', { body: event, csrf: false, origin: null });

  const retried = await send();
  assert.equal(retried.status, 200, JSON.stringify(retried.body));
  assert.notEqual(retried.body.duplicate, true, 'not swallowed as a duplicate');
  const [row] = await ctx.sql`SELECT processed_at FROM webhook_events WHERE provider = 'moyasar' AND event_id = ${id}`;
  assert.ok(row.processed_at, 'finished this time');
  assert.equal((await send()).body.duplicate, true, 'a finished event still runs once');
});

test('an invoice opened before a price change cannot settle the new price: it goes back to the customer', async () => {
  const customer = await registerVerified(ctx);
  const ref = await newRequest(customer);
  assert.equal((await co.owner.post('/api/requests/' + ref + '/status', { status: 'accepted' })).status, 200);
  assert.equal((await co.owner.post('/api/requests/' + ref + '/quote', { amount: 100 })).status, 200);
  assert.equal((await customer.post('/api/requests/' + ref + '/pay', {})).status, 200);
  const [p] = await ctx.sql`SELECT p.provider_id FROM request_payments p JOIN service_requests sr ON sr.id = p.request_id WHERE sr.ref = ${ref}`;
  assert.equal((await co.owner.post('/api/requests/' + ref + '/quote', { amount: 1000 })).status, 200);
  const inv = invoices.get(p.provider_id);
  inv.status = 'paid';
  inv.payments = [{ id: crypto.randomUUID(), status: 'paid', fee: 100 }];
  const before = refunds;
  await ctx.client().request('POST', '/api/payments/moyasar/callback', { body: { id: inv.id }, csrf: false, origin: null });
  const [row] = await ctx.sql`SELECT pay_status FROM service_requests WHERE ref = ${ref}`;
  assert.equal(row.pay_status, 'none', 'the request still owes the new price');
  assert.equal(refunds, before + 1, 'the old payment is refunded');
  assert.equal((await customer.post('/api/requests/' + ref + '/pay', {})).status, 200, 'and the new price can be paid');
});

test('two-step guesses cannot be raced past the attempt cap', async () => {
  const target = await createAdmin(ctx);
  const c = ctx.client();
  assert.equal((await c.post('/api/auth/login', { email: target.email, password: 'Owner#Pass2026!' })).body.mfaRequired, true);
  const res = await Promise.all(Array.from({ length: 12 }, (_, i) => c.post('/api/auth/login/mfa', { code: String(100000 + i) })));
  assert.ok(res.filter((r) => r.body?.error?.code === 'invalid_code').length <= 5, 'at most 5 guesses are judged');
});

test('a quote whose items add up past the limit is refused, not a server error', async () => {
  const ref = await newRequest(await registerVerified(ctx));
  await co.owner.post('/api/requests/' + ref + '/status', { status: 'accepted' });
  const res = await co.owner.post('/api/requests/' + ref + '/quote', { items: [{ label: 'بند', qty: 10000, price: 1000000 }] });
  assert.equal(res.status, 422);
});

test('the total shown before paying (preview) is exactly what the gateway charges: Plus + points included', async () => {
  const customer = await registerVerified(ctx, { name: 'عميل بلس يدفع' });
  const [u] = await ctx.sql`UPDATE users SET plus_until = now() + interval '30 days' WHERE name = 'عميل بلس يدفع' RETURNING id`;
  await ctx.sql`INSERT INTO loyalty_ledger (user_id, points, reason) VALUES (${u.id}, 200, 'referral_invitee')`;
  const ref = await newRequest(customer);
  assert.equal((await co.owner.post('/api/requests/' + ref + '/status', { status: 'accepted' })).status, 200);
  assert.equal((await co.owner.post('/api/requests/' + ref + '/quote', { amount: 100 })).status, 200);
  const preview = (await customer.post('/api/requests/' + ref + '/pay/preview', { usePoints: true })).body;
  assert.equal(preview.plusOff, 5, JSON.stringify(preview));
  assert.equal(preview.pointsOff, 10);
  assert.equal(preview.total, 85);
  assert.equal((await ctx.sql`SELECT COUNT(*)::int AS n FROM request_payments p JOIN service_requests sr ON sr.id = p.request_id WHERE sr.ref = ${ref}`)[0].n, 0, 'preview creates no invoice');
  assert.equal((await customer.post('/api/requests/' + ref + '/pay', { usePoints: true })).status, 200);
  const [p] = await ctx.sql`SELECT p.provider_id FROM request_payments p JOIN service_requests sr ON sr.id = p.request_id WHERE sr.ref = ${ref}`;
  assert.equal(invoices.get(p.provider_id).amount, preview.total * 100);
});
