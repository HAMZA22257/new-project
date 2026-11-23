// التوثيق التلقائي بالسجل التجاري: رقم السجل + اسم المنشأة يُطابقان مع واثق (خادم وهمي محلي)،
// والشركة المطابقة تظهر للعملاء فور اكتمال ملفها بدون أي مراجعة أو رسالة للإدارة.
import { test, before, after } from 'node:test';
import http from 'node:http';
import { once } from 'node:events';
import { assert, setup, registerVerified, createAdmin, makeImage } from './helpers.js';

const REGISTRY = {
  7001111111: { crName: 'مؤسسة البرودة المثالية للمقاولات', status: { name: 'نشط', nameEn: 'Active' }, activities: [{ name: 'صيانة المكيفات' }] },
  7002222222: { crName: 'شركة الأمانة للصيانة', status: { name: 'منتهي', nameEn: 'Expired' } },
  7003333333: { crName: 'مؤسسة النخبة للكهرباء', status: { name: 'نشط', nameEn: 'Active' } },
};

let wathq;
let ctx;
let admin;
let paidCalls = 0;

before(async () => {
  wathq = http.createServer((req, res) => {
    const cr = req.url.match(/\/info\/(\d+)/)?.[1];
    paidCalls += 1;
    if (req.headers.apikey !== 'test-key') return res.writeHead(401).end();
    const row = REGISTRY[cr];
    if (!row) return res.writeHead(404).end();
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(row));
  });
  wathq.listen(0, '127.0.0.1');
  await once(wathq, 'listening');
  ctx = await setup({ WATHQ_API_KEY: 'test-key', WATHQ_BASE_URL: `http://127.0.0.1:${wathq.address().port}` });
  admin = await createAdmin(ctx);
});
after(async () => {
  wathq.close();
  await ctx.close();
});

async function completeProfile(owner) {
  const catalog = (await owner.get('/api/catalog')).body;
  const service = catalog.categories.flatMap((c) => c.services).find((s) => s.slug === 'ac');
  await owner.patch('/api/company', { description: 'نقدم خدمات صيانة وتركيب وتنظيف المكيفات بجميع أنواعها بخبرة طويلة وضمان على العمل.' });
  assert.equal((await owner.upload('/api/company/logo', 'logo', await makeImage())).status, 200);
  const off = await owner.post('/api/company/offerings', { serviceId: service.id, title: 'تنظيف مكيف سبليت', prices: [{ priceType: 'from', min: 150 }] });
  assert.equal(off.status, 201, JSON.stringify(off.body));
}

test('CR number + registered name match → verified on sign-up and live on submit, with no admin step', async () => {
  const owner = await registerVerified(ctx, { accountType: 'company', name: 'مالك' });
  const riyadh = (await owner.get('/api/catalog')).body.cities.find((c) => c.slug === 'riyadh');
  // اسم مختلف عن المسجّل: يُرفض بدون ما يكشف الاسم المسجّل (كان يكفي لانتحال سجل غيرك)
  // اسم مختلف عن المسجّل: يُرفض ويرجع الاسم المسجّل ليختاره صاحب المنشأة
  const wrong = await owner.post('/api/company/cr-lookup', { crNumber: '7001111111', legalName: 'ورشة الصقر' });
  assert.equal(wrong.status, 422);
  assert.equal(wrong.body.error.fields.legalName, 'cr_name_mismatch');
  assert.equal(wrong.body.error.registeredName, undefined); // الاسم المسجّل ما يُكشف

  // نفس الاسم بكتابة مختلفة (بدون "مؤسسة" وبتاء مربوطة مختلفة) يتطابق
  const ok = await owner.post('/api/company/cr-lookup', { crNumber: '7001111111', legalName: 'البروده المثاليه للمقاولات' });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal(ok.body.result.verified, true);

  // الاسم الظاهر للعملاء ممكن يكون الاسم التجاري المعروف
  const created = await owner.post('/api/company', { crNumber: '7001111111', legalName: 'مؤسسة البرودة المثالية للمقاولات', name: 'البرودة المثالية', cityId: riyadh.id, phone: '0551234567' });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.equal(created.body.company.crVerified, true);
  assert.equal(created.body.completeness.checks.crDocument, true, 'no CR document needed when the Ministry data matched');

  await completeProfile(owner);
  const submitted = await owner.post('/api/company/submit');
  assert.equal(submitted.status, 200, JSON.stringify(submitted.body));
  assert.equal(submitted.body.published, true);
  assert.equal(submitted.body.company.status, 'verified');

  // ظاهرة للعامة مباشرة
  const slug = submitted.body.company.slug;
  assert.equal((await ctx.client().get(`/api/companies/${slug}`)).status, 200);

  // ولا وصل للإدارة أي إشعار عن الشركة
  const notes = (await admin.get('/api/me/notifications')).body.notifications;
  assert.equal(notes.filter((n) => n.type === 'company_submitted').length, 0);
});

