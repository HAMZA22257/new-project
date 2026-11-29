-- المالك اختار تدريجة الأخضر الجديدة: تتحدث بس المواقع اللي على الافتراضي القديم (الألوان المخصصة ما تتغير)
UPDATE platform_settings
SET value = value || '{"preset":"fazaa","brand":"#6b9071","canvas":"#f4f8ee"}'::jsonb
WHERE key = 'theme' AND coalesce(value->>'preset', 'fazaa') = 'fazaa' AND lower(coalesce(value->>'brand', '#12b76a')) = '#12b76a';
