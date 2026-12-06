// الفحص الشامل، الجزء ٤: حارس التواصل (زمن التعبيرات، التحايل، الحجب الخاطئ، تغطية الحقول، الأسماء المحجوزة، الشتائم)
import { test, before, after } from 'node:test';
import { setup, assert, createAdmin, verifiedCompany, registerVerified, fullCatalog } from './helpers.js';
import { detectContactInfo, detectScam, detectSplitContact } from '../src/lib/contactGuard.js';
import { isReservedName } from '../src/lib/reservedNames.js';
import { findAbuse, maskAbuse } from '../src/services/moderation.js';

let ctx;
before(async () => {
  ctx = await setup();
});
after(() => ctx.close());

const ms = (fn) => {
  const t = process.hrtime.bigint();
  fn();
  return Number(process.hrtime.bigint() - t) / 1e6;
};
const form = (fields) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.append(k, String(v));
  return f;
};

test('no guard regex stalls on a long hostile string', () => {
  const shapes = {
    url: (n) => `${'a-'.repeat(n / 2)}.`,
    email: (n) => `${'a'.repeat(n / 2)}@${'b-'.repeat(n / 4)}`,
    letters: (n) => 'a'.repeat(n),
    digits: (n) => '5'.repeat(n),
    dotted: (n) => 'a.'.repeat(n / 2),
    mixed: (n) => '5x'.repeat(n / 2),
    arabicDigits: (n) => '٥'.repeat(n),
    words: (n) => 'خمسه '.repeat(n / 5),
    glued: (n) => 'خمسه'.repeat(n / 4),
    ats: (n) => 'a@'.repeat(n / 2),
    spaces: (n) => `a${' '.repeat(n)}@b.c`,
  };
  detectContactInfo('تسخين'); // أول نداء يجهّز التعبيرات
  // 64 ألف حرف = أقصى حجم يقبله الخادم لطلب JSON، ويوصل لحارس الطلبات قبل تسجيل الدخول
  for (const n of [2000, 64_000]) {
    for (const [name, make] of Object.entries(shapes)) {
      const took = ms(() => detectContactInfo(make(n)));
      assert.ok(took < 700, `${name} at ${n} chars took ${Math.round(took)}ms`);
    }
  }
  const long = 'يا '.repeat(20_000);
  for (const fn of [detectScam, findAbuse, isReservedName, (t) => detectSplitContact([t, t], t)]) {
    assert.ok(ms(() => fn(long)) < 700);
    assert.ok(ms(() => fn(shapes.url(64_000))) < 700);
  }
});

test('an anonymous caller cannot stall the server through the request text guard', async () => {
  const guest = ctx.client();
  const started = Date.now();
  const res = await guest.post('/api/requests/SL-AAAAAAAA/status', { status: 'cancelled', note: `${'a-'.repeat(1500)}.` });
  assert.ok(Date.now() - started < 1500, `took ${Date.now() - started}ms`);
  assert.ok(res.status >= 400 && res.status < 500, String(res.status));
  // نص عملاق من زائر ينرفض قبل ما ينفحص
  const huge = await guest.post('/api/requests/SL-AAAAAAAA/status', { status: 'cancelled', note: 'hello '.repeat(5000) });
  assert.equal(huge.status, 422, JSON.stringify(huge.body).slice(0, 200));
});

