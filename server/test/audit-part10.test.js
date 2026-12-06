// فحص الجزء ١٠ (الهوية والسجل التجاري): كل اختبار هنا يفشل بدون الإصلاح المقابل. Claude وهمي يتأخر بالرد (للاختبار فقط).
import http from 'node:http';
import { once } from 'node:events';
import { test, before, after } from 'node:test';
import { setup, assert, registerVerified, makeImage, uniqueCr } from './helpers.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let claude;
let answered = 0;
let ctx;

before(async () => {
  claude = http.createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const body = JSON.parse(raw || '{}');
    await sleep(500);
    const out = { isIdDocument: true, documentType: 'iqama', nameOnDocument: 'Test', nameMatches: true, expired: false, expiryDate: '2035-01-01', idLast4: '4321', clearAndUnedited: true };
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ id: 'msg_1', type: 'message', role: 'assistant', model: body.model, content: [{ type: 'text', text: JSON.stringify(out) }], stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 5, output_tokens: 5 } }));
    answered += 1;
  });
  claude.listen(0, '127.0.0.1');
  await once(claude, 'listening');
  ctx = await setup({ AI_TEST_KEY: 'test-key', AI_TEST_BASE_URL: `http://127.0.0.1:${claude.address().port}` });
});
after(async () => {
  await ctx.close();
  claude.close();
});

const idRow = async (email) => (await ctx.sql`SELECT ic.* FROM identity_checks ic JOIN users u ON u.id = ic.user_id WHERE u.email = ${email}`)[0];

test('renaming the account while the ID waits for the admin drops the «auto-check passed» mark', async () => {
  // ١) العلامة مكتوبة قبل تغيير الاسم
  const a = await registerVerified(ctx, { accountType: 'company', name: 'Friend Name' });
  const [{ id }] = await ctx.sql`SELECT id FROM users WHERE email = ${a.email}`;
  await ctx.sql`INSERT INTO identity_checks (user_id, status, reason, id_last4) VALUES (${id}, 'pending', 'ai_pass', '4321')`;
  assert.equal((await a.patch('/api/me', { name: 'اسم ثاني تمامًا' })).status, 200);
  assert.equal((await idRow(a.email)).reason, 'name_mismatch');

  // ٢) الاسم يتغيّر والفحص التلقائي لسه شغّال (يرد بعد نص ثانية)
  const b = await registerVerified(ctx, { accountType: 'company', name: 'Friend Name' });
  const before = answered;
  assert.equal((await b.upload('/api/me/identity', 'photo', await makeImage(400, 260, 'jpeg'))).status, 201);
  assert.equal((await b.patch('/api/me', { name: 'اسم ثالث مختلف' })).status, 200);
  for (let i = 0; i < 50 && answered === before; i++) await sleep(100);
  await sleep(300);
  const row = await idRow(b.email);
  assert.equal(row.status, 'pending');
  assert.notEqual(row.reason, 'ai_pass', 'the pass was for the old name');
});

test('six ID uploads at the same moment: one is kept, no photo is left behind in storage', async () => {
  const { storage } = await import('../src/integrations/storage.js');
  const live = new Set();
  const { put, delete: del } = storage;
  // صورة جوال حقيقية تاخذ وقت في المعالجة والحفظ: نأخر الحفظ عشان الطلبات تتقاطع فعلًا
  storage.put = async (key, ...rest) => {
    if (key.includes('/identity/')) live.add(key), await sleep(300);
    return put.call(storage, key, ...rest);
  };
  storage.delete = (key) => (live.delete(key), del.call(storage, key));
  try {
    const c = await registerVerified(ctx, { accountType: 'company', name: 'Burst Tech' });
    const photo = await makeImage(400, 260, 'jpeg');
    const res = await Promise.all(Array.from({ length: 6 }, () => c.upload('/api/me/identity', 'photo', photo)));
    assert.deepEqual(res.map((r) => r.status).sort(), [201, 429, 429, 429, 429, 429]);
    assert.deepEqual([...live], [(await idRow(c.email)).storage_key]);
  } finally {
    Object.assign(storage, { put, delete: del });
  }
});

test('a Wathq answer for a CR number the company has since changed is not saved on the new number', async () => {
  const { saveCrResult } = await import('../src/services/crAuto.js');
  const owner = await registerVerified(ctx, { accountType: 'company', name: 'مالك' });
  const riyadh = (await owner.get('/api/catalog')).body.cities.find((x) => x.slug === 'riyadh');
  const created = await owner.post('/api/company', { crNumber: uniqueCr(), name: 'مؤسسة الفحص العاشر', cityId: riyadh.id, phone: '0551234567' });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const [snapshot] = await ctx.sql`SELECT * FROM companies WHERE owner_id = (SELECT id FROM users WHERE email = ${owner.email})`;
  const match = { verified: true, cr: { mode: 'wathq', found: true, active: true, legalName: 'مؤسسة الفحص العاشر', status: 'Active' } };
  // الشركة غيّرت الرقم بعد ما انقرأ صفها وقبل ما تنحفظ النتيجة
  const other = uniqueCr();
  await ctx.sql`UPDATE companies SET cr_number = ${other} WHERE id = ${snapshot.id}`;
  await ctx.sql.begin((tx) => saveCrResult(tx, snapshot, match));
  let [row] = await ctx.sql`SELECT cr_verified_at, cr_verify_method FROM companies WHERE id = ${snapshot.id}`;
  assert.equal(row.cr_verified_at, null, 'the answer was for the old number');
  // نفس الرقم: تنحفظ عادي
  await ctx.sql.begin((tx) => saveCrResult(tx, { ...snapshot, cr_number: other }, match));
  [row] = await ctx.sql`SELECT cr_verified_at, cr_verify_method FROM companies WHERE id = ${snapshot.id}`;
  assert.ok(row.cr_verified_at);
  assert.equal(row.cr_verify_method, 'wathq');
});
