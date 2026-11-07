-- العمولة في نص السوق (7% على الكل)، وأسعار Pro: 199 بالشهر و1990 بالسنة (شهرين مجانًا).
-- المشتركين الحاليين يبقون على اللي دفعوه لين نهاية مدتهم.
INSERT INTO platform_settings (key, value) VALUES ('services.commission', '{"regularPercent": 7, "proPercent": 7}')
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now();

UPDATE platform_settings SET value = jsonb_set(value, '{commissionPercent}', '7'), updated_at = now() WHERE key = 'market.settings';

UPDATE plans SET
  price_halalas = 19900,
  description_ar = 'تشوف طلبات السوق قبل غيرك بنص ساعة وتقدّم عروض بلا حد، وترتيب أقوى في البحث، وقسم الشركات المميزة، وشارة Pro، وفريق لين 15 فني، وسجل عملائك، والرد التلقائي، وExcel للمحاسب، ونص عمولة الماركت، وصور وخدمات بلا حدود.',
  description_en = 'See job-board posts 30 minutes before others with unlimited offers, stronger search ranking, the Featured section, a Pro badge, up to 15 technicians, your customer list, auto-reply, accountant Excel, half the market commission, and unlimited photos and services.',
  updated_at = now()
WHERE code = 'pro_monthly';

UPDATE plans SET
  price_halalas = 199000,
  description_ar = 'كل مزايا Pro بدفعة وحدة في السنة: 1,990 ريال بدل 2,388 — شهرين مجانًا.',
  description_en = 'All Pro features with one payment a year: 1,990 SAR instead of 2,388 — two months free.',
  updated_at = now()
WHERE code = 'pro_yearly';

-- سوق الطلبات: مشتركين Pro يشوفون الشغل أول، والباقي بعد نص ساعة (NULL = لسه ما وصل لهم)
ALTER TABLE open_jobs ADD COLUMN free_notified_at timestamptz;
UPDATE open_jobs SET free_notified_at = now();
