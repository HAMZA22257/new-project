-- "فني مستقل": يشتغل لحاله بدون شركة ولا سجل تجاري — يستخدم نفس ملف الشركة (خدمات، طلبات، تقييمات، Pro)
-- business = منشأة بسجل تجاري (يتوثق عبر واثق)، individual = فني مستقل (يتوثق برقم جواله)
ALTER TABLE companies ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'business' CHECK (kind IN ('business', 'individual'));
-- رقم وثيقة العمل الحر (اختياري — من منصة العمل الحر)
ALTER TABLE companies ADD COLUMN IF NOT EXISTS freelance_doc text CHECK (freelance_doc ~ '^[A-Za-z0-9-]{4,30}$');
-- نوع الحساب اللي اختاره وقت التسجيل (عشان صفحة الإعداد تبدأ بالنوع الصح)
ALTER TABLE users ADD COLUMN IF NOT EXISTS business_kind text CHECK (business_kind IN ('business', 'individual'));