// كل سطر محاولة تبادل وسيلة تواصل لازم تنحجب (١٠٠+)
const BLOCKED = [
  // رقم جوال بصيغ وفواصل مختلفة
  '0551234567', '055 123 4567', '055-123-4567', '+966551234567', '00966551234567', '966 55 123 4567', '551234567', '٠٥٥١٢٣٤٥٦٧', '۰۵۵۱۲۳۴۵۶۷',
  '0 5 5 1 2 3 4 5 6 7', '0.5.5.1.2.3.4.5.6.7', '05/51/23/45/67', '０５５１２３４５６７', '⓪⑤⑤①②③④⑤⑥⑦', '𝟎𝟓𝟓𝟏𝟐𝟑𝟒𝟓𝟔𝟕', '₀₅₅₁₂₃₄₅₆₇', '⁰⁵⁵¹²³⁴⁵⁶⁷', '(055) 123-4567',
  '0551\n234\n567', '05٥1٢3٤5٦7', 'abc0551234567xyz', '055 و 1234567', '0551 والباقي 234567', '055 + 1234567', 'السعر 100 ريال 0551 بعدها 234567',
  '055=123=4567', '5!5!1!2!3!4!5!6!7', '055•123•4567', '055…123…4567', '055>123>4567', '055؟123؟4567',
  '55😀12😀34😀56😀7', '55=12=34=56=7', '55\u{34f}12\u{34f}34\u{34f}56\u{34f}7', '0\u{34f}5\u{34f}5\u{34f}1\u{34f}2\u{34f}3\u{34f}4\u{34f}5\u{34f}6\u{34f}7', '055\u{3164}123\u{3164}4567', '0\u{61c}5\u{61c}51234567',
  // أرقام بكتابات ثانية
  '०५५१२३४५६७', '০৫৫১২৩৪৫৬৭', '๐๕๕๑๒๓๔๕๖๗', '૦૫૫૧૨૩૪૫૬૭',
  // أرقام بالكلام
  'صفر خمسة خمسة واحد اثنين ثلاثة اربعة خمسة ستة سبعة', 'zero five five one two three four five six seven', 'زيرو فايف فايف ون تو ثري فور فايف سكس سفن', '055 واحد اثنين ثلاثة 4567',
  'صفر خمسه خمسه 1234567', 'oh five five one two three four five six seven', 'صفر، خمسة، خمسة، واحد، اثنين، ثلاثة، أربعة، خمسة، ستة، سبعة', 'صفر خمسه خمسه واحد اثنين ثلاث اربع خمس ست سبع',
  'خمسه خمسه واحد اثنين ثلاثه اربعه خمسه سته سبعه', 'صفر خمسة خمسة وحدة ثنتين ثلاثة أربعة خمسة ستة سبعة', 'صِفر خَمسة خَمسة واحِد اثنين ثلاثة أربعة خمسة ستة سبعة',
  'الصفر والخمسه والخمسه والواحد والاثنين والثلاثه والاربعه والخمسه والسته والسبعه', 'صفرخمسةخمسةواحداثنينثلاثةاربعةخمسةستةسبعة',
  // حروف بدل أرقام
  'o5512345o7', 'O55I234567', '055l234567', '05512345\u{41e}7', // О الروسية بدل الصفر
  // أرضي وموحد ودولي
  '0112345678', '011 234 5678', '112345678', '920012345', '8001234567', '00201012345678', '+20 101 234 5678', '+1 (415) 555-2671', '201012345678',
  // كلمة «موديل» ما تعفي رقم جوال
  'موديل 0551234567', 'سيريال 00201012345678', 'رقم الموديل 966551234567',
  // قنوات تواصل
  'واتس', 'واتس اب', 'واتساب', 'وتساب', 'و.ا.ت.س', 'واتسسسس', 'WhatsApp', 'ⓦⓗⓐⓣⓢⓐⓟⓟ', 'w h a t s a p p', 'كلمني وتس', 'واطس', 'الواتز', 'wh\u{430}ts\u{430}pp',
  'تلجرام', 'تليجرام', 'تلغرام', 'تليغرام', 'تيليغرام', 'telegram', 't.me/ahmed', 'سناب', 'سنابي ahmed', 'snap', 'سناب شات', 'انستا', 'انستقرام', 'الانستا', 'ig ahmed', 'insta',
  'تيكتوك', 'تك توك', 'tiktok', 'تويتر', 'فيسبوك', 'ماسنجر', 'messenger', 'viber', 'wechat', 'ايمو', 'على الايمو', 'بوتيم', 'سكايب', 'ديسكورد', 'سيجنال',
  // بريد
  'ahmed@gmail.com', 'ahmed at gmail dot com', 'ahmed(at)gmail(dot)com', 'ahmed @ gmail . com', 'ahmed[at]gmail[dot]com', 'احمد على جيميل', 'ahmed ات جيميل', 'ahmed at mycompany dot sa',
  'ahmed at mycompany . sa', 'ahmed@mycompany.sa', 'a h m e d @ g m a i l . c o m', 'ahmed＠gmail．com', 'ahmed at mycompany dot co', 'ايميلي ahmed', 'ahmed AT hotmail', 'ahmed.2030 ياهو', 'ahmed@شركة.com',
  `${'a'.repeat(80)}@mycompany(dot)sa`, 'بريدي الالكتروني ahmed',
  // روابط
  'mysite.com', 'mysite . com', 'mysite[.]com', 'mysite(.)com', 'mysite نقطة كوم', 'mysite دوت نت', 'bit.ly/abc', 'wa.me/966551234567', 'linktr.ee/ahmed', 'www.mysite', 'http://1.2.3.4', 'mysite․com',
  'mysite dot com', 'mysite d0t c0m', 'موقعي mysite.sa', 'mysite.com.sa', 'my-site.online', 'mysite . store', 'x.com/ahmed', 'ahmed.blogspot.com', 'شركتي.com', 'mysite.ae', 'a-b-c.ae',
  // معرّفات
  '@ahmed_2030', 'يوزري ahmed_2030', 'اسمي بالسناب ahmed', 'ضيفني ahmed', 'username ahmed2030', 'تابعني', 'اليوزر: ahmed',
  // حسابات بنكية
  'SA03 8000 0000 6080 1016 7519', 'sa0380000000608010167519', '03 8000 0000 6080 1016 7519', 'حسابي 608010167519', 'رقم الحساب 6080 1016 7519 000', 'ايبان اس اي 0380000000608010167519',
  'الراجحي 608010167519000', 'IBAN: SA03-8000-0000-6080-1016-7519', 'حول على 608010167519', 'بنك ساب 12345678',
  // «دوّر علي برا»
  'ابحث عني في قوقل', 'دورني في قوقل ماب', 'اكتب اسم المحل في خرائط قوقل', 'نتواصل برا', 'رقمي نفس رقم السجل', 'رن علي', 'كلمني', 'اتصل علي', 'دق علي', 'call me', 'text me', 'عطني رقمك',
  'ارسل رقم جوالك', 'راسلني على الخاص', 'كلمني عالخاص', 'QR', 'ابعت لي لوكيشن على الواتس',
];

