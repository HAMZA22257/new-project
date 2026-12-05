-- مراقب الذكاء الاصطناعي لمحادثات فزعة ماركت + حكم الإدارة على كل تنبيه (عادي / مهم) عشان المراقب يتعلم منه
ALTER TABLE market_flags DROP CONSTRAINT IF EXISTS market_flags_kind_check;
ALTER TABLE market_flags ADD CONSTRAINT market_flags_kind_check CHECK (kind IN (
  'contact_info_attempt', 'prohibited_term', 'duplicate_message', 'order_cancellations',
  'payment_mismatch', 'payment_after_cancel', 'refund_failed', 'scam_attempt', 'ai_scam'));
ALTER TABLE market_flags ADD COLUMN IF NOT EXISTS verdict text CHECK (verdict IN ('fine', 'important'));
CREATE INDEX IF NOT EXISTS market_flags_verdict_idx ON market_flags (verdict, reviewed_at DESC) WHERE verdict IS NOT NULL;
