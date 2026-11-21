-- حماية محادثة الطلب: منع تبادل الأرقام ووسائل التواصل، ومراقبة بالذكاء الاصطناعي، ورسائل «فريق فزعة» (موظف أو مساعد آلي)
ALTER TABLE request_messages DROP CONSTRAINT IF EXISTS request_messages_sender_side_check;
ALTER TABLE request_messages ADD CONSTRAINT request_messages_sender_side_check CHECK (sender_side IN ('customer', 'company', 'fazaa'));
ALTER TABLE request_messages
  ADD COLUMN IF NOT EXISTS is_bot boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS hidden_at timestamptz,
  ADD COLUMN IF NOT EXISTS hidden_reason text;

-- كل محاولة تواصل خارجي أو مخالفة (من القواعد أو من الذكاء الاصطناعي) — للإدارة وللإيقاف التلقائي
CREATE TABLE IF NOT EXISTS chat_flags (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id     integer     REFERENCES users (id) ON DELETE CASCADE,
  request_id  integer     REFERENCES service_requests (id) ON DELETE CASCADE,
  message_id  bigint      REFERENCES request_messages (id) ON DELETE SET NULL,
  kind        text        NOT NULL CHECK (kind IN ('contact_attempt', 'off_platform', 'abuse', 'fraud', 'harassment')),
  severity    text        NOT NULL DEFAULT 'low' CHECK (severity IN ('low', 'medium', 'high')),
  source      text        NOT NULL DEFAULT 'rule' CHECK (source IN ('rule', 'ai')),
  excerpt     text,
  reason      text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz
);
CREATE INDEX IF NOT EXISTS chat_flags_user_idx ON chat_flags (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS chat_flags_request_idx ON chat_flags (request_id);
CREATE INDEX IF NOT EXISTS chat_flags_message_idx ON chat_flags (message_id) WHERE message_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS chat_flags_open_idx ON chat_flags (created_at DESC) WHERE reviewed_at IS NULL;

-- إيقاف مؤقت للمحادثة بعد تكرار محاولات التواصل الخارجي
ALTER TABLE users ADD COLUMN IF NOT EXISTS chat_muted_until timestamptz;
