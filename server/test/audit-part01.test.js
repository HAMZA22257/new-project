// فحص الجزء ١ (التشغيل والطبقة الوسطى): كل اختبار هنا كان يفشل قبل الإصلاح.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';

// قيمة غلط في الإعداد: قبل الإصلاح كانت تحوّل كل الحدود إلى NaN فما ينحجب أي طلب
process.env.RATE_LIMIT_FACTOR = 'abc';
const { limits } = await import('../src/middleware/security.js');
const { redact } = await import('../src/lib/logger.js');
const { sql } = await import('../src/db/index.js');

after(() => sql.end({ timeout: 2 }));

test('a non-numeric RATE_LIMIT_FACTOR does not switch the rate limits off', async () => {
  const app = express();
  app.get('/x', limits.search, (_req, res) => res.json({ ok: true }));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = `http://127.0.0.1:${server.address().port}/x`;
  let last;
  // حد البحث 120 بالدقيقة: الطلب 121 لازم ينرفض
  for (let i = 0; i < 121; i++) {
    last = await fetch(url);
    await last.arrayBuffer();
  }
  server.close();
  assert.equal(last.status, 429);
});

test('redact hides secrets nested deeper than four levels', () => {
  const deep = { a: { b: { c: { d: { e: { password: 'hunter2', token: 'abc' } } } } } };
  assert.ok(!JSON.stringify(redact(deep)).includes('hunter2'));
});

test('redact never returns a circular object (logging must not throw)', () => {
  const socket = { name: 'socket' };
  socket.self = socket;
  assert.doesNotThrow(() => JSON.stringify(redact({ err: socket })));
});
