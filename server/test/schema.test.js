// فحص القاعدة عند التشغيل: قائمة الأعمدة (schema-columns.json) لازم تطابق قاعدة جديدة بكل ملفات التحديث،
// ولو اختفى عمود من قاعدة شغّالة ينكشف ويوصل تنبيه للإدارة.
// بعد أي ملف تحديث يضيف أو يشيل عمود: UPDATE_SCHEMA_MANIFEST=1 node scripts/run-tests.js test/schema.test.js
import { test, before, after } from 'node:test';
import fs from 'node:fs';
import { setup, assert } from './helpers.js';

let ctx;
before(async () => {
  ctx = await setup();
});
after(() => ctx.close());

test('the column list matches a fresh database; a lost column is reported to the admin', async () => {
  const { MANIFEST, currentColumns, missingColumns, checkSchema } = await import('../src/db/schemaCheck.js');
  const fresh = await currentColumns();
  if (process.env.UPDATE_SCHEMA_MANIFEST === '1') fs.writeFileSync(MANIFEST, `${JSON.stringify(fresh, null, 0).replace(/","/g, '",\n"')}\n`);
  const listed = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
  assert.deepEqual(listed, fresh, 'schema-columns.json is out of date — run: UPDATE_SCHEMA_MANIFEST=1 node scripts/run-tests.js test/schema.test.js');
  assert.deepEqual(await missingColumns(), []);

  await ctx.sql`ALTER TABLE service_requests DROP COLUMN assigned_to CASCADE`;
  assert.deepEqual(await checkSchema(), ['service_requests.assigned_to']);
  const [err] = await ctx.sql`SELECT source, path, message FROM error_logs WHERE path = 'job:schema-check'`;
  assert.match(err.message, /service_requests\.assigned_to/);
});
