-- الشركة تقيّم العميل بعد ما يخلص الطلب (الشركات الثانية تشوف المتوسط بس — بدون أسماء ولا تفاصيل)
CREATE TABLE customer_ratings (
  request_id  integer     PRIMARY KEY REFERENCES service_requests (id) ON DELETE CASCADE,
  company_id  integer     NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  customer_id integer     NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  stars       smallint    NOT NULL CHECK (stars BETWEEN 1 AND 5),
  tags        text[]      NOT NULL DEFAULT '{}' CHECK (tags <@ ARRAY['respectful', 'on_time', 'clear', 'paid_fast', 'late', 'rude', 'changed_terms']::text[]),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX customer_ratings_customer_idx ON customer_ratings (customer_id);
