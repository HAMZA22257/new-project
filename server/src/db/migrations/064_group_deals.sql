-- "عرض الحي": الشركة تفتح عرض لحي معيّن (خصم لو اشترك عدد من الجيران قبل موعد)، والجيران ينضمون ويدعون بعض.
-- لما يكتمل العدد ينفتح طلب لكل واحد بالسعر المخفّض تلقائيًا، ولو ما اكتمل ينقفل وما أحد يدفع شي.
CREATE TABLE group_deals (
  id               integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  company_id       integer     NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  service_id       integer     NOT NULL REFERENCES services (id) ON DELETE CASCADE,
  city_id          integer     NOT NULL REFERENCES cities (id),
  area_id          integer     REFERENCES areas (id),
  title            text        NOT NULL CHECK (char_length(title) BETWEEN 3 AND 80),
  details          text        CHECK (char_length(details) <= 400),
  base_price       numeric(10,2) NOT NULL CHECK (base_price > 0),
  discount_percent smallint    NOT NULL CHECK (discount_percent BETWEEN 5 AND 50),
  min_people       smallint    NOT NULL CHECK (min_people BETWEEN 2 AND 20),
  max_people       smallint    NOT NULL CHECK (max_people BETWEEN 2 AND 100),
  ends_at          timestamptz NOT NULL,
  status           text        NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reached', 'failed', 'cancelled')),
  reached_at       timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  CHECK (max_people >= min_people)
);
CREATE INDEX group_deals_open_idx ON group_deals (city_id, status, ends_at);

CREATE TABLE group_deal_members (
  deal_id       integer     NOT NULL REFERENCES group_deals (id) ON DELETE CASCADE,
  user_id       integer     NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  contact_phone text        NOT NULL,
  address       text        CHECK (char_length(address) <= 300),
  request_id    integer     REFERENCES service_requests (id) ON DELETE SET NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (deal_id, user_id)
);
