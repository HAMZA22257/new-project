// كاشف التحايل على منع الأرقام: إيموجي، حروف محشورة، أرقام بالكلام، أرقام أجنبية، حسابات بنكية، ورقم مقسوم على كذا رسالة — في القواعد وفي شات الماركت.
import { test, before, after } from 'node:test';
import { setup, assert, createAdmin, verifiedCompany, registerVerified, makeImage } from './helpers.js';
import { detectContactInfo, detectSplitContact } from '../src/lib/contactGuard.js';

test('evasions are caught and normal market talk still passes', () => {
  const blocked = [
    '0️⃣5️⃣5️⃣1️⃣2️⃣3️⃣4️⃣5️⃣6️⃣7️⃣',
    '0a5b5c1d2e3f4g5h6i7',
    '0😀5😀5😀1😀2😀3😀4😀5😀6😀7',
    'o5512345o7',
    '055x123x4567',
    '+20 10 1234 5678',
    '010 1234 5678',
    '0551 تفاح 234567',
    '0551234 ثم 567',
    'صفر خمسه خمسه ثم واحد ثم اثنين ثلاثه اربعه خمسه سته سبعه',
    'خمسة وخمسين مية وثلاثة وعشرين خمسة وأربعين سبعة وستين',
    'و ا ت س ا ب',
    'w.h.a.t.s.a.p.p',
    'واااتساب',
    'ابحث عن اسم المحل في قوقل',
    'تلقاني في قوقل ماب باسم مؤسسة النور',
    'يوزري ahmed_2030',
    'mysite دوت كوم',
    'رقم الحساب 6080 1016 7519 000',
    'eg12 0019 0005 0000 0000 2631 8000 2',
  ];
  for (const text of blocked) assert.equal(detectContactInfo(text).found, true, `should block: ${text}`);
  const allowed = [
    'in 20 days and so on we deliver 12 pieces',
    'عندي 500 واط و 600 واط',
    'زاوية 50x50x5 50x60x6 100x50',
    '10 كوم رمل',
    'ابي عشرين كيس وخمسين بلوكة',
    'البنك رفض العملية',
    'حسابي موثق في فزعة',
    'دور لي على مورد ثاني',
    'احسن اب في الدنيا',
    'الدور الثاني شقة 12 عمارة 4587 حي النرجس',
    'Order MO-20261205-8841 total 1500',
    'متى توصل؟ الساعة 5 ولا 6',
    'Fill the form. Click pay',
    'Order is done. Live tracking works',
    'حي النرجس، الرياض 13327 - 4587',
  ];
  for (const text of allowed) assert.equal(detectContactInfo(text).found, false, `should allow: ${text}`);
});

test('a number split over several messages is caught; separate prices are not', () => {
  assert.equal(detectSplitContact(['0551'], '234567').found, true);
  assert.equal(detectSplitContact(['05', '51', 'كمل', '23'], '4567').found, true, 'chit-chat between chunks does not reset');
  assert.equal(detectSplitContact(['551', '234'], '567').found, true);
  assert.equal(detectSplitContact(['صفر خمسة خمسة واحد'], 'اثنين ثلاثة اربعة خمسة ستة سبعة').found, true);
  assert.equal(detectSplitContact(['السعر 250', '500 كيس'], 'التسليم 15/12/2026').found, false);
  assert.equal(detectSplitContact(['250', '1200'], '3500').found, false);
  assert.equal(detectSplitContact(['0551'], 'تمام').found, false);
});

let ctx;
before(async () => {
  ctx = await setup();
});
after(() => ctx.close());

