-- تكملة 130: كلمات ما انضافت (الفحص كان على جزء من كلمة) + «ابي استقدام عاملة» ≠ تنظيف منازل
UPDATE services SET keywords = keywords || ' باب', search_text = search_text || ' باب' WHERE slug = 'metalwork' AND ' ' || keywords || ' ' NOT LIKE '% باب %';
UPDATE services SET keywords = keywords || ' مويه', search_text = search_text || ' مويه' WHERE slug = 'water-filters' AND ' ' || keywords || ' ' NOT LIKE '% مويه %';
UPDATE services SET keywords = keywords || ' موية', search_text = search_text || ' موية' WHERE slug = 'water-filters' AND ' ' || keywords || ' ' NOT LIKE '% موية %';
UPDATE services SET keywords = keywords || ' شرب', search_text = search_text || ' شرب' WHERE slug = 'water-filters' AND ' ' || keywords || ' ' NOT LIKE '% شرب %';
UPDATE services SET keywords = keywords || ' عامله', search_text = search_text || ' عامله' WHERE slug = 'recruitment' AND ' ' || keywords || ' ' NOT LIKE '% عامله %';
UPDATE services SET keywords = keywords || ' عماله', search_text = search_text || ' عماله' WHERE slug = 'recruitment' AND ' ' || keywords || ' ' NOT LIKE '% عماله %';
UPDATE services SET keywords = keywords || ' خادمه', search_text = search_text || ' خادمه' WHERE slug = 'recruitment' AND ' ' || keywords || ' ' NOT LIKE '% خادمه %';
