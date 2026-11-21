-- حماية العمولة (دفعة 2): بلاغ «طلب يتعامل برا» من داخل المحادثة، وسبب إلغاء «اتفقنا برا فزعة»
ALTER TABLE chat_flags DROP CONSTRAINT IF EXISTS chat_flags_source_check;
ALTER TABLE chat_flags ADD CONSTRAINT chat_flags_source_check CHECK (source IN ('rule', 'ai', 'report'));
ALTER TABLE service_requests DROP CONSTRAINT IF EXISTS service_requests_cancel_reason_check;
ALTER TABLE service_requests ADD CONSTRAINT service_requests_cancel_reason_check
  CHECK (cancel_reason IN ('found_other', 'not_needed', 'time', 'price', 'slow', 'deal_outside', 'other'));
