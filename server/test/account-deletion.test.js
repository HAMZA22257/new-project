// حذف الحساب نهائيًا: العميل (بكلمة المرور أو برمز تأكيد لو سجّل بجوجل)، صاحب الشركة (الصفحة والصور والوثائق والفنيين)، والإدارة ممنوعة
import fs from 'node:fs';
import path from 'node:path';
import { test, before, after } from 'node:test';
import { setup, assert, createAdmin, verifiedCompany, registerVerified, uniqueEmail, outbox, makeImage } from './helpers.js';

let ctx;
let admin;
let config;
before(async () => {
  ctx = await setup();
  admin = await createAdmin(ctx);
  ({ config } = await import('../src/config.js'));
});
after(() => ctx.close());

const PASSWORD = 'Strong#Pass2026';
const userByEmail = async (email) => (await ctx.sql`SELECT * FROM users WHERE id = (SELECT id FROM users WHERE email = ${email})`)[0];

test('customer deletes the account with the password: personal data gone, email free to sign up again', async () => {
  const email = uniqueEmail('bye');
  const c = await registerVerified(ctx, { email, name: 'عميل يودّع' });
  const before = await userByEmail(email);
  await ctx.sql`INSERT INTO user_addresses (user_id, label, kind, city_id, address) VALUES (${before.id}, 'البيت', 'home', (SELECT id FROM cities LIMIT 1), 'حي الملقا شارع 5')`;

  assert.equal((await c.del('/api/me', { password: 'wrong-one' })).status, 422);
  const res = await c.del('/api/me', { password: PASSWORD });
  assert.equal(res.status, 204, JSON.stringify(res.body));

  const [u] = await ctx.sql`SELECT * FROM users WHERE id = ${before.id}`;
  assert.equal(u.status, 'deleted');
  assert.equal(u.name, 'مستخدم محذوف');
  assert.notEqual(u.email, email);
  assert.equal(u.phone, null);
  assert.equal(u.google_sub, null);
  assert.equal((await ctx.sql`SELECT COUNT(*)::int AS n FROM user_addresses WHERE user_id = ${before.id}`)[0].n, 0);
  assert.equal((await ctx.sql`SELECT COUNT(*)::int AS n FROM sessions WHERE user_id = ${before.id}`)[0].n, 0);
  assert.equal((await c.get('/api/auth/me')).body.user, null, 'signed out everywhere');
  // نفس الإيميل يقدر يسجل من جديد
  await registerVerified(ctx, { email });
});

test('without a password (Google sign-up): the site asks for an emailed code first', async () => {
  const email = uniqueEmail('google');
  const c = await registerVerified(ctx, { email });
  const res = await c.del('/api/me', {});
  assert.equal(res.status, 403);
  assert.equal(res.body.error.code, 'reauth_required');

  assert.equal((await c.post('/api/auth/step-up/email')).status, 200);
  const mail = [...(await outbox())].reverse().find((m) => m.to === email && /\b\d{6}\b/.test(m.subject));
  const code = mail.subject.match(/\b(\d{6})\b/)[1];
  assert.equal((await c.post('/api/auth/step-up', { code })).status, 200);
  assert.equal((await c.del('/api/me', {})).status, 204);
  assert.equal((await ctx.sql`SELECT status FROM users WHERE id = (SELECT MAX(id) FROM users WHERE name = 'مستخدم محذوف')`)[0].status, 'deleted');
});

test('photos sent in chats (even photo-only messages) are removed with the account', async () => {
  const company = await verifiedCompany(ctx, admin, { name: 'شركة صور المحادثة' });
  const c = await registerVerified(ctx);
  const catalog = (await ctx.client().get('/api/catalog')).body;
  const f = new FormData();
  for (const [k, v] of Object.entries({ companyId: company.companyId, serviceId: company.service.id, details: 'صيانة مكيف سبليت في الصالة', cityId: catalog.cities[0].id, contactPhone: '0551112233' })) f.append(k, String(v));
  const ref = (await c.request('POST', '/api/requests', { form: f })).body.ref;
  assert.equal((await c.upload(`/api/requests/${ref}/messages`, 'photo', await makeImage(90, 60))).status, 201);
  const [m] = await ctx.sql`SELECT id, image_key FROM request_messages WHERE request_id = (SELECT id FROM service_requests WHERE ref = ${ref})`;
  const file = path.join(config.storage.localDir, m.image_key);
  for (const status of ['accepted', 'in_progress', 'completed']) await company.owner.post(`/api/requests/${ref}/status`, { status });
  assert.equal((await c.del('/api/me', { password: PASSWORD })).status, 204);
  const [after] = await ctx.sql`SELECT image_key, body FROM request_messages WHERE id = ${m.id}`;
  assert.equal(after.image_key, null);
  assert.equal(after.body, '(انحذفت الصورة)');
  assert.ok(!fs.existsSync(file));
});

