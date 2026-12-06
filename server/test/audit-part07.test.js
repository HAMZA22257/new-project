// الفحص الشامل، الجزء ٧: الدفع والاسترداد والفاتورة (بوابة ميسّر وهمية)
import http from 'node:http';
import crypto from 'node:crypto';
import { once } from 'node:events';
import { test, before, after } from 'node:test';
import { setup, assert, createAdmin, verifiedCompany, registerVerified } from './helpers.js';

const invoices = new Map();
const payments = new Map();
let lostRefund = false; // البوابة تنفّذ الاسترداد وردّها يضيع (500)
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
    m = req.url.match(/^\/v1\/payments\/([0-9a-f-]{36})$/);
    if (req.method === 'GET' && m && payments.has(m[1])) return res.end(JSON.stringify(payments.get(m[1])));
    m = req.url.match(/^\/v1\/payments\/([0-9a-f-]{36})\/refund$/);
    if (req.method === 'POST' && m && payments.has(m[1])) {
      const pay = payments.get(m[1]);
      if (pay.refunded >= pay.amount) {
        res.writeHead(400);
        return res.end(JSON.stringify({ type: 'invalid_request_error', message: 'already refunded' }));
      }
      Object.assign(pay, { status: 'refunded', refunded: JSON.parse(body).amount });
      if (lostRefund) {
        res.writeHead(500);
        return res.end('{}');
      }
      return res.end(JSON.stringify(pay));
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
  ac = await verifiedCompany(ctx, admin, { name: 'مؤسسة الفحص السابع' });
  await ctx.sql`UPDATE companies SET vat_number = '310123456700003' WHERE id = ${ac.companyId}`;
  catalog = (await ctx.client().get('/api/catalog')).body;
});
after(async () => {
  await ctx.close();
  gateway.close();
});

async function acceptedRequest(customer, company, quote) {
  const f = new FormData();
  const fields = { companyId: company.companyId, serviceId: company.service.id, details: 'المكيف ما يبرد ويطلع صوت غريب من الوحدة الخارجية', cityId: catalog.cities.find((c) => c.slug === 'riyadh').id, contactPhone: '0559876543' };
  for (const [k, v] of Object.entries(fields)) f.append(k, String(v));
  const created = await customer.request('POST', '/api/requests', { form: f });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const ref = created.body.ref;
  assert.equal((await company.owner.post(`/api/requests/${ref}/status`, { status: 'accepted' })).status, 200);
  if (quote) assert.equal((await company.owner.post(`/api/requests/${ref}/quote`, quote)).status, 200);
  return ref;
}
const payouts = async (ref) => (await ctx.sql`SELECT p.* FROM request_payouts p JOIN service_requests sr ON sr.id = p.request_id WHERE sr.ref = ${ref}`).length;

// أول اختبار في الملف: إعدادات بلس والعمولة لسه ما انقرت (القراءة الأولى تحتاج اتصال قاعدة)
test('a burst of identical pay and release requests does not use up every database connection', async () => {
  const noServerErrors = (sent, what) => {
    const bad = sent.filter((r) => r.status >= 500);
    assert.equal(bad.length, 0, `${what}: ${bad.length} of ${sent.length} requests failed: ${JSON.stringify(bad[0]?.body)}`);
  };
  const customer = await registerVerified(ctx, { name: 'عميل بلس مستعجل' });
  const ref = await acceptedRequest(customer, ac, { amount: 320 });
  await ctx.sql`UPDATE users SET plus_until = now() + interval '30 days' WHERE id = (SELECT customer_id FROM service_requests WHERE ref = ${ref})`;
  // المعاينة تمر بنفس معاملة الدفع ومحدِّدها أوسع. نقدّم الساعة ١٦ ثانية: ذاكرة الإعدادات (١٥ ثانية) منتهية وقراءة إعدادات «بلس» تروح للقاعدة
  const realNow = Date.now;
  Date.now = () => realNow() + 16_000;
  const previews = await Promise.all(Array.from({ length: 14 }, () => customer.post(`/api/requests/${ref}/pay/preview`, {}))).finally(() => (Date.now = realNow));
  noServerErrors(previews, 'preview');
  assert.deepEqual([...new Set(previews.map((r) => `${r.status} ${r.body.plusOff ?? r.body.error?.code}`))], ['200 16'], 'every preview answers with the Plus discount');
  // عشرة طلبات = عدد اتصالات القاعدة: كل واحد يفتح معاملة وينتظر قفل صف الطلب
  const pays = await Promise.all(Array.from({ length: 10 }, () => customer.post(`/api/requests/${ref}/pay`, {})));
  noServerErrors(pays, 'pay');
  payInvoice(pays.find((r) => r.status === 200).body.url.split('/').pop());
  await customer.post(`/api/requests/${ref}/pay/sync`);
  await ctx.sql`UPDATE service_requests SET status = 'completed', completed_at = now() WHERE ref = ${ref}`;
  const releases = await Promise.all(Array.from({ length: 14 }, () => customer.post(`/api/requests/${ref}/release`)));
  noServerErrors(releases, 'release');
  assert.equal(releases.filter((r) => r.status === 200).length, 1, 'released once');
  assert.equal(await payouts(ref), 1);
});