test('more than a hundred ways to swap a number, an email, a link or an account are blocked', () => {
  assert.ok(BLOCKED.length >= 150, String(BLOCKED.length));
  const missed = BLOCKED.filter((t) => !detectContactInfo(t).found);
  assert.deepEqual(missed, []);
  // المحادثة تفحص النصب كمان: طلب إكمال الصفقة برا ينمسك هناك
  for (const t of ['خلنا نكمل برا التطبيق', 'حول لي على حسابي', 'ادفع لي كاش بدون التطبيق']) assert.ok(detectScam(t).kinds.includes('pay_outside'), t);
});

// ثغرات معروفة ما تنسد بقائمة كلمات (كلمات لها معنى عادي، ألغاز، رقم مقسوم برقم ثاني) — موثقة في audit/PART-04.md
test('known gaps of the word-list guard', { todo: true }, () => {
  const gaps = [
    'عندي 2 مكيف 0551 والباقي 234567', '3 غرف، 055 الباقي 1234567', 'sifr khamsa khamsa wahid ithnain thalatha arbaa khamsa sitta sabaa', '0SS1234S67', 'فاتوره 201012345678',
    'وا تس اب', 'wtsp', 'whts', 'w app', 'التطبيق الاخضر', 'البرنامج الأخضر', 'تلي', 'snp ahmed2030', '👻 ahmed2030', 'انسته', 'منصة اكس حسابي ahmed', 'فيس', 'لاين', 'فايبر', 'زووم', 'zoom',
    'google meet', 'signal', 'mysite,com', 'mysite com', 'mysite。com', 'حسابي ahmed_2030', 'ابحث ahmed_2030', 'تعال خاص', 'الرقم في البايو', 'شوف رقمي في البروفايل', 'امسح الباركود',
  ];
  assert.deepEqual(gaps.filter((t) => !detectContactInfo(t).found), []);
});

