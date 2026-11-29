-- موقع العنوان المحفوظ على الخريطة (اختياري)
ALTER TABLE user_addresses ADD COLUMN IF NOT EXISTS lat double precision CHECK (lat BETWEEN 15 AND 33);
ALTER TABLE user_addresses ADD COLUMN IF NOT EXISTS lng double precision CHECK (lng BETWEEN 34 AND 57);
