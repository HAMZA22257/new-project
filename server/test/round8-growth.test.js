// الجولة 8 — نمو الشركات: تجربة Pro مجانية، برنامج الدعوة، أكواد الخصم، الـ QR، وويدجت موقع الشركة
import { test, before, after } from 'node:test';
import { setup, assert, createAdmin, verifiedCompany, registerVerified, makeImage, makePdf, uniqueCr } from './helpers.js';

let ctx;
let admin;

before(async () => {
  ctx = await setup();
  admin = await createAdmin(ctx);
  // التجربة مقفلة افتراضيًا في الاختبارات — نفعّلها هنا
  assert.equal((await admin.put('/api/admin/billing/growth', { trialDays: 14, referralDays: 30, referralMaxPerYear: 12 })).status, 200);
});
after(async () => {
  await ctx.close();
});

/** نفس verifiedCompany بس مع كود دعوة وقت الإنشاء */
async function companyWithReferral(code, name) {
  const owner = await registerVerified(ctx, { accountType: 'company', name: 'مالك مدعو' });
  const catalog = (await owner.get('/api/catalog')).body;
  const city = catalog.cities.find((c) => c.slug === 'riyadh');
  const created = await owner.post('/api/company', { crNumber: uniqueCr(), name, cityId: city.id, phone: '0551234567', referralCode: code });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const id = created.body.company.id;
  await owner.patch('/api/company', { description: 'نقدم خدمات صيانة وتركيب وتنظيف المكيفات بجميع أنواعها بخبرة طويلة وضمان على العمل.' });
  await owner.upload('/api/company/logo', 'logo', await makeImage());
  await owner.upload('/api/company/documents', 'file', makePdf());
  const service = catalog.categories.flatMap((c) => c.services).find((s) => s.slug === 'ac');
  await owner.post('/api/company/offerings', { serviceId: service.id, title: 'تنظيف مكيف', prices: [{ priceType: 'from', min: 120 }] });
  assert.equal((await owner.post('/api/company/submit')).status, 200);
  const docs = (await admin.get(`/api/admin/companies/${id}`)).body.documents;
  await admin.post(`/api/admin/companies/${id}/documents/${docs[0].id}`, { action: 'accept' });
  assert.equal((await admin.post(`/api/admin/companies/${id}/status`, { action: 'approve' })).status, 200);
  return { owner, id };
}

const billing = async (owner) => (await owner.get('/api/company/billing')).body.billing;

test('every newly verified company gets a 14-day Pro trial, once', async () => {
  const co = await verifiedCompany(ctx, admin, { name: 'مؤسسة التجربة للتكييف' });
  const b = await billing(co.owner);
  assert.equal(b.plan, 'pro');
  const days = Math.round((Date.parse(b.expiresAt) - Date.now()) / 86_400_000);
  assert.ok(days >= 13 && days <= 14, String(days));
  const notes = (await co.owner.get('/api/me/notifications')).body.notifications;
  assert.ok(notes.some((n) => n.type === 'trial_started' && n.data.days === 14));
  // تعليق ورجوع: ما تنعطى تجربة ثانية
  await admin.post(`/api/admin/companies/${co.companyId}/status`, { action: 'suspend', reason: 'اختبار' });
  await admin.post(`/api/admin/companies/${co.companyId}/status`, { action: 'reinstate' });
  const payments = (await co.owner.get('/api/company/billing')).body.payments;
  assert.equal(payments.filter((p) => p.provider === 'manual').length, 1);
});

