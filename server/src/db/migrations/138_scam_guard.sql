-- كشف رسائل النصب في فزعة ماركت (طلب كود تحقق / بيانات بطاقة / كلمة مرور)
ALTER TABLE market_flags DROP CONSTRAINT IF EXISTS market_flags_kind_check;
ALTER TABLE market_flags ADD CONSTRAINT market_flags_kind_check CHECK (kind IN (
  'contact_info_attempt', 'prohibited_term', 'duplicate_message', 'order_cancellations',
  'payment_mismatch', 'payment_after_cancel', 'refund_failed', 'scam_attempt'));
