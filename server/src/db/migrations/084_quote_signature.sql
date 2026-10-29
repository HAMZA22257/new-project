-- توقيع العميل على عرض السعر الكبير (1000 ريال وأكثر): يعتمده بتوقيعه، ويطلع في العرض المطبوع — لو تغيّر السعر بعدها يسقط التوقيع
ALTER TABLE service_requests
  ADD COLUMN quote_signature_key text,
  ADD COLUMN quote_signed_at     timestamptz,
  ADD COLUMN quote_signed_amount numeric(12,2);
