-- "عندي مشكلة" قبل تحويل المبلغ للشركة (الدفع عن طريق فزعة): التحويل يوقف لين تنحل
--   مفتوحة ← الشركة ترجّع المبلغ، أو تقول "حلّيتها" (والعميل يأكد أو يرفض)
--   ما سوت الشركة شي 7 أيام ← المبلغ يرجع للعميل تلقائيًا
--   "حلّيتها" والعميل ما رد 3 أيام ← يكمل التحويل عادي
--   العميل رفض الحل ← فريق فزعة يقرر
CREATE TABLE payment_issues (
  id               integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  request_id       integer     NOT NULL UNIQUE REFERENCES service_requests (id) ON DELETE CASCADE,
  reason           text        NOT NULL CHECK (reason IN ('not_done', 'poor_quality', 'no_show', 'overcharged', 'other')),
  details          text        CHECK (char_length(details) <= 1000),
  status           text        NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'company_fixed', 'escalated', 'released', 'refunded')),
  company_fixed_at timestamptz,
  escalated_at     timestamptz,
  resolved_at      timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX payment_issues_active_idx ON payment_issues (status, created_at) WHERE status IN ('open', 'company_fixed', 'escalated');
