-- المالك 2026-12-02: رجوع للتصميم الكلاسيكي (5 نوفمبر): نعناعي #12b76a + أصفر بدل لوحة الأخضر بالطبقات
UPDATE platform_settings
SET value = value || '{"preset":"mint","brand":"#12b76a","pop":"#ff5a3c","sun":"#ffc53d","canvas":"#e2efe5"}'::jsonb
WHERE key = 'theme' AND coalesce(value->>'preset', 'fazaa') = 'fazaa';
