// مساعد فزعة: يفهم أسئلة المنصة بأي لهجة (بدون مفتاح ذكاء اصطناعي)، يجاوب جواب شخصي للمسجّل،
// ومركز المساعدة (المواضيع + البحث + "أفادك؟")
import { test, before, after } from 'node:test';
import { setup, assert, createAdmin, registerVerified } from './helpers.js';
import { knowledge, CATEGORIES } from '../src/services/assistantKnowledge.js';
import { prepare, matchTopic, CONFIDENT } from '../src/services/assistantMatch.js';

let ctx;
let admin;
before(async () => {
  ctx = await setup();
  admin = await createAdmin(ctx);
});
after(() => ctx.close());

const ask = async (client, message) => {
  const res = await client.post('/api/assistant', { message });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body.reply;
};

test('knowledge: every topic finds itself, links and related questions are valid', () => {
  const topics = knowledge({});
  const ids = new Set(topics.map((t) => t.id));
  const cats = new Set(CATEGORIES.map((c) => c.id));
  const prepared = prepare(topics);
  assert.equal(ids.size, topics.length, 'unique ids');
  for (const t of topics) {
    assert.ok(cats.has(t.cat), `${t.id}: category`);
    assert.equal(t.a.length, 2, `${t.id}: ar + en answer`);
    for (const r of t.rel || []) assert.ok(ids.has(r), `${t.id}: related ${r}`);
    for (const l of t.links || []) assert.match(l.to, /^(\/|https:)/, `${t.id}: link`);
    const role = t.aud === 'company' || t.aud === 'staff' ? t.aud : t.cat === 'business' ? 'company' : null;
    const { best } = matchTopic(prepared, t.q[0], { role });
    assert.equal(best?.topic.id, t.id, `"${t.q[0]}"`);
    assert.ok(best.score >= CONFIDENT, `"${t.q[0]}" score`);
  }
});

test('assistant: platform questions in any dialect get the right answer', async () => {
  const c = ctx.client();
  const cases = [
    ['عايز اعرف ازاي ارجع فلوسي', 'refund'],
    ['الفني مجاش للحين والوقت عدى', 'appointment_guarantee'],
    ['شلون اصير مشترك في بلس وكم سعره', 'plus'],
    ['ودي اهدي امي رصيد عشان مكيفات البيت', 'gift'],
    ['نسيت الباسورد', 'account_login'],
    ['فيه خصم لاول طلب', 'coupon'],
    ['تطبيقكم موجود في الايفون؟', 'app'],
    ['how do i cancel', 'cancel'],
    ['واحد يبيني احول له العربون على حسابه', 'scam'],
    ['الشركة طلبت مني الكود اللي وصلني', 'scam'],
  ];
  for (const [q, want] of cases) {
    const reply = await ask(c, q);
    assert.equal(reply.topic, want, `"${q}" → ${reply.topic} ${reply.text?.slice(0, 40)}`);
    assert.ok(reply.text.length > 20, q);
  }
  // الزائر ما يطلع له تسجيل الشركات والفنيين، لا من المساعد ولا من بحث المساعدة
  for (const q of ['ابغى اشتغل معكم كفني', 'ابي اسجل شركتي']) {
    assert.ok(!['technician', 'company_register'].includes((await ask(c, q)).topic), q);
    const found = (await c.get(`/api/assistant/search?q=${encodeURIComponent(q)}`)).body.results.map((r) => r.id);
    assert.ok(!found.includes('technician') && !found.includes('company_register'), `${q} → ${found}`);
  }
  // الأسعار من الإعدادات (مو مكتوبة ثابتة)
  assert.match((await ask(c, 'كم سعر اشتراك بلس')).text, /19/);
  // جواب موضوع فيه أسئلة قريبة كأزرار
  const refund = await ask(c, 'فلوسي ما رجعت');
  assert.ok(refund.chips.length >= 1 && refund.related, JSON.stringify(refund.chips));
});

test('assistant: a service request still finds companies, nonsense gets the help menu', async () => {
  const c = ctx.client();
  const svc = await ask(c, 'ابي سباك ضروري');
  assert.equal(svc.topic, undefined, JSON.stringify(svc));
  const miss = await ask(c, 'زقزقة بلبل فوق الشجرة');
  assert.equal(miss.topic, undefined);
  assert.ok(miss.menu?.length >= 5, 'help menu');
  assert.ok(miss.links.some((l) => l.to === '/help'), JSON.stringify(miss.links));
  const hi = await ask(c, 'هلا');
  assert.ok(hi.menu?.length >= 5, 'greeting shows the menu');
  // «مكة» بدون «المكرمة» مدينة، و«المويه» (اسم محافظة) كلمة عادية؛ «ايميلي» عن حسابه مو تواصل برا
  assert.equal((await ask(c, 'تنظيف شقق في مكة')).context?.city, 'makkah');
  assert.equal((await ask(c, 'خزان المويه فوق السطح وسخ')).context?.city ?? null, null);
  assert.notEqual((await ask(c, 'وين اغير ايميلي')).topic, 'outside');
  assert.equal((await ask(c, 'كلمني على ايميلي test@example.com')).topic, 'outside');
  // أسئلة برا الموقع: اعتذار مؤدب بدل خدمة مخمّنة؛ وطلب خدمة فيه نفس الكلمات يبقى خدمة
  for (const q of ['كيف طريقت عمل الاندومي', 'قولي على طريقه اعمل بيها الانومي', 'مين فاز بكاس العالم', 'اشرح لي نظرية فيثاغورس']) {
    const r = await ask(c, q);
    assert.equal(r.topic, 'off_topic', q);
    assert.match(r.text, /ما أعرف/, q);
  }
  for (const q of ['ابي مدرس رياضيات', 'ابي طباخ للعزيمة', 'صيانة بلايستيشن']) assert.notEqual((await ask(c, q)).topic, 'off_topic', q);
  // من الاختبار الكبير: كلمة موضوع عابرة ما تغلب طلب خدمة صريح، والعكس
  assert.equal((await ask(c, 'مين رئيس امريكا')).topic, 'off_topic');
  assert.equal((await ask(c, 'كيف اغير اللغة')).topic, 'language');
  assert.equal((await ask(c, 'ابي اغير زيت السيارة')).context?.service, 'car-maintenance');
  assert.equal((await ask(c, 'ابي مدرس انجليزي لبنتي')).context?.service, 'tutoring');
  assert.equal((await ask(c, 'المسبح يحتاج تنظيف')).context?.service, 'pools');
  assert.equal((await ask(c, 'جوالي شاشته مكسورة')).context?.service, 'mobile-repair');
});

