// جولة ٢٦ (الأمان): عنوان الزائر خلف Cloudflare ما يتزوّر
import { test, before, after } from 'node:test';
import { setup, assert, registerVerified, createAdmin, verifiedCompany } from './helpers.js';

const SECRET = 'origin-secret-for-tests-0123456789';
let ctx;
before(async () => {
  ctx = await setup({ ORIGIN_SECRET: SECRET });
});
after(() => ctx.close());

test('the visitor address from Cloudflare is trusted only with the origin secret', async () => {
  const c = await registerVerified(ctx);
  const login = (headers) => c.post('/api/auth/login', { email: c.email, password: 'Strong#Pass2026' }, { headers });
  assert.equal((await login({ 'cf-connecting-ip': '203.0.113.9', 'x-origin-auth': SECRET })).status, 200);
  assert.equal((await login({ 'cf-connecting-ip': '198.51.100.7', 'x-origin-auth': 'wrong' })).status, 200);
  assert.equal((await login({ 'cf-connecting-ip': '198.51.100.8', 'x-forwarded-for': '198.51.100.8' })).status, 200);
  const ips = (await c.get('/api/auth/logins')).body.logins.map((l) => l.ip);
  assert.ok(ips.includes('203.0.113.9'), ips.join());
  assert.ok(!ips.some((ip) => ip.startsWith('198.51.100.')), ips.join());
});

test('a video is sent in the asked part only, and a company opens only jobs in its own services and cities', async () => {
  const admin = await createAdmin(ctx);
  const co = await verifiedCompany(ctx, admin);
  const cities = (await co.owner.get('/api/catalog')).body.cities;
  const far = await verifiedCompany(ctx, admin, { name: 'شركة في مدينة ثانية', cityId: cities.find((c) => c.id !== co.city.id).id });

  const video = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(1000, 7), Buffer.from('TAIL')]);
  const up = await co.owner.upload('/api/company/intro-video', 'video', { buffer: video, type: 'video/webm', name: 'v.webm' });
  assert.equal(up.status, 200, JSON.stringify(up.body));
  const url = '/api/companies/' + co.slug + '/video';
  const anon = ctx.client();
  const whole = await anon.get(url);
  assert.equal(whole.status, 200);
  assert.ok(whole.buffer.equals(video));
  const part = await anon.get(url, { headers: { range: 'bytes=0-9' } });
  assert.equal(part.status, 206);
  assert.equal(part.headers.get('content-range'), 'bytes 0-9/' + video.length);
  assert.ok(part.buffer.equals(video.subarray(0, 10)));
  const tail = await anon.get(url, { headers: { range: 'bytes=-4' } });
  assert.equal(tail.buffer.toString(), 'TAIL');
  const open = await anon.get(url, { headers: { range: 'bytes=1000-' } });
  assert.equal(open.buffer.length, video.length - 1000);
  assert.equal((await anon.get(url, { headers: { range: 'bytes=999999-' } })).status, 416);

  const customer = await registerVerified(ctx);
  const posted = await customer.post('/api/jobs', { serviceId: co.service.id, details: 'أبي تنظيف 3 مكيفات سبليت في الشقة', cityId: co.city.id, contactPhone: '0559876543' });
  assert.equal(posted.status, 201, JSON.stringify(posted.body));
  const id = posted.body.job.id;
  await ctx.sql`UPDATE open_jobs SET free_notified_at = now() WHERE id = ${id}`;
  assert.equal((await co.owner.get('/api/jobs/' + id)).status, 200);
  assert.equal((await far.owner.get('/api/jobs/' + id)).status, 404, 'a company in another city cannot open the job by its number');
  assert.equal((await customer.get('/api/jobs/' + id)).status, 200);
});

test('plain HTTP is redirected to HTTPS with the same path', async () => {
  const { forceHttps } = await import('../src/middleware/security.js');
  let redirected = null, passed = false;
  const headers = {};
  const res = { set: (k, v) => { headers[k] = v; }, redirect: (code, url) => { redirected = [code, url]; } };
  // النطاق يجي من الإعدادات (محليًا ما فيه نطاق) — نثبّته عشان الاختبار ما يعتمد على ملف .env
  const { config } = await import('../src/config.js');
  const saved = config.siteRootDomain;
  config.siteRootDomain = 'fazaaapp.com';
  try {
    forceHttps({ secure: false, get: () => 'fazaaapp.com', originalUrl: '/login?x=1' }, res, () => { passed = true; });
    assert.deepEqual(redirected, [308, 'https://fazaaapp.com/login?x=1']);
    assert.equal(headers['Cache-Control'], 'no-store', 'the redirect is never cached by a proxy');
    forceHttps({ secure: false, get: () => 'evil.example', originalUrl: '/login' }, res, () => {});
    assert.deepEqual(redirected, [308, `${config.appUrl}/login`], 'a foreign host goes to the official address');
  } finally {
    config.siteRootDomain = saved;
  }
  forceHttps({ secure: true }, res, () => { passed = true; });
  assert.equal(passed, true);
});
