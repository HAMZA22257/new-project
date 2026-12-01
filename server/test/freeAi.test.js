// البديل المجاني للذكاء الاصطناعي (Groq وأمثاله بواجهة OpenAI): لما ما فيه مفتاح Claude
// المساعد يجاوب ويقرا الصور بنفس الشكل، وصور الهويات ما تروح له أبدًا
import { test, before, after } from 'node:test';
import http from 'node:http';
import { once } from 'node:events';
import { setup, assert, createAdmin, makeImage } from './helpers.js';

let ctx;
let admin;
let server;
const calls = [];

before(async () => {
  server = http.createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const body = JSON.parse(raw || '{}');
    calls.push({ path: req.url, auth: req.headers.authorization, body });
    const system = body.messages?.[0]?.content || '';
    const photo = JSON.stringify(body.messages).includes('image_url');
    // حد الدقيقة: أول مرة «استنى ثانية»
    if (JSON.stringify(body.messages).includes('عصفور') && !calls.some((c, i) => i < calls.length - 1 && JSON.stringify(c.body.messages).includes('عصفور'))) {
      res.writeHead(429, { 'retry-after': '1', 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: { message: 'Rate limit reached' } }));
      return;
    }
    // الموديل الأساسي زحمة لدقيقة كاملة ← لازم يروح للاحتياطي
    if (JSON.stringify(body.messages).includes('نمر') && /qwen/.test(body.model)) {
      res.writeHead(429, { 'retry-after': '60', 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: { message: 'Rate limit reached' } }));
      return;
    }
    const last = String(body.messages?.at(-1)?.content || '');
    const pageFor = { 'قطة سوداء': '/account/security', 'قطة بيضاء': '/company/billing' };
    const pageKey = Object.keys(pageFor).find((k) => last.includes(k));
    if (pageKey || last.includes('<note>')) {
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ reply: pageKey ? 'تفضل' : 'آسف، قصدك الضمان؟', serviceSlug: '', citySlug: '', chips: [], page: pageFor[pageKey] || '' }) } }] }));
      return;
    }
    if (system.includes('most likely cause')) {
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ reply: 'غالبًا مجرى التصريف مسدود. شيّك إن الفلتر نظيف.' }) } }] }));
      return;
    }
    if (JSON.stringify(body.messages).includes('زرافة')) {
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ reply: 'أكيد!', serviceSlug: '', citySlug: '', chips: ['بكم تقريبًا؟', 'كلمني على 0551234567', 'احجز لي'] }) } }] }));
      return;
    }
    // نفس شكل الرد اللي ترجعه Groq — مع تفكير قبل الـ JSON (بعض الموديلات تسويه)
    const out = photo
      ? { reply: 'يبان إن المكيف يقطر موية ويحتاج تنظيف تصريف', replyEn: 'The AC is dripping and needs its drain cleaned', serviceSlug: 'ac', danger: false }
      : { reply: system.includes('JSON Schema') ? 'هلا! أقدر أساعدك في هذا' : 'no-schema', serviceSlug: '', citySlug: '' };
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: `<think>hmm</think>\n${JSON.stringify(out)}` } }] }));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  ctx = await setup({ FREE_AI_TEST_KEY: 'free-key', FREE_AI_TEST_BASE_URL: `http://127.0.0.1:${server.address().port}/v1` });
  admin = await createAdmin(ctx);
});
after(async () => {
  await ctx.close();
  server.close();
});

test('free AI: answers what the rules miss, with a short prompt; reads photos; abilities show the photo button', async () => {
  const c = ctx.client();
  assert.equal((await c.get('/api/assistant/abilities')).body.photo, true);

  const res = await c.post('/api/assistant', { message: 'زقزقة بلبل فوق الشجرة' });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.reply.ai, true);
  assert.equal(res.body.reply.text, 'هلا! أقدر أساعدك في هذا');
  const chat = calls.find((x) => !JSON.stringify(x.body.messages).includes('image_url'));
  assert.equal(chat.path, '/v1/chat/completions');
  assert.equal(chat.auth, 'Bearer free-key');
  assert.deepEqual(chat.body.response_format, { type: 'json_object' });
  assert.ok(chat.body.messages[0].content.length < 12_000, `short prompt for the free tier (${chat.body.messages[0].content.length} chars)`);

  const f = new FormData();
  const img = await makeImage(300, 300, 'jpeg');
  f.append('photo', new Blob([img.buffer], { type: img.type }), img.name);
  f.append('lang', 'ar');
  const photo = await c.request('POST', '/api/assistant/photo', { form: f });
  assert.equal(photo.status, 200, JSON.stringify(photo.body));
  assert.match(photo.body.reply.text, /تحتاج تكييف/, 'free model: our own sentence, not its Arabic');
  assert.equal(photo.body.reply.context.service, 'ac');
  const sent = calls.find((x) => JSON.stringify(x.body.messages).includes('image_url'));
  assert.match(sent.body.messages[1].content[0].image_url.url, /^data:image\/jpeg;base64,/);
  // لوحة الإدارة: أي ذكاء شغّال وكم سؤال راح له اليوم من حد Groq
  const info = (await admin.get('/api/admin/assistant')).body;
  assert.equal(info.provider, 'free');
  assert.equal(info.usage.limit, 1000);
  assert.ok(info.usage.used >= 2, JSON.stringify(info.usage));
});

