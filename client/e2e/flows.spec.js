import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test, expect } from '@playwright/test';

// اختبارات كأنها عميل وشركة حقيقيين على الموقع التجريبي (scripts/e2e-server.mjs)
const info = () => JSON.parse(fs.readFileSync(process.env.E2E_INFO || path.join(os.tmpdir(), 'fazaa-e2e.json'), 'utf8'));

async function login(page, { email, password }) {
  await page.goto('/login');
  await page.getByLabel('الإيميل').fill(email);
  await page.getByLabel('كلمة المرور', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'تسجيل الدخول' }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

test('the assistant understands a problem in everyday words and shows the best companies', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'مساعد فزعة', exact: true }).click();
  const box = page.getByLabel('اكتب رسالتك');
  await box.fill('المكيف ما يبرد في الرياض');
  await box.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'مساعد فزعة' });
  // أول رد يحمّل المحادثة والكتالوج — على جهاز مشغول (بعد اختبارات الخادم) ياخذ أكثر من 10 ثواني أحيانًا
  await expect(dialog.getByRole('link', { name: /مؤسسة البرودة للتكييف/ })).toBeVisible({ timeout: 30_000 });
  await expect(dialog.getByText('ضمان 30 يوم')).toBeVisible();
  // يتذكر المدينة من السؤال اللي قبل
  await box.fill('أبي سباك');
  await box.press('Enter');
  await expect(dialog.getByRole('link', { name: /مؤسسة السباكة السريعة/ })).toBeVisible();
});

test('search tolerates a typo and says the results are close matches', async ({ page }) => {
  await page.goto(`/search?q=${encodeURIComponent('تكيف')}`);
  await expect(page.getByText(/يمكن قصدك/)).toBeVisible();
  await expect(page.getByRole('link', { name: /مؤسسة البرودة للتكييف/ }).first()).toBeVisible();
});

test('guarantee: the customer claims it, the company schedules a free visit, the customer sees it', async ({ browser }) => {
  const { ref, customer, owner } = info();
  const c = await browser.newPage();
  await login(c, customer);
  await c.goto(`/account/requests/${ref}`);
  await c.getByRole('button', { name: /اطلب الضمان/ }).click();
  await c.getByLabel('وش المشكلة؟').fill('المكيف رجع يسرّب ماء من يومين');
  await c.getByRole('button', { name: 'أرسل للشركة' }).click();
  await expect(c.getByText(/أرسلنا طلب الضمان للشركة/).first()).toBeVisible();

  const o = await browser.newPage();
  await login(o, owner);
  await o.goto(`/company/requests/${ref}`);
  await expect(o.getByText('العميل طلب الضمان')).toBeVisible();
  await o.getByRole('button', { name: 'حدد زيارة مجانية' }).click();
  const day = new Date(Date.now() + 3 * 3600_000 + 2 * 86_400_000).toISOString().slice(0, 10);
  await o.getByLabel('يوم الزيارة').fill(day);
  await o.getByRole('button', { name: 'أرسل الموعد للعميل' }).click();
  await expect(o.getByText(/زيارة ضمان مجانية يوم/)).toBeVisible();

  await c.reload();
  await expect(c.getByText(/زيارة ضمان مجانية يوم/)).toBeVisible();
  await c.getByRole('button', { name: 'انحلت المشكلة' }).click();
  await expect(c.getByText('انحلت مشكلة الضمان')).toBeVisible();
});
