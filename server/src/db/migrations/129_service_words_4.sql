-- من الاختبار الكبير: «جوالي شاشته مكسورة» ما تروح لصيانة الجوالات، و«غسيل سيارة متنقل» يروح للميكانيكي المتنقل
UPDATE services SET keywords = keywords || ' جوالي جوالك شاشته شاشت بطاريته مكسوره', search_text = search_text || ' جوالي جوالك شاشته شاشت بطاريته مكسوره' WHERE slug = 'mobile-repair' AND keywords NOT LIKE '%جوالي%';
UPDATE services SET keywords = keywords || ' متنقل', search_text = search_text || ' متنقل' WHERE slug = 'car-wash' AND keywords NOT LIKE '%متنقل%';
