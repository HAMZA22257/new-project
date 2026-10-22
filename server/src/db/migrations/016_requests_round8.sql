-- الطلبات (2026-10-20، الجولة 8):
--   1) إشعارات الجوال حتى والموقع مقفول (Web Push) — اشتراك لكل جهاز
--   2) تذكير بالموعد قبله بيوم وقبله بساعتين
--   3) العميل يطلب تغيير الموعد (والشركة توافق بضغطة) أو يلغي ويكتب السبب
--   4) "في الطريق": الشركة تبلّغ العميل إن الفني طالع له
--   5) صور داخل محادثة الطلب
--   6) أسئلة جاهزة لكل خدمة وقت الطلب (الإجابات تنحفظ نسخة ثابتة مع الطلب)
--   7) عناوين العميل المحفوظة (البيت، الشغل...)
--  11) تذكير الصيانة الدورية (بعد كم شهر من نفس الخدمة)
--  12) الطلب العاجل لما ما فيه شركات فاتحة: يوصل لأقرب شركات وتشوفه أول ما تفتح

CREATE TABLE IF NOT EXISTS push_subscriptions (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id      integer     NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  endpoint     text        NOT NULL UNIQUE CHECK (char_length(endpoint) BETWEEN 10 AND 1000),
  p256dh       text        NOT NULL CHECK (char_length(p256dh) BETWEEN 20 AND 200),
  auth         text        NOT NULL CHECK (char_length(auth) BETWEEN 10 AND 100),
  user_agent   text,
  failures     integer     NOT NULL DEFAULT 0,
  last_used_at timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS push_subscriptions_user_idx ON push_subscriptions (user_id);

ALTER TABLE service_requests
  ADD COLUMN IF NOT EXISTS appt_day_reminded_at   timestamptz,
  ADD COLUMN IF NOT EXISTS appt_soon_reminded_at  timestamptz,
  ADD COLUMN IF NOT EXISTS reschedule_date        date,
  ADD COLUMN IF NOT EXISTS reschedule_time        text CHECK (reschedule_time IN ('morning', 'afternoon', 'evening', 'any')),
  ADD COLUMN IF NOT EXISTS reschedule_note        text CHECK (char_length(reschedule_note) <= 300),
  ADD COLUMN IF NOT EXISTS reschedule_requested_at timestamptz,
  ADD COLUMN IF NOT EXISTS cancel_reason          text CHECK (cancel_reason IN ('found_other', 'not_needed', 'time', 'price', 'slow', 'other')),
  ADD COLUMN IF NOT EXISTS on_the_way_at          timestamptz,
  ADD COLUMN IF NOT EXISTS eta_minutes            integer CHECK (eta_minutes BETWEEN 5 AND 600),
  ADD COLUMN IF NOT EXISTS answers                jsonb NOT NULL DEFAULT '[]',
  ADD COLUMN IF NOT EXISTS upkeep_reminded_at     timestamptz,
  ADD COLUMN IF NOT EXISTS opens_at               timestamptz,
  ADD COLUMN IF NOT EXISTS open_notified_at       timestamptz,
  -- الفني المسؤول عن الطلب (حسابات الموظفين — صاحب الشركة يوزّع الطلبات)
  ADD COLUMN IF NOT EXISTS assigned_to            integer REFERENCES users (id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS service_requests_assigned_idx ON service_requests (assigned_to, status) WHERE assigned_to IS NOT NULL;

CREATE INDEX IF NOT EXISTS service_requests_appointment_idx
  ON service_requests (appointment_date) WHERE status IN ('accepted', 'in_progress') AND appointment_date IS NOT NULL;
CREATE INDEX IF NOT EXISTS service_requests_upkeep_idx
  ON service_requests (completed_at) WHERE status = 'completed' AND upkeep_reminded_at IS NULL;

-- صورة داخل الرسالة (ملف خاص لا يشوفه إلا طرفا الطلب) — والرسالة تقدر تكون صورة بدون نص
ALTER TABLE request_messages ADD COLUMN IF NOT EXISTS image_key text UNIQUE;
ALTER TABLE request_messages DROP CONSTRAINT IF EXISTS request_messages_body_check;
ALTER TABLE request_messages ALTER COLUMN body SET DEFAULT '';
ALTER TABLE request_messages ADD CONSTRAINT request_messages_body_check
  CHECK (char_length(body) <= 1000 AND (body <> '' OR image_key IS NOT NULL));

-- أسئلة كل خدمة: [{ id, ar, en, kind: choice|number|text, options: [{ar,en}], required }]
ALTER TABLE services ADD COLUMN IF NOT EXISTS questions jsonb NOT NULL DEFAULT '[]';
-- تذكير الصيانة الدورية بعد كم شهر (NULL = بدون تذكير)
ALTER TABLE services ADD COLUMN IF NOT EXISTS reminder_months integer CHECK (reminder_months BETWEEN 1 AND 24);

CREATE TABLE IF NOT EXISTS user_addresses (
  id         integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    integer     NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  label      text        NOT NULL CHECK (char_length(label) BETWEEN 1 AND 40),
  kind       text        NOT NULL DEFAULT 'other' CHECK (kind IN ('home', 'work', 'other')),
  city_id    integer     NOT NULL REFERENCES cities (id) ON DELETE CASCADE,
  area_id    integer     REFERENCES areas (id) ON DELETE SET NULL,
  district   text        CHECK (char_length(district) <= 80),
  address    text        CHECK (char_length(address) <= 300),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS user_addresses_user_idx ON user_addresses (user_id, created_at);
