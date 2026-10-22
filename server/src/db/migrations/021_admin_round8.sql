-- الإدارة والأمان (الجولة 8):
--  31) فلتر الكلام المسيء: التقييم المسيء ينخفى تلقائيًا لين تراجعه الإدارة
--  32) كشف التقييمات الوهمية: التقييم المشبوه ينوقف قبل ما ينتشر (مع سبب الإيقاف)
--  34) سجل الأخطاء: أي خطأ في الموقع (الخادم أو المتصفح أو المهام) ينحفظ هنا ويتجمّع
--  45) أجهزة المستخدم المعروفة: تنبيه دخول من جهاز جديد (حسب المتصفح والنظام، مو نص المتصفح كامل)

ALTER TABLE reviews
  ADD COLUMN IF NOT EXISTS auto_flag    text CHECK (auto_flag IN ('abuse', 'suspected_fake')),
  ADD COLUMN IF NOT EXISTS auto_signals jsonb;
CREATE INDEX IF NOT EXISTS reviews_auto_flag_idx ON reviews (created_at DESC) WHERE auto_flag IS NOT NULL;

CREATE TABLE IF NOT EXISTS error_logs (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  fingerprint text        NOT NULL UNIQUE,
  source      text        NOT NULL CHECK (source IN ('server', 'client', 'job')),
  message     text        NOT NULL,
  stack       text,
  path        text,
  method      text,
  status      integer,
  request_id  text,
  user_id     integer     REFERENCES users (id) ON DELETE SET NULL,
  count       integer     NOT NULL DEFAULT 1,
  first_seen  timestamptz NOT NULL DEFAULT now(),
  last_seen   timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);
CREATE INDEX IF NOT EXISTS error_logs_last_seen_idx ON error_logs (last_seen DESC);

CREATE TABLE IF NOT EXISTS user_devices (
  user_id    integer     NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  device     text        NOT NULL,
  label      text,
  first_seen timestamptz NOT NULL DEFAULT now(),
  last_seen  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, device)
);
