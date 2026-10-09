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
