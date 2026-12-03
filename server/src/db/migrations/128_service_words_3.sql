-- كلمات ناقصة من الاختبار الكبير: «الدش» ما تنفهم، «انقل اغراضي» ما تروح لنقل الأثاث
UPDATE services SET keywords = keywords || ' الدش دشي', search_text = search_text || ' الدش دشي' WHERE slug = 'satellite' AND keywords NOT LIKE '%الدش%';
UPDATE services SET keywords = keywords || ' انقل انتقل اغراض اغراضي', search_text = search_text || ' انقل انتقل اغراض اغراضي' WHERE slug = 'moving' AND keywords NOT LIKE '%انقل%';
