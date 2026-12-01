-- المالك اختار «الأخضر الأقوى»: تتحدث بس المواقع اللي على الأخضر السابق (الألوان المخصصة ما تتغير)
UPDATE platform_settings
SET value = value || '{"preset":"fazaa","brand":"#12a150","canvas":"#f3fcf5"}'::jsonb
WHERE key = 'theme' AND coalesce(value->>'preset', 'fazaa') = 'fazaa' AND lower(coalesce(value->>'brand', '#6b9071')) = '#6b9071';
