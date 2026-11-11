// جولة ٢٦ (القاعدة): قيود وفهارس ملف 105
import { test, before, after } from 'node:test';
import { setup, assert, createAdmin, verifiedCompany, registerVerified } from './helpers.js';

let ctx;
let co;
let userId;
before(async () => {
  ctx = await setup();
  co = await verifiedCompany(ctx, await createAdmin(ctx), { name: 'شركة الجولة ٢٦' });
  const c = await registerVerified(ctx);
  [{ id: userId }] = await ctx.sql`SELECT id FROM users WHERE email = ${c.email}`;
});
after(() => ctx.close());

const check = (promise) => assert.rejects(promise, (err) => err.code === '23514');

test('a removed technician keeps a sane pay rate (0–100% and a fixed amount up to 10,000)', async () => {
  const row = (percent, fixed) => ctx.sql`INSERT INTO company_ex_members (company_id, user_id, pay_percent, pay_fixed) VALUES (${co.companyId}, ${userId}, ${percent}, ${fixed})`;
  await check(row(101, 0));
  await check(row(-1, 0));
  await check(row(10, -5));
  await check(row(10, 10001));
  await row(100, 10000);
});

test('the paid Wathq lookups counter never goes below zero', async () => {
  await check(ctx.sql`INSERT INTO wathq_usage (day, paid) VALUES ('2026-01-01', -1)`);
});

test('the per-user coupon index really exists, and no index is a plain copy of the start of another', async () => {
  const names = (await ctx.sql`SELECT indexname FROM pg_indexes WHERE schemaname = 'public'`).map((r) => r.indexname);
  assert.ok(names.includes('customer_coupon_uses_by_user_idx'));
  assert.ok(names.includes('company_ex_members_user_idx'));
  // فهرس عادي أعمدته هي بداية فهرس ثاني على نفس الجدول = كتابة زيادة بدون فايدة
  const copies = await ctx.sql`
    SELECT a.indexrelid::regclass::text AS extra, b.indexrelid::regclass::text AS covered_by
    FROM pg_index a JOIN pg_index b ON b.indrelid = a.indrelid AND b.indexrelid <> a.indexrelid
    JOIN pg_class ca ON ca.oid = a.indexrelid JOIN pg_class cb ON cb.oid = b.indexrelid AND cb.relam = ca.relam
    WHERE ca.relnamespace = 'public'::regnamespace AND NOT a.indisunique AND a.indpred IS NULL AND b.indpred IS NULL
      AND a.indexprs IS NULL AND b.indexprs IS NULL
      AND (b.indnatts > a.indnatts OR b.indisunique OR b.indexrelid < a.indexrelid)
      AND (b.indkey::text || ' ') LIKE (a.indkey::text || ' %')`;
  assert.deepEqual(copies.map((r) => `${r.extra} ⊂ ${r.covered_by}`), []);
});

test('the year summary opens without a year, and the admin catalog still counts companies and requests per service', async () => {
  const customer = await registerVerified(ctx);
  const year = await customer.get('/api/me/year');
  assert.equal(year.status, 200, JSON.stringify(year.body));
  const admin = await createAdmin(ctx);
  const services = (await admin.get('/api/admin/catalog')).body.categories.flatMap((c) => c.services);
  const mine = services.find((s) => s.id === co.service.id);
  assert.equal(mine.companies, 1);
  assert.equal(mine.requests, 0);
  assert.equal(services.find((s) => s.id !== co.service.id).companies, 0);
});

test('deleting a company account also clears its intro video and its own FAQs', async () => {
  const other = await verifiedCompany(ctx, await createAdmin(ctx), { name: 'شركة تنحذف' });
  await ctx.sql`UPDATE companies SET intro_video = 'private/company-video/gone.mp4', intro_video_mime = 'video/mp4', faqs = '[{"q":"سؤال","a":"جواب"}]' WHERE id = ${other.companyId}`;
  const res = await other.owner.del('/api/me', { password: 'Strong#Pass2026' });
  assert.equal(res.status, 204, JSON.stringify(res.body));
  const [c] = await ctx.sql`SELECT status, intro_video, intro_video_mime, faqs FROM companies WHERE id = ${other.companyId}`;
  assert.deepEqual(c, { status: 'deleted', intro_video: null, intro_video_mime: null, faqs: [] });
});

test('a finance helper opens the revenue report and company discount codes, but not the fraud page', async () => {
  const helper = await createAdmin(ctx);
  await ctx.sql`UPDATE users SET admin_scopes = '{finance}' WHERE email = ${helper.email}`;
  assert.equal((await helper.get('/api/admin/revenue')).status, 200);
  assert.equal((await helper.get('/api/admin/company-coupons')).status, 200);
  assert.equal((await helper.get('/api/admin/fraud')).status, 403);
});
