-- توثيق هوية الفنيين: صورة الهوية/الإقامة تنفحص تلقائيًا (أو الإدارة تقرر)، والصورة تنحذف أول ما ينحسم القرار
CREATE TABLE identity_checks (
  user_id     integer     PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  status      text        NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'verified', 'rejected')),
  method      text        CHECK (method IN ('ai', 'admin')),
  storage_key text,
  id_last4    text        CHECK (id_last4 ~ '^[0-9]{4}$'),
  expires_on  date,
  reason      text        CHECK (char_length(reason) <= 300),
  created_at  timestamptz NOT NULL DEFAULT now(),
  decided_at  timestamptz,
  decided_by  integer     REFERENCES users (id) ON DELETE SET NULL
);
CREATE INDEX identity_checks_pending_idx ON identity_checks (created_at) WHERE status = 'pending';
