// تسجيل الشركات ومسار التحقق: مسودة ← مرسلة ← قيد المراجعة ← موثقة / مرفوضة / معلقة + أمان رفع الملفات
import { test, before, after } from 'node:test';
import { setup, assert, registerVerified, createAdmin, makeImage, makePdf, uniqueCr, verifiedCompany } from './helpers.js';

let ctx;
let admin;
let catalog;
before(async () => {
  ctx = await setup();
  admin = await createAdmin(ctx);
  catalog = (await ctx.client().get('/api/catalog')).body;
});
after(() => ctx.close());

const riyadh = () => catalog.cities.find((c) => c.slug === 'riyadh');
const acService = () => catalog.categories.flatMap((c) => c.services).find((s) => s.slug === 'ac');

async function draftCompany() {
  const owner = await registerVerified(ctx, { accountType: 'company' });
  const res = await owner.post('/api/company', { crNumber: uniqueCr(), name: 'مؤسسة الإتقان', cityId: riyadh().id, phone: '0551112222' });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return { owner, id: res.body.company.id, company: res.body.company };
}

test('catalog has the required categories (database-driven)', () => {
  const slugs = catalog.categories.map((c) => c.slug);
  for (const s of ['home', 'cars', 'construction', 'tech', 'maintenance', 'cleaning', 'other']) assert.ok(slugs.includes(s), s);
  assert.ok(riyadh().areas.length > 10, 'Riyadh districts are present');
});

test('a new company starts as a draft, is NOT public, and CR is not claimed as verified', async () => {
  const { owner, company } = await draftCompany();
  assert.equal(company.status, 'draft');
  assert.equal(company.crVerified, false, 'without Wathq the CR is not verified automatically');
  assert.equal((await ctx.client().get(`/api/companies/${company.slug}`)).status, 404, 'hidden from the public');
  assert.equal((await owner.get(`/api/companies/${company.slug}`)).status, 200, 'owner can preview');
  const search = await ctx.client().get('/api/search');
  assert.ok(!search.body.results.some((r) => r.id === company.id));
});

test('duplicate CR numbers are rejected; CR must be 10 digits', async () => {
  const { company } = await draftCompany();
  const other = await registerVerified(ctx, { accountType: 'company' });
  const dup = await other.post('/api/company', { crNumber: company.crNumber, name: 'أخرى', cityId: riyadh().id, phone: '0551112223' });
  assert.equal(dup.status, 409);
  const bad = await other.post('/api/company', { crNumber: '12345', name: 'أخرى', cityId: riyadh().id, phone: '0551112223' });
  assert.equal(bad.status, 422);
  assert.equal(bad.body.error.fields.crNumber, 'invalid_cr');
});

test('customers cannot create companies', async () => {
  const customer = await registerVerified(ctx);
  const res = await customer.post('/api/company', { crNumber: uniqueCr(), name: 'شركة', cityId: riyadh().id, phone: '0551112224' });
  assert.equal(res.status, 403);
});

test('submit is blocked until the profile is complete (CR document, logo, services, description...)', async () => {
  const { owner } = await draftCompany();
  const res = await owner.post('/api/company/submit');
  assert.equal(res.status, 422);
  assert.equal(res.body.error.code, 'profile_incomplete');
  for (const k of ['crDocument', 'logo', 'offerings', 'description']) assert.ok(res.body.error.missing.includes(k), k);
});