test('assistant: signed-in customers get their own numbers', async () => {
  const customer = await registerVerified(ctx);
  const [{ id }] = await ctx.sql`SELECT id FROM users WHERE email = ${customer.email}`;
  await ctx.sql`INSERT INTO loyalty_ledger (user_id, points, reason) VALUES (${id}, 230, 'review')`;
  const reply = await ask(customer, 'كم نقاطي');
  assert.equal(reply.topic, 'points');
  assert.match(reply.text, /230 نقطة \(= 10 ريال/);
  // الزائر ياخذ الشرح العام بس
  assert.doesNotMatch((await ask(ctx.client(), 'كم نقاطي')).text, /رصيد نقاطك/);
});

test('help center: topics by section, search in any wording, and "was this helpful?"', async () => {
  const c = ctx.client();
  const topics = await c.get('/api/assistant/topics');
  assert.equal(topics.status, 200);
  assert.equal(topics.body.categories.length, CATEGORIES.length);
  assert.ok(topics.body.categories.every((cat) => cat.topics.length > 0 && cat.label));

  const search = await c.get(`/api/assistant/search?q=${encodeURIComponent('عايز فلوسي ترجع')}`);
  assert.equal(search.status, 200);
  assert.equal(search.body.results[0]?.id, 'refund', JSON.stringify(search.body.results.map((r) => r.id)));
  const en = await c.get('/api/assistant/search?q=forgot%20password&lang=en');
  assert.equal(en.body.results[0]?.id, 'account_login');
  assert.match(en.body.results[0].a, /[a-z]/i);

  assert.equal((await c.post('/api/assistant/feedback', { topic: 'refund', helpful: false })).status, 200);
  assert.equal((await c.post('/api/assistant/feedback', { topic: 'refund', helpful: true })).status, 200);
  // اسم موضوع مو موجود ما ينحفظ، وشكل غلط يترفض
  assert.equal((await c.post('/api/assistant/feedback', { topic: 'made_up_topic', helpful: false })).status, 200);
  assert.equal((await c.post('/api/assistant/feedback', { topic: 'DROP TABLE', helpful: false })).status, 422);
  const board = (await admin.get('/api/admin/assistant')).body.feedback;
  assert.deepEqual(board.find((f) => f.topic === 'refund'), { topic: 'refund', helpful: 1, unhelpful: 1 });
  assert.equal(board.find((f) => f.topic === 'made_up_topic'), undefined);
});

test('assistant: my requests — track any request, cancel, change time and book again from the chat', async () => {
  const { verifiedCompany } = await import('./helpers.js');
  const catalog = (await ctx.client().get('/api/catalog')).body;
  const a = await verifiedCompany(ctx, admin, { name: 'مؤسسة النخبة للتكييف' });
  const b = await verifiedCompany(ctx, admin, { name: 'شركة البرق للصيانة' });
  const customer = await registerVerified(ctx, { name: 'عميل المحادثة' });
  const send = async (co, details) => {
    const f = new FormData();
    for (const [k, v] of Object.entries({ companyId: co.companyId, serviceId: co.service.id, details, cityId: catalog.cities[0].id, contactPhone: '0551112233' })) f.append(k, String(v));
    const res = await customer.request('POST', '/api/requests', { form: f });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    return res.body.ref;
  };
  const done = await send(b, 'صيانة مكيف سبليت في غرفة النوم');
  for (const status of ['accepted', 'in_progress', 'completed']) await b.owner.post(`/api/requests/${done}/status`, { status });
  const open = await send(a, 'المكيف ما يبرد في الصالة من أمس');

  const list = await ask(customer, 'طلباتي');
  assert.deepEqual(list.requests.map((r) => r.ref), [open, done], 'open requests first');
  assert.equal(list.requests[0].company.slug, a.slug);
  assert.deepEqual(list.requests[0].can, { cancel: true, reschedule: true, rebook: false, review: false, pay: false, approveQuote: false, signQuote: false });
  assert.deepEqual(list.requests[1].can, { cancel: false, reschedule: false, rebook: true, review: true, pay: false, approveQuote: false, signQuote: false });

  // أي طلب برقمه، أو باسم الشركة
  const byRef = await ask(customer, `وين وصل طلبي ${done.toLowerCase()}؟`);
  assert.equal(byRef.requests[0].ref, done);
  assert.ok(byRef.text.includes(done) && byRef.text.includes('خلص'), byRef.text);
  assert.equal((await ask(customer, 'وش حالة طلبي عند البرق')).requests[0].ref, done);
  assert.match((await ask(customer, 'وين طلبي SL-22222222')).text, /ما لقيت/);

  const cancel = await ask(customer, 'ابي الغي طلبي');
  assert.deepEqual(cancel.requests.map((r) => [r.ref, r.focus]), [[open, 'cancel']]);
  assert.match(cancel.text, /ألغِ الطلب/);
  const later = await ask(customer, 'أبي أأجل الموعد');
  assert.deepEqual(later.requests.map((r) => [r.ref, r.focus]), [[open, 'reschedule']]);
  const again = await ask(customer, 'احجز نفس الشركة مرة ثانية');
  assert.equal(again.requests[0].ref, done);
  assert.equal(again.requests[0].focus, 'rebook');
  assert.equal(again.requests[0].reorder.serviceId, b.service.id);
  assert.match(again.requests[0].reorder.details, /غرفة النوم/);

  // الزائر، أو عميل بدون طلبات يسأل "كيف": الشرح العام
  assert.equal((await ask(ctx.client(), 'ابي الغي طلبي')).requests, undefined);
  const fresh = await registerVerified(ctx);
  const how = await ask(fresh, 'كيف ألغي الحجز؟');
  assert.equal(how.requests, undefined);
  assert.match(how.text, /24/);
});

test('assistant: companies and technicians get their own numbers; greeting shows what is open; "request them" carries the problem', async () => {
  const { verifiedCompany } = await import('./helpers.js');
  const catalog = (await ctx.client().get('/api/catalog')).body;
  const co = await verifiedCompany(ctx, admin, { name: 'مؤسسة الأرقام للتكييف' });
  const customer = await registerVerified(ctx, { name: 'عميل الأرقام' });
  const f = new FormData();
  for (const [k, v] of Object.entries({ companyId: co.companyId, serviceId: co.service.id, details: 'المكيف يطلع ماء من الوحدة الداخلية', cityId: catalog.cities[0].id, contactPhone: '0551112233' })) f.append(k, String(v));
  const ref = (await customer.request('POST', '/api/requests', { form: f })).body.ref;

  // سياسة الفني المستقل: السجل التجاري مو شرط، والبيع في الماركت للمنشآت بس
  for (const q of ['هل السجل التجاري شرط؟', 'اقدر اسجل بدون سجل تجاري']) {
    const r = await ask(co.owner, q);
    assert.equal(r.topic, 'technician', `"${q}" → ${r.topic}`);
    assert.match(r.text, /مو شرط/);
    assert.match(r.text, /فزعة ماركت للمنشآت/);
  }

  const fresh = await ask(co.owner, 'كم طلب جديد عندي؟');
  assert.match(fresh.text, /عندك \*\*1\*\* طلب جديد/);
  assert.equal(fresh.incoming[0].ref, ref);
  assert.match(fresh.incoming[0].details, /يطلع ماء/);
  const hi = await ask(co.owner, '');
  assert.match(hi.text, /1 طلب جديد ينتظر ردك/);

  // موعد اليوم ← "وش مواعيدي اليوم"
  const today = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);
  await ctx.sql`UPDATE service_requests SET status = 'accepted', appointment_date = ${today}::date, appointment_time = 'evening' WHERE ref = ${ref}`;
  const agenda = await ask(co.owner, 'وش مواعيدي اليوم');
  assert.match(agenda.text, /مواعيدك اليوم \(1\)/);
  assert.match(agenda.text, /المسا/);
  assert.match((await ask(co.owner, 'مواعيدي بكرة')).text, /ما عندك مواعيد بكرة/);

  // التقييم ودرجة فزعة والمستحقات بأرقام الشركة
  assert.match((await ask(co.owner, 'كم تقييمي')).text, /ما عندك تقييمات|تقييمك/);
  await ctx.sql`UPDATE companies SET fazaa_score = 61, fazaa_score_parts = '{"rating":20,"reliability":18,"speed":14,"verification":15,"experience":2,"profile":5}'::jsonb WHERE id = ${co.companyId}`;
  const score = await ask(co.owner, 'كيف تنحسب الدرجة');
  assert.match(score.text, /درجتك الحين: \*\*61\*\*/);
  assert.match(score.text, /خبرتك/, 'experience is the weakest part');
  assert.doesNotMatch((await ask(customer, 'كيف تنحسب الدرجة')).text, /درجتك الحين/);
  assert.match((await ask(co.owner, 'متى توصلني فلوسي')).text, /في الطريق لحسابك/);

  // العميل: الترحيب يعرض طلبه الشغّال ببطاقته
  const greet = await ask(customer, '');
  assert.match(greet.text, /هذا طلبك الشغّال/);
  assert.equal(greet.requests[0].ref, ref);

  // "اطلب منهم": وصف المشكلة يمشي مع الرد، ويكمل لو كتب المدينة بعدها
  const svcAsk = await ctx.client().post('/api/assistant', { message: 'المكيف ما يبرد ويطلع صوت' });
  const r1 = svcAsk.body.reply;
  assert.equal(r1.context.problem, 'المكيف ما يبرد ويطلع صوت');
  const city = catalog.cities[0];
  const r2 = (await ctx.client().post('/api/assistant', { message: city.nameAr, context: r1.context })).body.reply;
  assert.equal(r2.order.details, 'المكيف ما يبرد ويطلع صوت');
  assert.equal(r2.order.cityId, city.id);
  assert.ok(r2.order.serviceId);

  // "وش تقدر تسوي؟"
  assert.equal((await ask(ctx.client(), 'وش تقدر تسوي')).topic, 'assistant_can');
});