test('the tax invoice shows the company phone to the customer only after an in-app payment', async () => {
  const customer = await registerVerified(ctx, { name: 'عميل الفاتورة' });
  const ref = await acceptedRequest(customer, ac, { items: [{ label: 'تنظيف مكيف سبليت', qty: 1, price: 230 }], vat: 'included' });
  await ctx.sql`UPDATE service_requests SET status = 'completed', completed_at = now() WHERE ref = ${ref}`;
  const seller = async (who) => {
    const res = await who.get(`/api/requests/${ref}/invoice`);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    return res.body.invoice.seller;
  };
  assert.equal((await seller(customer)).phone ?? null, null, 'paid outside the app: no company phone on the invoice');
  assert.ok((await seller(ac.owner)).phone, 'the company sees its own phone');
  await ctx.sql`UPDATE service_requests SET pay_status = 'released' WHERE ref = ${ref}`;
  assert.ok((await seller(customer)).phone, 'paid in the app: the phone shows');
});

test('a refund the gateway carried out is not recorded as failed when its answer is lost', async () => {
  const customer = await registerVerified(ctx, { name: 'عميل الاسترداد الضائع' });
  const ref = await acceptedRequest(customer, ac, { amount: 400 });
  const pay = await customer.post(`/api/requests/${ref}/pay`, {});
  assert.equal(pay.status, 200, JSON.stringify(pay.body));
  payInvoice(pay.body.url.split('/').pop());
  await customer.post(`/api/requests/${ref}/pay/sync`);
  await ctx.sql`UPDATE service_requests SET status = 'completed', completed_at = now() WHERE ref = ${ref}`;
  assert.equal((await customer.post(`/api/requests/${ref}/pay-issue`, { reason: 'poor_quality', details: 'المكيف لسه يسرّب' })).status, 201);

  lostRefund = true;
  const refund = await ac.owner.post(`/api/requests/${ref}/pay-issue/refund`);
  lostRefund = false;
  assert.equal([...payments.values()].filter((p) => p.refunded > 0).length, 1, 'the gateway did refund the customer');
  // المبلغ رجع للعميل فعلًا: ما لازم يبقى «محجوز» عندنا وينفع يتحول للشركة
  await customer.post(`/api/requests/${ref}/release`);
  assert.equal(await payouts(ref), 0, 'the refunded money was also paid out to the company');
  assert.equal(refund.status, 200, JSON.stringify(refund.body));
  assert.equal((await customer.get(`/api/requests/${ref}`)).body.request.payment.status, 'refunded');
});

test('a customer cannot pay, or lose a deposit, to a company that was rejected after accepting', async () => {
  const rc = await verifiedCompany(ctx, admin, { name: 'مؤسسة انرفض سجلها' });
  const customer = await registerVerified(ctx, { name: 'عميل الشركة المرفوضة' });
  const toPay = await acceptedRequest(customer, rc, { amount: 300 });
  const booked = await acceptedRequest(customer, rc, null);
  // حجز فوري بعربون مدفوع وموعده اليوم (إلغاؤه «متأخر»)
  await ctx.sql`
    UPDATE service_requests SET instant = true, appointment_date = (now() AT TIME ZONE 'Asia/Riyadh')::date, appointment_time = 'morning', deposit_halalas = 1500, pay_status = 'held'
    WHERE ref = ${booked}`;
  await ctx.sql`UPDATE companies SET status = 'rejected', status_reason = 'cr_disputed' WHERE id = ${rc.companyId}`;

  const pay = await customer.post(`/api/requests/${toPay}/pay`, {});
  assert.equal(pay.status, 409, JSON.stringify(pay.body));
  assert.equal(pay.body.error.code, 'company_suspended');

  const cancel = await customer.post(`/api/requests/${booked}/status`, { status: 'cancelled', reason: 'other' });
  assert.equal(cancel.status, 200, JSON.stringify(cancel.body));
  const [row] = await ctx.sql`SELECT late_cancelled FROM service_requests WHERE ref = ${booked}`;
  assert.equal(row.late_cancelled, false, 'the deposit goes back to the customer, not to a company that cannot work');
});

