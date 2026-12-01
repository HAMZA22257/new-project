import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

// فحص سهولة الاستخدام (WCAG 2 A/AA) بأداة axe على أهم الصفحات بالوضعين الفاتح والغامق:
// قارئ الشاشة، أسماء الأزرار والحقول، ترتيب العناوين، وضوح الألوان... المشاكل "الخطيرة" و"الحرجة" توقف الاختبار.
const info = () => JSON.parse(fs.readFileSync(process.env.E2E_INFO || path.join(os.tmpdir(), 'fazaa-e2e.json'), 'utf8'));

// قرار المالك (2026-10-23): زر واتساب الأخضر وشارات اللون المرجاني تبقى بلونها رغم إن التباين أقل من 4.5
const ACCEPTED = ['a.wa-fab', '.bg-coral-600'];

// دوال: بيانات الموقع التجريبي ما تنكتب إلا بعد ما يشتغل
const PAGES = {
  home: () => '/',
  search: () => '/search?service=ac',
  company: () => `/companies/${info().companySlug}`,
  login: () => '/login',
  faq: () => '/faq',
  score: () => '/fazaa-score',
  market: () => '/market',
};

async function check(page, url) {
  await page.goto(url);
  await page.waitForLoadState('networkidle');
  // نستنى الحركات (الظهور والتلاشي) تخلص عشان الفحص يشوف الألوان بشكلها النهائي
  await page.waitForFunction(() => document.getAnimations().every((a) => a.timeline !== document.timeline || a.playState !== 'running' || a.effect?.getComputedTiming().iterations === Infinity), null, { timeout: 15000 });
  await page.waitForTimeout(300);
  let builder = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']);
  for (const sel of ACCEPTED) builder = builder.exclude(sel);
  const { violations } = await builder.analyze();
  const bad = violations.filter((v) => ['critical', 'serious'].includes(v.impact));
  const summary = bad.map((v) => `${v.id} (${v.impact}): ${v.help}\n  ${v.nodes.slice(0, 5).map((n) => `${n.target.join(' ')} — ${(n.failureSummary || '').split('\n')[1] || ''}`).join('\n  ')}`).join('\n');
  expect(bad, summary).toEqual([]);
}

for (const colorScheme of ['light', 'dark']) {
  test.describe(colorScheme, () => {
    test.use({ colorScheme });

    for (const [name, url] of Object.entries(PAGES)) {
      test(`accessibility: ${name} (${colorScheme})`, async ({ page }) => check(page, url()));
    }

    // الرئيسية للعميل ترتيب أقسامها (وألوان طبقاتها) غير الزائر
    test(`accessibility: signed-in customer home (${colorScheme})`, async ({ page }) => {
      const { email, password } = info().customer;
      await page.goto('/login');
      await page.getByLabel('الإيميل').fill(email);
      await page.getByLabel('كلمة المرور', { exact: true }).fill(password);
      await page.locator('form button[type="submit"]').first().click();
      await page.waitForURL((u) => !u.pathname.startsWith('/login'));
      await check(page, '/');
    });
  });
}
