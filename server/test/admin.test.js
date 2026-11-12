// لوحة الإدارة: الصلاحيات، CMS والمظهر، التصنيفات والأحياء، المستخدمون، الإشعارات الجماعية، الإحصائيات، سجل العمليات، التوثيق
import { test, before, after } from 'node:test';
import { setup, assert, createAdmin, registerVerified, verifiedCompany, makeImage, makePdf } from './helpers.js';

let ctx;
let admin;
before(async () => {
  ctx = await setup();
  admin = await createAdmin(ctx);
});
after(() => ctx.close());

test('every admin endpoint rejects guests (401), customers and companies (403)', async () => {
  const customer = await registerVerified(ctx);
  const company = await registerVerified(ctx, { accountType: 'company' });
  const endpoints = [
    ['GET', '/api/admin/stats'],
    ['GET', '/api/admin/users'],
    ['GET', '/api/admin/companies'],
    ['GET', '/api/admin/payments'],
    ['GET', '/api/admin/audit'],
    ['PUT', '/api/admin/site/theme'],
    ['POST', '/api/admin/categories'],
    ['POST', '/api/admin/notifications/broadcast'],
    ['POST', '/api/admin/companies/1/status'],
  ];
  for (const [method, url] of endpoints) {
    assert.equal((await ctx.client().request(method, url, { body: method === 'GET' ? undefined : {} })).status, 401, `${method} ${url} guest`);
    assert.equal((await customer.request(method, url, { body: method === 'GET' ? undefined : {} })).status, 403, `${method} ${url} customer`);
    assert.equal((await company.request(method, url, { body: method === 'GET' ? undefined : {} })).status, 403, `${method} ${url} company`);
  }
});

test('CMS: theme, hero content and homepage sections are stored in the DB and served publicly', async () => {
  const theme = await admin.put('/api/admin/site/theme', { preset: 'custom', brand: '#225E5A', pop: '#D9653B', sun: '#E3A33A', canvas: '#F8F5EE' });
  assert.equal(theme.status, 200);
  assert.equal(theme.body.theme.brand, '#225e5a');
  assert.equal((await admin.put('/api/admin/site/theme', { preset: 'custom', brand: 'red', pop: '#000000', sun: '#000000', canvas: '#ffffff' })).status, 422);

  const site = (await admin.get('/api/admin/site')).body;
  const content = { ...site.content, heroTitleAr: 'محتاج فني؟', heroHighlightEn: 'Let Fazaa handle the search.' };
  assert.equal((await admin.put('/api/admin/site/content', content)).status, 200);
  const sections = site.home.sections.map((s) => (s.key === 'how' ? { ...s, enabled: false } : s)).reverse();
  assert.equal((await admin.put('/api/admin/site/home', { sections, quickServices: ['ac', 'plumbing'] })).status, 200);
  const xss = await admin.put('/api/admin/site/announcement', { enabled: true, textAr: 'إعلان', textEn: 'News', tone: 'brand', link: 'javascript:alert(1)' });
  assert.equal(xss.status, 422, 'only internal paths or https links');
  // بيانات المنشأة النظامية في الفوتر: سجل 10 أرقام، رقم ضريبي 15 رقم يبدأ وينتهي بـ 3
  assert.equal((await admin.put('/api/admin/site/contact', { ...site.contact, vatNumber: '123' })).status, 422);
  assert.equal((await admin.put('/api/admin/site/contact', { ...site.contact, crNumber: '10100' })).status, 422);
  assert.equal((await admin.put('/api/admin/site/contact', { ...site.contact, legalName: 'شركة فزعة', crNumber: '1010123456', vatNumber: '300000000000003' })).status, 200);
  assert.equal((await ctx.client().get('/api/settings')).body.contact.crNumber, '1010123456');

  const pub = (await ctx.client().get('/api/settings')).body;
  assert.equal(pub.theme.brand, '#225e5a');
  assert.equal(pub.content.heroTitleAr, 'محتاج فني؟');
  assert.equal(pub.home.sections[0].key, sections[0].key);
  assert.equal(pub.home.sections.find((s) => s.key === 'how').enabled, false);
  assert.equal(pub.payments.enabled, false, 'no gateway configured in this test → honest flag');
  for (const secret of ['SMTP', 'secretKey', 'apiKey', 'password']) assert.ok(!JSON.stringify(pub).includes(secret), `no ${secret} in public settings`);
});

