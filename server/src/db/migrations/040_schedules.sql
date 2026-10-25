-- باقات الصيانة السنوية (تعرضها الشركة) + الطلبات المتكررة (العميل يكرر طلب خلص)
CREATE TABLE maintenance_plans (
  id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  company_id  integer       NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  service_id  integer       NOT NULL REFERENCES services (id) ON DELETE CASCADE,
  title       text          NOT NULL CHECK (char_length(title) BETWEEN 3 AND 120),
  visits      smallint      NOT NULL CHECK (visits IN (2, 3, 4, 6, 12)),
  price       numeric(12,2) NOT NULL CHECK (price > 0 AND price <= 100000),
  notes       text          CHECK (char_length(notes) <= 500),
  is_active   boolean       NOT NULL DEFAULT true,
  created_at  timestamptz   NOT NULL DEFAULT now()
);
CREATE INDEX maintenance_plans_company_idx ON maintenance_plans (company_id);

CREATE TABLE request_schedules (
  id                integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  customer_id       integer       NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  company_id        integer       NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  source_request_id integer       NOT NULL REFERENCES service_requests (id) ON DELETE CASCADE,
  plan_id           integer       REFERENCES maintenance_plans (id) ON DELETE SET NULL,
  every_days        smallint      NOT NULL CHECK (every_days BETWEEN 7 AND 365),
  visits_total      smallint      CHECK (visits_total BETWEEN 2 AND 12),
  visits_made       smallint      NOT NULL DEFAULT 0 CHECK (visits_made >= 0),
  next_date         date          NOT NULL,
  preferred_time    text          NOT NULL DEFAULT 'any' CHECK (preferred_time IN ('morning', 'afternoon', 'evening', 'any')),
  plan_label        text          CHECK (char_length(plan_label) <= 200),
  visit_amount      numeric(12,2) CHECK (visit_amount >= 0),
  status            text          NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'ended')),
  created_at        timestamptz   NOT NULL DEFAULT now(),
  updated_at        timestamptz   NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX request_schedules_source_key ON request_schedules (source_request_id) WHERE status <> 'ended';
CREATE INDEX request_schedules_due_idx ON request_schedules (next_date) WHERE status = 'active';
CREATE INDEX request_schedules_plan_idx ON request_schedules (plan_id) WHERE plan_id IS NOT NULL;

ALTER TABLE service_requests ADD COLUMN schedule_id integer REFERENCES request_schedules (id) ON DELETE SET NULL;
CREATE INDEX service_requests_schedule_idx ON service_requests (schedule_id) WHERE schedule_id IS NOT NULL;
