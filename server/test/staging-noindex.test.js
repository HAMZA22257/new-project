// النسخة التجريبية (SITE_NOINDEX=1): محركات البحث ممنوعة من كل الموقع، وكل رد يحمل X-Robots-Tag.
import { test, before, after } from 'node:test';
import { setup, assert } from './helpers.js';

let ctx;
before(async () => {
  ctx = await setup({ SITE_NOINDEX: '1' });
});
after(() => ctx.close());

test('a staging copy is never indexed by search engines', async () => {
  const robots = await fetch(`${ctx.base}/robots.txt`);
  assert.equal(await robots.text(), 'User-agent: *\nDisallow: /\n');
  assert.equal(robots.headers.get('x-robots-tag'), 'noindex, nofollow');
  const api = await fetch(`${ctx.base}/api/settings`);
  assert.equal(api.headers.get('x-robots-tag'), 'noindex, nofollow');
});
