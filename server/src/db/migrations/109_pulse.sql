-- قياس رضا العملاء (NPS) بعد الطلب المكتمل، ورسالة «وحشتنا» للعميل اللي غاب
CREATE TABLE IF NOT EXISTS nps_responses (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id     integer     REFERENCES users (id) ON DELETE SET NULL,
  request_id  integer     NOT NULL UNIQUE REFERENCES service_requests (id) ON DELETE CASCADE,
  score       smallint    NOT NULL CHECK (score BETWEEN 0 AND 10),
  comment     text        CHECK (char_length(comment) <= 500),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS nps_responses_user_idx ON nps_responses (user_id);
CREATE INDEX IF NOT EXISTS nps_responses_created_idx ON nps_responses (created_at);

ALTER TABLE users ADD COLUMN IF NOT EXISTS winback_sent_at timestamptz;
