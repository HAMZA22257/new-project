// فحص الأمان (2026-11-16، دفعة 2): صورة PNG ضخمة من زائر تُرفض قبل فكّها وقبل ما تستهلك ميزانية الذكاء،
// وطلبات الكتابة بالذكاء المتوازية من نفس الشركة ما تعدّي الحد اليومي. بخادم Claude وهمي.
import http from 'node:http';
import { once } from 'node:events';
import { test, before, after } from 'node:test';
import { setup, assert, createAdmin, verifiedCompany, makeImage } from './helpers.js';

let calls = 0;
const claude = http.createServer(async (req, res) => {
  let raw = '';
  for await (const chunk of req) raw += chunk;
  calls++;
  const body = JSON.parse(raw || '{}');
  const props = body.output_config?.format?.schema?.properties || {};
  const out = props.danger
    ? { reply: 'يبان إن المكيف يحتاج تنظيف', replyEn: 'Looks like the AC needs cleaning', serviceSlug: 'ac', danger: false }
    : props.items
      ? { items: [{ label: 'تنظيف', qty: 1, price: 100 }], note: 'شامل' }
      : { text: 'نص من الذكاء', description: 'وصف قصير للشركة', reply: 'شكرًا لتواصلك' };
  // تأخير بسيط: الطلبين المتوازيين يتقاطعون فعلًا
  await new Promise((r) => setTimeout(r, 400));
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify({ id: 'msg_1', type: 'message', role: 'assistant', model: body.model, content: [{ type: 'text', text: JSON.stringify(out) }], stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 5, output_tokens: 5 } }));
});

let ctx;
before(async () => {
  claude.listen(0, '127.0.0.1');
  await once(claude, 'listening');
  ctx = await setup({ AI_TEST_KEY: 'test-key', AI_TEST_BASE_URL: `http://127.0.0.1:${claude.address().port}` });
});
after(async () => {
  await ctx.close();
  claude.close();
});

const photoForm = (img) => {
  const f = new FormData();
  f.append('photo', new Blob([img.buffer], { type: img.type }), img.name);
  f.append('lang', 'ar');
  return f;
};
const usage = async () => (await ctx.sql`SELECT COALESCE(SUM(count), 0)::int AS n FROM ai_usage`)[0].n;

test('a huge PNG from a visitor is refused before decoding and costs no AI budget; a normal photo still works', async () => {
  const before = { calls, used: await usage() };
  const huge = await ctx.client().request('POST', '/api/assistant/photo', { form: photoForm(await makeImage(5000, 4000, 'png')) });
  assert.equal(huge.status, 400, JSON.stringify(huge.body));
  assert.equal(huge.body.error.code, 'invalid_image');
  const junk = await ctx.client().request('POST', '/api/assistant/photo', { form: photoForm({ buffer: Buffer.from('not an image at all'), type: 'image/png', name: 'x.png' }) });
  assert.equal(junk.status, 400);
  assert.equal(calls, before.calls, 'the AI was never called');
  assert.equal(await usage(), before.used, 'and nothing was taken from today’s AI budget');

  const ok = await ctx.client().request('POST', '/api/assistant/photo', { form: photoForm(await makeImage(400, 300, 'png')) });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
});

test('two AI writing requests at once from the same company: one runs, the other is told to wait', async () => {
  const admin = await createAdmin(ctx);
  const co = await verifiedCompany(ctx, admin, { name: 'مؤسسة الكتابة الذكية' });
  const [a, b] = await Promise.all([1, 2].map(() => co.owner.post('/api/company/ai/write', { kind: 'description' })));
  const statuses = [a.status, b.status].sort();
  assert.deepEqual(statuses, [200, 429], JSON.stringify([a.body, b.body]));
  assert.equal([a, b].find((r) => r.status === 429).body.error.code, 'ai_busy');
  assert.equal((await co.owner.post('/api/company/ai/write', { kind: 'description' })).status, 200, 'the next request after it finished works');
});