test('a paid invoice whose notification was lost is found even behind twenty abandoned checkouts', async () => {
  const customer = await registerVerified(ctx, { name: 'عميل الإشعار الضائع' });
  const ref = await acceptedRequest(customer, ac, { amount: 150 });
  const [{ id: requestId }] = await ctx.sql`SELECT id FROM service_requests WHERE ref = ${ref}`;
  // عشرون فاتورة انفتحت وما اندفعت (العميل فتح صفحة الدفع وطلع)
  for (const ch of '23456789ABCDEFGHJKMN') {
    const id = crypto.randomUUID();
    invoices.set(id, { id, status: 'initiated', amount: 15000, currency: 'SAR', payments: [] });
    await ctx.sql`
      INSERT INTO request_payments (ref, request_id, kind, amount_halalas, gross_halalas, provider_id, created_at, updated_at)
      VALUES (${'RP-AAAAAAAAA' + ch}, ${requestId}, 'charge', 15000, 15000, ${id}, now() - interval '1 hour', now() - interval '1 hour')`;
  }
  const pay = await customer.post(`/api/requests/${ref}/pay`, {});
  assert.equal(pay.status, 200, JSON.stringify(pay.body));
  const invoiceId = pay.body.url.split('/').pop();
  payInvoice(invoiceId); // اندفعت عند ميسّر، وما وصلنا إشعار ولا رجع العميل للصفحة
  await ctx.sql`UPDATE request_payments SET created_at = now() - interval '11 minutes', updated_at = now() - interval '11 minutes' WHERE provider_id = ${invoiceId}`;

  const { runRequestPaymentJobs } = await import('../src/services/requestPayments.js');
  await runRequestPaymentJobs();
  await runRequestPaymentJobs();
  const [row] = await ctx.sql`SELECT pay_status FROM service_requests WHERE id = ${requestId}`;
  assert.equal(row.pay_status, 'held', 'the abandoned checkouts kept the paid one out of the check forever');
});

test('an abandoned checkout does not lock the customer out of their coupon and points', async () => {
  const customer = await registerVerified(ctx, { name: 'عميل غيّر رأيه' });
  const ref = await acceptedRequest(customer, ac, { amount: 600 });
  const [{ customer_id: uid }] = await ctx.sql`SELECT customer_id FROM service_requests WHERE ref = ${ref}`;
  await ctx.sql`INSERT INTO loyalty_ledger (user_id, points, reason) VALUES (${uid}, 300, 'referral_inviter')`;
  await ctx.sql`INSERT INTO customer_coupons (code, amount_off) VALUES ('AUDIT30', 3000)`;
  const options = { couponCode: 'AUDIT30', usePoints: true };

  // فتح صفحة الدفع ورجع بدون ما يدفع
  const first = await customer.post(`/api/requests/${ref}/pay`, options);
  assert.equal(first.status, 200, JSON.stringify(first.body));
  const preview = await customer.post(`/api/requests/${ref}/pay/preview`, options);
  assert.equal(preview.status, 200, `the preview after going back: ${JSON.stringify(preview.body)}`);
  assert.equal(preview.body.couponOff, 30);
  assert.equal(preview.body.points, 300);

  // غيّر الإكرامية ودفع: الكود والنقاط لسه له
  const second = await customer.post(`/api/requests/${ref}/pay`, { ...options, tip: 10 });
  assert.equal(second.status, 200, `paying again with a tip: ${JSON.stringify(second.body)}`);
  assert.notEqual(second.body.url, first.body.url);
  payInvoice(second.body.url.split('/').pop());
  await customer.post(`/api/requests/${ref}/pay/sync`);
  const paid = (await customer.get(`/api/requests/${ref}`)).body.request.payment;
  assert.equal(paid.status, 'held');
  assert.equal(paid.paid, 600 - 30 - 15 + 10, JSON.stringify(paid));

  // دفع الفاتورة القديمة كمان (تبويب قديم): ترجع له، وما ينحسب الخصم مرتين
  const oldInvoice = first.body.url.split('/').pop();
  payInvoice(oldInvoice);
  await ctx.client().post('/api/payments/moyasar/callback', { id: oldInvoice });
  assert.equal(payments.get(invoices.get(oldInvoice).payments[0].id).refunded, 600 * 100 - 3000 - 1500, 'the old invoice was not refunded');
  const [{ balance }] = await ctx.sql`SELECT COALESCE(SUM(points), 0)::int AS balance FROM loyalty_ledger WHERE user_id = ${uid}`;
  assert.equal(balance, 0, 'the points were spent once');
  const [{ used_count: used }] = await ctx.sql`SELECT used_count FROM customer_coupons WHERE code = 'AUDIT30'`;
  assert.equal(used, 1, 'the coupon was used once');
});

