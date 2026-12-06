// فحص الجزء ٢ (الدخول والجلسات والحسابات): كل اختبار هنا كان يفشل قبل الإصلاح.
import { test, before, after } from 'node:test';
import { setup, assert, registerVerified, createAdmin, verifiedCompany } from './helpers.js';

let ctx;
before(async () => {
  ctx = await setup();
});
after(() => ctx.close());

test('the daily cap on anonymous emails counts every message, not every account', async () => {
  const { config } = await import('../src/config.js');
  const saved = config.anonEmailsDailyLimit;
  const u = await registerVerified(ctx);
  const [{ id }] = await ctx.sql`SELECT id FROM users WHERE email = ${u.email}`;
  const [{ n }] = await ctx.sql`SELECT COALESCE((SELECT hits FROM rate_limits WHERE key = 'anon-emails-day' AND reset_at > now()), 0)::int AS n`;
  config.anonEmailsDailyLimit = n + 2;
  try {
    const sent = [];
    let lastHash = null;
    for (let i = 0; i < 3; i++) {
      assert.equal((await ctx.client().post('/api/auth/forgot-password', { email: u.email })).status, 200);
      const [row] = await ctx.sql`SELECT token_hash FROM auth_tokens WHERE user_id = ${id} AND purpose = 'reset_password'`;
      sent.push(!!row && row.token_hash !== lastHash);
      lastHash = row?.token_hash ?? lastHash;
      // نتخطى مهلة الدقيقة لنفس الحساب: نفس الحساب يطلب مرة كل دقيقة طول اليوم
      await ctx.sql`UPDATE auth_tokens SET created_at = now() - interval '2 minutes' WHERE user_id = ${id} AND purpose = 'reset_password'`;
    }
    assert.deepEqual(sent, [true, true, false], 'the third message is over the cap even though it is the same account');
  } finally {
    config.anonEmailsDailyLimit = saved;
  }
});

test('deleting an account closes its open job and wanted post and removes the phone, address and home assets', async () => {
  const admin = await createAdmin(ctx);
  const { companyId } = await verifiedCompany(ctx, admin);
  const c = await registerVerified(ctx);
  const [{ id }] = await ctx.sql`SELECT id FROM users WHERE email = ${c.email}`;
  const [job] = await ctx.sql`
    INSERT INTO open_jobs (customer_id, service_id, city_id, details, contact_phone, address)
    VALUES (${id}, (SELECT id FROM services LIMIT 1), (SELECT id FROM cities LIMIT 1), 'تسريب ماء تحت المغسلة في المطبخ', '+966551112233', 'حي الملقا شارع 5')
    RETURNING id`;
  await ctx.sql`INSERT INTO job_bids (job_id, company_id, amount) VALUES (${job.id}, ${companyId}, 200)`;
  const [wanted] = await ctx.sql`
    INSERT INTO market_wanted (user_id, category_id, city_id, title)
    VALUES (${id}, (SELECT id FROM market_categories LIMIT 1), (SELECT id FROM cities LIMIT 1), 'مطلوب كمبروسر مكيف')
    RETURNING id`;
  await ctx.sql`INSERT INTO home_assets (user_id, kind, label, every_months) VALUES (${id}, 'ac', 'مكيف الصالة', 6)`;

  const res = await c.del('/api/me', { password: 'Strong#Pass2026' });
  assert.equal(res.status, 204, JSON.stringify(res.body));

  const [j] = await ctx.sql`SELECT status, contact_phone, address FROM open_jobs WHERE id = ${job.id}`;
  assert.deepEqual({ ...j }, { status: 'closed', contact_phone: '', address: null }, 'companies no longer see or bid on the job, and the phone and address are gone');
  const [bid] = await ctx.sql`SELECT status FROM job_bids WHERE job_id = ${job.id}`;
  assert.equal(bid.status, 'lost', 'the bid is closed like when the customer closes the job');
  const [w] = await ctx.sql`SELECT status FROM market_wanted WHERE id = ${wanted.id}`;
  assert.equal(w.status, 'closed');
  const [{ assets }] = await ctx.sql`SELECT COUNT(*)::int AS assets FROM home_assets WHERE user_id = ${id}`;
  assert.equal(assets, 0);
});
