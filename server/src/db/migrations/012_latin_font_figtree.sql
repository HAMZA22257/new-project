-- الخط الإنجليزي الجديد: Figtree بدل Plus Jakarta Sans (طلب المالك إصلاح الإنجليزي).
-- Plus Jakarta فيه مسافة بين الكلمات ضيقة جدًا (نصف المعتاد تقريبًا) فتلتصق الكلمات. يبقى أي اختيار آخر كما هو.
UPDATE platform_settings
SET value = jsonb_set(value, '{latinFont}', '"figtree"'), updated_at = now()
WHERE key = 'site.theme' AND coalesce(value->>'latinFont', 'jakarta') = 'jakarta';
