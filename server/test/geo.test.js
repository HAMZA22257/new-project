// المحافظات والأحياء المستوردة (server/src/db/geoData.json)
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.js';
import { seedReferenceData } from '../src/db/seed.js';

let ctx;
before(async () => {
  ctx = await setup();
});
after(() => ctx.close());

const snapshot = async () => ({
  cities: await ctx.sql`SELECT id, slug, name_ar FROM cities ORDER BY id`,
  areas: await ctx.sql`SELECT id, city_id, slug, name_ar FROM areas ORDER BY id`,
});

test('all 13 regions, and the public catalog carries no district lists', async () => {
  const { body } = await ctx.client().get('/api/catalog');
  assert.equal(new Set(body.cities.map((c) => c.regionAr)).size, 13);
  assert.ok(body.cities.length >= 198);
  assert.ok(body.cities.every((c) => !('areas' in c)));
  assert.equal(body.cities[0].slug, 'riyadh');
  assert.ok(body.cities[0].areaCount > 180);
  const { areas } = (await ctx.client().get('/api/cities/riyadh/areas')).body;
  assert.equal(areas.length, body.cities[0].areaCount);
  assert.equal(areas[0].slug, 'olaya');
  assert.equal(new Set(areas.map((a) => a.nameAr)).size, areas.length);
  assert.equal((await ctx.client().get('/api/cities/nowhere/areas')).status, 404);
});

test('an existing database gets only the missing rows, once, without touching ids or slugs', async () => {
  // قاعدة قديمة: المدن الـ25 وأحياؤها الأولى فقط
  await ctx.sql`DELETE FROM areas WHERE sort_order >= 1000`;
  await ctx.sql`DELETE FROM cities WHERE sort_order >= 100`;
  await ctx.sql`DELETE FROM platform_settings WHERE key = 'geo.version'`;
  const old = await snapshot();
  assert.equal(old.cities.length, 25);
  assert.equal(old.areas.length, 84);

  await seedReferenceData();
  const full = await snapshot();
  assert.equal(full.cities.length, 198);
  assert.ok(full.areas.length > 3700);
  for (const kind of ['cities', 'areas']) {
    const byId = new Map(full[kind].map((x) => [x.id, x]));
    for (const row of old[kind]) assert.deepEqual(byId.get(row.id), row);
  }

  // إعادة الاستيراد ما تكرر شي
  await ctx.sql`DELETE FROM platform_settings WHERE key = 'geo.version'`;
  await seedReferenceData();
  assert.deepEqual(await snapshot(), full);

  // اللي تحذفه الإدارة ما يرجع مع التشغيل الجاي
  await ctx.sql`DELETE FROM areas WHERE id = ${full.areas.at(-1).id}`;
  await seedReferenceData();
  assert.equal((await snapshot()).areas.length, full.areas.length - 1);
});
