-- "انشر شغلك": العميل ينشر شغله مرة وحدة (بدون ما يختار شركات)، وأي شركة تقدم الخدمة في مدينته تقدّم سعر، والعميل يختار.
-- الشركات تشوف الشغل بدون اسم العميل ولا جواله ولا عنوانه — هذي تنتقل بس للشركة اللي يختارها (كطلب عادي).
CREATE TABLE open_jobs (
  id              integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  customer_id     integer       NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  service_id      integer       NOT NULL REFERENCES services (id) ON DELETE RESTRICT,
  service_type_id integer       REFERENCES service_types (id) ON DELETE SET NULL,
  city_id         integer       NOT NULL REFERENCES cities (id) ON DELETE RESTRICT,
  area_id         integer       REFERENCES areas (id) ON DELETE SET NULL,
  district        text          CHECK (char_length(district) <= 80),
  details         text          NOT NULL CHECK (char_length(details) BETWEEN 10 AND 2000),
  budget          numeric(12,2) CHECK (budget >= 0),
  preferred_date  date,
  preferred_time  text          NOT NULL DEFAULT 'any' CHECK (preferred_time IN ('morning', 'afternoon', 'evening', 'any')),
  contact_phone   text          NOT NULL,
  address         text          CHECK (char_length(address) <= 300),
  status          text          NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'chosen', 'closed')),
  request_id      integer       REFERENCES service_requests (id) ON DELETE SET NULL,
  expires_at      timestamptz   NOT NULL DEFAULT now() + interval '7 days',
  created_at      timestamptz   NOT NULL DEFAULT now(),
  updated_at      timestamptz   NOT NULL DEFAULT now()
);
CREATE INDEX open_jobs_board_idx ON open_jobs (service_id, city_id, created_at DESC) WHERE status = 'open';
CREATE INDEX open_jobs_customer_idx ON open_jobs (customer_id, created_at DESC);

CREATE TABLE job_bids (
  id            integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  job_id        integer       NOT NULL REFERENCES open_jobs (id) ON DELETE CASCADE,
  company_id    integer       NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  amount        numeric(12,2) NOT NULL CHECK (amount > 0 AND amount <= 1000000),
  note          text          CHECK (char_length(note) <= 500),
  earliest_date date,
  status        text          NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'chosen', 'lost', 'withdrawn')),
  created_at    timestamptz   NOT NULL DEFAULT now(),
  updated_at    timestamptz   NOT NULL DEFAULT now(),
  UNIQUE (job_id, company_id)
);
CREATE INDEX job_bids_company_idx ON job_bids (company_id, created_at DESC);
