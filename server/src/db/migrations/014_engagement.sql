-- مزايا التفاعل (2026-10-19):
--   1) تذكير العميل يقيّم بعد يومين من اكتمال الطلب (مرة وحدة لكل طلب)
--   2) ردود جاهزة للشركة (قوالب تحفظها وترد بيها بضغطة)
--   3) تقرير أسبوعي بالإيميل لكل شركة (تقدر توقفه من الإعدادات)
--   4) فزعة ماركت: "نبّهني لما ينزل" — بحث محفوظ يوصل عنه إشعار أول ما ينزل إعلان مطابق

ALTER TABLE service_requests ADD COLUMN IF NOT EXISTS review_reminded_at timestamptz;
CREATE INDEX IF NOT EXISTS service_requests_review_reminder_idx
  ON service_requests (completed_at) WHERE status = 'completed' AND review_reminded_at IS NULL;

CREATE TABLE IF NOT EXISTS company_reply_templates (
  id         integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  company_id integer     NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  title      text        NOT NULL CHECK (char_length(title) BETWEEN 2 AND 60),
  body       text        NOT NULL CHECK (char_length(body) BETWEEN 2 AND 1000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS company_reply_templates_company_idx ON company_reply_templates (company_id, created_at);

ALTER TABLE companies ADD COLUMN IF NOT EXISTS weekly_report boolean NOT NULL DEFAULT true;
ALTER TABLE companies ADD COLUMN IF NOT EXISTS weekly_report_at timestamptz;

CREATE TABLE IF NOT EXISTS market_saved_searches (
  id               integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id          integer     NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  q                text        CHECK (char_length(q) <= 100),
  category_id      integer     REFERENCES market_categories (id) ON DELETE CASCADE,
  city_id          integer     REFERENCES cities (id) ON DELETE CASCADE,
  max_price        numeric(14,2) CHECK (max_price > 0),
  last_notified_at timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS market_saved_searches_user_idx ON market_saved_searches (user_id, created_at DESC);
