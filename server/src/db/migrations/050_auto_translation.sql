-- ترجمة تلقائية (بالذكاء الاصطناعي) لوصف الشركات والإعلانات: إنجليزي وأردو. الهاش = آخر نص اتترجم (لو تغيّر النص تنعاد الترجمة)
ALTER TABLE companies
  ADD COLUMN description_en text CHECK (char_length(description_en) <= 8000),
  ADD COLUMN description_ur text CHECK (char_length(description_ur) <= 8000),
  ADD COLUMN tr_hash        text;
ALTER TABLE market_listings
  ADD COLUMN title_en       text CHECK (char_length(title_en) <= 240),
  ADD COLUMN title_ur       text CHECK (char_length(title_ur) <= 240),
  ADD COLUMN description_en text CHECK (char_length(description_en) <= 8000),
  ADD COLUMN description_ur text CHECK (char_length(description_ur) <= 8000),
  ADD COLUMN tr_hash        text;
