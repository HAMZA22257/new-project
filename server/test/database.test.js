// قيود قاعدة البيانات: حتى لو تجاوز كود ما التحقق، القاعدة نفسها ترفض البيانات غير الصحيحة
import { test, before, after } from 'node:test';
import { setup, assert, createAdmin, verifiedCompany, registerVerified } from './helpers.js';

let ctx;
let co;
let customerId;
before(async () => {
  ctx = await setup();
  const admin = await createAdmin(ctx);
  co = await verifiedCompany(ctx, admin, { name: 'شركة القيود' });
  const c = await registerVerified(ctx);
  [{ id: customerId }] = await ctx.sql`SELECT id FROM users WHERE email = ${c.email}`;
});
after(() => ctx.close());

async function rejects(promise, code) {
  await assert.rejects(promise, (err) => {
    // 23001 = RESTRICT, 23503 = NO ACTION — كلاهما خرق لعلاقة مفتاح أجنبي
    const codes = code === '23503' ? ['23503', '23001'] : [code];
    assert.ok(codes.includes(err.code), `${err.code}: ${err.message}`);
    return true;
  });
}

async function completedRequest() {
  const [r] = await ctx.sql`
    INSERT INTO service_requests (ref, customer_id, company_id, service_id, details, city_id, status, completed_at)
    VALUES (${'SL-' + Math.random().toString(36).slice(2, 10).toUpperCase()}, ${customerId}, ${co.companyId}, ${co.service.id}, 'تفاصيل الطلب', ${co.city.id}, 'completed', now())
    RETURNING id`;
  return r.id;
}

test('emails must be lowercase and unique', async () => {
  await rejects(ctx.sql`INSERT INTO users (name, email, password_hash) VALUES ('x', 'UPPER@Gmail.com', 'h')`, '23514');
  await ctx.sql`INSERT INTO users (name, email, password_hash) VALUES ('x', 'unique.case@gmail.com', 'h')`;
  await rejects(ctx.sql`INSERT INTO users (name, email, password_hash) VALUES ('y', 'unique.case@gmail.com', 'h')`, '23505');
});

test('roles and statuses are constrained', async () => {
  await rejects(ctx.sql`INSERT INTO users (name, email, password_hash, role) VALUES ('x', 'role.x@gmail.com', 'h', 'superadmin')`, '23514');
  await rejects(ctx.sql`UPDATE companies SET status = 'approved_by_magic' WHERE id = ${co.companyId}`, '23514');
});

test('one review per request; ratings must be 1–5', async () => {
  const requestId = await completedRequest();
  await rejects(
    ctx.sql`INSERT INTO reviews (request_id, company_id, customer_id, quality, punctuality, conduct, value, rating) VALUES (${requestId}, ${co.companyId}, ${customerId}, 6, 5, 5, 5, 5)`,
    '23514'
  );
  await ctx.sql`INSERT INTO reviews (request_id, company_id, customer_id, quality, punctuality, conduct, value, rating) VALUES (${requestId}, ${co.companyId}, ${customerId}, 5, 5, 5, 5, 5)`;
  await rejects(
    ctx.sql`INSERT INTO reviews (request_id, company_id, customer_id, quality, punctuality, conduct, value, rating) VALUES (${requestId}, ${co.companyId}, ${customerId}, 4, 4, 4, 4, 4)`,
    '23505'
  );
});

test('only one active subscription per company; periods must be valid', async () => {
  const [plan] = await ctx.sql`SELECT id FROM plans WHERE code = 'pro_monthly'`;
  await ctx.sql`INSERT INTO subscriptions (company_id, plan_id, status, current_period_start, current_period_end) VALUES (${co.companyId}, ${plan.id}, 'active', now(), now() + interval '30 days')`;
  await rejects(
    ctx.sql`INSERT INTO subscriptions (company_id, plan_id, status, current_period_start, current_period_end) VALUES (${co.companyId}, ${plan.id}, 'active', now(), now() + interval '30 days')`,
    '23505'
  );
  await rejects(
    ctx.sql`INSERT INTO subscriptions (company_id, plan_id, status, current_period_start, current_period_end) VALUES (${co.companyId}, ${plan.id}, 'expired', now(), now() - interval '1 day')`,
    '23514'
  );
});

