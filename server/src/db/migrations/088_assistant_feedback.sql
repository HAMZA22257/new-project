-- "أفادك؟" تحت أجوبة المساعد: كم مرة كل موضوع أفاد أو لا — الإدارة تعرف أي جواب يحتاج تحسين
CREATE TABLE assistant_feedback (
  topic      text        PRIMARY KEY CHECK (topic ~ '^[a-z_]{2,40}$'),
  helpful    integer     NOT NULL DEFAULT 0,
  unhelpful  integer     NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);
