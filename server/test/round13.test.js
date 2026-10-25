// الجولة 13 (فنية): مهلة الاستعلامات، نسخة قبل الترحيل، منع التكرار، بحث يستحمل الأخطاء، كاش البحث،
// العمليات البطيئة، سرعة الزوار، ورد المساعد حرف حرف (مع خادم Claude وهمي محلي)
import http from 'node:http';
import { test, before, after } from 'node:test';
import { setup, assert, createAdmin, verifiedCompany, registerVerified } from './helpers.js';

const AI_JSON = JSON.stringify({ reply: 'تمام، أشوف لك أفضل سباكين في الرياض', serviceSlug: 'plumbing', citySlug: 'riyadh' });
let mock;
let ctx;
let admin;
let ac;
let plumber;
let catalog;

/** خادم Claude وهمي: نفس شكل Messages API (عادي + بث SSE) */
function startMockClaude() {
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      const body = JSON.parse(raw || '{}');
      const usage = { input_tokens: 10, output_tokens: 10 };
      if (!body.stream) {
        res.setHeader('Content-Type', 'application/json');
        return res.end(JSON.stringify({ id: 'msg_1', type: 'message', role: 'assistant', model: body.model, content: [{ type: 'text', text: AI_JSON }], stop_reason: 'end_turn', stop_sequence: null, usage }));
      }
      res.setHeader('Content-Type', 'text/event-stream');
      const ev = (type, data) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
      ev('message_start', { message: { id: 'msg_2', type: 'message', role: 'assistant', model: body.model, content: [], stop_reason: null, stop_sequence: null, usage } });
      ev('content_block_start', { index: 0, content_block: { type: 'text', text: '' } });
      for (const part of [AI_JSON.slice(0, 15), AI_JSON.slice(15, 40), AI_JSON.slice(40)]) ev('content_block_delta', { index: 0, delta: { type: 'text_delta', text: part } });
      ev('content_block_stop', { index: 0 });
      ev('message_delta', { delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 20 } });
      ev('message_stop', {});
      res.end();
    });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

before(async () => {
  mock = await startMockClaude();
  ctx = await setup({ DEDUPE_IN_TESTS: '1', AI_TEST_KEY: 'test-key', AI_TEST_BASE_URL: `http://127.0.0.1:${mock.address().port}` });
  admin = await createAdmin(ctx);
  ac = await verifiedCompany(ctx, admin, { name: 'مؤسسة البرودة للتكييف' });
  plumber = await verifiedCompany(ctx, admin, { name: 'مؤسسة السباكة السريعة', serviceSlug: 'plumbing' });
  catalog = (await ctx.client().get('/api/catalog')).body;
});
after(async () => {
  await ctx.close();
  mock.close();
});

test('database: every query has a time limit, and stuck transactions are closed', async () => {
  const [{ statement_timeout: st }] = await ctx.sql`SHOW statement_timeout`;
  assert.equal(st, '15s');
  const [{ idle_in_transaction_session_timeout: idle }] = await ctx.sql`SHOW idle_in_transaction_session_timeout`;
  assert.equal(idle, '1min');
});

test('a full backup is taken automatically before new database updates are applied', async () => {
  const { listBackups } = await import('../src/services/backup.js');
  const { runMigrations } = await import('../src/db/migrate.js');
  const before = listBackups().length;
  // نخلي ترحيل آمن للإعادة "جديد"
  await ctx.sql`DELETE FROM schema_migrations WHERE version = 33`;
  const applied = await runMigrations({ backup: true });
  assert.deepEqual(applied, ['033_honest_ranking_faq.sql']);
  assert.equal(listBackups().length, before + 1);
  // ما فيه جديد ← ما فيه نسخة
  await runMigrations({ backup: true });
  assert.equal(listBackups().length, before + 1);
});

test('double submit: the same request sent twice gives one request (same answer), a different one is new', async () => {
  const customer = await registerVerified(ctx, { name: 'عميل مستعجل' });
  const form = (details) => {
    const f = new FormData();
    for (const [k, v] of Object.entries({ companyId: ac.companyId, serviceId: ac.service.id, details, cityId: catalog.cities[0].id, contactPhone: '0551112233' })) f.append(k, String(v));
    return f;
  };
  const [a, b] = await Promise.all([
    customer.request('POST', '/api/requests', { form: form('المكيف يسرب ماء من الوحدة الداخلية') }),
    customer.request('POST', '/api/requests', { form: form('المكيف يسرب ماء من الوحدة الداخلية') }),
  ]);
  const codes = [a.status, b.status].sort();
  // الثاني يا ياخذ نفس الرد، يا "لسه ينرسل" لو وصل والأول شغّال
  assert.ok(codes[0] === 201 && [201, 409].includes(codes[1]), JSON.stringify([a.body, b.body]));
  const again = await customer.request('POST', '/api/requests', { form: form('المكيف يسرب ماء من الوحدة الداخلية') });
  assert.equal(again.status, 201);
  assert.equal(again.headers.get('idempotent-replay'), 'true');
  assert.equal(again.body.ref, (a.status === 201 ? a : b).body.ref);
  const [{ n }] = await ctx.sql`SELECT COUNT(*)::int AS n FROM service_requests sr JOIN users u ON u.id = sr.customer_id WHERE u.name = 'عميل مستعجل'`;
  assert.equal(n, 1);
  const other = await customer.request('POST', '/api/requests', { form: form('تنظيف مكيف سبليت ثاني في الغرفة') });
  assert.notEqual(other.body.ref, again.body.ref);
});

