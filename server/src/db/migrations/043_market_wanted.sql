-- "مطلوب" في فزعة ماركت: المشتري يكتب وش يبي والبائعين يعرضون إعلاناتهم
CREATE TABLE market_wanted (
  id             integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id        integer     NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  category_id    integer     NOT NULL REFERENCES market_categories (id) ON DELETE RESTRICT,
  city_id        integer     NOT NULL REFERENCES cities (id) ON DELETE RESTRICT,
  title          text        NOT NULL CHECK (char_length(title) BETWEEN 4 AND 120),
  details        text        CHECK (char_length(details) <= 1000),
  quantity       text        CHECK (char_length(quantity) <= 60),
  budget_halalas bigint      CHECK (budget_halalas > 0),
  status         text        NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed', 'removed')),
  expires_at     timestamptz NOT NULL DEFAULT now() + interval '30 days',
  matched_at     timestamptz NOT NULL DEFAULT now(),
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX market_wanted_open_idx ON market_wanted (created_at DESC) WHERE status = 'open';
CREATE INDEX market_wanted_user_idx ON market_wanted (user_id, created_at DESC);

CREATE TABLE market_wanted_offers (
  id         integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  wanted_id  integer     NOT NULL REFERENCES market_wanted (id) ON DELETE CASCADE,
  listing_id integer     NOT NULL REFERENCES market_listings (id) ON DELETE CASCADE,
  company_id integer     NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  note       text        CHECK (char_length(note) <= 300),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (wanted_id, listing_id)
);
CREATE INDEX market_wanted_offers_company_idx ON market_wanted_offers (company_id);