test('an old invoice paid after a newer checkout replaced it goes back to the customer', async () => {
  const customer = await registerVerified(ctx, { name: 'عميل دفع الفاتورة القديمة' });
  const ref = await acceptedRequest(customer, ac, { amount: 600 });
  const [{ customer_id: uid }] = await ctx.sql`SELECT customer_id FROM service_requests WHERE ref = ${ref}`;
  await ctx.sql`INSERT INTO loyalty_ledger (user_id, points, reason) VALUES (${uid}, 300, 'referral_inviter')`;
  await ctx.sql`INSERT INTO customer_coupons (code, amount_off) VALUES ('AUDIT31', 3000)`;
  const options = { couponCode: 'AUDIT31', usePoints: true };
  const first = await customer.post(`/api/requests/${ref}/pay`, options);
  const second = await customer.post(`/api/requests/${ref}/pay`, { ...options, tip: 10 });
  assert.equal(second.status, 200, JSON.stringify(second.body));

  // القديمة بس هي اللي اندفعت: خصوماتها راحت للفاتورة الجديدة، فما تنحسب سداد بمبلغها المخفّض
  const oldInvoice = first.body.url.split('/').pop();
  payInvoice(oldInvoice);
  await ctx.client().post('/api/payments/moyasar/callback', { id: oldInvoice });
  const [row] = await ctx.sql`SELECT pay_status FROM service_requests WHERE ref = ${ref}`;
  assert.equal(row.pay_status, 'none', 'the replaced invoice was counted as the payment');
  assert.equal(payments.get(invoices.get(oldInvoice).payments[0].id).refunded, 600 * 100 - 3000 - 1500, 'the old invoice was not refunded');
  const [{ balance }] = await ctx.sql`SELECT COALESCE(SUM(points), 0)::int AS balance FROM loyalty_ledger WHERE user_id = ${uid}`;
  assert.equal(balance, 0, 'the points are held once, by the new invoice');
  const [{ used_count: used }] = await ctx.sql`SELECT used_count FROM customer_coupons WHERE code = 'AUDIT31'`;
  assert.equal(used, 1, 'the coupon is held once');
});

test('a company cannot delete its account while a service payment is held or owed to it', async () => {
  const dc = await verifiedCompany(ctx, admin, { name: 'مؤسسة تبي تحذف حسابها' });
  const customer = await registerVerified(ctx, { name: 'عميل الشركة المحذوفة' });
  const ref = await acceptedRequest(customer, dc, { amount: 250 });
  const pay = await customer.post(`/api/requests/${ref}/pay`, {});
  assert.equal(pay.status, 200, JSON.stringify(pay.body));
  payInvoice(pay.body.url.split('/').pop());
  await customer.post(`/api/requests/${ref}/pay/sync`);
  await ctx.sql`UPDATE service_requests SET status = 'completed', completed_at = now() WHERE ref = ${ref}`;
  // الحذف يمسح الحساب البنكي للشركة: ما ينفع والمبلغ لسه محجوز لها أو مستحق ما تحوّل
  const blocked = async (when) => {
    const res = await dc.owner.del('/api/me', { password: 'not-the-password' });
    assert.equal(res.status, 409, `${when}: ${JSON.stringify(res.body)}`);
    assert.equal(res.body.error.code, 'has_pending_payouts');
  };
  await blocked('payment held');
  assert.equal((await customer.post(`/api/requests/${ref}/release`)).status, 200);
  assert.equal(await payouts(ref), 1);
  await blocked('payout not transferred yet');
});