test('assistant: rate a finished job, report a problem and get reminded to rate — all from the chat', async () => {
  const { verifiedCompany } = await import('./helpers.js');
  const catalog = (await ctx.client().get('/api/catalog')).body;
  const co = await verifiedCompany(ctx, admin, { name: 'مؤسسة التقييم للسباكة' });
  const customer = await registerVerified(ctx, { name: 'عميل يقيّم' });
  const f = new FormData();
  for (const [k, v] of Object.entries({ companyId: co.companyId, serviceId: co.service.id, details: 'تسريب ماء تحت المغسلة في المطبخ', cityId: catalog.cities[0].id, contactPhone: '0551112233' })) f.append(k, String(v));
  const ref = (await customer.request('POST', '/api/requests', { form: f })).body.ref;
  for (const status of ['accepted', 'in_progress', 'completed']) await co.owner.post(`/api/requests/${ref}/status`, { status });

  // الترحيب يذكّره يقيّم
  const hi = await ask(customer, '');
  assert.match(hi.text, /ما قيّمت شغل مؤسسة التقييم للسباكة/);
  assert.deepEqual([hi.requests[0].ref, hi.requests[0].focus, hi.requests[0].can.review], [ref, 'review', true]);
  // "أبي أقيّم الشركة" ← بطاقة فيها زر التقييم
  const rate = await ask(customer, 'ابي اقيم الشركة');
  assert.deepEqual(rate.requests.map((r) => [r.ref, r.focus]), [[ref, 'review']]);
  assert.match(rate.text, /10 نقاط/);
  // بعد التقييم: ما يذكّره ثاني، والطلب ما ينفع يتقيّم مرة ثانية
  const res = await customer.post(`/api/requests/${ref}/review`, { quality: 5, punctuality: 5, conduct: 5, value: 5, comment: 'شغل نظيف وسريع' });
  assert.ok([200, 201].includes(res.status), JSON.stringify(res.body));
  assert.doesNotMatch((await ask(customer, '')).text, /ما قيّمت/);
  assert.equal((await ask(customer, `ابي اقيم طلبي ${ref}`)).requests[0].can.review, false);

  // "عندي مشكلة في طلبي" ← زر "بلّغ عن مشكلة"، و"المكيف فيه مشكلة" تبقى بحث عن خدمة
  const report = await ask(customer, 'عندي مشكلة في طلبي');
  assert.equal(report.requests[0].focus, 'report');
  assert.equal(report.requests[0].can.report, true);
  assert.equal((await ask(customer, 'المكيف فيه مشكلة ما يبرد')).requests, undefined);
  // الدفع بدون بوابة مفعّلة: ما فيه زر دفع، والشرح العام يجاوب
  assert.equal((await ask(customer, 'ابي ادفع')).requests, undefined);
});

