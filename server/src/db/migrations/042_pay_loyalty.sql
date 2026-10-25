-- "ادفع عن طريق فزعة" لطلبات الخدمات: المبلغ ينحجز عند فزعة لين يخلص الشغل، وبعدها يتحول للشركة
ALTER TABLE service_requests
  ADD COLUMN pay_status           text   NOT NULL DEFAULT 'none' CHECK (pay_status IN ('none', 'held', 'released', 'refunded')),
  ADD COLUMN paid_halalas         bigint CHECK (paid_halalas >= 0),
  ADD COLUMN pay_discount_halalas bigint NOT NULL DEFAULT 0 CHECK (pay_discount_halalas >= 0),
  ADD COLUMN pay_released_at      timestamptz;
CREATE INDEX service_requests_pay_held_idx ON service_requests (completed_at) WHERE pay_status = 'held';

CREATE TABLE request_payments (
  id                  integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ref                 text        NOT NULL UNIQUE CHECK (ref ~ '^RP-[23456789A-HJKMNP-Z]{10}$'),
  request_id          integer     NOT NULL REFERENCES service_requests (id) ON DELETE RESTRICT,
  user_id             integer     REFERENCES users (id) ON DELETE SET NULL,
  kind                text        NOT NULL CHECK (kind IN ('charge', 'refund')),
  amount_halalas      bigint      NOT NULL CHECK (amount_halalas > 0),
  -- قيمة الطلب كاملة (الفرق عن amount = خصم نقاط الولاء اللي تتحمله فزعة)
  gross_halalas       bigint      CHECK (gross_halalas >= amount_halalas),
  points_used         integer     NOT NULL DEFAULT 0 CHECK (points_used >= 0),
  currency            text        NOT NULL DEFAULT 'SAR' CHECK (currency = 'SAR'),
  status              text        NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'failed', 'expired', 'cancelled', 'succeeded')),
  provider            text        NOT NULL DEFAULT 'moyasar' CHECK (provider IN ('moyasar')),
  provider_id         text        UNIQUE,
  provider_payment_id text,
  checkout_url        text,
  test_mode           boolean     NOT NULL DEFAULT false,
  fee_halalas         bigint      CHECK (fee_halalas >= 0),
  failure_reason      text,
  applied             boolean     NOT NULL DEFAULT false,
  parent_payment_id   integer     REFERENCES request_payments (id) ON DELETE RESTRICT,
  paid_at             timestamptz,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CHECK (kind = 'charge' OR (parent_payment_id IS NOT NULL AND status IN ('pending', 'succeeded', 'failed')))
);
CREATE INDEX request_payments_request_idx ON request_payments (request_id, created_at DESC);
CREATE INDEX request_payments_pending_idx ON request_payments (created_at) WHERE status = 'pending';
-- استرداد واحد بس لكل دفعة
CREATE UNIQUE INDEX request_payments_one_refund_key ON request_payments (parent_payment_id) WHERE kind = 'refund';

CREATE TABLE request_payouts (
  id               integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  request_id       integer     NOT NULL UNIQUE REFERENCES service_requests (id) ON DELETE RESTRICT,
  company_id       integer     NOT NULL REFERENCES companies (id) ON DELETE RESTRICT,
  amount_halalas   bigint      NOT NULL CHECK (amount_halalas >= 0),
  fee_halalas      bigint      NOT NULL DEFAULT 0 CHECK (fee_halalas >= 0),
  status           text        NOT NULL DEFAULT 'pending' CHECK (status IN ('on_hold', 'pending', 'paid')),
  hold_reason      text,
  beneficiary_name text,
  iban_last4       text,
  reference        text,
  processed_by     integer     REFERENCES users (id) ON DELETE SET NULL,
  paid_at          timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CHECK (status <> 'paid' OR (reference IS NOT NULL AND paid_at IS NOT NULL))
);
CREATE INDEX request_payouts_status_idx ON request_payouts (status, created_at);

-- نقاط فزعة للعملاء
CREATE TABLE loyalty_ledger (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    integer     NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  points     integer     NOT NULL CHECK (points <> 0),
  reason     text        NOT NULL CHECK (reason IN ('request_completed', 'review', 'referral_inviter', 'referral_invitee', 'redeem', 'redeem_refund')),
  request_id integer     REFERENCES service_requests (id) ON DELETE SET NULL,
  payment_id integer     REFERENCES request_payments (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX loyalty_ledger_user_idx ON loyalty_ledger (user_id, created_at DESC);
CREATE UNIQUE INDEX loyalty_ledger_once_key ON loyalty_ledger (user_id, reason, request_id)
  WHERE request_id IS NOT NULL AND reason IN ('request_completed', 'review', 'referral_inviter', 'referral_invitee');
CREATE UNIQUE INDEX loyalty_ledger_invitee_key ON loyalty_ledger (user_id) WHERE reason = 'referral_invitee';
CREATE UNIQUE INDEX loyalty_ledger_payment_key ON loyalty_ledger (payment_id, reason) WHERE payment_id IS NOT NULL;

-- دعوة الأصدقاء (العملاء)
ALTER TABLE users
  ADD COLUMN referral_code text CHECK (referral_code ~ '^U[23456789A-HJKMNP-Z]{7}$'),
  ADD COLUMN referred_by   integer REFERENCES users (id) ON DELETE SET NULL;
CREATE UNIQUE INDEX users_referral_code_key ON users (referral_code) WHERE referral_code IS NOT NULL;
CREATE INDEX users_referred_by_idx ON users (referred_by) WHERE referred_by IS NOT NULL;
