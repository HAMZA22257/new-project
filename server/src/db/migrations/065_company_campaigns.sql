-- "ذكّر عملاءك": الشركة ترسل عرض أو تذكير لعملائها السابقين (داخل الموقع وبالإيميل) — مرتين بالشهر بحد أقصى،
-- والعميل يقدر يوقف رسايل أي شركة بضغطة.
CREATE TABLE company_campaigns (
  id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  company_id  integer     NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  title       text        NOT NULL CHECK (char_length(title) BETWEEN 3 AND 80),
  body        text        NOT NULL CHECK (char_length(body) BETWEEN 10 AND 500),
  audience    text        NOT NULL CHECK (audience IN ('all', 'inactive')),
  service_id  integer     REFERENCES services (id) ON DELETE SET NULL,
  recipients  integer     NOT NULL DEFAULT 0,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX company_campaigns_company_idx ON company_campaigns (company_id, created_at DESC);

CREATE TABLE company_mutes (
  company_id integer     NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  user_id    integer     NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, user_id)
);
