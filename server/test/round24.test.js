// الجولة 24 (محاكاة هاكر): رابط الاستعادة القديم، رابط دعوة الفني، وحذف الأسئلة من مساعدي الإدارة
import { test, before, after } from 'node:test';
import { setup, assert, createAdmin, verifiedCompany, registerVerified, lastToken } from './helpers.js';

let ctx;
let admin;
let co;
before(async () => {
  ctx = await setup();
  admin = await createAdmin(ctx);
  co = await verifiedCompany(ctx, admin, { name: 'مؤسسة الجولة 24 للتكييف' });
});
after(() => ctx.close());

test('a reset link from before a password change stops working', async () => {
  const user = await registerVerified(ctx);
  await ctx.client().post('/api/auth/forgot-password', { email: user.email });
  const token = await lastToken(user.email, '/reset-password');
  const changed = await user.post('/api/auth/change-password', { currentPassword: 'Strong#Pass2026', newPassword: 'Another#Pass2026x' });
  assert.equal(changed.status, 200, JSON.stringify(changed.body));
  assert.equal((await ctx.client().post('/api/auth/reset-password', { token, password: 'Attacker#Pass2026' })).status, 400);
});

test('a company cannot get a password link for a member who proved their email with Google', async () => {
  const email = `tech.${Date.now()}@example.com`;
  assert.equal((await co.owner.post('/api/company/team', { name: 'فني الجولة', email })).status, 201);
  const [{ id }] = await ctx.sql`SELECT id FROM users WHERE email = ${email}`;
  assert.equal((await co.owner.post(`/api/company/team/${id}/invite`)).status, 200, 'not activated yet: the link can be sent again');
  await ctx.sql`UPDATE users SET google_sub = 'google-sub-of-the-technician' WHERE id = ${id}`;
  const refused = await co.owner.post(`/api/company/team/${id}/invite`);
  assert.equal(refused.status, 409);
  assert.equal(refused.body.error.code, 'member_uses_google');
});

test('only the moderation scope can hide other people’s questions', async () => {
  const customer = await registerVerified(ctx);
  const asked = await customer.post('/api/questions', { title: 'كم سعر تنظيف المكيف السبليت في الرياض؟', serviceId: co.service.id });
  assert.equal(asked.status, 201, JSON.stringify(asked.body));
  const url = `/api/questions/${asked.body.id ?? asked.body.question.id}`;
  const helper = async (scope) => {
    const c = await createAdmin(ctx);
    await ctx.sql`UPDATE users SET admin_scopes = ${[scope]} WHERE email = ${c.email}`;
    return c;
  };
  assert.equal((await (await helper('content')).del(url)).status, 403, 'a content helper cannot');
  assert.equal((await (await helper('moderation')).del(url)).status, 200, 'a moderator can');
});
