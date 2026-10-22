// الجولة 8 — السرعة والأمان: ضغط الردود، ملفات الواجهة المضغوطة مسبقًا، وتنبيه "دخول من جهاز جديد" الصادق
import fs from 'node:fs';
import path from 'node:path';
import { test, before, after } from 'node:test';
import { setup, assert, registerVerified, uniqueEmail, Client } from './helpers.js';

let ctx;
let config;
before(async () => {
  ctx = await setup();
  ({ config } = await import('../src/config.js'));
});
after(() => ctx.close());

const CHROME_WIN = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36';
const CHROME_WIN_NEWER = CHROME_WIN.replace('141.0.0.0', '142.0.0.0');
const SAFARI_IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';

test('device labels ignore version numbers', async () => {
  const { deviceLabel } = await import('../src/services/devices.js');
  assert.equal(deviceLabel(CHROME_WIN), 'Chrome · Windows');
  assert.equal(deviceLabel(CHROME_WIN_NEWER), 'Chrome · Windows');
  assert.equal(deviceLabel(SAFARI_IPHONE), 'Safari · iPhone');
  assert.equal(deviceLabel('Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/141.0 Safari/537.36 Edg/141.0'), 'Edge · Windows');
  assert.equal(deviceLabel('Mozilla/5.0 (Linux; Android 15; SM-S928B) AppleWebKit/537.36 Chrome/141.0 Mobile Safari/537.36 SamsungBrowser/28.0'), 'Samsung Internet · Android');
  assert.equal(deviceLabel(''), 'جهاز غير معروف');
});

test('new-device alert: only for a really new device — not after a browser update, and not on the first login', async () => {
  const email = uniqueEmail('devices');
  await registerVerified(ctx, { email });
  const [{ id }] = await ctx.sql`SELECT id FROM users WHERE email = ${email}`;
  const alerts = async () => (await ctx.sql`SELECT COUNT(*)::int AS n FROM notifications WHERE user_id = ${id} AND type = 'new_device_login'`)[0].n;
  const login = (c, ua) => c.post('/api/auth/login', { email, password: 'Strong#Pass2026' }, { headers: { 'user-agent': ua } });

  // جهاز جديد (لابتوب) ← تنبيه في الموقع
  const laptop = new Client(ctx.base);
  assert.equal((await login(laptop, CHROME_WIN)).status, 200);
  assert.equal(await alerts(), 1);
  const [n] = await ctx.sql`SELECT data, link FROM notifications WHERE user_id = ${id} AND type = 'new_device_login'`;
  assert.equal(n.data.device, 'Chrome · Windows');
  assert.equal(n.link, '/account/security');

  // نفس اللابتوب بعد تحديث كروم ← ما فيه تنبيه
  assert.equal((await login(laptop, CHROME_WIN_NEWER)).status, 200);
  assert.equal(await alerts(), 1);
  // نفس نوع الجهاز من نفس الشبكة بعد مسح الكوكيز ← معروف
  assert.equal((await login(new Client(ctx.base), CHROME_WIN)).status, 200);
  assert.equal(await alerts(), 1);
  // جوال جديد ← تنبيه ثاني
  assert.equal((await login(new Client(ctx.base), SAFARI_IPHONE)).status, 200);
  assert.equal(await alerts(), 2);
  const devices = await ctx.sql`SELECT label FROM user_devices WHERE user_id = ${id}`;
  assert.ok(devices.some((d) => d.label === 'Safari · iPhone'));
  assert.ok(!devices.some((d) => /^[A-Za-z0-9_-]{30,}$/.test(d.device)), 'only fingerprints are stored');
});

test('API responses are compressed', async () => {
  const res = await fetch(`${ctx.base}/api/catalog`, { headers: { 'accept-encoding': 'gzip' } });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-encoding'), 'gzip');
  assert.ok((await res.json()).cities.length > 0);
});

test('built site files are sent pre-compressed (Brotli first, then gzip)', async (t) => {
  const dir = path.join(config.clientDist, 'assets');
  const name = fs.existsSync(dir) && fs.readdirSync(dir).find((f) => /^index-.*\.js$/.test(f) && fs.existsSync(path.join(dir, f + '.br')));
  if (!name) return t.skip('client not built');
  const raw = fs.readFileSync(path.join(dir, name), 'utf8');

  let res = await fetch(`${ctx.base}/assets/${name}`, { headers: { 'accept-encoding': 'gzip, deflate, br' } });
  assert.equal(res.headers.get('content-encoding'), 'br');
  assert.match(res.headers.get('content-type'), /javascript/);
  assert.match(res.headers.get('cache-control'), /immutable/);
  assert.match(res.headers.get('vary'), /Accept-Encoding/i);
  assert.equal(await res.text(), raw);

  res = await fetch(`${ctx.base}/assets/${name}`, { headers: { 'accept-encoding': 'gzip' } });
  assert.equal(res.headers.get('content-encoding'), 'gzip');
  assert.equal(await res.text(), raw);

  res = await fetch(`${ctx.base}/assets/${name}`, { headers: { 'accept-encoding': 'identity' } });
  assert.equal(res.headers.get('content-encoding'), null);
  assert.equal(await res.text(), raw);

  // ما يطلع برا مجلد الملفات
  res = await fetch(`${ctx.base}/assets/..%2f..%2f..%2fserver%2fpackage.json`, { headers: { 'accept-encoding': 'br' } });
  assert.doesNotMatch(await res.text(), /"name":\s*"sallah/);
});