const ALLOWED = [
  'السلام عليكم، متى تقدر تجي؟', 'السعر 250 ريال شامل الضريبة', 'عندي 3 مكيفات سبليت و 2 شباك', 'الموعد يوم 05/12 الساعة 5 العصر', 'المساحة 250 متر والدور 2', 'مقاس 12 14 16 18 20 22',
  'ابي 500 كيس اسمنت و 1200 بلوكة', 'رقم الطلب SR-20261205-8841', 'الفاتورة رقم 20261205001', 'سيريال 78451236985214', 'السجل التجاري 1010123456', 'الرقم الضريبي 310123456700003',
  'حي النرجس، الرياض 13327 - 4587', 'شقة 12 عمارة 4587 الدور 3', 'من الساعة 8 الى 12 او من 4 الى 9', 'الخصم 15% والضمان 12 شهر', 'القياس 50x50x5 و 100x50x6', 'عرض 120 سم وطول 240 سم وارتفاع 75',
  'كم سعر الكيلو؟ 5 ريال؟', 'المكيف ما يبرد وفيه صوت عالي', 'الدفع داخل التطبيق ان شاء الله', 'وصلني رمز الوصول 4821', 'كود الخصم SAVE20', 'تاريخ 2026-12-05 الساعة 14:30',
  'in 20 days we deliver 12 pieces', 'Fill the form. Click pay', 'Order is done. Live tracking works', 'the price is 1500 SAR for 3 units', 'my AC is not cooling, model LG 24000 BTU', 'ok. thanks',
  'البنك رفض العملية', 'حسابي موثق في فزعة', 'دور لي على مورد ثاني', 'احسن اب في الدنيا', 'عندي خزان 5000 لتر و 3 مضخات 1.5 حصان', 'الباركود 6281007012345', 'تتبع الشحنة 1234567890123',
  'كمية 1000000 حبة', 'المبلغ 12500.50 ريال', 'الكيبل 3x2.5 ملم و 4x16 ملم', 'الجهد 220 فولت 60 هرتز 18000 وحدة', 'ابي واحد اثنين ثلاثة فنيين', 'خمسة مكيفات وثلاثة سخانات واربعة مراوح',
  'عشرين كيس وخمسين بلوكة ومية طوبة', 'The unit is 5.5 kW. Call it done', 'نسخة 2.0.1', 'قطعة رقم 55-12-34', 'خصم 50% على 5 قطع', '1 2 3 4 5', 'الساعه 5:55', 'ستون الف ريال',
  // كلمة قناة داخل كلمة عادية
  'حي السنابل شارع 20', 'شركة سنابل الخير للمقاولات', 'مؤسسة دايموند للتكييف', 'ارسل لي ايموجي', 'العميل السابق طلب رقم 20261205', 'مثل المرة السابقة 12345678', 'خزان فايبر جلاس 5000 لتر',
  'نخدم القطاع الخاص والحكومي', 'المشروع الخاص بالفيلا', 'الموقع الخاص بالعمل في حي الملقا', 'طلب خاص', 'قفل رقمي للباب',
  // عناوين
  'الرمز البريدي 12345', 'رمز بريدي 12345', 'صندوق بريدي 4455', 'العنوان البريدي حي النرجس', 'حي النرجس، شارع انس بن مالك، مبنى 2929، الرمز البريدي 13327، الرقم الاضافي 4587',
  'العنوان الوطني RRRD2929', '2929 شارع انس بن مالك - حي النرجس - الرياض 13327 - 4587', 'فيلا 12 شارع 15 حي الملقا مقابل المسجد', 'عمارة 5 الدور 3 شقة 12 بجوار صيدلية النهدي',
  'طريق الملك فهد مخرج 5 برج 3 مكتب 512', 'ص.ب 12345 الرياض 11564', '8228 حي الروضة 2345 جدة 23432', 'Building 4587, Anas Ibn Malik Rd, Al Malqa, Riyadh 13521', 'الدور 5 شقة 51 رقم المبنى 2345 الرمز البريدي 67890',
  // مقاسات
  'الغرف 5x4 و 3x4 و 5x6 و 2x2', 'الغرف 5×4 و 3×4 و 5×6 و 2×2', 'مساحة 4x5 و 3x3 و 2x6 و 4x4 متر', 'زاوية 50x50x5 و 40x40x4 و 30x30x3',
  // إنجليزي عادي
  'It is done. Me and Ali will come tomorrow', 'I paid. Store was closed', 'Check the app. Online payment failed', "I'm at home. Please come", 'He is at work. Come later', 'See you at 5. Bring the tools',
  'دفعت 5000 والباقي 25000',
];

