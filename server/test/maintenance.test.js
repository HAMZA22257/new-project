// وضع الصيانة: الزوار ياخذون 503 وصفحة "نرجع بعد دقايق"، والإدارة تكمل، والدخول وإشعارات الدفع يظلون شغّالين.
import fs from 'node:fs';
import path from 'node:path';
import { test, before, after } from 'node:test';
import { setup, assert, createAdmin } from './helpers.js';

let ctx;
let admin;
before(async () => {
  ctx = await setup();
  admin = await createAdmin(ctx);
});
after(() => ctx.close());

test('maintenance mode closes the site for visitors but not for the admin, sign-in or payment callbacks', async () => {
  const on = await admin.put('/api/admin/site/maintenance', { enabled: true, messageAr: 'نحدّث نظام الدفع، نرجع الساعة 3', messageEn: '' });
  assert.equal(on.status, 200, JSON.stringify(on.body));

  const guest = ctx.client();
  const blocked = await guest.request('GET', '/api/catalog');
  assert.equal(blocked.status, 503);
  assert.equal(blocked.body.error.code, 'maintenance');
  assert.equal(blocked.headers.get('retry-after'), '600');
  const settings = await guest.get('/api/settings');
  assert.equal(settings.status, 200, 'the page can still learn it is in maintenance');
  assert.equal(settings.body.maintenance.enabled, true);
  assert.equal((await guest.post('/api/auth/login', { email: 'nobody@example.com', password: 'whatever123' })).status, 401, 'sign-in still works (so the admin can get in)');
  // (بدون مفاتيح دفع في الاختبار يرجع "الدفع غير مُعد" — المهم إنه مو رد الصيانة)
  const hook = await guest.request('POST', '/api/payments/moyasar/webhook', { body: {} });
  assert.notEqual(hook.body?.error?.code, 'maintenance', 'payment callbacks are not blocked by maintenance');
  assert.equal((await admin.get('/api/admin/companies')).status, 200, 'the admin keeps working');
  assert.equal((await admin.get('/api/catalog')).status, 200);

  const { config } = await import('../src/config.js');
  if (fs.existsSync(path.join(config.clientDist, 'index.html'))) {
    const page = await guest.request('GET', '/');
    assert.equal(page.status, 503);
    const html = page.buffer.toString();
    assert.match(html, /نرجع بعد دقايق/);
    assert.match(html, /نحدّث نظام الدفع/);
    assert.equal((await guest.request('GET', '/login')).status, 200, 'the sign-in page stays open');
  }

  assert.equal((await admin.put('/api/admin/site/maintenance', { enabled: false, messageAr: '', messageEn: '' })).status, 200);
  assert.equal((await guest.request('GET', '/api/catalog')).status, 200, 'back to normal once it is off');
});

test('the visitor message is escaped, never HTML', async () => {
  const { config } = await import('../src/config.js');
  if (!fs.existsSync(path.join(config.clientDist, 'index.html'))) return;
  assert.equal((await admin.put('/api/admin/site/maintenance', { enabled: true, messageAr: '<img src=x onerror=alert(1)>', messageEn: '' })).status, 200);
  try {
    const html = (await ctx.client().request('GET', '/')).buffer.toString();
    assert.ok(!html.includes('<img src=x'), 'no raw HTML from the admin message');
    assert.match(html, /&lt;img/);
  } finally {
    await admin.put('/api/admin/site/maintenance', { enabled: false, messageAr: '', messageEn: '' });
  }
});