test('referral: both companies get 30 days of Pro once the invited one is verified', async () => {
  const host = await verifiedCompany(ctx, admin, { name: 'مؤسسة الداعي للتكييف' });
  const g = (await host.owner.get('/api/company/growth')).body;
  assert.match(g.referral.code, /^[A-Z0-9]{8}$/);
  assert.match(g.referral.link, /\/business\?ref=/);
  const before = Date.parse((await billing(host.owner)).expiresAt);

  const guest = await companyWithReferral(g.referral.code, 'مؤسسة المدعو للتكييف');
  const after = Date.parse((await billing(host.owner)).expiresAt);
  assert.ok(after - before >= 29 * 86_400_000, 'the inviter got 30 more days');
  const guestDays = Math.round((Date.parse((await billing(guest.owner)).expiresAt) - Date.now()) / 86_400_000);
  assert.ok(guestDays >= 43 && guestDays <= 44, `trial + referral: ${guestDays}`);
  assert.equal((await host.owner.get('/api/company/growth')).body.referral.rewarded, 1);
  assert.ok((await host.owner.get('/api/me/notifications')).body.notifications.some((n) => n.type === 'referral_reward' && n.data.side === 'referrer'));
  // كود غلط: ما يصير شي
  await companyWithReferral('NOPE1234', 'مؤسسة بدون دعوة للتكييف');
});

test('coupons: admin creates them; 100% activates Pro right away, partial discounts apply to the transfer amount, once per company', async () => {
  const plans = (await ctx.client().get('/api/plans')).body.plans;
  const monthly = plans.find((p) => p.code === 'pro_monthly');
  assert.equal((await admin.post('/api/admin/coupons', { code: 'free-month', percentOff: 100, planCodes: ['pro_monthly'], maxUses: 5 })).status, 201);
  assert.equal((await admin.post('/api/admin/coupons', { code: 'HALF', percentOff: 50 })).status, 201);
  assert.equal((await admin.post('/api/admin/coupons', { code: 'BAD', percentOff: 10, amountOff: 5 })).status, 422);
  assert.equal((await admin.post('/api/admin/coupons', { code: 'OLD', amountOff: 20, expiresAt: '2020-01-01' })).status, 201);

  const co = await verifiedCompany(ctx, admin, { name: 'مؤسسة الكوبون للتكييف' });
  // نجهّز الحساب البنكي للتحويل
  await admin.put('/api/admin/billing/bank', { enabled: true, bankName: 'بنك الاختبار', beneficiary: 'فزعة', iban: 'SA0380000000608010167519' });

  let res = await co.owner.post('/api/company/billing/coupon', { planCode: 'pro_monthly', code: 'half' });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.final, monthly.price / 2);
  assert.equal((await co.owner.post('/api/company/billing/coupon', { planCode: 'pro_monthly', code: 'OLD' })).body.error.fields.couponCode, 'coupon_expired');
  assert.equal((await co.owner.post('/api/company/billing/coupon', { planCode: 'pro_yearly', code: 'FREE-MONTH' })).body.error.fields.couponCode, 'coupon_not_for_plan');

  res = await co.owner.post('/api/company/billing/bank-transfer', { planCode: 'pro_monthly', payerName: 'مؤسسة الكوبون', couponCode: 'HALF' });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const pending = (await co.owner.get('/api/company/billing')).body.payments.find((p) => p.ref === res.body.ref);
  assert.equal(pending.amount, monthly.price / 2);
  assert.equal(pending.discount, monthly.price / 2);
  await co.owner.post(`/api/company/billing/bank-transfer/${res.body.ref}/cancel`);

  const before = Date.parse((await billing(co.owner)).expiresAt);
  res = await co.owner.post('/api/company/billing/checkout', { planCode: 'pro_monthly', couponCode: 'FREE-MONTH' });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.activated, true);
  assert.ok(Date.parse((await billing(co.owner)).expiresAt) - before >= 29 * 86_400_000);
  const again = await co.owner.post('/api/company/billing/checkout', { planCode: 'pro_monthly', couponCode: 'FREE-MONTH' });
  assert.equal(again.body.error.fields.couponCode, 'coupon_already_used');
  const list = (await admin.get('/api/admin/coupons')).body.coupons;
  assert.equal(list.find((c) => c.code === 'FREE-MONTH').usedCount, 1);
});

