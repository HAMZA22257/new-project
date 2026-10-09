// تحديد المعدل بالقيم الحقيقية (بدون مضاعف الاختبارات) — المخزن مشترك في PostgreSQL
import { test, before, after } from 'node:test';
import { setup, assert, uniqueEmail } from './helpers.js';

let ctx;
before(async () => {
  ctx = await setup({ RATE_LIMIT_FACTOR: '1' });
});
after(() => ctx.close());

test('login endpoint is rate limited per IP (20 / 15 min) with a shared Postgres counter', async () => {
  const c = ctx.client();
  let limited = null;
  for (let i = 1; i <= 22; i++) {
    const res = await c.post('/api/auth/login', { email: uniqueEmail(), password: 'wrong-password' });
    if (res.status === 429) {
      limited = { i, res };
      break;
    }
    assert.equal(res.status, 401);
  }
  assert.ok(limited, 'should be limited');
  assert.equal(limited.i, 21);
  assert.equal(limited.res.body.error.code, 'too_many_requests');
  assert.ok(limited.res.headers.get('ratelimit-policy') || limited.res.headers.get('ratelimit'));
  const [row] = await ctx.sql`SELECT hits FROM rate_limits WHERE key LIKE 'login:%'`;
  assert.ok(row.hits >= 21);
});

test('contact form is limited to 5 per hour', async () => {
  const c = ctx.client();
  const body = { name: 'زائر', email: 'visitor@gmail.com', subject: 'استفسار', message: 'أرغب في معرفة طريقة تسجيل شركتي في المنصة.' };
  const statuses = [];
  for (let i = 0; i < 6; i++) statuses.push((await c.post('/api/contact', body)).status);
  assert.deepEqual(statuses, [201, 201, 201, 201, 201, 429]);
});