test('plans: exactly one free plan; paid plans need a price and duration', async () => {
  await rejects(ctx.sql`INSERT INTO plans (code, tier, billing_period, name_ar, name_en) VALUES ('free2', 'free', 'none', 'x', 'x')`, '23505');
  await rejects(ctx.sql`INSERT INTO plans (code, tier, billing_period, name_ar, name_en, price_halalas) VALUES ('pro_x', 'pro', 'monthly', 'x', 'x', 0)`, '23514');
});

test('prices: range must have max ≥ min; non-quote must have an amount', async () => {
  const [cs] = await ctx.sql`SELECT id FROM company_services WHERE company_id = ${co.companyId} LIMIT 1`;
  await rejects(ctx.sql`INSERT INTO prices (company_service_id, price_type, amount_min, amount_max) VALUES (${cs.id}, 'range', 200, 100)`, '23514');
  await rejects(ctx.sql`INSERT INTO prices (company_service_id, price_type) VALUES (${cs.id}, 'fixed')`, '23514');
  await rejects(ctx.sql`INSERT INTO prices (company_service_id, price_type, amount_min, currency) VALUES (${cs.id}, 'fixed', 10, 'USD')`, '23514');
});

test('foreign keys protect referenced data (cannot delete a service used by companies)', async () => {
  await rejects(ctx.sql`DELETE FROM services WHERE id = ${co.service.id}`, '23503');
  await rejects(ctx.sql`DELETE FROM users WHERE id = (SELECT owner_id FROM companies WHERE id = ${co.companyId})`, '23503');
});

test('company coordinates must be both set or both empty, inside Saudi bounds', async () => {
  await rejects(ctx.sql`UPDATE companies SET lat = 24.7, lng = NULL WHERE id = ${co.companyId}`, '23514');
  await rejects(ctx.sql`UPDATE companies SET lat = 51.5, lng = -0.1 WHERE id = ${co.companyId}`, '23514');
});

test('one open report per user/target', async () => {
  await ctx.sql`INSERT INTO reports (reporter_id, company_id, reason) VALUES (${customerId}, ${co.companyId}, 'fake')`;
  await rejects(ctx.sql`INSERT INTO reports (reporter_id, company_id, reason) VALUES (${customerId}, ${co.companyId}, 'abuse')`, '23505');
});

test('storage keys are unique and documents only accept safe MIME types', async () => {
  await rejects(
    ctx.sql`INSERT INTO commercial_documents (company_id, storage_key, mime, size_bytes, sha256) VALUES (${co.companyId}, 'private/documents/x.exe', 'application/x-msdownload', 10, 'x')`,
    '23514'
  );
});

// ——— تقوية القاعدة (ترحيل 089) ———

async function plainUser(tag) {
  const [u] = await ctx.sql`INSERT INTO users (name, email, password_hash) VALUES ('ledger', ${`ledger.${tag}@gmail.com`}, 'h') RETURNING id`;
  return u.id;
}

test('every table has a primary key', async () => {
  const rows = await ctx.sql`
    SELECT t.relname FROM pg_class t
    WHERE t.relkind = 'r' AND t.relnamespace = 'public'::regnamespace
      AND NOT EXISTS (SELECT 1 FROM pg_constraint c WHERE c.conrelid = t.oid AND c.contype = 'p')`;
  assert.deepEqual(rows.map((r) => r.relname), []);
});

test('foreign keys to rows that get deleted are indexed (a delete never scans a whole table)', async () => {
  const rows = await ctx.sql`
    SELECT c.conrelid::regclass::text AS tbl, a.attname AS col
    FROM pg_constraint c JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
    WHERE c.contype = 'f' AND array_length(c.conkey, 1) = 1
      AND c.confrelid::regclass::text IN ('companies', 'service_requests', 'market_listings', 'reviews', 'portfolio_images')
      AND NOT EXISTS (SELECT 1 FROM pg_index i WHERE i.indrelid = c.conrelid AND i.indkey[0] = c.conkey[1])`;
  assert.deepEqual(rows.map((r) => `${r.tbl}.${r.col}`), []);
});