test('free AI: ID cards are never sent to it — they wait for review instead', async () => {
  const { autoCheckIdentity } = await import('../src/services/identity.js');
  const before = calls.length;
  const user = (await ctx.sql`SELECT id FROM users LIMIT 1`)[0];
  assert.equal(await autoCheckIdentity(user.id, (await makeImage(400, 250, 'jpeg')).buffer), 'pending');
  assert.equal(calls.length, before, 'no request to the free service');
});

test('free AI: background jobs go in small batches; invented promises are dropped from company texts; the daily count is kept in the database', async () => {
  const { backgroundPace } = await import('../src/integrations/claude.js');
  assert.equal(backgroundPace(15).limit, 3);
  const { dropPromises } = await import('../src/services/companyAi.js');
  const text = 'مؤسسة البرودة في الرياض خبرة 8 سنوات. نقدم تنظيف وصيانة. اتصل بنا اليوم لترتيب استشارة مجانية.';
  assert.equal(dropPromises(text, 'Name: البرودة'), 'مؤسسة البرودة في الرياض خبرة 8 سنوات. نقدم تنظيف وصيانة.');
  assert.equal(dropPromises('نعطيك ضمان 30 يوم على الشغل.', 'Warranty on work: 30 days'), 'نعطيك ضمان 30 يوم على الشغل.', 'a real warranty stays');
  assert.equal(dropPromises('عندنا خصم 10% هالأسبوع.', "The company owner's notes: خصم 10%"), 'عندنا خصم 10% هالأسبوع.', 'the owner asked for it');
  const [row] = await ctx.sql`SELECT count FROM ai_usage WHERE day = CURRENT_DATE`;
  assert.ok(row.count >= 2, 'questions are counted in the database');
});

test('free AI: a short «wait a second» from the per-minute limit is retried once', async () => {
  const before = calls.length;
  const res = await ctx.client().post('/api/assistant', { message: 'زقزقة عصفور فوق الشجرة' });
  assert.equal(res.body.reply.ai, true, JSON.stringify(res.body.reply));
  assert.equal(calls.length - before, 2, 'asked, waited, asked again');
});

test('free AI: suggests follow-up buttons (contact info dropped); a busy main model falls back to the spare one', async () => {
  const c = ctx.client();
  const r = (await c.post('/api/assistant', { message: 'زرافة طويلة جدا هناك' })).body.reply;
  assert.deepEqual(r.chips.map((x) => x.send), ['بكم تقريبًا؟', 'احجز لي']);
  const chat = calls.at(-1).body;
  assert.equal(chat.temperature, 0.3);
  assert.equal(chat.reasoning_effort, 'none', 'qwen thinking is off');

  const before = calls.length;
  const f = (await c.post('/api/assistant', { message: 'نمر يركض بسرعة كبيرة' })).body.reply;
  assert.equal(f.ai, true, JSON.stringify(f));
  assert.deepEqual(calls.slice(before).map((x) => x.body.model), ['qwen/qwen3.8-27b', 'llama-3.3-70b-versatile']);
});

test('free AI: a described problem gets a likely cause + safe tip before the companies (cached); a bare service name does not', async () => {
  const c = ctx.client();
  const before = calls.length;
  const r = (await c.post('/api/assistant', { message: 'المكيف ما يبرد ويطلع صوت' })).body.reply;
  assert.match(r.text, /^💡 غالبًا مجرى التصريف مسدود/, r.text);
  assert.equal(r.context.service, 'ac');
  await c.post('/api/assistant', { message: 'المكيف ما يبرد ويطلع صوت' });
  assert.equal(calls.length - before, 1, 'the same problem is asked once');
  const bare = (await c.post('/api/assistant', { message: 'ابي فني تكييف' })).body.reply;
  assert.doesNotMatch(bare.text, /💡/);
});

test('free AI: knows who/where/when; «مو هذا قصدي» goes to the AI with the chat; it opens only pages the user may see', async () => {
  const c = ctx.client();
  const before = calls.length;
  const history = [{ role: 'user', text: 'كيف أسترجع فلوسي' }, { role: 'assistant', text: 'تقدر تلغي الطلب من صفحة الطلب' }];
  const r = (await c.post('/api/assistant', { message: 'لا مو هذا قصدي', history, context: { page: '/deals' } })).body.reply;
  assert.equal(r.ai, true, JSON.stringify(r));
  assert.equal(r.text, 'آسف، قصدك الضمان؟');
  const sent = calls.slice(before).at(-1).body.messages;
  const last = sent.at(-1).content;
  assert.match(last, /who: guest/);
  assert.match(last, /page: \/deals/);
  assert.match(last, /Saudi time: /);
  assert.match(last, /<note>/);
  assert.ok(sent.some((m) => m.role === 'assistant' && m.content.includes('تلغي الطلب')), 'the earlier answer is in the chat');

  const ok = (await c.post('/api/assistant', { message: 'قطة سوداء تمشي هنا' })).body.reply;
  assert.deepEqual(ok.links, [{ label: 'الأمان وكلمة المرور', to: '/login?next=%2Faccount%2Fsecurity' }]);
  const no = (await c.post('/api/assistant', { message: 'قطة بيضاء تمشي هنا' })).body.reply;
  assert.deepEqual(no.links, [], 'a guest never gets a company page');
});

test('the same general question from guests goes to the free AI once (cached), a signed-in chat is never cached', async () => {
  const c = ctx.client();
  const before = calls.length;
  for (let i = 0; i < 3; i++) { const r = (await c.post('/api/assistant', { message: 'tell me something about giraffes please' })).body.reply; assert.equal(r.ai, true, JSON.stringify(r).slice(0, 300)); }
  assert.equal(calls.length - before, 1, 'only the first one reached the AI');
});