test('ordinary talk, addresses and room sizes are not mistaken for contact details', () => {
  const wrong = ALLOWED.filter((t) => detectContactInfo(t).found).map((t) => `${t} → ${detectContactInfo(t).kinds}`);
  assert.deepEqual(wrong, []);
});

test('a number split over messages is caught even with a message that has another number in between', () => {
  assert.ok(detectSplitContact(['0551', 'الساعة 5'], '234567').found);
  assert.ok(detectSplitContact(['0551', 'كمل'], '234567').found);
  assert.ok(detectSplitContact(['234567'], '0551').found, 'second half sent first');
  assert.ok(!detectSplitContact(['السعر 150', 'والتوصيل 200'], 'الموعد 05/12').found, 'a date after prices is not a number');
  assert.ok(!detectSplitContact(['السعر 100'], '200').found);
  assert.ok(!detectSplitContact(['عندي 5 مكيفات'], 'و 3 شباك').found);
  assert.ok(!detectSplitContact(['5', '3'], 'الموعد 05/12').found);
});

test('names that pose as the platform team are reserved', () => {
  const reserved = [
    'فزعة', 'فـزعة', 'ف ز ع ة', 'فريق فزعة', 'Fazaa Support', 'FAZAA', 'F\u{430}z\u{430}\u{430}', 'ادمن', 'أدمن', 'الادمن', 'Admin', 'دعم العملاء', 'خدمة عملاء', 'خدمة العملاء', 'الدعم الفني',
    'ادارة الموقع', 'إدارة المنصة', 'Customer Service', 'Customer Care', 'Help Desk', 'Moderator',
  ];
  assert.deepEqual(reserved.filter((n) => !isReservedName(n)), []);
  for (const n of ['أحمد محمد', 'مؤسسة النور للتكييف', 'ادمون سمير', 'Fazal Khan', 'شركة سنابل الخير']) assert.ok(!isReservedName(n), n);
});

test('an insult typed with no space or with a hidden character is still masked', () => {
  for (const t of ['ياحمار', 'يا\u{200b}حمار', 'انتا غبي', 'يا حماااار']) assert.ok(findAbuse(t).length, t);
  assert.ok(!maskAbuse('ياحمار تعال').text.includes('حمار'));
  for (const t of ['الكلب مريض ويحتاج بيطري', 'المكيف وسخ ويحتاج تنظيف', 'يا حيوانات اليفة', 'اشتريت هدايا كلب صغير']) assert.equal(findAbuse(t).length, 0, t);
});

