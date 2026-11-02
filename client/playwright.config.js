import { existsSync } from 'node:fs';
import { defineConfig, devices } from '@playwright/test';

// اختبارات بمتصفح حقيقي (كأنها عميل وشركة) + فحص سهولة الاستخدام — على موقع تجريبي مؤقت (scripts/e2e-server.mjs)
//   npm run e2e   (يبني الواجهة أول)
// المنفذ يتغيّر بـ E2E_PORT لو 4199 مشغول (نفس المتغير في scripts/e2e-server.mjs)
const PORT = Number(process.env.E2E_PORT || 4199);

// متصفح مثبّت على الجهاز: كروم، وإلا بريف (متصفح صاحب الموقع)، وإلا متصفح Playwright نفسه
const installed = (exe) => [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA]
  .map((dir) => dir && `${dir}/${exe}`).find((path) => path && existsSync(path));
const hasChrome = process.platform !== 'win32' || !!installed('Google/Chrome/Application/chrome.exe');
const brave = process.platform === 'win32' && !hasChrome ? installed('BraveSoftware/Brave-Browser/Application/brave.exe') : null;
const browser = process.env.CI ? {} : hasChrome ? { channel: 'chrome' } : brave ? { launchOptions: { executablePath: brave } } : {};

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: [['list']],
  use: { baseURL: `http://127.0.0.1:${PORT}`, locale: 'ar-SA', timezoneId: 'Asia/Riyadh', trace: 'retain-on-failure', colorScheme: 'light' },
  // على جهاز صاحب الموقع: كروم المثبّت (حماية ويندوز أحيانًا تقفل متصفح الاختبار وقت الفحص وتطلع "Executable doesn't exist").
  // في CI: المتصفح اللي ينزّله Playwright.
  projects: [{ name: 'chrome', use: { ...devices['Desktop Chrome'], ...browser } }],
  webServer: {
    command: 'node ../scripts/e2e-server.mjs',
    url: `http://127.0.0.1:${PORT}/api/settings`,
    timeout: 180_000,
    reuseExistingServer: false,
    stdout: 'ignore',
  },
});
