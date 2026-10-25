-- منع الإرسال المكرر (middleware/dedupe.js): بصمة كل إرسال ورده لمدة قصيرة
CREATE TABLE recent_submissions (
  hash       text        PRIMARY KEY,
  status     smallint,
  body       jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX recent_submissions_created_idx ON recent_submissions (created_at);
