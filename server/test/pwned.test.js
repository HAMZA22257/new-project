// منع كلمات المرور المسرّبة (Have I Been Pwned): يُرسل أول 5 خانات من البصمة فقط، والكلمة المسرّبة تُرفض، وعند تعطل الخدمة تُقبل الكلمة. بخادم وهمي.
import crypto from 'node:crypto';
import http from 'node:http';
import { once } from 'node:events';
import { test, before, after } from 'node:test';
import { setup, assert, registerVerified } from './helpers.js';

const LEAKED = 'Leaked#Pass2026xyz';
const sha1 = (s) => crypto.createHash('sha1').update(s).digest('hex').toUpperCase();
const asked = [];
let down = false;
const hibp = http.createServer((req, res) => {
  const prefix = req.url.replace('/range/', '');
  asked.push({ prefix, padding: req.headers['add-padding'] });
  if (down) return res.writeHead(503).end();
  const hit = sha1(LEAKED);
  const lines = ['0018A45C4D1DEF81644B54AB7F969B88D65:0', '00D4F6E8FA6EECAD2A3AA415EEC418D38EC:2'];
  if (hit.startsWith(prefix)) lines.push(`${hit.slice(5)}:3730471`);
  res.writeHead(200, { 'content-type': 'text/plain' }).end(lines.join('\r\n'));
});

let ctx;
before(async () => {
  hibp.listen(0, '127.0.0.1');
  await once(hibp, 'listening');
  ctx = await setup({ PWNED_CHECK: '1', PWNED_API_BASE: `http://127.0.0.1:${hibp.address().port}` });
});
after(async () => {
  await ctx.close();
  hibp.close();
});

test('a leaked password is refused when changing the password, and only five characters of the hash leave the server', async () => {
  const user = await registerVerified(ctx);
  assert.ok(asked.length >= 1, 'registration was checked too');
  const before = asked.length;
  const res = await user.post('/api/auth/change-password', { currentPassword: 'Strong#Pass2026', newPassword: LEAKED });
  assert.equal(res.status, 422, JSON.stringify(res.body));
  assert.equal(res.body.error.fields.newPassword, 'password_leaked');
  const sent = asked.slice(before);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].prefix, sha1(LEAKED).slice(0, 5));
  assert.equal(sent[0].padding, 'true');
  const ok = await user.post('/api/auth/change-password', { currentPassword: 'Strong#Pass2026', newPassword: 'Another#Pass2026-ok' });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
});

test('when the leak service is down the password is accepted instead of blocking everyone', async () => {
  const user = await registerVerified(ctx);
  down = true;
  try {
    const res = await user.post('/api/auth/change-password', { currentPassword: 'Strong#Pass2026', newPassword: LEAKED });
    assert.equal(res.status, 200, JSON.stringify(res.body));
  } finally {
    down = false;
  }
});
