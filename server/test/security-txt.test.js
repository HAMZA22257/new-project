// security.txt (RFC 9116): متاح للجميع بدون دخول، فيه جهة تواصل وتاريخ انتهاء بالمستقبل، ويتبع إيميل التواصل من الإدارة.
import { test, before, after } from 'node:test';
import { setup, assert, createAdmin } from './helpers.js';

let ctx;
before(async () => {
  ctx = await setup();
});
after(() => ctx.close());

const read = async () => {
  const res = await fetch(`${ctx.base}/.well-known/security.txt`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /^text\/plain/);
  return Object.fromEntries((await res.text()).trim().split('\n').map((l) => [l.slice(0, l.indexOf(':')), l.slice(l.indexOf(':') + 1).trim()]));
};

test('security.txt points to the contact page until an email is set, then to the email', async () => {
  const before = await read();
  assert.match(before.Contact, /\/contact$/);
  assert.ok(new Date(before.Expires) > new Date(Date.now() + 300 * 24 * 3600 * 1000), 'expires about a year ahead');
  assert.match(before.Canonical, /\/\.well-known\/security\.txt$/);

  const admin = await createAdmin(ctx);
  const site = (await admin.get('/api/admin/site')).body;
  const saved = await admin.put('/api/admin/site/contact', { ...site.contact, email: 'security@fazaa.example' });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  assert.equal((await read()).Contact, 'mailto:security@fazaa.example');
});