test('amounts: no negative minimum price or signed quote; invoice subtotal + VAT = total', async () => {
  await rejects(ctx.sql`UPDATE companies SET min_price = -1 WHERE id = ${co.companyId}`, '23514');
  const requestId = await completedRequest();
  await rejects(ctx.sql`UPDATE service_requests SET quote_signed_amount = -5 WHERE id = ${requestId}`, '23514');
  const invoice = (subtotal) => ctx.sql`
    INSERT INTO invoices (request_id, company_id, number, seller_name, vat_number, vat_mode, items, subtotal, vat_amount, total)
    VALUES (${requestId}, ${co.companyId}, 1, 'شركة القيود', '300000000000003', 'included', '[]', ${subtotal}, 13.04, 100)`;
  await rejects(invoice(80), '23514');
  await invoice(86.96);
});

test('wallet: right sign per reason, a gift card credits once, the balance never goes below zero', async () => {
  const userId = await plainUser('wallet');
  const add = (amount, reason, giftId = null) =>
    ctx.sql`INSERT INTO wallet_ledger (user_id, amount_halalas, reason, gift_card_id) VALUES (${userId}, ${amount}, ${reason}, ${giftId}) RETURNING id`;
  await rejects(add(500, 'payment'), '23514');
  await rejects(add(-500, 'refund'), '23514');
  const [g] = await ctx.sql`
    INSERT INTO gift_cards (ref, code, buyer_id, amount_halalas, recipient_name, status)
    VALUES ('GF-2345678923', 'FZ234567892345', ${userId}, 5000, 'هدية', 'redeemed') RETURNING id`;
  await add(5000, 'gift', g.id);
  await rejects(add(5000, 'gift', g.id), '23505');
  await add(-4000, 'payment');
  await rejects(add(-1500, 'payment'), '23514');
  // دفعتين بنفس اللحظة على نفس الرصيد (1000): وحدة بس تمشي
  const pay = () =>
    ctx.sql.begin(async (tx) => {
      await tx`INSERT INTO wallet_ledger (user_id, amount_halalas, reason) VALUES (${userId}, -700, 'payment')`;
      await tx`SELECT pg_sleep(0.2)`;
    });
  const results = await Promise.allSettled([pay(), pay()]);
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  assert.equal(results.find((r) => r.status === 'rejected').reason.code, '23514');
  const [{ b }] = await ctx.sql`SELECT SUM(amount_halalas)::int AS b FROM wallet_ledger WHERE user_id = ${userId}`;
  assert.equal(b, 300);
});

test('points: right sign per reason and the balance never goes below zero', async () => {
  const userId = await plainUser('points');
  const add = (points, reason) => ctx.sql`INSERT INTO loyalty_ledger (user_id, points, reason) VALUES (${userId}, ${points}, ${reason})`;
  await rejects(add(-100, 'review'), '23514');
  await rejects(add(100, 'redeem'), '23514');
  await rejects(add(-100, 'redeem'), '23514');
  await add(150, 'company_invite');
  await add(-100, 'redeem');
  await rejects(add(-100, 'redeem'), '23514');
});

test('money ledgers cannot be edited, only unlinked from a deleted payment or request', async () => {
  const userId = await plainUser('immutable');
  const [w] = await ctx.sql`INSERT INTO wallet_ledger (user_id, amount_halalas, reason) VALUES (${userId}, 900, 'refund') RETURNING id`;
  await rejects(ctx.sql`UPDATE wallet_ledger SET amount_halalas = 90000 WHERE id = ${w.id}`, '23514');
  await rejects(ctx.sql`UPDATE wallet_ledger SET user_id = ${customerId} WHERE id = ${w.id}`, '23514');
  const requestId = await completedRequest();
  const [l] = await ctx.sql`INSERT INTO loyalty_ledger (user_id, points, reason, request_id) VALUES (${userId}, 20, 'request_completed', ${requestId}) RETURNING id`;
  await rejects(ctx.sql`UPDATE loyalty_ledger SET points = 2000 WHERE id = ${l.id}`, '23514');
  await ctx.sql`DELETE FROM service_requests WHERE id = ${requestId}`;
  const [after] = await ctx.sql`SELECT points, request_id FROM loyalty_ledger WHERE id = ${l.id}`;
  assert.deepEqual({ ...after }, { points: 20, request_id: null });
});
