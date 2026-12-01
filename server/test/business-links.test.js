// روابط الشركات والفنيين المخفية: الإدارة تشوفها مع رمز QR، والزائر لا
import { test, before, after } from 'node:test';
import { setup, assert, createAdmin } from './helpers.js';

let ctx;
before(async () => {
  ctx = await setup();
});
after(() => ctx.close());

test('only the admin gets the hidden company and technician links, with QR codes', async () => {
  assert.equal((await ctx.client().get('/api/admin/site/business-links')).status, 401);
  const admin = await createAdmin(ctx);
  const res = await admin.get('/api/admin/site/business-links');
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.deepEqual(res.body.links.map((l) => new URL(l.url).pathname), ['/company-register', '/company-login', '/tech-register', '/tech-login']);
  assert.ok(res.body.links.every((l) => l.qr.startsWith('data:image/png')));
});
