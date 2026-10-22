-- الطلبات (2026-10-20):
--   1) طلب عاجل من "فزعة الآن": يوصل لأقرب الشركات الفاتحة (علامة urgent على الطلبات)
--   2) موعد الزيارة اللي تحدده الشركة وهي تقبل الطلب (يدخل تقويمها ويوصل للعميل)
--   3) رسايل داخل الطلب بين العميل والشركة + رد تلقائي من الردود الجاهزة
--   4) "نبّهني": العميل يتبلغ لما تنضم شركة جديدة لخدمة في مدينته

ALTER TABLE service_requests ADD COLUMN IF NOT EXISTS urgent boolean NOT NULL DEFAULT false;
ALTER TABLE service_requests ADD COLUMN IF NOT EXISTS appointment_date date;
ALTER TABLE service_requests ADD COLUMN IF NOT EXISTS appointment_time text
  CHECK (appointment_time IN ('morning', 'afternoon', 'evening', 'any'));

CREATE TABLE IF NOT EXISTS request_messages (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  request_id  integer     NOT NULL REFERENCES service_requests (id) ON DELETE CASCADE,
  sender_id   integer     REFERENCES users (id) ON DELETE SET NULL,
  sender_side text        NOT NULL CHECK (sender_side IN ('customer', 'company')),
  body        text        NOT NULL CHECK (char_length(body) BETWEEN 1 AND 1000),
  is_auto     boolean     NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now(),
  read_at     timestamptz
);
CREATE INDEX IF NOT EXISTS request_messages_request_idx ON request_messages (request_id, created_at);

ALTER TABLE companies ADD COLUMN IF NOT EXISTS auto_reply_id integer REFERENCES company_reply_templates (id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS service_alerts (
  id               integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id          integer     NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  service_id       integer     NOT NULL REFERENCES services (id) ON DELETE CASCADE,
  city_id          integer     REFERENCES cities (id) ON DELETE CASCADE,
  last_notified_at timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS service_alerts_unique_idx ON service_alerts (user_id, service_id, coalesce(city_id, 0));
