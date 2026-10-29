-- "فزعة بلس": اشتراك للعملاء (شهري أو سنوي) — نقاط مضاعفة، خصم إضافي لما يدفع عن طريق فزعة، وإلغاء الحجز الفوري بدون ما ينحسب متأخر
ALTER TABLE users ADD COLUMN plus_until timestamptz;

CREATE TABLE plus_payments (
  id                  integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ref                 text        NOT NULL UNIQUE CHECK (ref ~ '^PL-[23456789A-HJKMNP-Z]{10}$'),
  user_id             integer     NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  period              text        NOT NULL CHECK (period IN ('monthly', 'yearly')),
  amount_halalas      bigint      NOT NULL CHECK (amount_halalas > 0),
  currency            text        NOT NULL DEFAULT 'SAR' CHECK (currency = 'SAR'),
  status              text        NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'failed', 'expired', 'cancelled')),
  provider_id         text        UNIQUE,
  provider_payment_id text,
  checkout_url        text,
  test_mode           boolean     NOT NULL DEFAULT false,
  paid_at             timestamptz,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX plus_payments_user_idx ON plus_payments (user_id, created_at DESC);
