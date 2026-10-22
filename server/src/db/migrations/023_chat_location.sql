-- "ابعت موقعي" داخل محادثة الطلب: الموقع يوصل للطرف الثاني كخريطة بدل ما يوصف العنوان
ALTER TABLE request_messages
  ADD COLUMN IF NOT EXISTS lat double precision CHECK (lat BETWEEN 15 AND 33),
  ADD COLUMN IF NOT EXISTS lng double precision CHECK (lng BETWEEN 34 AND 57);
-- الرسالة لازم يكون فيها نص أو صورة أو موقع
ALTER TABLE request_messages DROP CONSTRAINT IF EXISTS request_messages_body_check;
ALTER TABLE request_messages ADD CONSTRAINT request_messages_body_check
  CHECK (char_length(body) <= 1000 AND (body <> '' OR image_key IS NOT NULL OR lat IS NOT NULL));
