-- فزعة Pro: مزايا أكثر + السنوي 1000 ريال (يوفّر 800 ريال مقابل 12 شهر × 150)
UPDATE plans SET price_halalas = 100000, updated_at = now() WHERE code = 'pro_yearly' AND price_halalas = 70000;

UPDATE plans SET
  description_ar = 'شارة Pro، وظهور أعلى في البحث وقسم الشركات المميزة، وفريق فنيين لين 15، وسجل عملائك، والرد التلقائي، ونص عمولة الماركت، وصور وخدمات بلا حدود.',
  description_en = 'Pro badge, higher placement in search and the Featured section, up to 15 technicians, your customer list, auto-reply, half the market commission, and unlimited photos and services.',
  updated_at = now()
WHERE code = 'pro_monthly';

UPDATE plans SET
  description_ar = 'كل مزايا Pro بدفعة وحدة في السنة: 1000 ريال بدل 1800 — توفّر 800 ريال.',
  description_en = 'All Pro features with one payment a year: 1,000 SAR instead of 1,800 — save 800 SAR.',
  updated_at = now()
WHERE code = 'pro_yearly';

-- المزايا الجديدة داخل كل باقة (تقدر تتعدل من لوحة الإدارة)
UPDATE plans SET features = '{"teamMembers": 15, "crm": true, "autoReply": true, "proBadge": true, "searchBoost": true, "marketCommissionDiscount": 50}'::jsonb || features
WHERE tier = 'pro';
UPDATE plans SET features = '{"teamMembers": 1, "crm": false, "autoReply": false, "proBadge": false, "searchBoost": false, "marketCommissionDiscount": 0}'::jsonb || features
WHERE tier = 'free';
