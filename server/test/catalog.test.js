// قائمة الخدمات: الخدمات الجديدة تصل للمواقع القائمة مرة واحدة، وما حذفه المالك لا يرجع أبدًا
import { test, before, after } from 'node:test';
import { setup, assert } from './helpers.js';

let ctx;
before(async () => {
  ctx = await setup();
});
after(() => ctx.close());

const slugs = async () => (await ctx.sql`SELECT slug FROM services`).map((r) => r.slug);

test('a new site gets the full catalog, with "Business services" before "Other"', async () => {
  const list = await slugs();
  for (const slug of ['ac', 'plumbing', 'locksmith', 'roadside', 'government-services', 'tutoring', 'septic', 'water-tanker', 'fire-safety', 'home-nursing']) assert.ok(list.includes(slug), slug);
  const cats = (await ctx.sql`SELECT slug FROM categories ORDER BY sort_order, id`).map((r) => r.slug);
  assert.ok(cats.indexOf('business') < cats.indexOf('other'));
  assert.ok(cats.indexOf('care') < cats.indexOf('other'), 'Health & care sits before Other');
});

test('upgrading an older site adds only the new services, and owner deletions stick', async () => {
  const { seedReferenceData } = await import('../src/db/seed.js');
  // موقع من قبل نظام الإصدارات: حذف المالك خدمة أصلية، والخدمات الجديدة لم تُضف بعد
  await ctx.sql`DELETE FROM platform_settings WHERE key = 'catalog.version'`;
  await ctx.sql`DELETE FROM services WHERE slug IN ('carpentry', 'locksmith')`;
  await ctx.sql`DELETE FROM services WHERE category_id = (SELECT id FROM categories WHERE slug = 'business')`;
  await ctx.sql`DELETE FROM categories WHERE slug = 'business'`;
  await seedReferenceData();

  let list = await slugs();
  assert.ok(list.includes('locksmith'), 'a new service reaches older sites');
  assert.ok(list.includes('accounting'), 'a new category arrives with its services');
  assert.ok(!list.includes('carpentry'), 'an original service the owner deleted is not brought back');

  // بعد الترقية: حذف المالك لخدمة جديدة يبقى محذوفًا أيضًا
  await ctx.sql`DELETE FROM services WHERE slug = 'locksmith'`;
  await seedReferenceData();
  list = await slugs();
  assert.ok(!list.includes('locksmith'));
});
