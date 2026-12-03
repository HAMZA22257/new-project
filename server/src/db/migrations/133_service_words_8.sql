-- جولة ثالثة (63 سؤال جديد): كلمات ناقصة، و«يعتني» مو للحيوانات (و«الشجرة» لحالها مو تنسيق حدائق)
UPDATE services SET keywords = btrim(regexp_replace(' ' || keywords || ' ', ' يعتني ', ' ', 'g')) WHERE slug = 'pet-care';
UPDATE services SET keywords = keywords || ' ماسوره', search_text = search_text || ' ماسوره' WHERE slug = 'plumbing' AND ' ' || keywords || ' ' NOT LIKE '% ماسوره %';
UPDATE services SET keywords = keywords || ' مواسير', search_text = search_text || ' مواسير' WHERE slug = 'plumbing' AND ' ' || keywords || ' ' NOT LIKE '% مواسير %';
UPDATE services SET keywords = keywords || ' انفجرت', search_text = search_text || ' انفجرت' WHERE slug = 'plumbing' AND ' ' || keywords || ' ' NOT LIKE '% انفجرت %';
UPDATE services SET keywords = keywords || ' انفجر', search_text = search_text || ' انفجر' WHERE slug = 'plumbing' AND ' ' || keywords || ' ' NOT LIKE '% انفجر %';
UPDATE services SET keywords = keywords || ' مصرفه', search_text = search_text || ' مصرفه' WHERE slug = 'plumbing' AND ' ' || keywords || ' ' NOT LIKE '% مصرفه %';
UPDATE services SET keywords = keywords || ' يقص', search_text = search_text || ' يقص' WHERE slug = 'gardening' AND ' ' || keywords || ' ' NOT LIKE '% يقص %';
UPDATE services SET keywords = keywords || ' اشجار', search_text = search_text || ' اشجار' WHERE slug = 'gardening' AND ' ' || keywords || ' ' NOT LIKE '% اشجار %';
UPDATE services SET keywords = keywords || ' امي', search_text = search_text || ' امي' WHERE slug = 'home-nursing' AND ' ' || keywords || ' ' NOT LIKE '% امي %';
UPDATE services SET keywords = keywords || ' ابوي', search_text = search_text || ' ابوي' WHERE slug = 'home-nursing' AND ' ' || keywords || ' ' NOT LIKE '% ابوي %';
UPDATE services SET keywords = keywords || ' مسن', search_text = search_text || ' مسن' WHERE slug = 'home-nursing' AND ' ' || keywords || ' ' NOT LIKE '% مسن %';
UPDATE services SET keywords = keywords || ' مسنه', search_text = search_text || ' مسنه' WHERE slug = 'home-nursing' AND ' ' || keywords || ' ' NOT LIKE '% مسنه %';
UPDATE services SET keywords = keywords || ' رعايه', search_text = search_text || ' رعايه' WHERE slug = 'home-nursing' AND ' ' || keywords || ' ' NOT LIKE '% رعايه %';
UPDATE services SET keywords = keywords || ' movers', search_text = search_text || ' movers' WHERE slug = 'moving' AND ' ' || keywords || ' ' NOT LIKE '% movers %';
UPDATE services SET keywords = keywords || ' mover', search_text = search_text || ' mover' WHERE slug = 'moving' AND ' ' || keywords || ' ' NOT LIKE '% mover %';
UPDATE services SET keywords = keywords || ' moving', search_text = search_text || ' moving' WHERE slug = 'moving' AND ' ' || keywords || ' ' NOT LIKE '% moving %';
