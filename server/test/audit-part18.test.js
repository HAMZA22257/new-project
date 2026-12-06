// فحص الجزء ١٨ (الصفحات العامة و«اسأل فني»): كل اختبار هنا يفشل بدون الإصلاح المقابل.
import { test, before, after } from 'node:test';
import { setup, assert, createAdmin, registerVerified, verifiedCompany } from './helpers.js';

let ctx;
let admin;
let co;

before(async () => {
  ctx = await setup();
  admin = await createAdmin(ctx);
  co = await verifiedCompany(ctx, admin);
});
after(() => ctx.close());

test('deleting an answer twice at the same moment lowers the answers count once', async () => {
  const other = await verifiedCompany(ctx, admin, { name: 'شركة البرودة الثانية' });
  const customer = await registerVerified(ctx);
  const asked = await customer.post('/api/questions', { serviceId: co.service.id, title: 'ليش المكيف يقطّر ماي من الوحدة الداخلية؟' });
  assert.equal(asked.status, 201, JSON.stringify(asked.body));
  const qid = asked.body.question.id;
  const body = 'غالبًا مجرى التصريف مسدود ويحتاج تنظيف، وممكن يكون الفلتر وسخ ويجمّد الثلج على المبخر.';
  const mine = await co.owner.post(`/api/questions/${qid}/answers`, { body });
  assert.equal(mine.status, 201, JSON.stringify(mine.body));
  assert.equal((await other.owner.post(`/api/questions/${qid}/answers`, { body })).status, 201);

  await Promise.all(Array.from({ length: 6 }, () => co.owner.del(`/api/questions/answers/${mine.body.id}`)));
  const [{ answers_count: n }] = await ctx.sql`SELECT answers_count FROM questions WHERE id = ${qid}`;
  assert.equal(n, 1, `answers_count: ${n}`);
});

test('a "best companies" page opened before there were 3 companies works once the third joins', async () => {
  const path = `/api/best/${co.service.slug}/${co.city.slug}`;
  await ctx.sql`DELETE FROM best_lists`;
  const guest = ctx.client();
  // شركتان بس (الأولى + شركة الاختبار السابق): الصفحة لسا ما تنعرض
  assert.equal((await guest.get(path)).status, 404);
  await verifiedCompany(ctx, admin, { name: 'شركة النسيم الثالثة' });
  const res = await guest.get(path);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.companies.length, 3);
});
