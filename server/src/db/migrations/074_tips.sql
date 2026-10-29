-- إكرامية للفني: العميل يضيفها وهو يدفع عن طريق فزعة — توصل كاملة للشركة (بدون عمولة) وتطلع في حساب الفني
ALTER TABLE request_payments ADD COLUMN tip_halalas bigint NOT NULL DEFAULT 0 CHECK (tip_halalas BETWEEN 0 AND 50000);
ALTER TABLE service_requests ADD COLUMN tip_halalas bigint NOT NULL DEFAULT 0 CHECK (tip_halalas >= 0);
ALTER TABLE request_payouts ADD COLUMN tip_halalas bigint NOT NULL DEFAULT 0 CHECK (tip_halalas >= 0);
