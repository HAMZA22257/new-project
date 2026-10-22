-- مزايا النمو (طلب المالك): فزعة الآن، تقييمات بالصور، طلب عروض أسعار من عدة شركات، نصائح فزعة، وسعر Pro السنوي.

-- 1) فزعة الآن: خدمات الطوارئ تظهر في صفحة "فزعة الآن" (تُعدّل من لوحة الإدارة)
ALTER TABLE services ADD COLUMN is_urgent boolean NOT NULL DEFAULT false;
UPDATE services SET is_urgent = true WHERE slug IN ('towing', 'roadside', 'locksmith', 'tires');

-- 2) صور مع التقييم (عامة مثل التقييم نفسه، وتختفي معه إن أخفته الإدارة)
CREATE TABLE review_photos (
  id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  review_id   integer NOT NULL REFERENCES reviews (id) ON DELETE CASCADE,
  storage_key text    NOT NULL UNIQUE,
  width       integer,
  height      integer,
  sort_order  integer NOT NULL DEFAULT 0
);
CREATE INDEX review_photos_review_idx ON review_photos (review_id, sort_order);

-- 3) طلب عروض أسعار: نفس الطلب يُرسل لحتى 3 شركات (quote_group يربطها)، وكل شركة ترد بسعر
ALTER TABLE service_requests
  ADD COLUMN quote_group  text,
  ADD COLUMN quote_amount numeric(12,2) CHECK (quote_amount >= 0),
  ADD COLUMN quote_note   text,
  ADD COLUMN quoted_at    timestamptz,
  ADD CHECK ((quote_amount IS NULL) = (quoted_at IS NULL));
CREATE INDEX service_requests_quote_group_idx ON service_requests (quote_group) WHERE quote_group IS NOT NULL;

-- 4) نصائح فزعة: مقالات قصيرة تديرها الإدارة
CREATE TABLE articles (
  id           integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  slug         text        NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9](?:[a-z0-9-]{0,78}[a-z0-9])?$'),
  title_ar     text        NOT NULL CHECK (char_length(title_ar) BETWEEN 3 AND 160),
  title_en     text        NOT NULL DEFAULT '',
  excerpt_ar   text        NOT NULL DEFAULT '',
  excerpt_en   text        NOT NULL DEFAULT '',
  body_ar      text        NOT NULL,
  body_en      text        NOT NULL DEFAULT '',
  cover        text,
  service_id   integer     REFERENCES services (id) ON DELETE SET NULL,
  status       text        NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  published_at timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  CHECK (status = 'draft' OR published_at IS NOT NULL)
);
CREATE INDEX articles_published_idx ON articles (published_at DESC) WHERE status = 'published';

-- 5) سعر فزعة Pro السنوي 700 ريال (بدل 500) — فقط إن لم يغيّره المالك من لوحة الإدارة
UPDATE plans SET price_halalas = 70000, updated_at = now() WHERE code = 'pro_yearly' AND price_halalas = 50000;
