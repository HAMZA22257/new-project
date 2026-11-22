-- الرد على رسالة معيّنة في محادثة الطلب (مثل واتساب)
ALTER TABLE request_messages ADD COLUMN IF NOT EXISTS reply_to_id bigint REFERENCES request_messages (id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS request_messages_reply_idx ON request_messages (reply_to_id) WHERE reply_to_id IS NOT NULL;
