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
    const role = t.aud === 'company' || t.aud === 'staff' ? t.aud : null;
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
    ['ابغى اشتغل معكم كفني', 'technician'],
    ['how do i cancel', 'cancel'],
  ];
  for (const [q, want] of cases) {
    const reply = await ask(c, q);
    assert.equal(reply.topic, want, `"${q}" → ${reply.topic} ${reply.text?.slice(0, 40)}`);
    assert.ok(reply.text.length > 20, q);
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
