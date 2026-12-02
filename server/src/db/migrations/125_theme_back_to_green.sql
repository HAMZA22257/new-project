-- المالك: رجّع الأخضر السابق (124 كان أهدى من اللازم) — يتغير بس لو الموقع لسه على لون 124
UPDATE platform_settings
SET value = value || '{"preset":"fazaa","brand":"#12a150","canvas":"#f3fcf5"}'::jsonb
WHERE key = 'theme' AND lower(coalesce(value->>'brand', '')) = '#2a8a5a';
