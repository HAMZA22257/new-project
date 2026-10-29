-- "سجل الصيانة": رابط عام (بدون اسم العميل أو جواله أو عنوانه) لسجل خدمات البيت أو السيارة — ينفع لما يبيعها
CREATE TABLE history_shares (
  id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  token       text        NOT NULL UNIQUE CHECK (token ~ '^[a-f0-9]{32}$'),
  user_id     integer     NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  title       text        NOT NULL CHECK (char_length(title) BETWEEN 2 AND 60),
  service_ids integer[],
  views       integer     NOT NULL DEFAULT 0,
  created_at  timestamptz NOT NULL DEFAULT now(),
  revoked_at  timestamptz
);
CREATE INDEX history_shares_user_idx ON history_shares (user_id);
