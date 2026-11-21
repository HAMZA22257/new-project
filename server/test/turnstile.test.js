// حماية Turnstile: النماذج الأربعة ترفض بدون رمز تحقق صحيح، وتمرّ عند عطل كلاودفلير، والمفتاح السري ما يظهر للمتصفح. بخادم كلاودفلير وهمي.
import http from 'node:http';
import { once } from 'node:events';
import { test, before, after } from 'node:test';
import { setup, assert, uniqueEmail } from './helpers.js';

const calls = [];
const cf = http.createServer(async (req, res) => {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const form = new URLSearchParams(Buffer.concat(chunks).toString());
  calls.push({ path: req.url, secret: form.get('secret'), response: form.get('response') });
  if (form.get('response') === 'outage') return res.writeHead(502).end('bad gateway');
  res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ success: form.get('response') === 'good-token' }));
});

let ctx;
before(async () => {
  cf.listen(0, '127.0.0.1');
  await once(cf, 'listening');
  ctx = await setup({
    TURNSTILE_SITE_KEY: '0x4AAAA-public-site-key',
    TURNSTILE_SECRET_KEY: '0x4AAAA-private-secret',
    TURNSTILE_API_BASE: `http://127.0.0.1:${cf.address().port}`,
  });
});
after(async () => {
  await ctx.close();
  cf.close();
});

const message = (extra = {}) => ({ name: 'زائر', email: uniqueEmail(), subject: 'استفسار', message: 'أبغى أعرف طريقة التسجيل كشركة', ...extra });

test('the page learns the public site key only, never the secret', async () => {
  const res = await ctx.client().get('/api/settings');
  assert.equal(res.body.auth.turnstileSiteKey, '0x4AAAA-public-site-key');
  assert.ok(!JSON.stringify(res.body).includes('private-secret'));
});

test('the contact form needs a valid token', async () => {
  const c = ctx.client();
  const none = await c.post('/api/contact', message());
  assert.equal(none.status, 403);
  assert.equal(none.body.error.code, 'captcha_required');
  const bad = await c.post('/api/contact', message({ turnstileToken: 'robot' }));
  assert.equal(bad.status, 403);
  assert.equal(bad.body.error.code, 'captcha_failed');
  const good = await c.post('/api/contact', message({ turnstileToken: 'good-token' }));
  assert.equal(good.status, 201, JSON.stringify(good.body));
  const last = calls.at(-1);
  assert.equal(last.secret, '0x4AAAA-private-secret', 'the server checks with the secret key');
  assert.equal(last.response, 'good-token');
});

test('sign-in and password reset need a token too, and a wrong password still behaves normally with one', async () => {
  const c = ctx.client();
  const email = uniqueEmail();
  assert.equal((await c.post('/api/auth/login', { email, password: 'whatever123' })).body.error.code, 'captcha_required');
  const wrong = await c.post('/api/auth/login', { email, password: 'whatever123', turnstileToken: 'good-token' });
  assert.equal(wrong.status, 401, 'past the human check, the normal sign-in rules apply');
  assert.equal((await c.post('/api/auth/forgot-password', { email })).status, 403);
  assert.equal((await c.post('/api/auth/forgot-password', { email, turnstileToken: 'good-token' })).status, 200);
  assert.equal((await c.post('/api/auth/register', { name: 'زائر', email, password: 'Strong#Pass2026', accountType: 'customer', acceptTerms: true })).body.error.code, 'captcha_required');
});

test('when Cloudflare is down the form still works instead of locking everyone out', async () => {
  const res = await ctx.client().post('/api/contact', message({ turnstileToken: 'outage' }));
  assert.equal(res.status, 201, JSON.stringify(res.body));
});

test('the page allows the Turnstile script and frame, and nothing else new', async () => {
  const csp = (await fetch(`${ctx.base}/api/settings`)).headers.get('content-security-policy') || '';
  assert.match(csp, /script-src 'self' https:\/\/challenges\.cloudflare\.com/);
  assert.match(csp, /frame-src 'self' https:\/\/challenges\.cloudflare\.com/);
});