test('assistant books for the customer: "book me an AC technician" opens the request at the best company, remembers the city, and the request really goes out', async () => {
  const { verifiedCompany } = await import('./helpers.js');
  const catalog = (await ctx.client().get('/api/catalog')).body;
  const city = catalog.cities[0];
  const co = await verifiedCompany(ctx, admin, { name: 'مؤسسة الحجز السريع للتكييف' });

  // زائر: "احجز لي" بدون مدينة ← يسأل عن المدينة ويتذكر إنه يبي يحجز
  const r1 = (await ctx.client().post('/api/assistant', { message: 'احجز لي فني تكييف المكيف ما يبرد' })).body.reply;
  assert.match(r1.text, /أحجز لك/);
  assert.equal(r1.context.book, true);
  const r2 = (await ctx.client().post('/api/assistant', { message: city.nameAr, context: r1.context })).body.reply;
  assert.ok(r2.autoBook?.slug, 'opens the booking at the best company');
  assert.equal(r2.autoBook.slug, r2.companies[0].slug);
  assert.match(r2.text, /فتحت لك طلب .+ عند/);
  assert.equal(r2.order.cityId, city.id);
  assert.equal(r2.order.details, 'فني تكييف المكيف ما يبرد', 'the company sees the problem, not "book me"');

  // "أبي فني تكييف" أو وصف العطل لحاله = طلب ← يفتح الحجز بدون ما يقول "احجز"
  for (const msg of [`أبي فني تكييف في ${city.nameAr}`, `عايز فني تكييف ${city.nameAr}`, `المكيف ما يبرد في ${city.nameAr}`]) {
    const r = (await ctx.client().post('/api/assistant', { message: msg })).body.reply;
    assert.equal(r.autoBook?.slug, r.companies[0].slug, msg);
  }
  // سؤال (أفضل/سعر/كيف): يعرض الشركات وزر "احجز" بدون فتح تلقائي
  for (const msg of [`كم سعر تنظيف المكيف في ${city.nameAr}`, `مين أفضل شركة تكييف في ${city.nameAr}؟`]) {
    assert.equal((await ctx.client().post('/api/assistant', { message: msg })).body.reply.autoBook, null, msg);
  }
  const browse = (await ctx.client().post('/api/assistant', { message: `وش أفضل شركات التكييف في ${city.nameAr}` })).body.reply;
  assert.equal(browse.autoBook, null);
  assert.match(browse.text, /اضغط «احجز»/);
  // "احجز" لحالها بعد ما طلّع الشركات ← يفتح الحجز لنفس الخدمة والمدينة
  const later = (await ctx.client().post('/api/assistant', { message: 'احجز لي', context: browse.context })).body.reply;
  assert.equal(later.autoBook.slug, browse.companies[0].slug);

  // العميل يرسل الطلب من النموذج (نفس مسار الموقع) ← بعدها المساعد يعرف مدينته وما يسأل
  const customer = await registerVerified(ctx, { name: 'عميل يحجز من المساعد' });
  const f = new FormData();
  for (const [k, v] of Object.entries({ companyId: co.companyId, serviceId: r2.order.serviceId, details: r2.order.details, cityId: r2.order.cityId, contactPhone: '0551112233' })) f.append(k, String(v));
  const sent = await customer.request('POST', '/api/requests', { form: f });
  assert.equal(sent.status, 201, JSON.stringify(sent.body));
  const again = await ask(customer, 'المكيف الثاني يطلع صوت عالي');
  assert.equal(again.cityPicker, undefined, 'no "which city?" question');
  assert.match(again.text, /حطيت .* من اللي أعرفه عنك/);
  assert.equal(again.order.cityId, city.id);

  // حساب الشركة ما ينفتح له حجز لحاله (الطلبات للعملاء)
  const owner = await ask(co.owner, `أبي فني تكييف في ${city.nameAr}`);
  assert.ok(owner.companies.length);
  assert.equal(owner.autoBook, null);
});