test('search tolerates typos ("تكيف", "مكيييف") and says the results are close matches', async () => {
  for (const q of ['تكيف', 'مكيييف']) {
    const res = (await ctx.client().get(`/api/search?q=${encodeURIComponent(q)}`)).body;
    assert.equal(res.fuzzy, true, q);
    assert.ok(res.results.some((c) => c.id === ac.companyId), q);
  }
  const exact = (await ctx.client().get(`/api/search?q=${encodeURIComponent('تكييف')}`)).body;
  assert.equal(exact.fuzzy, false);
});

test('popular searches are cached for a minute for visitors', async () => {
  const { setSearchCacheMs } = await import('../src/services/search.js');
  setSearchCacheMs(60_000);
  try {
    const url = '/api/search?service=plumbing';
    const first = (await ctx.client().get(url)).body.results.find((c) => c.id === plumber.companyId);
    await ctx.sql`UPDATE companies SET name = 'اسم جديد' WHERE id = ${plumber.companyId}`;
    const cached = (await ctx.client().get(url)).body.results.find((c) => c.id === plumber.companyId);
    assert.equal(cached.name, first.name);
  } finally {
    setSearchCacheMs(0);
    await ctx.sql`UPDATE companies SET name = 'مؤسسة السباكة السريعة' WHERE id = ${plumber.companyId}`;
  }
});

test('slow server requests and real-visitor speed show up for the admin', async () => {
  const { recordSlow } = await import('../src/services/performance.js');
  recordSlow({ method: 'GET', route: { path: '/:ref' }, baseUrl: '/api/requests', originalUrl: '/api/requests/SL-ABCDEFGH' }, 1800);
  await new Promise((r) => setTimeout(r, 200));
  const visitor = ctx.client();
  assert.equal((await visitor.post('/api/vitals', { metrics: [{ name: 'LCP', value: 2100 }, { name: 'CLS', value: 50 }], page: '/companies/:slug', mobile: true, net: '4g' })).status, 204);
  assert.equal((await visitor.post('/api/vitals', { metrics: [{ name: 'XYZ', value: 1 }], page: '/', mobile: false })).status, 422);
  const res = await admin.get('/api/admin/performance');
  assert.equal(res.status, 200);
  const slow = res.body.slow.find((s) => s.route === 'GET /api/requests/:ref');
  assert.equal(slow.maxMs, 1800);
  const lcp = res.body.vitals.find((v) => v.page === '/companies/:slug' && v.name === 'LCP');
  assert.equal(lcp.p75, 2100);
  assert.equal(lcp.mobile, true);
});

test('assistant with AI: replies stream piece by piece, then the full answer with companies', async () => {
  const { partialReply } = await import('../src/integrations/claude.js');
  assert.equal(partialReply('{"reply":"هلا \\"يا\\" ه'), 'هلا "يا" ه');
  assert.equal(partialReply('{"rep'), '');

  const res = await ctx.client().request('POST', '/api/assistant', { body: { message: 'زقزقة بلبل فوق الشجرة' }, headers: { Accept: 'text/event-stream' } });
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/event-stream/);
  const text = Buffer.from(res.buffer).toString('utf8');
  const deltas = [...text.matchAll(/event: delta\ndata: (.+)/g)].map((m) => JSON.parse(m[1]).text);
  assert.ok(deltas.length >= 2, text);
  assert.ok(deltas.every((d, i) => i === 0 || d.length >= deltas[i - 1].length), 'grows');
  const done = JSON.parse(/event: done\ndata: (.+)/.exec(text)[1]).reply;
  assert.equal(done.ai, true);
  assert.equal(done.context.service, 'plumbing');
  assert.ok(done.companies.some((c) => c.id === plumber.companyId));

  // بدون بث: نفس الرد بطلب عادي
  const plain = (await ctx.client().post('/api/assistant', { message: 'زقزقة بلبل فوق الشجرة' })).body.reply;
  assert.equal(plain.ai, true);
  assert.match(plain.text, /سباكين/);
});


test('photos: browsers that support AVIF get a ~30% lighter copy, and deleting a photo deletes every copy', async () => {
  const { saveImage } = await import('../src/services/media.js');
  const { storage } = await import('../src/integrations/storage.js');
  const { makeImage } = await import('./helpers.js');
  const img = await saveImage((await makeImage(400, 300)).buffer, 'logos', { thumb: true });
  const name = img.key.split('/').pop();
  const webp = await ctx.client().get(`/uploads/logos/${name}`);
  assert.equal(webp.headers.get('content-type'), 'image/webp');
  const avif = await ctx.client().get(`/uploads/logos/${name.replace('.webp', '.avif')}`);
  assert.equal(avif.status, 200);
  assert.equal(avif.headers.get('content-type'), 'image/avif');
  assert.equal((await ctx.client().get(`/uploads/logos/${name.replace('.webp', '-t.avif')}`)).status, 200);
  const stored = await storage.get(img.key.replace('.webp', '.avif'));
  assert.ok(stored, 'stored after the first request');
  stored.stream.destroy();
  await new Promise((r) => setTimeout(r, 100));
  await storage.delete(img.key);
  for (const v of ['.webp', '.avif', '-t.webp', '-t.avif']) {
    const left = await storage.get(img.key.replace('.webp', v));
    left?.stream.destroy();
    assert.equal(left, null, v);
  }
  assert.equal((await ctx.client().get(`/uploads/logos/${name.replace('.webp', '.avif')}`)).status, 404);
});
