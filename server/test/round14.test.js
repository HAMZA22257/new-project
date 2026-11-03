// الجولة 14 (الأمان): رمز التحقق من جديد للعمليات الحساسة في الإدارة، خريطة الـ API للإدارة بس،
// المساعد ما يحفظ أرقام أو إيميلات، العناوين ما تنكسر بأسماء فيها "$'"، ومسارات الملفات ما تطلع برا مجلدها
import { test, before, after } from 'node:test';
import { setup, assert, createAdmin } from './helpers.js';

let ctx;
let admin;
before(async () => {
  ctx = await setup();
  admin = await createAdmin(ctx);
});
after(() => ctx.close());

test('admin: free perks, mass messages and contact details need the 2FA code again after 15 minutes', async () => {
  // جلسة مسروقة قديمة: آخر رمز تحقق قبل ساعة
  await ctx.sql`UPDATE sessions SET mfa_at = now() - interval '1 hour' WHERE user_id = (SELECT id FROM users WHERE role = 'admin')`;
  const blocked = [
    ['POST', '/api/admin/coupons', { code: 'FREE100', percentOff: 100 }],
    ['PATCH', '/api/admin/coupons/1', { isActive: true }],
    ['PUT', '/api/admin/billing/growth', { trialDays: 90, referralDays: 90, referralMaxPerYear: 99 }],
    ['PATCH', '/api/admin/users/1', { phone: '0551234567' }],
    ['POST', '/api/admin/notifications/broadcast', { titleAr: 'تحديث', bodyAr: 'افتح الرابط' }],
    ['PUT', '/api/admin/site/contact', { whatsapp: '+966500000000' }],
    ['PUT', '/api/admin/site/features', {}],
  ];
  for (const [method, url, body] of blocked) {
    const res = await admin.request(method, url, { body });
    assert.equal(res.status, 403, `${method} ${url}`);
    assert.equal(res.body.error.code, 'reauth_required', `${method} ${url}`);
  }
  // الأقسام العادية (مثل الأسئلة الشائعة) ما تحتاج
  const faq = await admin.request('PUT', '/api/admin/site/faq', { body: {} });
  assert.notEqual(faq.status, 403);
  await ctx.sql`UPDATE sessions SET mfa_at = now() WHERE user_id = (SELECT id FROM users WHERE role = 'admin')`;
});

test('the API map is for admins only', async () => {
  assert.equal((await ctx.client().get('/api/docs/openapi.json')).status, 401);
  assert.equal((await admin.get('/api/docs/openapi.json')).status, 200);
});

test('assistant: what it did not understand is kept without phone numbers or emails', async () => {
  const r = await ctx.client().post('/api/assistant', { message: 'زقزقة بلبل فوق الشجرة 0551234567 ali@test.com' });
  const [row] = await ctx.sql`SELECT phrase FROM assistant_misses WHERE phrase LIKE ${'%زقزقه%'}`;
  assert.ok(row, JSON.stringify(r.body.reply));
  assert.doesNotMatch(row.phrase, /\d{5}/);
  assert.doesNotMatch(row.phrase, /ali|test com/);
});

test('page titles with "$" characters stay intact (no replacement-pattern injection)', async () => {
  const { renderIndex } = await import('../src/services/seo.js');
  const template = '<html><head><title>x</title><meta name="description" content="d" /></head><body>BODY</body></html>';
  const html = renderIndex(template, { title: "مؤسسة $' و $& و $`", description: "وصف $'", path: '/x' });
  assert.match(html, /<title>مؤسسة \$&#39; و \$&amp; و \$`<\/title>/);
  assert.equal((html.match(/BODY/g) || []).length, 1, 'template not duplicated');
});

test('files: no way out of the public folders', async () => {
  for (const p of ['/uploads/..%2f..%2f.env', '/uploads/logos/..%2f..%2fpackage.json', '/uploads/private/x.webp', '/uploads/logos/abc.svg', '/uploads/documents/00000000000000000000000000000000.pdf']) {
    const res = await ctx.client().get(p);
    assert.ok([400, 404].includes(res.status), `${p} → ${res.status}`);
  }
});

test('first-load data (settings + services) is embedded in the page as inert JSON that cannot break out of its tag', async () => {
  const { renderIndex } = await import('../src/services/seo.js');
  const template = '<html><head><title>x</title><meta name="description" content="d" /></head><body>BODY</body></html>';
  const boot = { settings: { content: { heroTitleAr: '</script><script>alert(1)</script>' } }, catalog: { categories: [] } };
  const html = renderIndex(template, { title: 't', description: 'd', path: '/', boot });
  const m = html.match(/<script type="application\/json" id="boot-data">([\s\S]*?)<\/script>/);
  assert.ok(m, 'boot block present');
  assert.doesNotMatch(m[1], /<\/script/i, 'no closing tag inside the data');
  assert.deepEqual(JSON.parse(m[1]), boot, 'the data reads back exactly');
});