test('assistant opens pages itself: "open my wallet" / "take me to support" navigates instead of saying where to go', async () => {
  const customer = await registerVerified(ctx, { name: 'عميل يفتح صفحات من المساعد' });
  const wallet = await ask(customer, 'افتح محفظتي');
  assert.equal(wallet.go.to, '/account/wallet');
  assert.match(wallet.text, /فتحت لك محفظتك/);
  assert.equal(wallet.links[0].to, '/account/wallet');
  // "ودّيني للدعم" ← نموذج البلاغ الجديد يفتح على طول
  const support = await ask(customer, 'وديني الدعم');
  assert.equal(support.go.to, '/account/support');
  assert.deepEqual(support.go.state, { ticket: {} });
  assert.equal((await ask(customer, 'وين نقاطي')).go.to, '/account/history');
  assert.equal((await ask(customer, 'open my favorites')).go.to, '/account/favorites');
  // زائر: يسجّل دخوله والصفحة تفتح بعدها
  const guest = (await ctx.client().post('/api/assistant', { message: 'افتح محفظتي' })).body.reply;
  assert.equal(guest.go.to, '/login?next=%2Faccount%2Fwallet');
  // الصفحات العامة تفتح للزائر على طول
  assert.equal((await ctx.client().post('/api/assistant', { message: 'افتح العروض' })).body.reply.go.to, '/deals');
  // بدون كلمة "افتح/وين": ما يخطف الأسئلة العادية، وطلب خدمة ما يتحول لصفحة
  assert.equal((await ask(customer, 'كيف أشحن المحفظة')).go, undefined);
  assert.equal((await ask(customer, 'وين ألاقي فني تكييف')).go, undefined);
});

test('assistant for the site owner: today/week numbers, what is waiting, and price follow-ups after the company list', async () => {
  const catalog = (await ctx.client().get('/api/catalog')).body;
  const city = catalog.cities[0];
  const stats = await ask(admin, 'كم طلب اليوم؟');
  assert.match(stats.text, /اليوم:\*\* \d+ طلب جديد/);
  assert.match(stats.text, /آخر 7 أيام:\*\* \d+ طلب/);
  assert.match(stats.text, /المدفوع عن طريق فزعة/, 'the owner sees the money');
  assert.match((await ask(admin, 'وش المطلوب مني؟')).text, /ينتظرك|ما فيه شي ينتظرك/);
  // دليل لوحة الإدارة بالأسماء الجديدة
  assert.equal((await ask(admin, 'وين ألقى النسخ الاحتياطي؟')).go.to, '/admin/backups');
  assert.equal((await ask(admin, 'وين أغيّر الشعار؟')).go.to, '/admin/site');
  assert.equal((await ask(admin, 'وين الرسائل المشبوهة؟')).go.to, '/admin/chat-flags');
  assert.equal((await ask(admin, 'وين أضيف مساعد وأحدد صلاحياته')).go.to, '/admin/assistants');
  assert.match((await ask(admin, 'اشرح لي لوحة الإدارة')).text, /ينتظر قرارك/);
  const hi = await ask(admin, '');
  assert.ok(hi.chips.some((c) => c.send === 'كم طلب اليوم؟'));
  // العميل ما يوصل لأرقام الإدارة
  const customer = await registerVerified(ctx);
  assert.doesNotMatch((await ask(customer, 'كم طلب اليوم؟')).text, /آخر 7 أيام/);

  // "بكم تقريبًا؟" بعد قائمة الشركات ← سعر نفس الخدمة في نفس المدينة
  const list = (await ctx.client().post('/api/assistant', { message: `المكيف ما يبرد في ${city.nameAr}` })).body.reply;
  assert.ok(list.chips.some((c) => c.send === 'بكم تقريبًا؟'));
  const price = (await ctx.client().post('/api/assistant', { message: 'بكم تقريبًا؟', context: list.context })).body.reply;
  assert.match(price.text, /💰|الأسعار تختلف/);
  assert.equal(price.context.service, list.context.service);
});

