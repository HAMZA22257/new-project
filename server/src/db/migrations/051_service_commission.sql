-- عمولة فزعة على طلبات الخدمات المدفوعة عن طريق فزعة (5% للعادي، 3% لـ Pro — تتعدل من لوحة الإدارة)
ALTER TABLE request_payouts
  ADD COLUMN commission_halalas bigint NOT NULL DEFAULT 0 CHECK (commission_halalas >= 0),
  ADD COLUMN commission_percent numeric(4,1) NOT NULL DEFAULT 0 CHECK (commission_percent BETWEEN 0 AND 20);
