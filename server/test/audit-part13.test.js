// فحص الجزء ١٣ (لوحة الإدارة): كل اختبار هنا يفشل بدون الإصلاح المقابل. واثق وهمي (للاختبار فقط).
import http from 'node:http';
import { once } from 'node:events';
import { test, before, after } from 'node:test';
import { setup, assert, createAdmin, registerVerified } from './helpers.js';

let wathq;
let ctx;
let admin;

before(async () => {
  wathq = http.createServer((req, res) => {
    const cr = req.url.match(/\/info\/(\d+)/)?.[1];
    if (cr !== '7001111111') return res.writeHead(404).end();
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ crName: 'مؤسسة البرودة المثالية للمقاولات', status: { name: 'نشط', nameEn: 'Active' }, activities: [] }));
  });
  wathq.listen(0, '127.0.0.1');
  await once(wathq, 'listening');
  ctx = await setup({ WATHQ_API_KEY: 'test-key', WATHQ_BASE_URL: `http://127.0.0.1:${wathq.address().port}` });
  admin = await createAdmin(ctx);
});
after(async () => {
  await ctx.close();
  wathq.close();
});

test('«recheck CR» does not verify a company that registered with someone else’s CR number', async () => {
  const owner = await registerVerified(ctx, { accountType: 'company', name: 'منتحل' });
  const [{ id: ownerId }] = await ctx.sql`SELECT id FROM users WHERE email = ${owner.email}`;
  const [{ id: cityId }] = await ctx.sql`SELECT id FROM cities ORDER BY id LIMIT 1`;
  // شركة سجّلت برقم سجل نشط لمنشأة ثانية: المطابقة التلقائية رفضتها (الاسم مختلف) فبقيت بلا توثيق
  const [c] = await ctx.sql`
    INSERT INTO companies (owner_id, slug, name, cr_number, cr_legal_name, city_id, phone, status)
    VALUES (${ownerId}, 'audit13-fake', 'ورشة السباكة السريعة', '7001111111', 'ورشة السباكة السريعة', ${cityId}, '+966551234567', 'submitted')
    RETURNING id`;
  const res = await admin.post(`/api/admin/companies/${c.id}/recheck-cr`);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  let [row] = await ctx.sql`SELECT cr_verified_at, cr_verify_method, cr_legal_name FROM companies WHERE id = ${c.id}`;
  assert.equal(row.cr_verified_at, null, 'verified although the registered name belongs to another business');
  assert.equal(row.cr_legal_name, 'ورشة السباكة السريعة', 'the real owner’s legal name was written on the impostor');
  assert.equal(res.body.result.reason, 'name_mismatch');

  // الاسم يطابق: إعادة الفحص توثّق كالعادة
  await ctx.sql`UPDATE companies SET cr_legal_name = 'مؤسسة البرودة المثالية للمقاولات' WHERE id = ${c.id}`;
  assert.equal((await admin.post(`/api/admin/companies/${c.id}/recheck-cr`)).status, 200);
  [row] = await ctx.sql`SELECT cr_verified_at, cr_verify_method FROM companies WHERE id = ${c.id}`;
  assert.ok(row.cr_verified_at);
  assert.equal(row.cr_verify_method, 'wathq');
});

test('an assistant without the finance scope does not see this month’s income on the dashboard', async () => {
  const helper = await createAdmin(ctx);
  await ctx.sql`UPDATE users SET admin_scopes = '{content}' WHERE email = ${helper.email}`;
  const stats = await helper.get('/api/admin/stats');
  assert.equal(stats.status, 200);
  assert.equal('revenueMonth' in stats.body.totals, false);
  assert.equal('revenueMonthHalalas' in stats.body.totals, false);
  assert.equal(typeof (await admin.get('/api/admin/stats')).body.totals.revenueMonth, 'number');
  // مسارات بشرطة مكررة أو حروف كبيرة ما تتجاوز الصلاحيات
  for (const path of ['/api/admin//users', '/api/admin/Users', '/api/admin/stats/../users', '/api/admin/%75sers']) {
    assert.notEqual((await helper.get(path)).status, 200, path);
  }
});
