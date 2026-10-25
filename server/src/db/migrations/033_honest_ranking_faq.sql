-- صراحة: Pro ياخذ دفعة صغيرة في الترتيب (4 نقاط من 100) — نعدّل جواب السؤال لو كان محفوظ بالنص القديم
UPDATE platform_settings
SET value = jsonb_set(value, '{items}', (
  SELECT jsonb_agg(
    CASE WHEN it->>'aAr' = 'لا، ترتيب النتائج ما ينشرى. مشتركين Pro يطلعون في قسم لحاله عليه علامة واضحة، وهذا ما يأثر على ترتيب البحث.'
      THEN it || jsonb_build_object('aAr', 'لا. الترتيب الأساسي بدرجة فزعة (التقييمات، الالتزام، سرعة الرد، التوثيق) وهذي ما تنشرى. مشتركين Pro ياخذون دفعة صغيرة في الترتيب (4 نقاط من 100) ويطلعون كمان في قسم الشركات المميزة عليه علامة واضحة — فالشركة اللي درجتها أعلى بفرق واضح تبقى قدّام.', 'aEn', 'Not really. Ranking is based mainly on the Fazaa score (ratings, reliability, reply speed, verification), which can’t be bought. Pro members get a small boost (4 points out of 100) and also appear in a clearly labeled featured section — so a company with a clearly higher score still ranks ahead.')
      ELSE it END ORDER BY ord)
  FROM jsonb_array_elements(value->'items') WITH ORDINALITY AS t(it, ord)))
WHERE key = 'site.faq' AND jsonb_typeof(value->'items') = 'array' AND jsonb_array_length(value->'items') > 0;
