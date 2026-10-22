-- تغيير اسم المنصة من "صلّح" إلى "فزعة" في البيانات المحفوظة سابقًا
-- (أسماء الباقات من البيانات الأولية، وأي إعدادات موقع حفظها المالك بالاسم القديم)
UPDATE plans
SET name_ar = replace(name_ar, 'صلّح', 'فزعة'),
    name_en = replace(name_en, 'Sallah', 'Fazaa')
WHERE name_ar LIKE '%صلّح%' OR name_en LIKE '%Sallah%';

UPDATE platform_settings
SET value = replace(replace(value::text, 'صلّح', 'فزعة'), 'Sallah', 'Fazaa')::jsonb
WHERE value::text LIKE '%صلّح%' OR value::text LIKE '%Sallah%';
