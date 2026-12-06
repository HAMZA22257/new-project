// فحص الأمان (2026-11-16، دفعة 2): اسم السجل التجاري من واثق ما يكتب فوق اسم المستخدم (يفتح التوثيق على نفسه)،
// حذف الحساب يشيل رابط السجل وبيانات الدعم، عدّاد الزيارات ما يتضخم بتغيير User-Agent، ونفس الرقم ما يوصله رموز كثيرة.
import { test, before, after } from 'node:test';
import { setup, assert, createAdmin, verifiedCompany, registerVerified, uniqueCr } from './helpers.js';

let ctx;
before(async () => {
  ctx = await setup();
});
after(() => ctx.close());

test('a failed Wathq check never replaces the legal name the owner typed (so a recheck cannot match itself)', async () => {
  const admin = await createAdmin(ctx);
  const co = await verifiedCompany(ctx, admin, { name: 'مؤسسة الاسم' });
  const { saveCrResult } = await import('../src/services/crAuto.js');
  const typed = 'اسم كتبه المالك';
  await ctx.sql`UPDATE companies SET cr_legal_name = ${typed} WHERE id = ${co.companyId}`;
  const [{ cr_number }] = await ctx.sql`SELECT cr_number FROM companies WHERE id = ${co.companyId}`; // الحفظ مشروط بأن رقم السجل لم يتغيّر (الجزء ١٠)
  const wathq = { legalName: 'الاسم الحقيقي في واثق', status: 'active', activities: [] };
  await ctx.sql.begin((tx) => saveCrResult(tx, { id: co.companyId, cr_number }, { verified: false, cr: wathq }));
  assert.equal((await ctx.sql`SELECT cr_legal_name FROM companies WHERE id = ${co.companyId}`)[0].cr_legal_name, typed, 'still the typed name after a failed check');
  await ctx.sql.begin((tx) => saveCrResult(tx, { id: co.companyId, cr_number }, { verified: true, cr: wathq }));
  assert.equal((await ctx.sql`SELECT cr_legal_name FROM companies WHERE id = ${co.companyId}`)[0].cr_legal_name, wathq.legalName, 'a successful check records the registered name');
});

test('deleting the account removes the shared history link and scrubs the support tickets', async () => {
  const user = await registerVerified(ctx, { name: 'أبو سعد' });
  const id = (await user.get('/api/auth/me')).body.user.id;
  await ctx.sql`INSERT INTO history_shares (token, user_id, title) VALUES (${'a'.repeat(32)}, ${id}, 'سجل صيانتي')`;
  assert.equal((await user.post('/api/contact', { name: 'أبو سعد', email: user.email, phone: '0551234567', subject: 'استفسار عن الطلب', message: 'رقمي وعنواني في الرسالة دي' })).status, 201);
  const del = await user.del('/api/me', { password: 'Strong#Pass2026' });
  assert.equal(del.status, 204, JSON.stringify(del.body));
  assert.equal((await ctx.sql`SELECT COUNT(*)::int AS n FROM history_shares WHERE user_id = ${id}`)[0].n, 0, 'the public history link is gone');
  const [msg] = await ctx.sql`SELECT name, email, phone, message FROM contact_messages WHERE user_id = ${id}`;
  assert.equal(msg.email, 'deleted@deleted.invalid');
  assert.equal(msg.phone, null);
  assert.ok(!msg.message.includes('عنواني'), 'the text of the ticket is gone');
});

test('a script that changes its User-Agent on every call counts as one visitor per day', async () => {
  const admin = await createAdmin(ctx);
  const co = await verifiedCompany(ctx, admin, { name: 'مؤسسة الزيارات' });
  const guest = ctx.client();
  for (const ua of ['bot-1', 'bot-2', 'bot-3', 'bot-4']) {
    assert.equal((await guest.request('POST', `/api/companies/${co.slug}/events`, { body: { type: 'view' }, headers: { 'user-agent': ua } })).status, 204);
  }
  assert.equal((await ctx.sql`SELECT COUNT(*)::int AS n FROM company_events WHERE company_id = ${co.companyId} AND type = 'view'`)[0].n, 1);
});

test('one phone number receives only a few verification codes a day, whichever company types it', async () => {
  const { config } = await import('../src/config.js');
  const saved = config.phoneCodesPerNumber;
  config.phoneCodesPerNumber = 2;
  try {
    const draft = async () => {
      const owner = await registerVerified(ctx, { accountType: 'company', name: 'مالك مسودة' });
      const cities = (await owner.get('/api/catalog')).body.cities;
      const created = await owner.post('/api/company', { crNumber: uniqueCr(), name: 'شركة المسودة', cityId: cities[0].id, phone: '0559990000' });
      assert.equal(created.status, 201, JSON.stringify(created.body));
      return owner;
    };
    const [a, b, c] = [await draft(), await draft(), await draft()];
    assert.equal((await a.post('/api/company/phone/send-code')).status, 200);
    assert.equal((await b.post('/api/company/phone/send-code')).status, 200);
    const third = await c.post('/api/company/phone/send-code');
    assert.equal(third.status, 429);
    assert.equal(third.body.error.code, 'otp_number_limit');
  } finally {
    config.phoneCodesPerNumber = saved;
  }
});