test('uploads: disguised executables, scripted PDFs, and oversized files are rejected', async () => {
  const { owner } = await draftCompany();
  const exe = { buffer: Buffer.concat([Buffer.from('MZ'), Buffer.alloc(2000, 1)]), type: 'image/png', name: 'logo.png' };
  assert.equal((await owner.upload('/api/company/logo', 'logo', exe)).status, 400, 'fake PNG (PE header)');
  const exeDoc = { buffer: Buffer.concat([Buffer.from('MZ'), Buffer.alloc(2000, 1)]), type: 'application/pdf', name: 'cr.pdf' };
  assert.equal((await owner.upload('/api/company/documents', 'file', exeDoc)).status, 400, 'fake PDF');
  const js = makePdf('/OpenAction << /S /JavaScript /JS (app.alert(1)) >>');
  const jsRes = await owner.upload('/api/company/documents', 'file', js);
  assert.equal(jsRes.status, 400);
  assert.equal(jsRes.body.error.code, 'unsafe_document');
  const obfuscated = makePdf('/OpenAction << /S /J#61vaScript >>');
  assert.equal((await owner.upload('/api/company/documents', 'file', obfuscated)).status, 400, 'hex-escaped /JavaScript');
  const html = { buffer: Buffer.from('<script>alert(1)</script>'), type: 'text/html', name: 'x.html' };
  assert.equal((await owner.upload('/api/company/documents', 'file', html)).status, 400, 'wrong MIME');
  const big = { buffer: Buffer.alloc(11 * 1024 * 1024, 1), type: 'application/pdf', name: 'big.pdf' };
  assert.equal((await owner.upload('/api/company/documents', 'file', big)).status, 413);
});