test('theme: a ready-made palette always serves its current colors; Arabic and English fonts are chosen separately', async () => {
  const site = (await admin.get('/api/admin/site')).body;
  assert.ok(site.latinFonts.jakarta && site.fonts.almarai, 'both font lists are offered');
  // ألوان قديمة محفوظة باسم مجموعة جاهزة ← تُستبدل بألوان المجموعة الحالية
  const saved = await admin.put('/api/admin/site/theme', { preset: 'fazaa', brand: '#111111', pop: '#222222', sun: '#333333', canvas: '#ffffff', font: 'tajawal', latinFont: 'inter' });
  assert.equal(saved.status, 200);
  const pub = (await ctx.client().get('/api/settings')).body.theme;
  assert.deepEqual(
    { brand: pub.brand, pop: pub.pop, sun: pub.sun, canvas: pub.canvas },
    { brand: site.presets.fazaa.brand, pop: site.presets.fazaa.pop, sun: site.presets.fazaa.sun, canvas: site.presets.fazaa.canvas }
  );
  assert.equal(pub.font, 'tajawal');
  assert.equal(pub.latinFont, 'inter');
  assert.equal((await admin.put('/api/admin/site/theme', { ...pub, latinFont: 'comic-sans' })).status, 422);
});

test('categories, services, cities and districts are editable and reflected in the public catalog', async () => {
  const cat = await admin.post('/api/admin/categories', { slug: 'pets', nameAr: 'الحيوانات الأليفة', nameEn: 'Pets', icon: 'paw-print', sortOrder: 9 });
  assert.equal(cat.status, 200);
  const svc = await admin.post('/api/admin/services', { categoryId: cat.body.id, slug: 'pet-grooming', nameAr: 'تجميل الحيوانات', nameEn: 'Pet grooming', icon: 'scissors', keywords: 'قطط كلاب' });
  assert.equal(svc.status, 200);
  assert.equal((await admin.post('/api/admin/services', { categoryId: cat.body.id, slug: 'pet-grooming', nameAr: 'مكرر', nameEn: 'Dup' })).status, 422);
  const catalog = (await ctx.client().get('/api/catalog')).body;
  assert.ok(catalog.categories.find((c) => c.slug === 'pets').services.some((s) => s.slug === 'pet-grooming'));

  const riyadh = catalog.cities.find((c) => c.slug === 'riyadh');
  const area = await admin.post(`/api/admin/cities/${riyadh.id}/areas`, { slug: 'qirawan', nameAr: 'القيروان', nameEn: 'Al Qirawan' });
  assert.equal(area.status, 200);
  const updated = (await ctx.client().get('/api/catalog')).body.cities.find((c) => c.slug === 'riyadh');
  assert.ok(updated.areas.some((a) => a.slug === 'qirawan'));

  // لا يمكن حذف تصنيف به خدمات أو خدمة مستخدمة
  assert.equal((await admin.del(`/api/admin/categories/${cat.body.id}`)).status, 409);
  assert.equal((await admin.patch(`/api/admin/categories/${cat.body.id}`, { slug: 'pets', nameAr: 'الحيوانات', nameEn: 'Pets', icon: 'paw-print', isActive: false })).status, 200);
  assert.ok(!(await ctx.client().get('/api/catalog')).body.categories.some((c) => c.slug === 'pets'), 'inactive category hidden');
});

test('users: list/search, suspend requires a reason, admin cannot suspend self', async () => {
  const email = `target.${Date.now()}@gmail.com`;
  await registerVerified(ctx, { email });
  const list = await admin.get(`/api/admin/users?q=${encodeURIComponent('target.')}`);
  assert.equal(list.body.users.length, 1);
  const id = list.body.users[0].id;
  assert.equal((await admin.post(`/api/admin/users/${id}/status`, { action: 'suspend' })).status, 422);
  const [me] = await ctx.sql`SELECT id FROM users WHERE email = ${admin.email}`;
  assert.equal((await admin.post(`/api/admin/users/${me.id}/status`, { action: 'suspend', reason: 'x' })).status, 403);
  const detail = await admin.get(`/api/admin/users/${id}`);
  assert.equal(detail.body.user.email, email);
  assert.equal(detail.body.user.password_hash, undefined, 'never expose password hashes');
  assert.ok(!JSON.stringify(detail.body).includes('$argon2'));
});

