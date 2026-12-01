// هجوم 2026-12-01: جسم بنوع غير JSON كان يطيّح PATCH /api/me بخطأ 500، ووصف الـ API (للإدارة بس) كان يتخزن «public»
import { test, before, after } from 'node:test';
import { setup, assert, createAdmin, registerVerified } from './helpers.js';

let ctx;
before(async () => {
  ctx = await setup();
});
after(async () => {
  await ctx.close();
});

test('a form or XML body is treated as empty, not a server crash', async () => {
  const c = await registerVerified(ctx);
  for (const [type, body] of [['application/x-www-form-urlencoded', 'phone=0551112233&role=admin'], ['application/xml', '<x/>'], ['text/plain', 'hi']]) {
    const res = await c.request('PATCH', '/api/me', { form: body, headers: { 'content-type': type } });
    assert.ok(res.status < 500, `${type} -> ${res.status}`);
  }
});

test('the admin-only API description is never cached as public', async () => {
  const admin = await createAdmin(ctx);
  const res = await admin.get('/api/docs/openapi.json');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('cache-control'), /private/);
});
