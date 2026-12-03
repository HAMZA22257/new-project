-- العشرة آلاف (الجولة الثانية): كالون، تنظيف سيارات، وشيل كلمات تخطف خدمات ثانية
UPDATE services SET keywords = keywords || ' كالون', search_text = search_text || ' كالون' WHERE slug = 'locksmith' AND ' ' || keywords || ' ' NOT LIKE '% كالون %';
UPDATE services SET keywords = keywords || ' تنظيف', search_text = search_text || ' تنظيف' WHERE slug = 'car-wash' AND ' ' || keywords || ' ' NOT LIKE '% تنظيف %';
-- «حمام» في المسابح يخطف «الحمام يسرب» من السباكة؛ «سباحه» و«مسبح» تكفي
UPDATE services SET keywords = trim(regexp_replace(' ' || keywords || ' ', ' حمام ', ' ', 'g')), search_text = trim(regexp_replace(' ' || search_text || ' ', ' حمام ', ' ', 'g')) WHERE slug = 'pools';
-- «امي/ابوي» صارت كلمات ضعيفة: التمريض يحتاج كلمات الرعاية نفسها («امي تحتاج احد يعتني فيها»)
UPDATE services SET keywords = keywords || ' يعتني', search_text = search_text || ' يعتني' WHERE slug = 'home-nursing' AND ' ' || keywords || ' ' NOT LIKE '% يعتني %';
UPDATE services SET keywords = keywords || ' يتابعه', search_text = search_text || ' يتابعه' WHERE slug = 'home-nursing' AND ' ' || keywords || ' ' NOT LIKE '% يتابعه %';
UPDATE services SET keywords = keywords || ' يعتني', search_text = search_text || ' يعتني' WHERE slug = 'pet-care' AND ' ' || keywords || ' ' NOT LIKE '% يعتني %';
UPDATE services SET keywords = keywords || ' بطريه', search_text = search_text || ' بطريه' WHERE slug = 'car-electric' AND ' ' || keywords || ' ' NOT LIKE '% بطريه %';
UPDATE services SET keywords = keywords || ' صدام', search_text = search_text || ' صدام' WHERE slug = 'body-paint' AND ' ' || keywords || ' ' NOT LIKE '% صدام %';

-- جولة التصليح سؤال سؤال: كلمات ناقصة («خلاط»، «ترمش»، «ترسبات»…) و«طرد» للتوصيل مو للحشرات
UPDATE services SET keywords = keywords || ' ترمش', search_text = search_text || ' ترمش' WHERE slug = 'electricity' AND ' ' || keywords || ' ' NOT LIKE '% ترمش %';
UPDATE services SET keywords = keywords || ' تعبئه', search_text = search_text || ' تعبئه' WHERE slug = 'car-ac' AND ' ' || keywords || ' ' NOT LIKE '% تعبئه %';
UPDATE services SET keywords = keywords || ' ترسبات', search_text = search_text || ' ترسبات' WHERE slug = 'tank-cleaning' AND ' ' || keywords || ' ' NOT LIKE '% ترسبات %';
UPDATE services SET keywords = keywords || ' خلاط', search_text = search_text || ' خلاط' WHERE slug = 'plumbing' AND ' ' || keywords || ' ' NOT LIKE '% خلاط %';
UPDATE services SET keywords = keywords || ' طرد', search_text = search_text || ' طرد' WHERE slug = 'courier' AND ' ' || keywords || ' ' NOT LIKE '% طرد %';
UPDATE services SET keywords = keywords || ' تركيب', search_text = search_text || ' تركيب' WHERE slug = 'aluminum-glass' AND ' ' || keywords || ' ' NOT LIKE '% تركيب %';
-- «طبلون الكهرباء» للكهرباء و«لمبة المكينة» للسيارات؛ «طرد الحمام» = حشرات وطيور؛ «شبابيك/المنيوم» للألمنيوم مو التركيب العام
UPDATE services SET keywords = keywords || ' طبلون', search_text = search_text || ' طبلون' WHERE slug = 'electricity' AND ' ' || keywords || ' ' NOT LIKE '% طبلون %';
UPDATE services SET keywords = keywords || ' لمبه', search_text = search_text || ' لمبه' WHERE slug = 'car-maintenance' AND ' ' || keywords || ' ' NOT LIKE '% لمبه %';
UPDATE services SET keywords = keywords || ' طرد', search_text = search_text || ' طرد' WHERE slug = 'pest-control' AND ' ' || keywords || ' ' NOT LIKE '% طرد %';
UPDATE services SET keywords = keywords || ' حمام', search_text = search_text || ' حمام' WHERE slug = 'pest-control' AND ' ' || keywords || ' ' NOT LIKE '% حمام %';
UPDATE services SET keywords = trim(regexp_replace(' ' || keywords || ' ', ' شبابيك ', ' ', 'g')), search_text = trim(regexp_replace(' ' || search_text || ' ', ' شبابيك ', ' ', 'g')) WHERE slug = 'installation';
UPDATE services SET keywords = trim(regexp_replace(' ' || keywords || ' ', ' المنيوم ', ' ', 'g')), search_text = trim(regexp_replace(' ' || search_text || ' ', ' المنيوم ', ' ', 'g')) WHERE slug = 'installation';
UPDATE services SET keywords = keywords || ' حمام', search_text = search_text || ' حمام' WHERE slug = 'plumbing' AND ' ' || keywords || ' ' NOT LIKE '% حمام %';
