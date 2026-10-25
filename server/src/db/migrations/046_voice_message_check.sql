-- الرسالة لازم يكون فيها نص أو صورة أو موقع أو بصمة (البصمة رسالة كاملة بدون نص)
ALTER TABLE request_messages DROP CONSTRAINT IF EXISTS request_messages_body_check;
ALTER TABLE request_messages ADD CONSTRAINT request_messages_body_check
  CHECK (char_length(body) <= 1000 AND (body <> '' OR image_key IS NOT NULL OR lat IS NOT NULL OR voice_key IS NOT NULL));
