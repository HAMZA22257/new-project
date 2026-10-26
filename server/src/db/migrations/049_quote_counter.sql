-- التفاوض على السعر: العميل يقترح سعر ثاني بدل ما يرفض، والشركة توافق أو ترفض أو ترسل عرض جديد (3 مرات بالكثير)
ALTER TABLE service_requests
  ADD COLUMN counter_amount numeric(12,2) CHECK (counter_amount > 0),
  ADD COLUMN counter_note   text CHECK (char_length(counter_note) <= 300),
  ADD COLUMN counter_at     timestamptz,
  ADD COLUMN counter_count  smallint NOT NULL DEFAULT 0 CHECK (counter_count BETWEEN 0 AND 3);
