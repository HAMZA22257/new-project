-- صفحات الحملات الموسمية (الصيف، رمضان، العودة للمدارس...): الإدارة تسوّي صفحة برابط خاص فيها خدمات وشركات وكود خصم
CREATE TABLE campaign_pages (
  id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  slug        text        NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9](?:[a-z0-9-]{1,48}[a-z0-9])$'),
  title       text        NOT NULL CHECK (char_length(title) BETWEEN 3 AND 80),
  subtitle    text        CHECK (char_length(subtitle) <= 200),
  body        text        CHECK (char_length(body) <= 2000),
  emoji       text        CHECK (char_length(emoji) <= 8),
  service_ids integer[]   NOT NULL DEFAULT '{}',
  city_id     integer     REFERENCES cities (id) ON DELETE SET NULL,
  coupon_code text        CHECK (coupon_code ~ '^[A-Z0-9_-]{3,30}$'),
  starts_on   date,
  ends_on     date,
  is_active   boolean     NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now()
);
