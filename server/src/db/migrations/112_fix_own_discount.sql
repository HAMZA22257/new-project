-- قواعد قديمة سجّلت 103 قبل ما ينضاف العمود لها: نضيفه لو ناقص (بدون أثر على القواعد السليمة)
ALTER TABLE service_requests ADD COLUMN IF NOT EXISTS pay_own_discount_halalas bigint NOT NULL DEFAULT 0 CHECK (pay_own_discount_halalas >= 0);
