-- أكواد خصم للعملاء على الدفع عن طريق فزعة (تتحملها فزعة) — نسبة أو مبلغ، بحد أدنى للطلب وسقف للخصم ومدة وعدد استخدام
CREATE TABLE customer_coupons (
  id               integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code             text        NOT NULL UNIQUE CHECK (code ~ '^[A-Z0-9_-]{3,30}$'),
  percent_off      smallint    CHECK (percent_off BETWEEN 1 AND 90),
  amount_off       bigint      CHECK (amount_off > 0),
  max_discount     bigint      CHECK (max_discount > 0),
  min_amount       bigint      CHECK (min_amount > 0),
  max_uses         integer     CHECK (max_uses > 0),
  used_count       integer     NOT NULL DEFAULT 0,
  first_order_only boolean     NOT NULL DEFAULT false,
  city_id          integer     REFERENCES cities (id) ON DELETE SET NULL,
  service_id       integer     REFERENCES services (id) ON DELETE SET NULL,
  expires_at       timestamptz,
  is_active        boolean     NOT NULL DEFAULT true,
  note             text        CHECK (char_length(note) <= 200),
  created_by       integer     REFERENCES users (id) ON DELETE SET NULL,
  created_at       timestamptz NOT NULL DEFAULT now(),
  CHECK ((percent_off IS NULL) <> (amount_off IS NULL))
);

CREATE TABLE customer_coupon_uses (
  coupon_id      integer     NOT NULL REFERENCES customer_coupons (id) ON DELETE CASCADE,
  user_id        integer     NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  payment_id     integer     NOT NULL UNIQUE REFERENCES request_payments (id) ON DELETE CASCADE,
  discount       bigint      NOT NULL,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX customer_coupon_uses_user_idx ON customer_coupon_uses (coupon_id, user_id);

ALTER TABLE request_payments ADD COLUMN coupon_id integer REFERENCES customer_coupons (id) ON DELETE SET NULL;
