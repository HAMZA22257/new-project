-- "ضمان فزعة": الشركة تختار مدة ضمان على شغلها، والعميل يطلب الضمان بضغطة لو المشكلة رجعت
ALTER TABLE companies ADD COLUMN warranty_days smallint NOT NULL DEFAULT 0 CHECK (warranty_days IN (0, 7, 14, 30, 60, 90));
-- مدة الضمان وقت ما خلص الطلب (لو الشركة غيّرتها بعدين ما تتغير على الطلبات القديمة)
ALTER TABLE service_requests ADD COLUMN warranty_days smallint;

CREATE TABLE warranty_claims (
  id            integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  request_id    integer     NOT NULL UNIQUE REFERENCES service_requests (id) ON DELETE CASCADE,
  reason        text        NOT NULL CHECK (char_length(reason) BETWEEN 5 AND 1000),
  status        text        NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'scheduled', 'declined', 'resolved', 'ignored')),
  visit_date    date,
  visit_time    text        CHECK (visit_time IN ('morning', 'afternoon', 'evening')),
  company_note  text        CHECK (char_length(company_note) <= 500),
  created_at    timestamptz NOT NULL DEFAULT now(),
  responded_at  timestamptz,
  resolved_at   timestamptz,
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX warranty_claims_open_idx ON warranty_claims (created_at) WHERE status = 'open';
CREATE INDEX warranty_claims_scheduled_idx ON warranty_claims (visit_date) WHERE status = 'scheduled';

-- "مساعد فزعة": الأسئلة اللي ما فهمها (بدون أي بيانات عن السائل) — الإدارة تشوف وش يدوّر عليه الناس وما لقوه
CREATE TABLE assistant_misses (
  phrase     text        PRIMARY KEY CHECK (char_length(phrase) <= 120),
  hits       integer     NOT NULL DEFAULT 1,
  last_at    timestamptz NOT NULL DEFAULT now()
);
