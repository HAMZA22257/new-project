// 141_faq_platform_truth: الأسئلة الشائعة المحفوظة بالنص القديم تتصلّح، واللي عدّله المدير يبقى، وسؤال الفني المستقل ينضاف مرة وحدة
import { test, before, after } from 'node:test';
import { readFileSync } from 'node:fs';
import { setup, assert } from './helpers.js';

let ctx;
before(async () => { ctx = await setup(); });
after(() => ctx.close());

test('FAQ migration: old default answers are corrected, admin edits stay, the technician question is added once', async () => {
  // مفتاح خاص بالاختبار عشان ما نلمس أسئلة الموقع اللي تستخدمها اختبارات ثانية
  const key = `test.faq.${Date.now()}`;
  const migration = readFileSync(new URL('../src/db/migrations/141_faq_platform_truth.sql', import.meta.url), 'utf8').replaceAll("'site.faq'", `'${key}'`);
  const items = [
    { audience: 'customers', qAr: 'أدفع لفزعة مقابل الخدمة؟', aAr: 'لا. في خدمات الشركات الاتفاق والدفع يكون على طول بينك وبين مقدم الخدمة. الدفع عن طريق المنصة بس في فزعة ماركت.', qEn: 'Do I pay Fazaa for the service?', aEn: 'No.' },
    { audience: 'companies', qAr: 'متى تطلع شركتي للعملاء؟', aAr: 'جواب كتبه المدير بنفسه', qEn: 'When?', aEn: 'Admin text' },
  ];
  await ctx.sql`INSERT INTO platform_settings (key, value) VALUES (${key}, ${ctx.sql.json({ items })})`;

  await ctx.sql.unsafe(migration);
  await ctx.sql.unsafe(migration); // مرة ثانية: ما يتكرر شي
  const saved = (await ctx.sql`SELECT value FROM platform_settings WHERE key = ${key}`)[0].value.items;

  assert.equal(saved.length, 3);
  assert.equal(saved[0].qAr, 'كيف أدفع؟ وفلوسي مضمونة؟');
  assert.match(saved[0].aAr, /ينحفظ عندنا/);
  assert.equal(saved[0].audience, 'customers');
  assert.equal(saved[1].aAr, 'جواب كتبه المدير بنفسه');
  assert.equal(saved[2].qAr, 'أقدر أسجّل بدون سجل تجاري؟');
  assert.equal(saved[2].audience, 'companies');
  await ctx.sql`DELETE FROM platform_settings WHERE key = ${key}`;
});