test('broadcast notification reaches the chosen audience', async () => {
  const customer = await registerVerified(ctx);
  const res = await admin.post('/api/admin/notifications/broadcast', {
    audience: 'customers',
    titleAr: 'تحديث جديد',
    titleEn: 'New update',
    bodyAr: 'أضفنا خدمات جديدة',
    bodyEn: 'We added new services',
    link: '/services',
  });
  assert.equal(res.status, 200);
  assert.ok(res.body.recipients >= 1);
  const notes = (await customer.get('/api/me/notifications')).body.notifications;
  assert.equal(notes[0].type, 'broadcast');
  assert.equal(notes[0].data.titleEn, 'New update');
  const bad = await admin.post('/api/admin/notifications/broadcast', { audience: 'all', titleAr: 'x', titleEn: 'x', bodyAr: '', bodyEn: '', link: 'https://evil.example' });
  assert.equal(bad.status, 422);
});

test('stats are real database counts and integrations report honest status', async () => {
  await verifiedCompany(ctx, admin, { name: 'شركة الإحصائيات' });
  const stats = (await admin.get('/api/admin/stats')).body;
  const [{ n: users }] = await ctx.sql`SELECT COUNT(*)::int AS n FROM users WHERE status <> 'deleted'`;
  const [{ n: verified }] = await ctx.sql`SELECT COUNT(*)::int AS n FROM companies WHERE status = 'verified'`;
  assert.equal(stats.totals.users, users);
  assert.equal(stats.totals.companiesVerified, verified);
  assert.equal(stats.series.users.length, 30);
  assert.equal(stats.integrations.payments.configured, false);
  assert.equal(stats.integrations.wathq.configured, false);
  assert.equal(stats.integrations.storage.ok, true);
  const wathq = await admin.post('/api/admin/integrations/wathq/test', { crNumber: '7001234567' });
  assert.equal(wathq.body.result.mode, 'manual', 'no fake government verification without an API key');
});

test('sensitive admin actions are written to the audit log', async () => {
  const logs = (await admin.get('/api/admin/audit')).body.logs.map((l) => l.action);
  for (const a of ['admin.site_updated', 'admin.category_created', 'admin.notification_broadcast', 'admin.company_approve', 'admin.document_accept']) {
    assert.ok(logs.includes(a), a);
  }
});

test('OpenAPI document is generated from the real routes (admins only)', async () => {
  assert.equal((await ctx.client().get('/api/docs/openapi.json')).status, 401, 'visitors cannot map the API');
  const doc = (await admin.get('/api/docs/openapi.json')).body;
  assert.equal(doc.openapi, '3.1.0');
  assert.ok(doc.paths['/api/search'].get);
  assert.match(doc.paths['/api/admin/companies/{id}/status'].post.description, /Roles: admin/);
  assert.ok(doc.paths['/api/company/offerings'].post.requestBody);
});

test('platform logo: admin uploads an image, it is served publicly and replaces the default; fake files and outside links are rejected', async () => {
  const customer = await registerVerified(ctx);
  assert.equal((await customer.upload('/api/admin/site/logo', 'logo', await makeImage(300, 120))).status, 403);
  assert.equal((await admin.upload('/api/admin/site/logo', 'logo', { ...makePdf(), type: 'image/png', name: 'logo.png' })).status, 400, 'a PDF renamed to .png is not an image');

  const up = await admin.upload('/api/admin/site/logo', 'logo', await makeImage(600, 240));
  assert.equal(up.status, 200, JSON.stringify(up.body));
  const logo = up.body.branding.logo;
  assert.match(logo, /^\/uploads\/branding\/[a-f0-9]{32}\.webp$/);
  assert.equal((await ctx.client().get('/api/settings')).body.branding.logo, logo);
  const file = await ctx.client().get(logo);
  assert.equal(file.status, 200);
  assert.equal(file.headers.get('content-type'), 'image/webp');

  // حفظ نصوص الهوية يحافظ على الشعار، ولا يقبل رابطًا خارجيًا بدل الملف المرفوع
  const branding = (await admin.get('/api/admin/site')).body.branding;
  assert.equal((await admin.put('/api/admin/site/branding', { ...branding, logoHasName: true })).status, 200);
  assert.equal((await ctx.client().get('/api/settings')).body.branding.logo, logo);
  assert.equal((await admin.put('/api/admin/site/branding', { ...branding, logo: 'https://evil.example/x.png' })).status, 422);

  // الرجوع للشعار الافتراضي يحذف الملف
  assert.equal((await admin.del('/api/admin/site/logo')).status, 200);
  assert.equal((await ctx.client().get('/api/settings')).body.branding.logo, '');
  assert.equal((await ctx.client().get(logo)).status, 404);
});

test('health and readiness endpoints', async () => {
  assert.equal((await ctx.client().get('/healthz')).body.ok, true);
  const ready = await ctx.client().get('/readyz');
  assert.equal(ready.status, 200);
  assert.equal(ready.body.db, 'up');
});
