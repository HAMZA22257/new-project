-- عروض الشركات: خصم محدود المدة على خدمة (نسبة أو سعر خاص) — يظهر في الرئيسية والبحث وصفحة الشركة بعلامة "عرض"
CREATE TABLE company_offers (
  id               integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  company_id       integer       NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  service_id       integer       NOT NULL REFERENCES services (id) ON DELETE CASCADE,
  title            text          NOT NULL CHECK (char_length(title) BETWEEN 3 AND 80),
  details          text          CHECK (char_length(details) <= 300),
  discount_percent smallint      CHECK (discount_percent BETWEEN 5 AND 70),
  offer_price      numeric(12,2) CHECK (offer_price > 0 AND offer_price <= 100000),
  starts_on        date          NOT NULL DEFAULT (now() AT TIME ZONE 'Asia/Riyadh')::date,
  ends_on          date          NOT NULL,
  max_uses         integer       CHECK (max_uses BETWEEN 1 AND 10000),
  used_count       integer       NOT NULL DEFAULT 0 CHECK (used_count >= 0),
  is_active        boolean       NOT NULL DEFAULT true,
  created_at       timestamptz   NOT NULL DEFAULT now(),
  CHECK ((discount_percent IS NULL) <> (offer_price IS NULL)),
  CHECK (ends_on >= starts_on AND ends_on <= starts_on + 31)
);
CREATE INDEX company_offers_live_idx ON company_offers (ends_on, company_id) WHERE is_active;
