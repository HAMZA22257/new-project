-- بطاقات هدايا فزعة + رصيد العميل: يشتري رصيد خدمات لأحد (أهله مثلًا) عن طريق ميسّر، واللي يستلمها يدخل الكود
-- ويصير له رصيد ينخصم من أي دفعة عن طريق فزعة.
CREATE TABLE gift_cards (
  id                  integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ref                 text        NOT NULL UNIQUE CHECK (ref ~ '^GF-[23456789A-HJKMNP-Z]{10}$'),
  code                text        NOT NULL UNIQUE CHECK (code ~ '^FZ[23456789A-HJKMNP-Z]{12}$'),
  buyer_id            integer     NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  amount_halalas      bigint      NOT NULL CHECK (amount_halalas BETWEEN 2000 AND 200000),
  recipient_name      text        NOT NULL CHECK (char_length(recipient_name) BETWEEN 2 AND 60),
  recipient_email     text,
  message             text        CHECK (char_length(message) <= 300),
  status              text        NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'redeemed', 'failed', 'expired', 'cancelled')),
  provider_id         text        UNIQUE,
  provider_payment_id text,
  checkout_url        text,
  test_mode           boolean     NOT NULL DEFAULT false,
  paid_at             timestamptz,
  redeemed_by         integer     REFERENCES users (id) ON DELETE SET NULL,
  redeemed_at         timestamptz,
  expires_at          timestamptz NOT NULL DEFAULT now() + interval '1 year',
  created_at          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX gift_cards_buyer_idx ON gift_cards (buyer_id, created_at DESC);

CREATE TABLE wallet_ledger (
  id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id        integer     NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  amount_halalas bigint      NOT NULL CHECK (amount_halalas <> 0),
  reason         text        NOT NULL CHECK (reason IN ('gift', 'payment', 'refund')),
  gift_card_id   integer     REFERENCES gift_cards (id) ON DELETE SET NULL,
  payment_id     integer     REFERENCES request_payments (id) ON DELETE SET NULL,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX wallet_ledger_user_idx ON wallet_ledger (user_id, created_at DESC);
CREATE UNIQUE INDEX wallet_ledger_once ON wallet_ledger (payment_id, reason) WHERE payment_id IS NOT NULL;

ALTER TABLE request_payments ADD COLUMN wallet_used_halalas bigint NOT NULL DEFAULT 0 CHECK (wallet_used_halalas >= 0);
