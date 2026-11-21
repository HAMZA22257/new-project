-- ذاكرة مساعد فزعة لكل عميل مسجّل: ملاحظات قصيرة عن طريقته وتفضيلاته (يشوفها ويمسحها بكلمة «انسى»)
CREATE TABLE IF NOT EXISTS assistant_memory (
  user_id    integer     PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  notes      text        NOT NULL DEFAULT '' CHECK (char_length(notes) <= 800),
  turns      integer     NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);