test('market chat: split number, pay-outside and repeated attempts (mute) are blocked', async () => {
  const admin = await createAdmin(ctx);
  const seller = await verifiedCompany(ctx, admin, { name: 'مؤسسة التحايل' });
  const buyer = await registerVerified(ctx, { name: 'مشتري التحايل' });
  const meta = (await ctx.client().get('/api/market/meta')).body;
  const catalog = (await ctx.client().get('/api/catalog')).body;
  const created = await seller.owner.post('/api/market/seller/listings', {
    categoryId: meta.categories.flatMap((c) => [c, ...c.children]).find((c) => c.slug === 'steel').id,
    title: 'حديد تسليح فائض مقاس 12 ملم',
    material: 'حديد تسليح',
    description: 'فائض من مشروع إنشائي، حديد تسليح مقاس 12 ملم بحالة ممتازة ومخزن في مستودع مغطى.',
    condition: 'new',
    unit: 'ton',
    quantity: 20,
    minOrderQty: 2,
    unitPrice: 500,
    cityId: catalog.cities.find((c) => c.slug === 'riyadh').id,
    priceNegotiable: false,
    vatIncluded: true,
    pickupAvailable: true,
    deliveryAvailable: false,
    pickupAddress: 'المنطقة الصناعية الثانية، مستودع 14',
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const listingId = created.body.listing.id;
  assert.equal((await seller.owner.upload(`/api/market/seller/listings/${listingId}/images`, 'photos', await makeImage())).status, 201);
  assert.equal((await seller.owner.post(`/api/market/seller/listings/${listingId}/submit`)).status, 200);
  await admin.post(`/api/admin/market/listings/${listingId}/moderate`, { action: 'approve' });
  const first = await buyer.post(`/api/market/listings/${listingId}/messages`, { body: 'السلام عليكم، الكمية متاحة؟' });
  assert.equal(first.status, 201, JSON.stringify(first.body));
  const thread = { id: first.body.threadId };
  const send = (who, body) => who.post(`/api/market/threads/${thread.id}/messages`, { body });

  assert.equal((await send(buyer, '0551')).status, 201);
  assert.equal((await send(buyer, '234567')).body.error.code, 'contact_info_blocked', 'second half of a split number');
  assert.equal((await send(seller.owner, 'حوّل لي العربون على حسابي')).body.error.code, 'pay_outside_blocked');
  assert.equal((await send(seller.owner, 'حوّل لي على حسابي مو حساب فزعة')).body.error.code, 'pay_outside_blocked', 'naming Fazaa does not unlock it');
  const warns = await ctx.sql`SELECT 1 FROM market_messages WHERE thread_id = ${thread.id} AND sender_side = 'system' AND body = 'scam_warning'`;
  assert.equal(warns.length, 1, 'the other side sees one warning');
  assert.equal((await send(seller.owner, 'السعر 5 ريال للكيلو والتسليم بكرة')).status, 201, 'normal talk passes');

  for (const body of ['0️⃣5️⃣5️⃣1️⃣2️⃣3️⃣4️⃣5️⃣6️⃣7️⃣', 'و ا ت س ا ب', 'o5512345o7', '+20 10 1234 5678']) {
    assert.equal((await send(buyer, body)).body.error.code, 'contact_info_blocked', body);
  }
  const muted = await send(buyer, 'طيب متى التسليم؟');
  assert.equal(muted.status, 429);
  assert.equal(muted.body.error.code, 'chat_muted', 'five attempts in a day pause the chat for 24 hours');
});

test('company texts shown to customers (description, reply templates, gallery captions) refuse contact details', async () => {
  const admin = await createAdmin(ctx);
  const co = await verifiedCompany(ctx, admin, { name: 'مؤسسة النصوص' });
  const bad = await co.owner.patch('/api/company', { description: 'أفضل خدمة تكييف — كلمنا واتساب 0551234567' });
  assert.equal(bad.status, 422);
  assert.equal(bad.body.error.fields.description, 'contact_info');
  assert.equal((await co.owner.patch('/api/company', { description: 'خبرة 15 سنة في صيانة المكيفات، سجل تجاري 1010123456' })).status, 200, 'CR number in the description is fine');
  const reply = await co.owner.post('/api/company/replies', { title: 'ترحيب', body: 'حياك الله، راسلني على سناب abc_123' });
  assert.equal(reply.status, 422);
  assert.equal(reply.body.error.fields.body, 'contact_info');
  assert.equal((await co.owner.post('/api/company/replies', { title: 'ترحيب', body: 'حياك الله، نوصلك خلال ساعة بإذن الله' })).status, 201);
});

test('a company name cannot pretend to be Fazaa, and one account cannot burn the daily photo-check budget', async () => {
  const admin = await createAdmin(ctx);
  const co = await verifiedCompany(ctx, admin, { name: 'مؤسسة الدعم الحديث' });
  for (const name of ['فزعة للصيانة', 'Fazaa Official', 'فـزعـة السباكة']) {
    const bad = await co.owner.patch('/api/company', { name });
    assert.equal(bad.status, 422, name);
    assert.equal(bad.body.error.fields.name, 'reserved_name', name);
  }
  const { screenChatPhoto, MEDIA_PER_DAY } = await import('../src/services/chatGuard.js');
  const me = { id: 987654 }; // حساب ما رفع شي قبل (العدّاد بالمفتاح، بدون ربط بجدول المستخدمين)
  const clean = async () => null;
  for (let i = 0; i < MEDIA_PER_DAY; i++) await screenChatPhoto(Buffer.alloc(1), { check: clean, user: me.id });
  await assert.rejects(() => screenChatPhoto(Buffer.alloc(1), { check: clean, user: me.id }), (err) => err.status === 429 && err.code === 'media_daily_limit');
  assert.equal(await screenChatPhoto(Buffer.alloc(1), { check: clean }), 'ok', 'no user = no personal cap (internal callers)');
});
