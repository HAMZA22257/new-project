// الدخول بحيلة: نصوص حقن SQL أو قيم غريبة في البريد/كلمة المرور/الكوكي ما تدخّل أي حساب (خصوصًا أول حساب = الإدارة)
import { test, before, after } from 'node:test';
import { setup, assert, uniqueEmail, createAdmin } from './helpers.js';

let ctx;
let adminEmail;
before(async () => {
  ctx = await setup();
  adminEmail = (await createAdmin(ctx)).email;
});
after(() => ctx.close());

async function assertNoLogin(body) {
  const c = ctx.client();
  const res = await c.post('/api/auth/login', body);
  assert.notEqual(res.status, 200, `logged in with ${JSON.stringify(body)}`);
  assert.ok(!c.cookies.has('fazaa_sid'), 'no session cookie');
  assert.equal((await c.get('/api/auth/me')).body.user, null);
}

test('SQL injection in the email field signs no one in', async () => {
  const pass = 'anything';
  for (const email of [
    "' OR '1'='1' --",
    "' OR 1=1 --",
    "' OR 1=1 LIMIT 1 --",
    `${adminEmail}' --`,
    `${adminEmail}'/*`,
    '" OR ""="',
    "admin' OR role='admin' --",
  ]) {
    await assertNoLogin({ email, password: pass });
  }
});

test('SQL injection or odd types in the password field do not pass the admin password check', async () => {
  for (const password of ["' OR '1'='1", "x' OR 'x'='x' --", { $ne: '' }, true]) {
    await assertNoLogin({ email: adminEmail, password });
  }
});

test('objects and arrays in the email field are rejected', async () => {
  for (const email of [{ $ne: '' }, { $gt: '' }, [adminEmail], null]) {
    await assertNoLogin({ email, password: 'anything' });
  }
});

test('a forged session cookie with SQL in it is not a session', async () => {
  const c = ctx.client();
  c.cookies.set('fazaa_sid', encodeURIComponent("' OR 1=1 --"));
  assert.equal((await c.get('/api/auth/me')).body.user, null);
  c.cookies.set('fazaa_sid', uniqueEmail());
  assert.equal((await c.get('/api/auth/me')).body.user, null);
});
