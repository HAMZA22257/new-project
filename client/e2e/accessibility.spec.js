import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

// فحص سهولة الاستخدام (WCAG 2 A/AA) بأداة axe على أهم الصفحات: قارئ الشاشة، أسماء الأزرار والحقول، ترتيب العناوين...
// المشاكل "الخطيرة" و"الحرجة" توقف الاختبار.
const info = () => JSON.parse(fs.readFileSync(process.env.E2E_INFO || path.join(os.tmpdir(), 'fazaa-e2e.json'), 'utf8'));

// قرار المالك (2026-10-23): زر واتساب الأخضر وشارات اللون المرجاني تبقى بلونها رغم إن التباين أقل من 4.5
const ACCEPTED = ['a.wa-fab', '.bg-coral-600'];

const pages = () => [
  ['home', '/'],
  ['search', '/search?service=ac'],
  ['company', `/companies/${info().companySlug}`],
  ['login', '/login'],
  ['faq', '/faq'],
  ['score', '/fazaa-score'],
  ['market', '/market'],
];

for (const [name, url] of [['home', '/'], ['search', ''], ['company', ''], ['login', ''], ['faq', ''], ['score', ''], ['market', '']]) {
  test(`accessibility: ${name}`, async ({ page }) => {
    const target = url || pages().find(([n]) => n === name)[1];
    await page.goto(target);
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
  });
}