test('every free text of a request that the company can read is checked: district, address and typed answers', async () => {
  const admin = await createAdmin(ctx);
  const co = await verifiedCompany(ctx, admin, { name: 'مؤسسة الأجهزة', serviceSlug: 'appliances' });
  const customer = await registerVerified(ctx);
  const city = (await fullCatalog(customer)).cities.find((c) => c.slug === 'riyadh');
  const base = { companyId: co.companyId, serviceId: co.service.id, cityId: city.id, details: 'الغسالة ما تصرف الماي وتطلع صوت', contactPhone: '0553334445' };
  const send = (extra) => customer.request('POST', '/api/requests', { form: form({ ...base, ...extra }) });

  for (const [field, extra] of [
    ['district', { district: 'النرجس 0551234567' }],
    ['address', { address: 'شارع انس بن مالك، دق علي 0551234567' }],
    ['address', { address: 'فيلا 12 واتساب نفس الرقم' }],
  ]) {
    const res = await send(extra);
    assert.equal(res.status, 422, `${field}: ${JSON.stringify(res.body)}`);
    assert.equal(res.body.error.fields[field], 'contact_info_not_allowed', field);
  }
  const answer = await send({ answers: JSON.stringify({ device: 0, brand: 'سامسونج 0551234567' }) });
  assert.equal(answer.status, 422, JSON.stringify(answer.body));
  assert.equal(answer.body.error.fields['answers.brand'], 'contact_info_not_allowed');

  const ok = await send({ district: 'حي السنابل', address: 'مبنى 2929، شارع انس بن مالك، الرمز البريدي 13327، الرقم الاضافي 4587', answers: JSON.stringify({ device: 0, brand: 'سامسونج' }) });
  assert.equal(ok.status, 201, JSON.stringify(ok.body));

  const job = (address) => customer.post('/api/jobs', { serviceId: co.service.id, details: 'الثلاجة ما تبرد وتحتاج فحص اليوم', cityId: city.id, contactPhone: '0559876543', address });
  const badJob = await job('حي الملقا، جوالي 0551234567');
  assert.equal(badJob.status, 422, JSON.stringify(badJob.body));
  assert.equal(badJob.body.error.fields.address, 'contact_info');
  assert.equal((await job('حي الملقا، شارع 15، فيلا 12')).status, 201);
});

test('a public price label and a group-deal address cannot carry a number', async () => {
  const admin = await createAdmin(ctx);
  const co = await verifiedCompany(ctx, admin, { name: 'مؤسسة التسعير' });
  const offering = (label, unit) => co.owner.post('/api/company/offerings', { serviceId: co.service.id, title: 'غسيل مكيفات شامل', prices: [{ priceType: 'fixed', min: 120, label, unit }] });
  const bad = await offering('واتساب 0551234567', null);
  assert.equal(bad.status, 422, JSON.stringify(bad.body));
  assert.equal((await offering('سبليت', 'اتصل 0551234567')).status, 422);
  assert.equal((await offering('سبليت 18 الف وحدة', 'للمكيف')).status, 201);

  const deal = await co.owner.post('/api/deals', { serviceId: co.service.id, cityId: co.city.id, title: 'تنظيف مكيفات الحي', basePrice: 200, discountPercent: 25, minPeople: 2, maxPeople: 3, days: 5 });
  assert.equal(deal.status, 201, JSON.stringify(deal.body));
  const customer = await registerVerified(ctx);
  const join = (address) => customer.post(`/api/deals/${deal.body.deal.id}/join`, { contactPhone: '0551110000', address });
  const leak = await join('حي النرجس، كلمني على 0559998887');
  assert.equal(leak.status, 422, JSON.stringify(leak.body));
  assert.equal(leak.body.error.fields.address, 'contact_info');
  assert.equal((await join('حي النرجس، شارع 12، فيلا 4')).status, 201);
});
