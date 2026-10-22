-- نمو الشركات (الجولة 8):
--  22) برنامج الدعوة: كل شركة لها كود، والشركة الجديدة اللي تسجل بكوده تاخذ هي واللي دعاها شهر Pro مجاني (بعد التوثيق)
--  23) تجربة Pro مجانية لكل شركة جديدة تتوثق (مرة وحدة)
--  24) أكواد خصم على الاشتراك (تعملها الإدارة)

ALTER TABLE companies
  ADD COLUMN IF NOT EXISTS referral_code        text,
  ADD COLUMN IF NOT EXISTS referred_by          integer REFERENCES companies (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS referral_rewarded_at timestamptz,
  ADD COLUMN IF NOT EXISTS trial_used_at        timestamptz;

UPDATE companies SET referral_code = upper(substr(md5(random()::text || id::text || clock_timestamp()::text), 1, 8)) WHERE referral_code IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS companies_referral_code_key ON companies (referral_code) WHERE referral_code IS NOT NULL;
CREATE INDEX IF NOT EXISTS companies_referred_by_idx ON companies (referred_by) WHERE referred_by IS NOT NULL;

CREATE TABLE IF NOT EXISTS coupons (
  id               integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code             text        NOT NULL UNIQUE CHECK (code ~ '^[A-Z0-9_-]{3,30}$'),
  percent_off      integer     CHECK (percent_off BETWEEN 1 AND 100),
  amount_off       integer     CHECK (amount_off > 0),
  plan_codes       text[],
  max_uses         integer     CHECK (max_uses > 0),
  used_count       integer     NOT NULL DEFAULT 0,
  expires_at       timestamptz,
  is_active        boolean     NOT NULL DEFAULT true,
  note             text        CHECK (char_length(note) <= 200),
  created_by       integer     REFERENCES users (id) ON DELETE SET NULL,
  created_at       timestamptz NOT NULL DEFAULT now(),
  CHECK ((percent_off IS NULL) <> (amount_off IS NULL))
);

CREATE TABLE IF NOT EXISTS coupon_redemptions (
  coupon_id  integer     NOT NULL REFERENCES coupons (id) ON DELETE CASCADE,
  company_id integer     NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  payment_id integer     REFERENCES payments (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (coupon_id, company_id)
);

ALTER TABLE payments
  ADD COLUMN IF NOT EXISTS coupon_id        integer REFERENCES coupons (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS discount_halalas integer NOT NULL DEFAULT 0 CHECK (discount_halalas >= 0);
