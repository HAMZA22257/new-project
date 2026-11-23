// فحص الأمان الشامل (2026-11-23، الجولة الثانية بمهارة Cloudflare): كل اختبار هنا يفشل بدون الإصلاح المقابل.
import { test, before, after } from 'node:test';
import { setup, assert, uniqueEmail, lastToken, registerVerified, createAdmin, outbox } from './helpers.js';

let ctx;
before(async () => {
  ctx = await setup();
});
after(() => ctx.close());

test('changing an unverified email voids the reset link sent to the old address (it cannot verify or take over the new one)', async () => {
  const email = uniqueEmail();
  const c = ctx.client();
  assert.equal((await c.post('/api/auth/register', { name: 'غير مؤكد', email, password: 'Strong#Pass2026', accountType: 'customer', acceptTerms: true })).status, 201);
  assert.equal((await c.post('/api/auth/login', { email, password: 'Strong#Pass2026' })).status, 200);
  assert.equal((await ctx.client().post('/api/auth/forgot-password', { email })).status, 200);
  const token = await lastToken(email, 'reset-password');
  const victim = uniqueEmail('victim');
  const changed = await c.post('/api/auth/change-email', { email: victim });
  assert.equal(changed.status, 200, JSON.stringify(changed.body));
  const reset = await ctx.client().post('/api/auth/reset-password', { token, password: 'Other#Pass2026' });
  assert.equal(reset.status, 400, 'the old reset link no longer works');
  const [u] = await ctx.sql`SELECT email, email_verified_at FROM users WHERE email = ${victim}`;
  assert.equal(u.email_verified_at, null, 'the new address stays unverified');
});

test('forgot-password sends at most one email a minute to the same account', async () => {
  const c = await registerVerified(ctx);
  const before = (await outbox()).filter((m) => m.to === c.email && m.text.includes('reset-password')).length;
  for (let i = 0; i < 3; i++) assert.equal((await ctx.client().post('/api/auth/forgot-password', { email: c.email })).status, 200);
  const sent = (await outbox()).filter((m) => m.to === c.email && m.text.includes('reset-password')).length;
  assert.equal(sent - before, 1);
});

test('a gift card paid with the test key cannot become wallet credit once real payments are on', async () => {
  const c = await registerVerified(ctx);
  const [{ id }] = await ctx.sql`SELECT id FROM users WHERE email = ${c.email}`;
  const code = 'FZ' + 'ABCDEFGHJKMN';
  await ctx.sql`
    INSERT INTO gift_cards (ref, code, buyer_id, amount_halalas, recipient_name, status, test_mode, paid_at)
    VALUES ('GF-ABCDEFGHJK', ${code}, ${id}, 5000, 'هدية اختبار', 'paid', true, now())`;
  const { moyasarStatus } = await import('../src/integrations/moyasar.js');
  assert.ok(!moyasarStatus().testMode, 'the test run uses no test key');
  const res = await c.post('/api/me/wallet/redeem', { code });
  assert.equal(res.status, 404);
  assert.equal((await ctx.sql`SELECT status FROM gift_cards WHERE code = ${code}`)[0].status, 'paid');
});

test('renaming the account after identity verification removes the verified badge', async () => {
  const c = await registerVerified(ctx);
  const [{ id }] = await ctx.sql`SELECT id FROM users WHERE email = ${c.email}`;
  await ctx.sql`INSERT INTO identity_checks (user_id, status, method) VALUES (${id}, 'verified', 'admin')`;
  assert.equal((await c.patch('/api/me', { name: 'اسم ثاني تمامًا' })).status, 200);
  assert.equal((await ctx.sql`SELECT status FROM identity_checks WHERE user_id = ${id}`)[0].status, 'rejected');
});

test('admin deletion uses the full erasure: the public history link dies and the reason is recorded', async () => {
  const admin = await createAdmin(ctx);
  const c = await registerVerified(ctx);
  const share = await c.post('/api/me/history/shares', { title: 'سجل البيت' });
  assert.equal(share.status, 201, JSON.stringify(share.body));
  const token = share.body.share?.token || share.body.token || (await ctx.sql`SELECT token FROM history_shares ORDER BY id DESC LIMIT 1`)[0].token;
  assert.equal((await ctx.client().get(`/api/history/${token}`)).status, 200);
  const [{ id }] = await ctx.sql`SELECT id FROM users WHERE email = ${c.email}`;
  const del = await admin.del(`/api/admin/users/${id}`);
  assert.equal(del.status, 200, JSON.stringify(del.body));
  assert.equal((await ctx.client().get(`/api/history/${token}`)).status, 404);
  const [u] = await ctx.sql`SELECT status, status_reason FROM users WHERE id = ${id}`;
  assert.deepEqual([u.status, u.status_reason], ['deleted', 'admin_deleted']);
});
