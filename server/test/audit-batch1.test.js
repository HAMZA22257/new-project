// فحص الأمان (2026-11-16، دفعة 1): الإشعارات تنقطع بعد "اطلع من كل الأجهزة"، طلبات "مطلوب" بدون أرقام تواصل،
// وزائر بلا حساب ما يستهلك ميزانية الذكاء الاصطناعي كلها.
import crypto from 'node:crypto';
import http from 'node:http';
import { once } from 'node:events';
import { test, before, after } from 'node:test';
import { setup, assert, registerVerified } from './helpers.js';

let ctx;
before(async () => {
  ctx = await setup();
});
after(() => ctx.close());

test('"sign out everywhere" also removes the phone-notification subscriptions of that account', async (t) => {
  const server = http.createServer((_req, res) => res.writeHead(201).end());
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const device = crypto.createECDH('prime256v1');
  device.generateKeys();
  const sub = {
    endpoint: `http://127.0.0.1:${server.address().port}/push/abc`,
    keys: { p256dh: device.getPublicKey().toString('base64url'), auth: crypto.randomBytes(16).toString('base64url') },
  };
  const user = await registerVerified(ctx);
  const id = (await user.get('/api/auth/me')).body.user.id;
  assert.equal((await user.post('/api/me/push', sub)).status, 201);
  assert.equal((await ctx.sql`SELECT COUNT(*)::int AS n FROM push_subscriptions WHERE user_id = ${id}`)[0].n, 1);
  assert.equal((await user.post('/api/auth/logout-all')).status, 204);
  assert.equal((await ctx.sql`SELECT COUNT(*)::int AS n FROM push_subscriptions WHERE user_id = ${id}`)[0].n, 0, 'the stolen or shared phone stops receiving this account’s notifications');
});

test('wanted posts and offers cannot carry phone numbers or links, and a suspended buyer cannot post', async () => {
  const buyer = await registerVerified(ctx);
  const [{ id: categoryId }] = await ctx.sql`SELECT id FROM market_categories ORDER BY id LIMIT 1`;
  const [{ id: cityId }] = await ctx.sql`SELECT id FROM cities WHERE is_active ORDER BY id LIMIT 1`;
  const post = (extra) => buyer.post('/api/market/wanted', { title: 'مطلوب حديد تسليح 12 ملم', details: 'كمية 5 أطنان تسليم الرياض', categoryId, cityId, ...extra });

  const phone = await post({ title: 'مطلوب حديد كلمني 0551234567' });
  assert.equal(phone.status, 422, JSON.stringify(phone.body));
  assert.equal(phone.body.error.fields.title, 'contact_info_not_allowed');
  assert.equal((await post({ details: 'تواصل واتساب wa.me/966551234567' })).status, 422);
  assert.equal((await post()).status, 201, 'a normal post still works');

  const id = (await buyer.get('/api/auth/me')).body.user.id;
  await ctx.sql`UPDATE users SET market_suspended_at = now() WHERE id = ${id}`;
  assert.equal((await post({ title: 'مطلوب أسمنت بورتلاندي' })).status, 403);
});

test('anonymous visitors get a smaller share of the daily AI budget than company tools', async () => {
  const { aiAllowed } = await import('../src/services/assistant.js');
  // نصيب صغير جدًا يخلص بسرعة (أول طلب يمر، الثاني يُرفض)، والنصيب الكامل لسه يمر
  assert.equal(await aiAllowed(0.0005), true);
  assert.equal(await aiAllowed(0.0005), false, 'the visitor share is used up');
  assert.equal(await aiAllowed(1), true, 'paid company tools still have budget');
});
