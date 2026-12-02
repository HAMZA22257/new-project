-- المالك: الأخضر السابق «فاقع» في الوضع النهاري ومتعب للعين → أخضر أهدأ وخلفية محايدة (الألوان المخصصة ما تتغير)
UPDATE platform_settings
SET value = value || '{"preset":"fazaa","brand":"#2a8a5a","canvas":"#f5f7f3"}'::jsonb
WHERE key = 'theme' AND coalesce(value->>'preset', 'fazaa') = 'fazaa' AND lower(coalesce(value->>'brand', '#12a150')) = '#12a150';
