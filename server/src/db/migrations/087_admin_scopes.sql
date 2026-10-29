-- مساعدين للإدارة بصلاحيات محدودة: الصاحب (بدون صلاحيات محددة) يشوف كل شي، والمساعد يشوف بس أقسامه
-- support = الدعم والطلبات، moderation = التقييمات والبلاغات والهويات، companies = الشركات، finance = المدفوعات والباقات والأكواد، content = محتوى الموقع والتصنيفات
ALTER TABLE users ADD COLUMN admin_scopes text[]
  CHECK (admin_scopes IS NULL OR admin_scopes <@ ARRAY['support', 'moderation', 'companies', 'finance', 'content']::text[]);