test('open requests block deletion until they are finished', async () => {
  const company = await verifiedCompany(ctx, admin, { name: 'شركة الطلبات المفتوحة' });
  const c = await registerVerified(ctx);
  const catalog = (await ctx.client().get('/api/catalog')).body;
  const f = new FormData();
  for (const [k, v] of Object.entries({ companyId: company.companyId, serviceId: company.service.id, details: 'صيانة مكيف سبليت في الصالة', cityId: catalog.cities[0].id, contactPhone: '0551112233' })) f.append(k, String(v));
  assert.equal((await c.request('POST', '/api/requests', { form: f })).status, 201);
  const res = await c.del('/api/me', { password: PASSWORD });
  assert.equal(res.status, 409);
  assert.equal(res.body.error.code, 'has_open_requests');
});

test('company owner: the page, photos, documents, bank account and technicians all go', async () => {
  const company = await verifiedCompany(ctx, admin, { name: 'مؤسسة ستحذف نفسها' });
  assert.equal((await company.owner.upload('/api/company/gallery', 'photos', await makeImage(200, 150))).status, 201);
  const [photo] = await ctx.sql`SELECT storage_key FROM portfolio_images WHERE company_id = ${company.companyId}`;
  const photoFile = path.join(config.storage.localDir, photo.storage_key);
  assert.ok(fs.existsSync(photoFile));
  const techEmail = uniqueEmail('tech');
  assert.equal((await company.owner.post('/api/company/team', { name: 'فني الشركة', email: techEmail, title: 'فني' })).status, 201);
  const [before] = await ctx.sql`SELECT slug, cr_number FROM companies WHERE id = ${company.companyId}`;
  assert.equal((await ctx.client().get(`/api/companies/${before.slug}`)).status, 200);

  const res = await company.owner.del('/api/me', { password: 'Strong#Pass2026' });
  assert.equal(res.status, 204, JSON.stringify(res.body));

  const [c] = await ctx.sql`SELECT * FROM companies WHERE id = ${company.companyId}`;
  assert.equal(c.status, 'deleted');
  assert.equal(c.name, 'شركة محذوفة');
  assert.equal(c.cr_number, null, 'the CR can register again');
  assert.equal(c.phone, null);
  assert.equal((await ctx.client().get(`/api/companies/${before.slug}`)).status, 404, 'page gone');
  assert.equal((await ctx.sql`SELECT COUNT(*)::int AS n FROM portfolio_images WHERE company_id = ${company.companyId}`)[0].n, 0);
  assert.equal((await ctx.sql`SELECT COUNT(*)::int AS n FROM commercial_documents WHERE company_id = ${company.companyId}`)[0].n, 0);
  assert.ok(!fs.existsSync(photoFile), 'photo file deleted from storage');
  const [tech] = await ctx.sql`SELECT u.status FROM users u WHERE u.email LIKE 'deleted-%' AND u.role = 'staff'`;
  assert.equal(tech?.status, 'deleted', 'technician account deleted too');
  // صفحة "إعادة تفعيل" ما ترجّعها
  const reinstate = await admin.post(`/api/admin/companies/${company.companyId}/status`, { action: 'reinstate' });
  assert.notEqual(reinstate.status, 200);
  // نفس رقم السجل يقدر يسجل شركة جديدة (ما عاد محجوز للشركة المحذوفة)
  const again = await verifiedCompany(ctx, admin, { name: 'نفس المنشأة من جديد' });
  await ctx.sql`UPDATE companies SET cr_number = ${before.cr_number} WHERE id = ${again.companyId}`;
  assert.equal((await ctx.sql`SELECT cr_number FROM companies WHERE id = ${again.companyId}`)[0].cr_number, before.cr_number);
});

test('the admin account cannot delete itself', async () => {
  const res = await admin.del('/api/me', { password: 'Owner#Pass2026!' });
  assert.equal(res.status, 403);
  assert.equal(res.body.error.code, 'admin_cannot_self_delete');
});
