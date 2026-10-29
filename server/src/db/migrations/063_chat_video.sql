-- فيديو قصير للمشكلة (لحد 30 ثانية) في محادثة الطلب — ملف خاص لطرفي الطلب بس
ALTER TABLE request_messages
  ADD COLUMN video_key  text UNIQUE,
  ADD COLUMN video_mime text CHECK (video_mime IN ('video/mp4', 'video/webm', 'video/quicktime'));
ALTER TABLE request_messages DROP CONSTRAINT IF EXISTS request_messages_body_check;
ALTER TABLE request_messages ADD CONSTRAINT request_messages_body_check
  CHECK (char_length(body) <= 1000 AND (body <> '' OR image_key IS NOT NULL OR lat IS NOT NULL OR voice_key IS NOT NULL OR video_key IS NOT NULL));
