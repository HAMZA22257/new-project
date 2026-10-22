-- خطوط الموقع الجديدة (طلب المالك): العربي Almarai (ناعم ونظيف ومريح للعين) والإنجليزي Plus Jakarta Sans.
-- الخط العربي المحفوظ سابقًا (IBM Plex أو Readex Pro — رفضهما المالك) يتحول للجديد، ويبقى أي اختيار آخر كما هو.
UPDATE platform_settings
SET value = jsonb_set(value, '{font}', '"almarai"'), updated_at = now()
WHERE key = 'site.theme' AND coalesce(value->>'font', 'plex') IN ('plex', 'readex');
