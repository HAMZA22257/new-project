import { test, expect } from '@playwright/test';

// حماية Turnstile وهي شغّالة — بدون مفاتيح حقيقية: نعطي الصفحة مفتاحًا تجريبيًا، ونبدّل سكربت كلاودفلير بنسخة وهمية،
// ونتأكد إن الأداة تظهر وإن الرمز يوصل مع كل نموذج، وإنها تتجدد بعد كل محاولة (الرمز يصلح لمرة وحدة).
// (سياسة CSP مختبرة في server/test/turnstile.test.js؛ هنا نتجاوزها لأن السكربت الوهمي ما يجي من كلاودفلير فعلًا)
// serviceWorkers: 'block' — عامل الخدمة يتولى التنقل الثاني بنفسه فيتجاوز اعتراض الطلبات تحت
test.use({ bypassCSP: true, serviceWorkers: 'block' });

const FAKE_TURNSTILE = `
window.__tsRenders = 0; window.__tsResets = 0;
window.turnstile = {
  render(el, opts) {
    window.__tsRenders++;
    const box = document.createElement('div');
    box.textContent = 'تحقق وهمي';
    box.setAttribute('data-testid', 'turnstile-fake');
    el.appendChild(box);
    setTimeout(() => opts.callback('fake-token-' + window.__tsRenders), 30);
    return 'w' + window.__tsRenders;
  },
  reset() { window.__tsResets++; },
  remove() {},
};`;

async function withTurnstileOn(page) {
  await page.route('https://challenges.cloudflare.com/**', (route) => route.fulfill({ contentType: 'text/javascript', body: FAKE_TURNSTILE }));
  // الإعدادات تنكتب داخل الصفحة أول فتح، وتنطلب بعدين من /api/settings: نحط المفتاح التجريبي في الاثنين
  await page.route('**/*', async (route) => {
    const req = route.request();
    const isSettings = new URL(req.url()).pathname === '/api/settings';
    if (req.resourceType() !== 'document' && !isSettings) return route.fallback();
    const res = await route.fetch();
    const body = (await res.text()).replace('"turnstileSiteKey":""', '"turnstileSiteKey":"1x-test-site-key"');
    await route.fulfill({ response: res, body });
  });
}

const sentBody = (page, path) => page.waitForRequest((r) => r.method() === 'POST' && new URL(r.url()).pathname === path).then((r) => r.postDataJSON());

test('sign-in shows the human check and sends its token, then asks for a fresh one', async ({ page }) => {
  await withTurnstileOn(page);
  await page.goto('/login');
  await expect(page.getByTestId('turnstile-fake')).toBeVisible();
  await page.getByLabel('الإيميل').fill('nobody@example.com');
  await page.getByLabel('كلمة المرور', { exact: true }).fill('wrong-password-123');
  const body = sentBody(page, '/api/auth/login');
  await page.getByRole('button', { name: 'تسجيل الدخول' }).click();
  expect((await body).turnstileToken).toMatch(/^fake-token-/);
  await expect.poll(() => page.evaluate(() => window.__tsResets)).toBeGreaterThan(0);
});

test('forgot-password and contact forms send the token too', async ({ page }) => {
  await withTurnstileOn(page);
  await page.goto('/forgot-password');
  await expect(page.getByTestId('turnstile-fake')).toBeVisible();
  await page.getByLabel('الإيميل').fill('nobody@example.com');
  const forgot = sentBody(page, '/api/auth/forgot-password');
  await page.getByRole('button', { name: 'أرسل الرابط' }).click();
  expect((await forgot).turnstileToken).toMatch(/^fake-token-/);

  await page.goto('/contact');
  await expect(page.getByTestId('turnstile-fake')).toBeVisible();
  await page.getByLabel('الاسم').fill('زائر الاختبار');
  await page.getByLabel('البريد الإلكتروني').fill('visitor@example.com');
  await page.getByLabel('الموضوع').fill('سؤال عن الخدمة');
  await page.getByLabel('رسالتك').fill('أبغى أعرف كيف أطلب فني تكييف من الموقع');
  const contact = sentBody(page, '/api/contact');
  await page.getByRole('button', { name: 'أرسل الرسالة' }).click();
  expect((await contact).turnstileToken).toMatch(/^fake-token-/);
});

test('with no site key nothing changes: no widget and no Cloudflare script', async ({ page }) => {
  let loaded = false;
  page.on('request', (r) => {
    if (r.url().startsWith('https://challenges.cloudflare.com/')) loaded = true;
  });
  await page.goto('/login');
  await expect(page.getByRole('button', { name: 'تسجيل الدخول' })).toBeVisible();
  await expect(page.getByTestId('turnstile-fake')).toHaveCount(0);
  expect(loaded).toBe(false);
});