test('coupons: parallel checkouts with a single-use code activate once, and pending transfers count against max uses', async () => {
  assert.equal((await admin.post('/api/admin/coupons', { code: 'RACE-FREE', percentOff: 100, planCodes: ['pro_monthly'], maxUses: 1 })).status, 201);
  const a = await verifiedCompany(ctx, admin, { name: 'مؤسسة السباق للتكييف' });
  const results = await Promise.all([1, 2, 3, 4, 5].map(() => a.owner.post('/api/company/billing/checkout', { planCode: 'pro_monthly', couponCode: 'RACE-FREE' })));
  assert.equal(results.filter((r) => r.status === 200).length, 1, JSON.stringify(results.map((r) => [r.status, r.body?.error?.fields])));
  const paid = (await ctx.sql`SELECT count(*)::int AS n FROM payments WHERE company_id = ${a.companyId} AND status = 'paid' AND coupon_id IS NOT NULL`)[0].n;
  assert.equal(paid, 1, 'one activation, not one per request');

  // كود بحد استخدام واحد: تحويل معلّق من شركة يحجز الاستخدام، فشركة ثانية ما تاخذه
  assert.equal((await admin.post('/api/admin/coupons', { code: 'ONE-HALF', percentOff: 50, maxUses: 1 })).status, 201);
  await admin.put('/api/admin/billing/bank', { enabled: true, bankName: 'بنك الاختبار', beneficiary: 'فزعة', iban: 'SA0380000000608010167519' });
  const b = await verifiedCompany(ctx, admin, { name: 'مؤسسة الحجز الأولى للتكييف' });
  const c = await verifiedCompany(ctx, admin, { name: 'مؤسسة الحجز الثانية للتكييف' });
  const first = await b.owner.post('/api/company/billing/bank-transfer', { planCode: 'pro_monthly', payerName: 'الأولى', couponCode: 'ONE-HALF' });
  assert.equal(first.status, 201, JSON.stringify(first.body));
  const second = await c.owner.post('/api/company/billing/bank-transfer', { planCode: 'pro_monthly', payerName: 'الثانية', couponCode: 'ONE-HALF' });
  assert.equal(second.body.error?.fields?.couponCode, 'coupon_used_up', JSON.stringify(second.body));
});

test('QR code and website widget: printable SVG, a frame-able card, and both visits counted', async () => {
  const co = await verifiedCompany(ctx, admin, { name: 'مؤسسة الويدجت للتكييف' });
  const qr = await co.owner.request('GET', '/api/company/qr.svg');
  assert.equal(qr.status, 200);
  assert.match(qr.headers.get('content-type'), /image\/svg\+xml/);
  assert.match(qr.buffer.toString('utf8'), /<svg/);

  const widget = await ctx.client().request('GET', `/embed/company/${co.slug}`);
  assert.equal(widget.status, 200);
  const html = widget.buffer.toString('utf8');
  assert.match(html, /مؤسسة الويدجت للتكييف/);
  assert.match(html, /اطلب على فزعة/);
  assert.match(html, /src=widget/);
  assert.doesNotMatch(html, /<script/);
  assert.match(widget.headers.get('content-security-policy'), /frame-ancestors \*/);
  assert.equal(widget.headers.get('x-frame-options'), null);
  assert.equal((await ctx.client().request('GET', '/embed/company/nope-nope')).status, 404);
  // اسم فيه وسوم HTML ما ينفّذ
  await ctx.sql`UPDATE companies SET name = ${'<img src=x onerror=alert(1)>'} WHERE id = ${co.companyId}`;
  const escaped = (await ctx.client().request('GET', `/embed/company/${co.slug}`)).buffer.toString('utf8');
  assert.doesNotMatch(escaped, /<img src=x/);
  const g = (await co.owner.get('/api/company/growth')).body;
  assert.equal(g.stats.widget, 1);
  assert.match(g.embedUrl, /\/embed\/company\//);
});