test('assistant does settings for you: bigger text, dark mode, language; a company goes on leave and comes back with one tap', async () => {
  const { parseUntil } = await import('../src/services/assistantActions.js');
  const { normalizeArabic } = await import('../src/lib/text.js');
  // ثلاثاء 3 نوفمبر 2026 الساعة 10 الصبح بتوقيت الرياض
  const now = Date.parse('2026-11-03T07:00:00Z');
  const until = (s) => parseUntil(s, normalizeArabic(s).split(' '), now);
  assert.equal(until('أنا في إجازة لين الخميس'), '2026-11-05');
  assert.equal(until('مسافر لين الثلاثاء'), '2026-11-10', 'same weekday = next week');
  assert.equal(until('إجازة لين بكرة'), '2026-11-04');
  assert.equal(until('إجازة ٣ أيام'), '2026-11-06');
  assert.equal(until('إجازة أسبوع'), '2026-11-10');
  assert.equal(until('لين 20/11'), '2026-11-20');
  assert.equal(until('لين 1/1'), '2027-01-01', 'a passed date means next year');
  assert.equal(until('إجازة'), null);

  const big = await ask(ctx.client(), 'كبّر الخط');
  assert.deepEqual(big.act, { textSize: 'large' });
  assert.deepEqual((await ask(ctx.client(), 'شغّل الوضع الليلي')).act, { theme: 'dark' });
  assert.deepEqual((await ask(ctx.client(), 'حوّل الموقع للإنجليزي')).act, { locale: 'en' });
  // "وش هو الوضع الليلي؟" بدون فعل ما يغيّر شي
  assert.equal((await ask(ctx.client(), 'المكيف ما يبرد')).act, undefined);

  const { verifiedCompany } = await import('./helpers.js');
  const co = await verifiedCompany(ctx, admin, { name: 'مؤسسة الإجازة للصيانة' });
  const ask1 = await ask(co.owner, 'أنا مسافر');
  assert.match(ask1.text, /لين متى/);
  assert.ok(ask1.chips.length);
  const leave = await ask(co.owner, 'إجازة أسبوع');
  assert.equal(leave.confirm.kind, 'vacation');
  // الزر في المتصفح يرسل نفس طلب صفحة الشركة
  assert.equal((await co.owner.patch('/api/company', { vacationUntil: leave.confirm.until })).status, 200);
  const back = await ask(co.owner, 'رجّعني أستقبل طلبات');
  assert.equal(back.confirm.kind, 'resume');
  assert.equal((await co.owner.patch('/api/company', { acceptsRequests: true, vacationUntil: null })).status, 200);
  assert.match((await ask(co.owner, 'رجّعني أستقبل طلبات')).text, /تستقبل طلبات الحين/);
  // العميل ما ياخذ أزرار الشركة
  const customer = await registerVerified(ctx);
  assert.equal((await ask(customer, 'إجازة أسبوع')).confirm, undefined);
});

test('company accepts a new request from the chat at the customer’s preferred time; the greeting shows new requests as cards', async () => {
  const { verifiedCompany } = await import('./helpers.js');
  const catalog = (await ctx.client().get('/api/catalog')).body;
  const co = await verifiedCompany(ctx, admin, { name: 'مؤسسة القبول السريع' });
  const customer = await registerVerified(ctx, { name: 'عميل يبي موعد' });
  const day = new Date(Date.now() + 3 * 3600_000 + 2 * 86_400_000).toISOString().slice(0, 10);
  const f = new FormData();
  for (const [k, v] of Object.entries({ companyId: co.companyId, serviceId: co.service.id, details: 'تنظيف ثلاث مكيفات سبليت في الشقة', cityId: catalog.cities[0].id, contactPhone: '0551112233', preferredDate: day, preferredTime: 'morning' })) f.append(k, String(v));
  const ref = (await customer.request('POST', '/api/requests', { form: f })).body.ref;

  const hi = await ask(co.owner, '');
  assert.equal(hi.incoming[0].ref, ref);
  assert.deepEqual(hi.incoming[0].when, { date: day, time: 'morning' });
  // زر "اقبل" في المحادثة يرسل نفس طلب صفحة الطلب، بموعد العميل المفضّل
  const res = await co.owner.post(`/api/requests/${ref}/status`, { status: 'accepted', appointmentDate: day, appointmentTime: 'morning' });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const r = (await customer.get(`/api/requests/${ref}`)).body.request;
  assert.equal(r.status, 'accepted');
  assert.deepEqual(r.appointment, { date: day, time: 'morning' });
  assert.match((await ask(co.owner, 'كم طلب جديد عندي')).text, /ما عندك طلبات جديدة/);
});

test('company replies to reviews from the chat: unanswered reviews come with a polite draft that can be published', async () => {
  const { verifiedCompany } = await import('./helpers.js');
  const catalog = (await ctx.client().get('/api/catalog')).body;
  const co = await verifiedCompany(ctx, admin, { name: 'مؤسسة الردود الحلوة' });
  const customer = await registerVerified(ctx, { name: 'سارة القحطاني' });
  const f = new FormData();
  for (const [k, v] of Object.entries({ companyId: co.companyId, serviceId: co.service.id, details: 'صيانة مكيف سبليت ما يبرد زين', cityId: catalog.cities[0].id, contactPhone: '0551112233' })) f.append(k, String(v));
  const ref = (await customer.request('POST', '/api/requests', { form: f })).body.ref;
  for (const status of ['accepted', 'in_progress', 'completed']) await co.owner.post(`/api/requests/${ref}/status`, { status });
  const rv = await customer.post(`/api/requests/${ref}/review`, { quality: 5, punctuality: 4, conduct: 5, value: 5, comment: 'فني محترم وشغل نظيف' });
  assert.ok([200, 201].includes(rv.status), JSON.stringify(rv.body));

  const rating = await ask(co.owner, 'كم تقييمي');
  assert.match(rating.text, /تقييم ما رديت عليه/);
  assert.ok(rating.chips.some((c) => /أرد على التقييمات/.test(c.send)));
  const reply = await ask(co.owner, 'أبي أرد على التقييمات');
  assert.equal(reply.reviews.length, 1);
  const card = reply.reviews[0];
  assert.equal(card.customer, 'سارة');
  assert.match(card.draft, /شكرًا سارة/);
  assert.match(card.comment, /فني محترم/);
  // زر "انشر الرد" يرسل نفس طلب صفحة التقييمات
  assert.ok([200, 204].includes((await co.owner.post(`/api/company/reviews/${card.id}/reply`, { reply: card.draft })).status));
  assert.match((await ask(co.owner, 'أبي أرد على التقييمات')).text, /رديت على كل التقييمات/);
});

