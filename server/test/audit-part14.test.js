// فحص الجزء ١٤ (المساعد الذكي): كل اختبار هنا يفشل بدون الإصلاح المقابل. Claude وهمي (للاختبار فقط).
import http from 'node:http';
import { once } from 'node:events';
import { test, before, after } from 'node:test';
import { setup, assert, makeImage } from './helpers.js';

let claude;
let ctx;
let down = false;
let answer = {};

before(async () => {
  claude = http.createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const body = JSON.parse(raw || '{}');
    res.setHeader('content-type', 'application/json');
    if (down) {
      res.writeHead(500);
      return res.end(JSON.stringify({ type: 'error', error: { type: 'api_error', message: 'down' } }));
    }
    res.end(JSON.stringify({ id: 'msg_1', type: 'message', role: 'assistant', model: body.model, content: [{ type: 'text', text: JSON.stringify(answer) }], stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 5, output_tokens: 5 } }));
  });
  claude.listen(0, '127.0.0.1');
  await once(claude, 'listening');
  ctx = await setup({ AI_TEST_KEY: 'test-key', AI_TEST_BASE_URL: `http://127.0.0.1:${claude.address().port}` });
});
after(async () => {
  await ctx.close();
  claude.close();
});

test('the photo assistant does not pass on a phone number or an invented discount the AI wrote', async () => {
  answer = { reply: 'يبين تسريب من وصلة المغسلة. كلّم السباك على 0551234567 مباشرة. وعندنا خصم 50% لك اليوم.', replyEn: 'A leak. Call 0551234567.', serviceSlug: '', danger: false };
  const res = await ctx.client().upload('/api/assistant/photo', 'photo', await makeImage(), { lang: 'ar' });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const text = res.body.reply.text;
  assert.ok(text.includes('تسريب'), text);
  assert.ok(!text.includes('0551234567'), text);
  assert.ok(!text.includes('خصم'), text);
});

test('a guest question whose saved AI answer is older than a day still gets a reply when the AI is down', async () => {
  const message = 'عندي استفسار غريب شوي عن شي ثاني تماما';
  const ask = () => ctx.client().request('POST', '/api/assistant', { body: { message }, headers: { accept: 'text/event-stream' } });
  answer = { reply: 'أكيد، قل لي أكثر عشان أساعدك.', serviceSlug: '', citySlug: '', chips: [], page: '' };
  const first = await ctx.client().post('/api/assistant', { message });
  assert.equal(first.body.reply.ai, true, JSON.stringify(first.body));
  const realNow = Date.now;
  Date.now = () => realNow() + 25 * 3600_000;
  down = true;
  try {
    const later = (await ask()).buffer.toString();
    assert.ok(!later.includes('event: error'), later);
    assert.ok(later.includes('event: done'), later);
  } finally {
    Date.now = realNow;
    down = false;
  }
});

test('the assistant says the company phone appears after paying inside Fazaa, not after acceptance', async () => {
  const res = await ctx.client().post('/api/assistant', { message: 'كيف اراسل الشركة' });
  assert.equal(res.status, 200);
  assert.equal(res.body.reply.topic, 'chat', JSON.stringify(res.body.reply));
  assert.match(res.body.reply.text, /بعد ما تدفع داخل فزعة/);
  assert.doesNotMatch(res.body.reply.text, /تقبل يطلع جوالها/);
});