test('mismatched name, inactive or unknown CR is refused at sign-up', async () => {
  const owner = await registerVerified(ctx, { accountType: 'company', name: 'مالك' });
  const riyadh = (await owner.get('/api/catalog')).body.cities.find((c) => c.slug === 'riyadh');
  const base = { cityId: riyadh.id, phone: '0551234567' };

  const mismatch = await owner.post('/api/company', { ...base, crNumber: '7003333333', name: 'كهرباء الصقر' });
  assert.equal(mismatch.status, 422);
  assert.equal(mismatch.body.error.fields.name, 'cr_name_mismatch');

  const inactive = await owner.post('/api/company', { ...base, crNumber: '7002222222', name: 'شركة الأمانة للصيانة' });
  assert.equal(inactive.body.error.fields.crNumber, 'cr_inactive');

  const unknown = await owner.post('/api/company', { ...base, crNumber: '7009999999', name: 'أي اسم' });
  assert.equal(unknown.body.error.fields.crNumber, 'cr_not_found');

  // الاسم الرسمي مطابق → ينشأ موثّقًا
  const fine = await owner.post('/api/company', { ...base, crNumber: '7003333333', name: 'كهرباء النخبة' });
  assert.equal(fine.status, 201, JSON.stringify(fine.body));
  assert.equal(fine.body.company.crVerified, true);
});

test('the background check publishes waiting companies once their CR matches', async () => {
  const { runCrJobs } = await import('../src/services/crAuto.js');
  const owner = await registerVerified(ctx, { accountType: 'company', name: 'مالك' });
  const riyadh = (await owner.get('/api/catalog')).body.cities.find((c) => c.slug === 'riyadh');
  const created = await owner.post('/api/company', { crNumber: '7004444444', name: 'مؤسسة الواحة للتنظيف', cityId: riyadh.id, phone: '0551234567' });
  // رقم غير موجود الحين: ما ينشأ
  assert.equal(created.status, 422);

  // شركة وصلت وواثق متعطل (نحاكيها: موثّقة لاحقًا) — تنتظر ثم تُنشر تلقائيًا
  REGISTRY['7004444444'] = { crName: 'مؤسسة الواحة للتنظيف', status: { name: 'نشط' } };
  // الرقم غير الموجود ينعاد فحصه بعد ساعة (سجل جديد لسه ما وصل واثق)
  await ctx.sql`UPDATE wathq_lookups SET checked_at = now() - interval '61 minutes' WHERE cr_number = '7004444444'`;
  const again = await owner.post('/api/company', { crNumber: '7004444444', name: 'الواحة للتنظيف', cityId: riyadh.id, phone: '0551234567' });
  assert.equal(again.status, 201, JSON.stringify(again.body));
  await completeProfile(owner);
  // نرجّع الشركة لحالة "غير متحقق" كأن واثق كان متعطلًا وقت التسجيل
  await ctx.sql`UPDATE companies SET cr_verified_at = NULL, cr_verify_method = NULL WHERE id = ${again.body.company.id}`;
  const submitted = await owner.post('/api/company/submit');
  assert.equal(submitted.body.published, false);
  assert.equal(submitted.body.company.status, 'submitted');

  const result = await runCrJobs();
  assert.equal(result.published, 1, JSON.stringify(result));
  assert.equal((await owner.get('/api/company')).body.company.status, 'verified');
});

test('each CR number is paid once a day: a second try only re-checks the name, for free', async () => {
  const { matchCommercialRegistration } = await import('../src/services/crAuto.js');
  REGISTRY['7005555555'] = { crName: 'مؤسسة النخبة للسباكة', status: { name: 'نشط' } };
  const before = paidCalls;
  assert.equal((await matchCommercialRegistration('7005555555', ['ورشة أخرى'])).reason, 'name_mismatch');
  assert.equal((await matchCommercialRegistration('7005555555', ['مؤسسة النخبة للسباكة'])).verified, true);
  assert.equal(paidCalls, before + 1, 'one paid lookup for two tries');
  // رقم غير موجود: برضو ينحفظ، فتكرار نفس الرقم الغلط ما يكلف
  await matchCommercialRegistration('7009999991', ['أي اسم']);
  await matchCommercialRegistration('7009999991', ['أي اسم']);
  assert.equal(paidCalls, before + 2);
  // بعد يوم تنعاد المطابقة بنتيجة جديدة
  await ctx.sql`UPDATE wathq_lookups SET checked_at = now() - interval '25 hours' WHERE cr_number = '7005555555'`;
  await matchCommercialRegistration('7005555555', ['مؤسسة النخبة للسباكة']);
  assert.equal(paidCalls, before + 3);
});

test('the daily limit stops paid lookups, and companies simply wait for the next day', async () => {
  const { matchCommercialRegistration } = await import('../src/services/crAuto.js');
  const { config } = await import('../src/config.js');
  await ctx.sql`UPDATE wathq_usage SET paid = ${config.wathq.dailyLimit} WHERE day = CURRENT_DATE`;
  const before = paidCalls;
  const blocked = await matchCommercialRegistration('7009999992', ['أي اسم']);
  assert.equal(blocked.reason, 'unavailable');
  assert.equal(blocked.cr.reason, 'daily_limit');
  assert.equal(paidCalls, before, 'nothing was paid');
  // رقم محفوظ من قبل يشتغل حتى بعد الحد، لأنه مجاني
  assert.equal((await matchCommercialRegistration('7001111111', ['مؤسسة البرودة المثالية للمقاولات'])).verified, true);
  await ctx.sql`UPDATE wathq_usage SET paid = 0 WHERE day = CURRENT_DATE`;
  assert.notEqual((await matchCommercialRegistration('7009999992', ['أي اسم'])).reason, 'unavailable');
});

