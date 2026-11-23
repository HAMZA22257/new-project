-- «هذا السجل لي»: صاحب السجل التجاري الحقيقي يثبت ملكيته بالمستند لما يلقى سجله مسجّل باسم شركة ثانية
CREATE TABLE IF NOT EXISTS cr_disputes (
  id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  cr_number   text        NOT NULL,
  claimant_id integer     NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  storage_key text,
  mime        text,
  note        text        CHECK (char_length(note) <= 500),
  status      text        NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'transferred', 'dismissed')),
  created_at  timestamptz NOT NULL DEFAULT now(),
  decided_at  timestamptz,
  decided_by  integer     REFERENCES users (id) ON DELETE SET NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS cr_disputes_one_open ON cr_disputes (cr_number, claimant_id) WHERE status = 'open';
