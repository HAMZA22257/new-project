-- الهوية الجديدة (اختيار المالك 2026-10-19): خط Rubik للعربي والإنجليزي، وألوان "فزعة" النعناعية.
-- الألوان الجاهزة تتحدث تلقائيًا من الخادم؛ هنا نحوّل الخط المحفوظ للموقع الحالي إلى Rubik.
UPDATE platform_settings
SET value = value || '{"font": "rubik", "latinFont": "rubik"}'::jsonb, updated_at = now()
WHERE key = 'site.theme';
