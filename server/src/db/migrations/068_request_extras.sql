-- "سلة خدمات": العميل يضيف خدمات ثانية من نفس الشركة في نفس الزيارة (مثلًا تنظيف مكيف + تصليح حنفية)
ALTER TABLE service_requests ADD COLUMN extra_services jsonb NOT NULL DEFAULT '[]'::jsonb;