test('customer sees the company quote in the chat and approves it with one tap; a general how-to question stays general', async () => {
  const { verifiedCompany } = await import('./helpers.js');
  const catalog = (await ctx.client().get('/api/catalog')).body;
  const co = await verifiedCompany(ctx, admin, { name: 'مؤسسة العرض للتكييف' });
  const customer = await registerVerified(ctx, { name: 'عميل العرض' });
  const f = new FormData();
  for (const [k, v] of Object.entries({ companyId: co.companyId, serviceId: co.service.id, details: 'المكيف ما يبرد ويطلع صوت', cityId: catalog.cities[0].id, contactPhone: '0551112244' })) f.append(k, String(v));
  const ref = (await customer.request('POST', '/api/requests', { form: f })).body.ref;
  assert.ok(!(await ask(customer, 'وش عرض الشركة؟')).requests?.some((r) => r.focus === 'approveQuote'), 'no quote yet: no quote card');
  await co.owner.post(`/api/requests/${ref}/quote`, { amount: 350 });
  const hi = await ask(customer, '');
  assert.match(hi.text, /مؤسسة العرض للتكييف أرسلت لك عرض سعر/);
  assert.equal(hi.requests[0].focus, 'approveQuote');
  const q = await ask(customer, 'وش عرض الشركة؟');
  assert.deepEqual([q.requests[0].ref, q.requests[0].focus, q.requests[0].quote.amount, q.requests[0].can.approveQuote], [ref, 'approveQuote', 350, true]);
  assert.match(q.text, /أوافق على العرض/);
  assert.equal((await customer.post(`/api/requests/${ref}/quote/approve`)).status, 200);
  assert.equal((await ask(customer, `أوافق على العرض ${ref}`)).text, 'هذا الطلب ما عليه عرض سعر ينتظر موافقتك.');
  await co.owner.post(`/api/requests/${ref}/quote`, { amount: 1500 });
  assert.equal((await ask(customer, 'أبي أوافق على العرض')).requests[0].focus, 'signQuote');
  const how = await ask(customer, 'كيف أطلب عرض سعر؟');
  assert.ok(!how?.requests?.some((r) => r.focus === 'signQuote'), 'how-to stays general');
});

test('company sends a quote from the chat: requests waiting for a price come as cards, the amount from the message is filled in', async () => {
  const { verifiedCompany } = await import('./helpers.js');
  const catalog = (await ctx.client().get('/api/catalog')).body;
  const co = await verifiedCompany(ctx, admin, { name: 'مؤسسة السعر للسباكة' });
  const customer = await registerVerified(ctx, { name: 'عميل ينتظر سعر' });
  const f = new FormData();
  for (const [k, v] of Object.entries({ companyId: co.companyId, serviceId: co.service.id, details: 'تسريب تحت المغسلة يبي تغيير محبس', cityId: catalog.cities[0].id, contactPhone: '0551112255' })) f.append(k, String(v));
  const ref = (await customer.request('POST', '/api/requests', { form: f })).body.ref;
  const list = await ask(co.owner, 'وش الطلبات اللي تنتظر عرض سعر؟');
  assert.deepEqual(list.quotes.map((c) => [c.ref, c.amount]), [[ref, null]]);
  const one = await ask(co.owner, `أرسل عرض ٢٥٠ ريال للطلب ${ref}`);
  assert.deepEqual(one.quotes.map((c) => [c.ref, c.amount]), [[ref, 250]]);
  // زر "أرسل العرض" يرسل نفس طلب صفحة الطلب
  assert.equal((await co.owner.post(`/api/requests/${ref}/quote`, { amount: 250 })).status, 200);
  assert.match((await ask(co.owner, 'وش الطلبات اللي تنتظر عرض سعر؟')).text, /ما فيه طلبات تنتظر عرض سعر/);
  assert.equal((await ask(customer, 'وش عرض الشركة؟')).requests[0].quote.amount, 250);
});

test('«request quotes from several companies» opens the quote form instead of explaining; «how do I…» still explains', async () => {
  const say = async (message, context) => (await ctx.client().post('/api/assistant', { message, ...(context ? { context } : {}) })).body.reply;
  const r1 = await say('اطلب عروض اسعار من كذا شركة');
  assert.match(r1.text, /وش الخدمة/);
  assert.equal(r1.context.quotes, true);
  assert.ok(r1.chips.every((c) => /عروض أسعار/.test(c.send)));
  const r2 = await say('تكييف', r1.context);
  assert.match(r2.text, /في أي مدينة/);
  const r3 = await say('الرياض', r2.context);
  assert.deepEqual(r3.quoteFor, { service: 'ac', city: 'riyadh' });
  assert.match(r3.text, /نموذج عروض الأسعار/);
  // كله في رسالة وحدة
  assert.deepEqual((await say('ابي عروض اسعار تكييف في الرياض')).quoteFor, { service: 'ac', city: 'riyadh' });
  // «كيف أطلب عروض؟» يبقى شرح
  assert.equal((await say('كيف اطلب عروض اسعار؟')).quoteFor, undefined);
});

