-- إشعارات الجوال: كل مستخدم يختار وش يوصله (الطلبات، الرسايل، الماركت، التذكيرات) — الأمان والدفع توصل دايمًا
ALTER TABLE users ADD COLUMN IF NOT EXISTS push_prefs jsonb NOT NULL DEFAULT '{}';
