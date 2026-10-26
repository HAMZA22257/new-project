import { defineConfig, devices } from '@playwright/test';

// اختبارات بمتصفح حقيقي (كأنها عميل وشركة) + فحص سهولة الاستخدام — على موقع تجريبي مؤقت (scripts/e2e-server.mjs)
//   npm run e2e   (يبني الواجهة أول)
export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: [['list']],
  use: { baseURL: 'http://127.0.0.1:4199', locale: 'ar-SA', timezoneId: 'Asia/Riyadh', trace: 'retain-on-failure', colorScheme: 'light' },
  // على جهاز صاحب الموقع: كروم المثبّت (حماية ويندوز أحيانًا تقفل متصفح الاختبار وقت الفحص وتطلع "Executable doesn't exist").
  // في CI: المتصفح اللي ينزّله Playwright.
  projects: [{ name: 'chrome', use: { ...devices['Desktop Chrome'], ...(process.env.CI ? {} : { channel: 'chrome' }) } }],
  webServer: {
    command: 'node ../scripts/e2e-server.mjs',
    url: 'http://127.0.0.1:4199/api/settings',
    timeout: 180_000,
    reuseExistingServer: false,
    stdout: 'ignore',
  },
});
