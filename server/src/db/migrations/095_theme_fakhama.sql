-- الشكل الجديد للموقع كله «فخامة» (اختيار صاحب الموقع): لؤلؤي + حبر + زعفراني وخط IBM Plex.
-- ينقل الإعدادات المحفوظة بالطقم النعناعي الافتراضي فقط (لو أحد اختار ألوان ثانية تبقى)
UPDATE platform_settings
SET value = value || '{"preset":"fakhama","brand":"#15171a","pop":"#d1452b","sun":"#e4a73a","canvas":"#fbfaf7","font":"plex","latinFont":"plex"}'::jsonb
WHERE key = 'theme' AND coalesce(value->>'preset', 'fazaa') = 'fazaa' AND lower(coalesce(value->>'brand', '#12b76a')) = '#12b76a';