test('technician/company in the chat: «on my way» and «I arrived» bring today’s visit with the right button', async () => {
  const { verifiedCompany } = await import('./helpers.js');
  const catalog = (await ctx.client().get('/api/catalog')).body;
  const co = await verifiedCompany(ctx, admin, { name: 'مؤسسة الطريق للصيانة' });
  const customer = await registerVerified(ctx, { name: 'عميل ينتظر الفني' });
  const f = new FormData();
  for (const [k, v] of Object.entries({ companyId: co.companyId, serviceId: co.service.id, details: 'المكيف يقطر موية في الصالة', cityId: catalog.cities[0].id, contactPhone: '0551112266' })) f.append(k, String(v));
  const ref = (await customer.request('POST', '/api/requests', { form: f })).body.ref;
  const today = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);
  assert.equal((await co.owner.post(`/api/requests/${ref}/status`, { status: 'accepted', appointmentDate: today, appointmentTime: 'evening' })).status, 200);
  const way = await ask(co.owner, 'أنا في الطريق');
  assert.deepEqual(way.jobs.map((j) => [j.ref, j.action]), [[ref, 'onway']]);
  assert.equal((await co.owner.post(`/api/requests/${ref}/on-the-way`, { eta: 30 })).status, 200);
  const there = await ask(co.owner, 'وصلت');
  assert.deepEqual(there.jobs.map((j) => [j.ref, j.action]), [[ref, 'arrive']]);
  assert.match(there.text, /رمز الوصول/);
});

test('customers see only their own side: no company topics (plans, commission, payouts) in the assistant or help search', async () => {
  const companyOnly = new Set(knowledge({}).filter((t) => t.aud === 'company' || t.aud === 'staff').map((t) => t.id));
  const q = `/api/assistant/search?q=${encodeURIComponent('كم العمولة على الشركات وباقة برو')}`;

  // الزائر مثل العميل: ما تطلع له مواضيع الشركات (الشركات تدخل من رابطها الخاص)
  const guest = await ctx.client().get(q);
  assert.ok(!guest.body.results.some((r) => companyOnly.has(r.id)), JSON.stringify(guest.body.results.map((r) => r.id)));

  // العميل المسجّل ما تطلع له أبدًا، ولا قسم «للشركات» في قائمة المساعد
  const customer = await registerVerified(ctx);
  const mine = await customer.get(q);
  assert.equal(mine.status, 200);
  assert.ok(!mine.body.results.some((r) => companyOnly.has(r.id)), JSON.stringify(mine.body.results.map((r) => r.id)));
  const hi = await ask(customer, 'هلا');
  assert.ok(hi.menu?.length >= 3, 'customer still gets a menu');
  assert.ok(!hi.menu.some((m) => m.id === 'business'), JSON.stringify(hi.menu.map((m) => m.id)));
  const plans = await ask(customer, 'كم سعر باقة برو للشركات');
  assert.ok(!companyOnly.has(plans.topic), `customer got company topic ${plans.topic}`);
});

test('assistant languages: Urdu, Hindi, Bengali, Malayalam, Filipino, Indonesian, Turkish, French are spotted — Arabic, English, Arabizi and Gulf letters are not', async () => {
  const { otherLanguage } = await import('../src/services/assistant.js');
  const spotted = { 'میرا اے سی ٹھیک نہیں': 'Urdu', 'मेरा एसी खराब है': 'Hindi', 'আমার এসি নষ্ট': 'Bengali', 'എന്റെ എസി കേടായി': 'Malayalam', 'Kailangan ko po ng tubero': 'Filipino', 'Saya butuh tukang ledeng untuk rumah': 'Indonesian', 'Klimam bozuk, usta lazım': 'Turkish', "Bonjour, j'ai besoin d'un plombier": 'French' };
  for (const [q, lang] of Object.entries(spotted)) assert.match(String(otherLanguage(q)), new RegExp(lang), q);
  for (const q of ['I need a plumber in Riyadh', 'ابي سباك في الرياض', 'ana 3ayez sabbak ma3lesh ma fi', 'چذي زين وگلت لهم']) assert.equal(otherLanguage(q), null, q);
});

test('assistant languages: a short message or a pressed button keeps the customer language; a long Arabic or English message switches back', async () => {
  const { replyLanguage } = await import('../src/services/assistant.js');
  const urdu = [{ role: 'user', text: 'میرا اے سی ٹھیک نہیں' }, { role: 'assistant', text: 'Which city?' }];
  assert.equal(replyLanguage('Riyadh', urdu)?.[2], 'ur');
  assert.equal(replyLanguage('Book now', [...urdu, { role: 'user', text: 'Riyadh' }])?.[2], 'ur');
  assert.equal(replyLanguage('I want a plumber in Jeddah please', urdu), null);
  assert.equal(replyLanguage('Riyadh', [...urdu, { role: 'user', text: 'ابي سباك في الرياض اليوم لو سمحت' }]), null);
  assert.equal(replyLanguage('Riyadh', []), null);
  assert.equal(replyLanguage('मेरा एसी खराब है', [])?.[2], 'hi');
});