test('images are re-encoded to WebP with metadata stripped; private documents are never public', async () => {
  const { owner, id } = await draftCompany();
  const sharp = (await import('sharp')).default;
  const withExif = await sharp({ create: { width: 80, height: 60, channels: 3, background: '#336699' } })
    .jpeg()
    .withExif({ IFD0: { Copyright: 'secret-location-data' } })
    .toBuffer();
  const res = await owner.upload('/api/company/logo', 'logo', { buffer: withExif, type: 'image/jpeg', name: 'l.jpg' });
  assert.equal(res.status, 200);
  assert.match(res.body.logo, /^\/uploads\/logos\/[a-f0-9]{32}\.webp$/);
  const file = await ctx.client().get(res.body.logo);
  assert.equal(file.status, 200);
  assert.equal(file.headers.get('content-type'), 'image/webp');
  assert.ok(!file.buffer.toString('latin1').includes('secret-location-data'), 'EXIF removed');

  assert.equal((await owner.upload('/api/company/documents', 'file', makePdf())).status, 201);
  const [doc] = await ctx.sql`SELECT * FROM commercial_documents WHERE company_id = ${id}`;
  assert.match(doc.storage_key, /^private\//);
  assert.equal(doc.scan_status, 'not_scanned', 'honest status when antivirus is not configured');
  const guess = `/uploads/${doc.storage_key.replace(/^private\//, '')}`;
  assert.equal((await ctx.client().get(guess)).status, 404, 'private folder is not served');
  for (const path of [`/uploads/../${doc.storage_key}`, `/uploads/..%2F${doc.storage_key.replaceAll('/', '%2F')}`, `/${doc.storage_key}`]) {
    const leak = await ctx.client().get(path);
    assert.ok(!(leak.buffer || Buffer.alloc(0)).toString('latin1').startsWith('%PDF'), `document leaked via ${path}`);
    assert.notEqual(leak.headers.get('content-type'), 'application/pdf');
  }
  // مالك آخر لا يستطيع تنزيل الوثيقة
  const stranger = await registerVerified(ctx, { accountType: 'company' });
  await stranger.post('/api/company', { crNumber: uniqueCr(), name: 'شركة غريبة', cityId: riyadh().id, phone: '0559998888' });
  assert.equal((await stranger.get(`/api/company/documents/${doc.id}`)).status, 404);
  const own = await owner.get(`/api/company/documents/${doc.id}`);
  assert.equal(own.status, 200);
  assert.match(own.headers.get('content-disposition'), /attachment/);
});

test('full verification workflow with history; approval requires a verified CR', async () => {
  const { owner, id } = await draftCompany();
  await owner.patch('/api/company', { description: 'مؤسسة متخصصة في صيانة وتنظيف المكيفات والتمديدات الكهربائية بخبرة عشر سنوات.' });
  await owner.upload('/api/company/logo', 'logo', await makeImage());
  await owner.upload('/api/company/documents', 'file', makePdf());
  await owner.post('/api/company/offerings', { serviceId: acService().id, title: 'غسيل مكيفات', prices: [{ priceType: 'range', min: 100, max: 200 }] });
  const submitted = await owner.post('/api/company/submit');
  assert.equal(submitted.status, 200);
  assert.equal(submitted.body.company.status, 'submitted');
  assert.equal((await owner.post('/api/company/submit')).status, 409, 'cannot submit twice');

  // اسم الشركة مقفل بعد الإرسال
  const rename = await owner.patch('/api/company', { name: 'اسم آخر' });
  assert.equal(rename.status, 422);

  assert.equal((await admin.post(`/api/admin/companies/${id}/status`, { action: 'start_review' })).status, 200);
  const early = await admin.post(`/api/admin/companies/${id}/status`, { action: 'approve' });
  assert.equal(early.status, 409);
  assert.equal(early.body.error.code, 'verification_incomplete');

  const detail = (await admin.get(`/api/admin/companies/${id}`)).body;
  assert.equal(detail.company.status, 'under_review');
  const docFile = await admin.get(`/api/admin/companies/${id}/documents/${detail.documents[0].id}`);
  assert.equal(docFile.status, 200, 'admin can review the private CR document');
  assert.equal((await admin.post(`/api/admin/companies/${id}/documents/${detail.documents[0].id}`, { action: 'accept' })).status, 200);
  assert.equal((await admin.post(`/api/admin/companies/${id}/status`, { action: 'approve' })).status, 200);

  const after = (await admin.get(`/api/admin/companies/${id}`)).body;
  assert.equal(after.company.status, 'verified');
  assert.equal(after.company.crVerified, true);
  assert.equal(after.company.crVerifyMethod, 'manual');
  const actions = after.verifications.map((v) => v.action);
  for (const a of ['created', 'document_uploaded', 'submit', 'start_review', 'document_accepted', 'approve']) assert.ok(actions.includes(a), a);

  const pub = await ctx.client().get(`/api/companies/${after.company.slug}`);
  assert.equal(pub.status, 200);
  assert.equal(pub.body.company.crVerified, true);
  assert.equal(pub.body.company.contactVerified, false, 'contact badge only after OTP/admin check');
  assert.equal(pub.body.pricesNote, 'final_price_may_vary');
  assert.equal(pub.body.company.status, undefined, 'internal status hidden from the public');

  // إشعار للمالك بالموافقة
  const notes = (await owner.get('/api/me/notifications')).body.notifications.map((n) => n.type);
  assert.ok(notes.includes('company_verified'));
});

test('reject requires a reason; rejected company can fix and resubmit; suspension hides it', async () => {
  const { owner, companyId, slug } = await verifiedCompany(ctx, admin, { name: 'شركة التعليق' });
  const noReason = await admin.post(`/api/admin/companies/${companyId}/status`, { action: 'suspend' });
  assert.equal(noReason.status, 422);
  assert.equal((await admin.post(`/api/admin/companies/${companyId}/status`, { action: 'suspend', reason: 'بلاغات متكررة' })).status, 200);
  assert.equal((await ctx.client().get(`/api/companies/${slug}`)).status, 404);
  const edit = await owner.patch('/api/company', { description: 'محاولة تعديل أثناء التعليق لا يجب أن تنجح أبدًا هنا.' });
  assert.equal(edit.status, 403);
  assert.equal((await admin.post(`/api/admin/companies/${companyId}/status`, { action: 'reinstate' })).status, 200);
  assert.equal((await ctx.client().get(`/api/companies/${slug}`)).status, 200);

  const { owner: o2, id } = await draftCompany();
  await o2.patch('/api/company', { description: 'وصف كامل للشركة يكفي لإكمال الملف وإرساله للمراجعة من الإدارة.' });
  await o2.upload('/api/company/logo', 'logo', await makeImage());
  await o2.upload('/api/company/documents', 'file', makePdf());
  await o2.post('/api/company/offerings', { serviceId: acService().id, title: 'تركيب', prices: [{ priceType: 'quote' }] });
  await o2.post('/api/company/submit');
  assert.equal((await admin.post(`/api/admin/companies/${id}/status`, { action: 'reject', reason: 'الوثيقة غير واضحة' })).status, 200);
  const me = (await o2.get('/api/company')).body.company;
  assert.equal(me.status, 'rejected');
  assert.equal(me.statusReason, 'الوثيقة غير واضحة');
  assert.equal((await o2.post('/api/company/submit')).status, 200, 'can resubmit after fixing');
});

test('contact verification via SMS OTP sets the Contact Verified badge', async () => {
  const { owner } = await draftCompany();
  const sent = await owner.post('/api/company/phone/send-code');
  assert.equal(sent.status, 200);
  // بدون واتساب تُستخدم الرسائل النصية؛ والواجهة تعرف بصدق أين ذهب الرمز
  assert.equal(sent.body.delivery, 'sms');
  const wrong = await owner.post('/api/company/phone/verify', { code: sent.body.devCode === '000000' ? '111111' : '000000' });
  assert.equal(wrong.status, 422);
  assert.equal((await owner.post('/api/company/phone/verify', { code: sent.body.devCode })).status, 200);
  assert.equal((await owner.get('/api/company')).body.company.contactVerified, true);
  // تغيير الرقم يلغي الشارة
  await owner.patch('/api/company', { phone: '0553334444' });
  assert.equal((await owner.get('/api/company')).body.company.contactVerified, false);
});

test('WhatsApp verification without any provider: the company messages the Fazaa number, the admin confirms the code', async () => {
  const { owner, id } = await draftCompany();
  // قبل أن يضبط المالك رقم واتساب الموقع: غير متاح
  assert.equal((await owner.get('/api/company')).body.integrations.whatsappInbound, false);
  assert.equal((await owner.post('/api/company/phone/whatsapp-request')).status, 503);

  const contact = (await admin.get('/api/admin/site')).body.contact;
  assert.equal((await admin.put('/api/admin/site/contact', { ...contact, whatsapp: '01012345678' })).status, 200);
  assert.equal((await owner.get('/api/company')).body.integrations.whatsappInbound, true);

  const req = await owner.post('/api/company/phone/whatsapp-request');
  assert.equal(req.status, 200, JSON.stringify(req.body));
  assert.match(req.body.code, /^\d{6}$/);
  assert.ok(req.body.whatsappUrl.startsWith('https://wa.me/201012345678?text='), 'local Egyptian number converted to international');
  const text = decodeURIComponent(req.body.whatsappUrl.split('?text=')[1]);
  assert.ok(text.includes(req.body.code) && text.includes('مؤسسة الإتقان'));
  assert.equal((await owner.get('/api/company')).body.company.contactRequest.pending, true);
  // الشركة لا تستطيع توثيق نفسها بالرمز الذي أُعطي لها — الإثبات هو وصول رسالتها لواتساب فزعة
  assert.equal((await owner.post('/api/company/phone/verify', { code: req.body.code })).status, 400);
  // الإدارة تُبلَّغ بالطلب
  const [note] = await ctx.sql`SELECT n.* FROM notifications n JOIN users u ON u.id = n.user_id WHERE u.role = 'admin' AND n.type = 'contact_whatsapp_request' ORDER BY n.id DESC LIMIT 1`;
  assert.equal(note.link, `/admin/companies/${id}`);
  // الإدارة: رمز خاطئ ← رفض، رمز صحيح ← توثيق
  assert.ok((await admin.get(`/api/admin/companies/${id}`)).body.company.contactRequest);
  const wrong = await admin.post(`/api/admin/companies/${id}/contact-whatsapp`, { code: req.body.code === '000000' ? '111111' : '000000' });
  assert.equal(wrong.status, 422);
  const [{ attempts }] = await ctx.sql`SELECT attempts FROM phone_otps WHERE company_id = ${id} AND channel = 'whatsapp_inbound'`;
  assert.equal(attempts, 1, 'wrong codes are counted (brute-force limit)');
  assert.equal((await owner.post(`/api/admin/companies/${id}/contact-whatsapp`, { code: req.body.code })).status, 403, 'companies cannot confirm');
  assert.equal((await admin.post(`/api/admin/companies/${id}/contact-whatsapp`, { code: req.body.code })).status, 200);
  const me = (await owner.get('/api/company')).body.company;
  assert.equal(me.contactVerified, true);
  assert.equal(me.contactRequest, null);
  assert.equal((await admin.post(`/api/admin/companies/${id}/contact-whatsapp`, { code: req.body.code })).status, 400, 'single use');
  const [ownerNote] = await ctx.sql`SELECT n.type FROM notifications n JOIN companies c ON c.owner_id = n.user_id WHERE c.id = ${id} AND n.type = 'contact_verified'`;
  assert.ok(ownerNote);
  // إعادة الإعداد كما كان حتى لا يتأثر باقي الاختبارات
  await admin.put('/api/admin/site/contact', contact);
});

test('a business account is only for the business: it cannot save companies like a customer', async () => {
  const { companyId } = await verifiedCompany(ctx, admin, { name: 'شركة للحفظ' });
  const { owner } = await draftCompany();
  const res = await owner.put(`/api/me/favorites/${companyId}`);
  assert.equal(res.status, 403);
  assert.equal(res.body.error.code, 'customers_only');
  const customer = await registerVerified(ctx);
  assert.equal((await customer.put(`/api/me/favorites/${companyId}`)).status, 204);
});

test('service areas accept only districts belonging to the chosen city', async () => {
  const { owner } = await draftCompany();
  const jeddah = catalog.cities.find((c) => c.slug === 'jeddah');
  const ok = await owner.put('/api/company/areas', { areas: [{ cityId: riyadh().id, areaIds: [riyadh().areas[0].id] }, { cityId: jeddah.id }] });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal(ok.body.company.serviceAreas.length, 2);
  const bad = await owner.put('/api/company/areas', { areas: [{ cityId: riyadh().id, areaIds: [jeddah.areas[0].id] }] });
  assert.equal(bad.status, 422);
});

test('offerings validate price rules and support multiple price lines', async () => {
  const { owner } = await draftCompany();
  const bad = await owner.post('/api/company/offerings', { serviceId: acService().id, title: 'خدمة', prices: [{ priceType: 'range', min: 300, max: 100 }] });
  assert.equal(bad.status, 422);
  const missing = await owner.post('/api/company/offerings', { serviceId: acService().id, title: 'خدمة', prices: [{ priceType: 'fixed' }] });
  assert.equal(missing.status, 422);
  const ok = await owner.post('/api/company/offerings', {
    serviceId: acService().id,
    title: 'تنظيف مكيفات',
    prices: [
      { label: 'سبليت', priceType: 'fixed', min: 120 },
      { label: 'شباك', priceType: 'from', min: 80 },
    ],
  });
  assert.equal(ok.status, 201);
  assert.equal(ok.body.offerings[0].prices.length, 2);
  const id = ok.body.offerings[0].id;
  // لا يمكن تعديل خدمة شركة أخرى
  const other = await draftCompany();
  const hijack = await other.owner.patch(`/api/company/offerings/${id}`, { serviceId: acService().id, title: 'مخترق', prices: [{ priceType: 'quote' }] });
  assert.equal(hijack.status, 404);
  assert.equal((await other.owner.del(`/api/company/offerings/${id}`)).status, 404);
});

test('phone codes stop at the site-wide daily limit, and the admin page shows Wathq use today', async () => {
  const { config } = await import('../src/config.js');
  const { owner } = await draftCompany();
  const saved = config.phoneCodesDailyLimit;
  config.phoneCodesDailyLimit = 0;
  const blocked = await owner.post('/api/company/phone/send-code').finally(() => (config.phoneCodesDailyLimit = saved));
  assert.equal(blocked.status, 429);
  assert.equal(blocked.body.error.code, 'otp_daily_limit');
  await ctx.sql`INSERT INTO wathq_usage (day, paid) VALUES (CURRENT_DATE, 3) ON CONFLICT (day) DO UPDATE SET paid = 3`;
  const { wathq } = (await admin.get('/api/admin/integrations')).body.integrations;
  assert.equal(wathq.usedToday, 3);
  assert.equal(wathq.usedToday * wathq.costSar, 15);
});
